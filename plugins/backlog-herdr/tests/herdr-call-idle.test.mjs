// herdr-call.mjs' `idle` and `flagged` commands run as the orchestrator runs them — a process over a
// scratch home holding its record and the session's transcript — with Backlog and `hc` stood in for:
// `idle` names the notification's title within Backlog's limit and records nothing, and only
// `flagged`, called once the notify answered, stops the next tick notifying again (local ADR 0094 §15).
//   node --test plugins/backlog-herdr/tests/herdr-call-idle.test.mjs

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN = path.join(HERE, "..");
const SESSION = "55555555-5555-5555-5555-555555555555";

// Preloaded into the process: `hc` and `herdr-app` answer from the test.
const STAND_IN = `
import childProcess from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
const real = childProcess.spawnSync;
childProcess.spawnSync = (command, args, options) => {
    if (command !== "hc" && command !== "herdr-app") return real(command, args, options);
    return { status: 0, stdout: args[0] === "ls" ? JSON.stringify({ terminals: JSON.parse(process.env.FAKE_TERMINALS) }) : "{}", stderr: "" };
};
syncBuiltinESMExports();
`;
const FAKE_MANAGER_CALL = `console.log(JSON.stringify({ paused: false, killSwitch: false, pausedRepositories: [], requests: [] }));`;

// A scratch orchestrator home with one recorded session quiet for an hour, and the commands to run in it.
function orchestrator({ title, heartbeat } = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "herdr-call-idle-"));
    const skills = path.join(root, "skills");
    fs.cpSync(path.join(PLUGIN, "skills", "orchestrator"), path.join(skills, "orchestrator"), { recursive: true });
    fs.writeFileSync(path.join(skills, "orchestrator", "assets", "manager-call.mjs"), FAKE_MANAGER_CALL);
    const standIn = path.join(root, "stand-in.mjs");
    fs.writeFileSync(standIn, STAND_IN);
    const home = path.join(root, "home");
    const backlog = path.join(home, ".config", "herdr-app", "backlog");
    const projects = path.join(home, ".claude", "projects", "entry");
    fs.mkdirSync(backlog, { recursive: true });
    fs.mkdirSync(projects, { recursive: true });
    const quiet = Date.now() - 60 * 60_000;
    const sessions = path.join(backlog, "orchestrator-sessions.json");
    fs.writeFileSync(sessions, JSON.stringify([{ transcriptId: SESSION, requestId: "r1", repository: "JSdotNet/Backlog", title, cwd: root, terminal: "t1", startedAt: quiet }]));
    const transcript = path.join(projects, `${SESSION}.jsonl`);
    fs.writeFileSync(transcript, `${JSON.stringify({ type: "assistant", timestamp: new Date(quiet).toISOString() })}\n`);
    fs.utimesSync(transcript, quiet / 1000, quiet / 1000);
    if (heartbeat) {
        const checkedIn = path.join(backlog, "project-manager", "checked-in");
        fs.mkdirSync(checkedIn, { recursive: true });
        fs.writeFileSync(path.join(checkedIn, "JSdotNet__Backlog.json"), JSON.stringify(heartbeat));
    }
    const terminals = [{ address: "t1", agent: "claude-code", status: "working", cwd: root, state: "live" }];
    const run = (...args) => {
        const result = spawnSync(process.execPath, ["--import", pathToFileURL(standIn).href, path.join(skills, "orchestrator", "assets", "herdr-call.mjs"), ...args], {
            encoding: "utf8",
            env: { ...process.env, HOME: home, USERPROFILE: home, HERDR_APP_HOME: "", FAKE_TERMINALS: JSON.stringify(terminals) },
        });
        return { status: result.status, out: result.status === 0 ? JSON.parse(result.stdout) : null, err: result.stderr };
    };
    const record = () => JSON.parse(fs.readFileSync(sessions, "utf8"))[0];
    return { run, record, done: () => fs.rmSync(root, { recursive: true, force: true }) };
}

test("idle names a title within 80 characters, records nothing, and notifies again until flagged", () => {
    const o = orchestrator({ title: `orchestrator-pm-roles:6 - ${"A very long session title ".repeat(6)}` });
    try {
        const first = o.run("idle");
        assert.equal(first.status, 0, first.err);
        const [row] = first.out.idle;
        assert.equal(row.notify, true);
        assert.ok(row.notifyTitle.length <= 80, row.notifyTitle);
        assert.ok(row.notifyTitle.startsWith("JSdotNet/Backlog · orchestrator-pm-roles:6 - "));
        assert.match(row.notifyTitle, /… · Idle \d+ min$/);
        assert.equal(o.record().idleFlaggedAt, undefined);
        // The notify was refused, so nothing was flagged: the next tick notifies again.
        assert.equal(o.run("idle").out.idle[0].notify, true);
        const flagged = o.run("flagged", SESSION);
        assert.equal(flagged.status, 0, flagged.err);
        assert.ok(Number.isFinite(o.record().idleFlaggedAt));
        assert.equal(o.run("idle").out.idle[0].notify, false);
    } finally {
        o.done();
    }
});

test("flagged refuses a session the orchestrator never recorded, or none named", () => {
    const o = orchestrator({ title: "Short" });
    try {
        assert.equal(o.run("flagged").status, 1);
        const unknown = o.run("flagged", "00000000-0000-0000-0000-000000000000");
        assert.equal(unknown.status, 1);
        assert.match(unknown.err, /no session/);
    } finally {
        o.done();
    }
});

test("a project manager on a two-hour pace that ticked 90 minutes ago still watches its sessions", () => {
    const slow = orchestrator({ title: "Short", heartbeat: { repository: "JSdotNet/Backlog", at: new Date(Date.now() - 90 * 60_000).toISOString(), heartbeatMinutes: 120 } });
    const stale = orchestrator({ title: "Short", heartbeat: { repository: "JSdotNet/Backlog", at: new Date(Date.now() - 90 * 60_000).toISOString() } });
    try {
        assert.deepEqual(slow.run("idle").out.idle, []);
        assert.equal(stale.run("idle").out.idle.length, 1);
    } finally {
        slow.done();
        stale.done();
    }
});
