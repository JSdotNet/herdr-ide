// herdr-call.mjs' `resume` command run as the orchestrator runs it — a process over a scratch home
// holding its record and the session's transcript — with Backlog, `hc` and `herdr-app` stood in for.
//   node --test plugins/backlog-herdr/tests/herdr-call-resume.test.mjs

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN = path.join(HERE, "..");
const SESSION = "44444444-4444-4444-4444-444444444444";
const FOLDER = "D:/w/plan";

// Preloaded into the process: `hc` and `herdr-app` answer from the test, every call logged.
const STAND_IN = `
import childProcess from "node:child_process";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
const real = childProcess.spawnSync;
childProcess.spawnSync = (command, args, options) => {
    if (command !== "hc" && command !== "herdr-app") return real(command, args, options);
    fs.appendFileSync(process.env.FAKE_HERDR_LOG, JSON.stringify([command, ...args]) + "\\n");
    return { status: 0, stdout: args[0] === "ls" ? JSON.stringify({ terminals: JSON.parse(process.env.FAKE_TERMINALS) }) : "{}", stderr: "" };
};
syncBuiltinESMExports();
`;
const FAKE_MANAGER_CALL = `console.log(JSON.stringify({ paused: false, killSwitch: false, pausedRepositories: [], requests: [] }));`;

// `resume` over one recorded session whose usage limit has reset, and the terminals herdr lists.
function resume({ record, terminals }) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "herdr-call-resume-"));
    try {
        const skills = path.join(root, "skills");
        fs.cpSync(path.join(PLUGIN, "skills", "orchestrator"), path.join(skills, "orchestrator"), { recursive: true });
        fs.writeFileSync(path.join(skills, "orchestrator", "assets", "manager-call.mjs"), FAKE_MANAGER_CALL);
        const standIn = path.join(root, "stand-in.mjs");
        fs.writeFileSync(standIn, STAND_IN);
        const home = path.join(root, "home");
        const backlog = path.join(home, ".config", "herdr-app", "backlog");
        const projects = path.join(home, ".claude", "projects", "plan");
        fs.mkdirSync(backlog, { recursive: true });
        fs.mkdirSync(projects, { recursive: true });
        const now = Date.now();
        const sessions = path.join(backlog, "orchestrator-sessions.json");
        fs.writeFileSync(sessions, JSON.stringify([{ transcriptId: SESSION, requestId: "r1", title: "Plan", cwd: root, folder: FOLDER, startedAt: now - 60 * 60_000, ...record }]));
        const limit = { type: "assistant", isApiErrorMessage: true, timestamp: new Date(now - 30 * 60_000).toISOString(), message: { content: [{ type: "text", text: `Claude AI usage limit reached|${Math.floor(now / 1000) - 60}` }] } };
        fs.writeFileSync(path.join(projects, `${SESSION}.jsonl`), `${JSON.stringify(limit)}\n`);
        const log = path.join(root, "herdr-calls.jsonl");
        const result = spawnSync(process.execPath, ["--import", pathToFileURL(standIn).href, path.join(skills, "orchestrator", "assets", "herdr-call.mjs"), "resume"], {
            encoding: "utf8",
            env: { ...process.env, HOME: home, USERPROFILE: home, HERDR_APP_HOME: "", FAKE_HERDR_LOG: log, FAKE_TERMINALS: JSON.stringify(terminals) },
        });
        assert.equal(result.status, 0, result.stderr);
        const calls = fs.readFileSync(log, "utf8").split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
        return { outcomes: JSON.parse(result.stdout).outcomes, calls, record: JSON.parse(fs.readFileSync(sessions, "utf8"))[0] };
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
}

const shell = (address) => ({ address, agent: "pwsh.exe", cwd: "D:\\w\\plan", state: "live" });
const claude = (address) => ({ address, agent: "claude-code", status: "idle", cwd: "D:\\w\\plan", state: "live" });
const LEFT = { terminal: null, previousTerminal: "t21", formerTerminals: ["t20", "t21"] };

test("resume sends to the Claude running in the new terminal, never relaunching for an old shell listed before it", () => {
    const { outcomes, calls, record } = resume({ record: LEFT, terminals: [shell("t20"), shell("t21"), claude("t22")] });
    assert.deepEqual(outcomes.map((o) => o.outcome), ["sent"], JSON.stringify(outcomes));
    assert.equal(calls.find((c) => c[1] === "send")[3], "t22");
    assert.ok(!calls.some((c) => c[0] === "herdr-app"), "a second Claude would fork the conversation");
    assert.equal(record.terminal, "t22");
});

test("resume sends to the Claude the person resumed by hand in a left shell, its recorded terminal a shell or finished", () => {
    for (const last of [shell("t22"), { ...shell("t22"), state: "finished" }]) {
        const { outcomes, calls } = resume({ record: { ...LEFT, terminal: "t22" }, terminals: [claude("t20"), shell("t21"), last] });
        assert.deepEqual(outcomes.map((o) => o.outcome), ["sent"]);
        assert.equal(calls.find((c) => c[1] === "send")[3], "t20");
    }
});

test("resume relaunches a session of which only the shells it left remain", () => {
    const { outcomes, calls } = resume({ record: LEFT, terminals: [shell("t20"), shell("t21")] });
    assert.deepEqual(outcomes.map((o) => o.outcome), ["relaunched"]);
    assert.ok(!calls.some((c) => c[1] === "send"));
});

test("resume never relaunches while Claude runs beside another shell in the worktree: it says it found no one terminal", () => {
    const { outcomes, calls } = resume({ record: LEFT, terminals: [shell("t20"), shell("t21"), shell("t30"), claude("t31")] });
    assert.deepEqual(outcomes.map((o) => o.outcome), ["error"]);
    assert.ok(!calls.some((c) => c[0] === "herdr-app"));
});
