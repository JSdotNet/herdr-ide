// herdr-call.mjs' `dispatch` command run as the orchestrator runs it — a process, with
// `--limits <file>` before the command and the request's title after its id — against a copy of
// the orchestrator's assets whose manager-call.mjs is a stand-in for Backlog. The dispatch must
// weigh the request against the check-in limits the file holds, never against its title.
//   node --test plugins/backlog-herdr/tests/herdr-call-dispatch.test.mjs

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSETS = path.join(HERE, "..", "skills", "orchestrator", "assets");

const REQUEST = "33333333-3333-3333-3333-333333333333";
const ENTRY = "11111111-1111-1111-1111-111111111111";

// Backlog as manager-call.mjs reaches it: one requested entry, every call logged, every claim taken.
const FAKE_MANAGER_CALL = `
import fs from "node:fs";
const [tool, args = "{}"] = process.argv.slice(2);
fs.appendFileSync(process.env.FAKE_BACKLOG_LOG, JSON.stringify({ tool, args: JSON.parse(args) }) + "\\n");
const answers = {
    list_session_requests: {
        paused: false,
        killSwitch: false,
        pausedRepositories: [],
        requests: [{ id: ${JSON.stringify(REQUEST)}, kind: "entry", entryId: ${JSON.stringify(ENTRY)}, repository: "JSdotNet/Backlog", cloneFolder: "D:/Repos/Backlog", state: "requested", brief: "brief" }],
    },
    // FAKE_REFUSE: another dispatcher took it, so no test reaches a real start.
    claim_session_request: process.env.FAKE_REFUSE ? { claimed: false, refusal: "taken in the test" } : { claimed: true, refusal: null },
    mark_session_request: { marked: true },
};
console.log(JSON.stringify(answers[tool] ?? {}));
`;

// hc as a stand-in where a script can stand for it: herdr with no terminals. On Windows, where a
// spawn without a shell finds only an .exe, the dispatch reads the machine's own hc.
function standInHc(root) {
    if (process.platform === "win32") return {};
    const bin = path.join(root, "bin");
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, "hc"), `#!/usr/bin/env node\nconsole.log(JSON.stringify({ hidden_finished: 0, terminals: [] }));\n`, { mode: 0o755 });
    return { PATH: `${bin}${path.delimiter}${process.env.PATH ?? ""}` };
}

// A scratch home and a copy of the assets with the stand-in in place; `dispatch` run with `args`.
function dispatch(args, { limits, quotas = null, before = [], refuse = false }) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "herdr-call-dispatch-"));
    const assets = path.join(root, "skills", "orchestrator", "assets");
    fs.cpSync(ASSETS, assets, { recursive: true });
    fs.writeFileSync(path.join(assets, "manager-call.mjs"), FAKE_MANAGER_CALL);
    const home = path.join(root, "home");
    fs.mkdirSync(home);
    if (quotas !== null) {
        fs.mkdirSync(path.join(home, ".config", "herdr-app", "backlog"), { recursive: true });
        fs.writeFileSync(path.join(home, ".config", "herdr-app", "backlog", "quotas.json"), typeof quotas === "string" ? quotas : JSON.stringify(quotas));
    }
    const limitsFile = path.join(root, "limits.json");
    fs.writeFileSync(limitsFile, JSON.stringify(limits));
    const log = path.join(root, "backlog-calls.jsonl");
    const result = spawnSync(process.execPath, [path.join(assets, "herdr-call.mjs"), "--limits", limitsFile, ...before, "dispatch", REQUEST, ...args(root)], {
        encoding: "utf8",
        env: { ...process.env, ...standInHc(root), HOME: home, USERPROFILE: home, HERDR_APP_HOME: "", FAKE_REFUSE: refuse ? "1" : "", FAKE_BACKLOG_LOG: log, BACKLOG_HERDR_WORKTREES: path.join(root, "worktrees") },
    });
    const calls = fs.existsSync(log) ? fs.readFileSync(log, "utf8").split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l)) : [];
    fs.rmSync(root, { recursive: true, force: true });
    return { result, calls };
}

// A check-in answer whose limits hold every start: the kill switch is set.
const killed = { limits: { killSwitch: true, killSwitchSetAt: "2026-12-09T08:00:00Z", budget: null, pausedRepositories: [], entriesAtCap: [] } };

test("a titled dispatch weighs the request against the --limits check-in, not the title", () => {
    const { result, calls } = dispatch(() => ["Fix", "the", "export", "endpoint"], { limits: killed });
    assert.equal(result.status, 0, `herdr-call exited ${result.status}: ${result.stderr}`);
    const answer = JSON.parse(result.stdout);
    assert.equal(answer.id, REQUEST);
    assert.equal(answer.outcome, "held", `expected the kill switch from --limits to hold the request: ${result.stdout}`);
    assert.equal(calls.filter((c) => c.tool === "claim_session_request").length, 0, "a held request is never claimed");
});

test("a dispatch whose title comes from @<file> weighs the request against the --limits check-in too", () => {
    const { result, calls } = dispatch(
        (root) => {
            const titleFile = path.join(root, "title.txt");
            fs.writeFileSync(titleFile, "Don't drop the apostrophe\n");
            return [`@${titleFile}`];
        },
        { limits: killed },
    );
    assert.equal(result.status, 0, `herdr-call exited ${result.status}: ${result.stderr}`);
    assert.equal(JSON.parse(result.stdout).outcome, "held");
    assert.equal(calls.filter((c) => c.tool === "claim_session_request").length, 0);
});

// The herdr IDE's quotas file under the scratch home's herdr app home (local ADR 0094 §18, §20).
const open = { limits: { killSwitch: false, budget: { day: "2026-12-22", dailyTokens: null, spentTodayTokens: 50_000, leftTodayTokens: null, reached: false, itemCapTokens: null }, pausedRepositories: [], entriesAtCap: [] } };

test("the IDE's Stop all holds a dispatch as the kill switch does, unclaimed", () => {
    const { result, calls } = dispatch(() => ["Title"], { limits: open, quotas: { version: 1, stopAll: true } });
    assert.equal(result.status, 0, result.stderr);
    const answer = JSON.parse(result.stdout);
    assert.equal(answer.outcome, "held");
    assert.equal(answer.hold, "stop-all");
    assert.equal(answer.all, true);
    assert.match(answer.reason, /herdr IDE's Stop all/);
    assert.equal(calls.filter((c) => c.tool === "claim_session_request").length, 0);
});

test("a stricter IDE cap asks for the entry's spend first, then holds on it, unclaimed both times", () => {
    const quotas = { version: 1, itemCapTokens: 100_000 };
    const first = dispatch(() => ["Title"], { limits: open, quotas });
    assert.equal(first.result.status, 0, first.result.stderr);
    assert.deepEqual(JSON.parse(first.result.stdout), { id: REQUEST, outcome: "needs-spend", entryId: ENTRY, repository: "JSdotNet/Backlog" });
    assert.equal(first.calls.filter((c) => c.tool === "claim_session_request").length, 0);

    const second = dispatch(() => ["Title"], { limits: open, quotas, before: ["--entry-spent", "120000"] });
    assert.equal(second.result.status, 0, second.result.stderr);
    const held = JSON.parse(second.result.stdout);
    assert.equal(held.hold, "ide-cap");
    assert.equal(held.all, false);
    assert.match(held.reason, /herdr IDE's per-item cap of 100,000 tokens \(120,000 tokens, by Backlog's count/);
    assert.equal(second.calls.filter((c) => c.tool === "claim_session_request").length, 0);
});

test("an entry spend that cannot be read lets the IDE's cap hold nothing more than Backlog does", () => {
    const { result, calls } = dispatch(() => ["Title"], { limits: open, quotas: { version: 1, itemCapTokens: 100_000 }, before: ["--entry-spent", "none"], refuse: true });
    assert.equal(result.status, 0, result.stderr);
    assert.ok(!["held", "needs-spend"].includes(JSON.parse(result.stdout).outcome), result.stdout);
    assert.equal(calls.filter((c) => c.tool === "claim_session_request").length, 1);
});

test("an unreadable quotas file holds nothing more than Backlog does", () => {
    const { result, calls } = dispatch(() => ["Title"], { limits: open, quotas: "{ not json", refuse: true });
    assert.equal(result.status, 0, result.stderr);
    assert.ok(!["held", "needs-spend"].includes(JSON.parse(result.stdout).outcome), result.stdout);
    assert.equal(calls.filter((c) => c.tool === "claim_session_request").length, 1);
});
