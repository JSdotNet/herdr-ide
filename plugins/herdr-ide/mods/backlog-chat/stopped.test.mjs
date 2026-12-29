// node --test plugins/herdr-ide/mods/backlog-chat/stopped.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { resumeIn, resumeText, resumeWords, stoppedSession } from "./stopped.js";
import { processRuns } from "./processes.js";

const ID = "f1efc959-a4b9-43c8-a079-d0376f0e28c2";
const LAUNCHER = "C:/Users/me/.config/herdr-app/bin/start-claude.ps1";
const HEAD = ["pwsh", "-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-NoExit", "-File", LAUNCHER];
const quoted = (words) => `& ${words.map((w) => `'${w.replace(/'/g, "''")}'`).join(" ")}`;
// As herdr starts it: one line for a PowerShell of its own.
const wrapped = (args) => ({ address: "t50", argv: ["C:\\Program Files\\PowerShell\\7\\pwsh.exe", "-NoExit", "-Command", quoted([...HEAD, ...args])] });

test("a session is resumed as it was started, without its first message", () => {
  const options = ["--backlog-unattended", "orchestrator", "--backlog-worktree", "D:/w/ci-fix", "--config-dir", "D:/.herdr/me", "--permission-mode", "auto", "--settings", "C:/x/cache.json"];
  const terminal = wrapped([...options.slice(0, 4), "--session-id", ID, ...options.slice(4), "Fix this repository's build.\nThen stop."]);
  assert.deepEqual(resumeWords(terminal, ID), [...HEAD, ...options, "--resume", ID]);
  assert.deepEqual(resumeWords({ argv: [...HEAD, "--resume", "old", ...options] }, ID), [...HEAD, ...options, "--resume", ID]);
});

test("a long-running agent gets its loop again", () => {
  assert.deepEqual(resumeWords(wrapped(["--session-id", ID, "--model", "opus", "/loop /backlog-herdr:orchestrator"]), ID),
    [...HEAD, "--model", "opus", "--resume", ID, "/loop /backlog-herdr:orchestrator"]);
});

test("the tools a session was started without stay withheld", () => {
  assert.deepEqual(resumeWords(wrapped(["--backlog-review", "--disallowedTools", "Edit", "mcp__*", "--session-id", ID, "go"]), ID),
    [...HEAD, "--backlog-review", "--disallowedTools", "Edit", "mcp__*", "--resume", ID]);
});

test("a scout stays held, and gets its loop again", () => {
  assert.deepEqual(resumeWords(wrapped(["--backlog-scout", "--session-id", ID, "/loop /herdr-ide:scout acme/webshop"]), ID),
    [...HEAD, "--backlog-scout", "--resume", ID, "/loop /herdr-ide:scout acme/webshop"]);
});

test("no resume for an unknown option, another program, a bad id or a control character", () => {
  assert.equal(resumeWords(wrapped(["--new-limit", "x", "--session-id", ID]), ID), null);
  assert.equal(resumeWords(wrapped(["--model"]), ID), null);
  assert.equal(resumeWords({ argv: ["pwsh", "-NoExit"] }, ID), null);
  assert.equal(resumeWords({}, ID), null);
  assert.equal(resumeWords(wrapped([]), "x; rm"), null);
  assert.equal(resumeWords(wrapped(["--settings", "{\n}"]), ID), null);
  assert.equal(resumeWords({ argv: ["pwsh", "-Command", `${quoted(HEAD)}; other`] }, ID), null);
});

test("the text survives the paste marks a killed Claude leaves the shell reading", () => {
  const text = resumeText(["pwsh", "it's"]);
  assert.equal(text, "x'; & 'pwsh' 'it''s' #");
  // `'` is typed first; the marks land inside the string and the comment.
  assert.equal(`'[${text.slice(1)}[`, "'['; & 'pwsh' 'it''s' #[");
});

test("a resume clears the line, types the quote, then sends; a failure is said", async () => {
  const calls = [];
  assert.equal(await resumeIn(async (args) => { calls.push(args); return { code: 0 }; }, wrapped(["--session-id", ID]), ID), null);
  assert.deepEqual(calls[0], ["keys", "t50", "esc", "'"]);
  assert.deepEqual(calls[1].slice(0, 3), ["send", "--force", "t50"]);
  assert.match(calls[1][3], new RegExp(`'--resume' '${ID}' #$`));
  assert.match(await resumeIn(async () => ({ code: 1, stderr: "gone" }), wrapped([]), ID), /gone/);
  assert.match(await resumeIn(async () => assert.fail("typed"), {}, ID), /can't be read/);
});

test("the labelled conversation, and only an id", () => {
  assert.equal(stoppedSession({ labels: { "claude.session": ID.toUpperCase() } }), ID);
  assert.equal(stoppedSession({ labels: { "claude.session": "x; rm" } }), null);
  assert.equal(stoppedSession(undefined), null);
});

test("a Claude that was killed is seen by its process; what can't be told counts as running", async () => {
  const says = (r) => async () => r;
  assert.equal(await processRuns(says({ code: 0, stdout: '"claude.exe","4242","Console","1","300 K"\r\n' }), 4242, true), true);
  assert.equal(await processRuns(says({ code: 0, stdout: "INFO: No tasks are running which match the specified criteria.\r\n" }), 4242, true), false);
  assert.equal(await processRuns(says({ code: 1, stdout: "" }), 4242, true), true);
  assert.equal(await processRuns(says({ code: 1, stdout: "" }), 4242, false), false);
  assert.equal(await processRuns(async () => { throw new Error("no exec"); }, 4242, true), true);
  assert.equal(await processRuns(async (cmd, args) => { const { spawnSync } = await import("node:child_process"); const r = spawnSync(cmd, args, { encoding: "utf8" }); return { code: r.status, stdout: r.stdout }; }, process.pid, process.platform === "win32"), true);
});
