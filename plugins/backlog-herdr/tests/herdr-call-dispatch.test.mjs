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
    claim_session_request: { claimed: true, refusal: null },
    mark_session_request: { marked: true },
};
console.log(JSON.stringify(answers[tool] ?? {}));
`;

// A scratch home and a copy of the assets with the stand-in in place; `dispatch` run with `args`.
function dispatch(args, { limits }) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "herdr-call-dispatch-"));
    const assets = path.join(root, "skills", "orchestrator", "assets");
    fs.cpSync(ASSETS, assets, { recursive: true });
    fs.writeFileSync(path.join(assets, "manager-call.mjs"), FAKE_MANAGER_CALL);
    const home = path.join(root, "home");
    fs.mkdirSync(home);
    const limitsFile = path.join(root, "limits.json");
    fs.writeFileSync(limitsFile, JSON.stringify(limits));
    const log = path.join(root, "backlog-calls.jsonl");
    const result = spawnSync(process.execPath, [path.join(assets, "herdr-call.mjs"), "--limits", limitsFile, "dispatch", REQUEST, ...args(root)], {
        encoding: "utf8",
        env: { ...process.env, HOME: home, USERPROFILE: home, FAKE_BACKLOG_LOG: log, BACKLOG_HERDR_WORKTREES: path.join(root, "worktrees") },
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
