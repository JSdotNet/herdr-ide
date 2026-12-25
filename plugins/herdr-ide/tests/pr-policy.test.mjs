// The PreToolUse hook that holds an unmarked herdr session's `gh pr create` for the person: only a
// session start-claude.ps1 started with --backlog-unattended (BACKLOG_UNATTENDED plan or
// orchestrator) opens a pull request unattended. Outside a herdr terminal (no HC_TERMINAL_ID) it
// answers nothing.
//   node --test plugins/herdr-ide/tests/pr-policy.test.mjs

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { decide, hookAnswer, opensPullRequest } from "../hooks/pr-policy.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOOK = path.join(ROOT, "hooks", "pr-policy.mjs");
// herdr sets HC_TERMINAL_ID in every terminal it runs; the hook acts only there.
const HERDR = Object.freeze({ HC_TERMINAL_ID: "t7" });

const opening = [
  "gh pr create --draft --base main --title x",
  "gh.exe pr create --fill",
  'cd "D:/w/demo" && gh pr create --draft --body-file - <<\'EOF\'\nbody\nEOF',
  "git push -u origin HEAD; gh pr create --fill",
  "GH_TOKEN=x gh pr create --fill",
  "& gh pr create --draft",
  '& "C:\\Program Files\\GitHub CLI\\gh.exe" pr create --draft',
  "Set-Location D:/w; gh  pr   create --web",
  "git push && (gh pr create --fill)",
  'bash -c "gh pr create --fill"',
  "/usr/bin/gh pr create --fill",
];
const other = [
  "gh pr view 12 --json state",
  "gh pr list --head x",
  "gh pr edit 12 --add-label y",
  "git commit -m 'gh pr create later'",
  "ghq pr create",
  "echo done",
  "",
];

test("a gh pr create is seen in every shape a shell call writes it", () => {
  for (const command of opening) assert.equal(opensPullRequest(command), true, command);
});

test("other gh and shell commands are not a pull request opening", () => {
  for (const command of other) assert.equal(opensPullRequest(command), false, command);
  assert.equal(opensPullRequest(undefined), false);
});

test("an unmarked session's gh pr create asks the person, naming the policy", () => {
  for (const toolName of ["Bash", "PowerShell"]) {
    const answer = decide({ toolName, command: "gh pr create --draft", env: HERDR });
    assert.equal(answer.hookSpecificOutput.hookEventName, "PreToolUse");
    assert.equal(answer.hookSpecificOutput.permissionDecision, "ask", toolName);
    assert.match(answer.hookSpecificOutput.permissionDecisionReason, /execute-plan or the orchestrator/);
    assert.match(answer.hookSpecificOutput.permissionDecisionReason, /Personal Validation/);
  }
});

test("outside a herdr terminal — a Claude Desktop session execute-plan or dispatch-sessions started — the hook answers nothing", () => {
  for (const env of [{}, { HC_TERMINAL_ID: "" }, { BACKLOG_UNATTENDED: "person" }]) {
    for (const permissionMode of ["default", "acceptEdits", "bypassPermissions", "dontAsk", undefined]) {
      for (const toolName of ["Bash", "PowerShell"]) {
        assert.equal(decide({ toolName, command: "gh pr create --draft --fill", env, permissionMode }), null, `${JSON.stringify(env)} ${permissionMode} ${toolName}`);
      }
    }
  }
  assert.equal(hookAnswer(JSON.stringify({ tool_name: "Bash", tool_input: { command: "gh pr create --draft" }, permission_mode: "acceptEdits" }), {}), "");
});

test("a plain herdr session, unmarked, is still held however its terminal id reads", () => {
  for (const id of ["t1", "t14", "x"]) {
    assert.equal(decide({ toolName: "Bash", command: "gh pr create --draft", env: { HC_TERMINAL_ID: id } })?.hookSpecificOutput.permissionDecision, "ask", id);
    assert.equal(decide({ toolName: "PowerShell", command: "gh pr create --draft", env: { HC_TERMINAL_ID: id }, permissionMode: "bypassPermissions" })?.hookSpecificOutput.permissionDecision, "deny", id);
  }
});

test("a session marked unattended by the launcher, plan or orchestrator, is left to the normal permission flow", () => {
  for (const value of ["plan", "orchestrator"]) {
    assert.equal(decide({ toolName: "Bash", command: "gh pr create --draft", env: { ...HERDR, BACKLOG_UNATTENDED: value } }), null, value);
  }
});

test("a marker with any other value counts as none", () => {
  for (const value of ["", "1", "yes", "Plan", "person"]) {
    assert.equal(decide({ toolName: "Bash", command: "gh pr create", env: { ...HERDR, BACKLOG_UNATTENDED: value } })?.hookSpecificOutput.permissionDecision, "ask", value);
  }
});

test("gh pr new, gh's alias of gh pr create, asks too, from Bash and PowerShell", () => {
  for (const [toolName, command] of [["Bash", "gh pr new --draft --fill"], ["PowerShell", "Set-Location D:/w; gh.exe pr new --fill"]]) {
    assert.equal(opensPullRequest(command), true, command);
    assert.equal(decide({ toolName, command, env: HERDR })?.hookSpecificOutput.permissionDecision, "ask", toolName);
    assert.equal(decide({ toolName, command, env: { ...HERDR, BACKLOG_UNATTENDED: "plan" } }), null, `${toolName} marked`);
  }
  assert.equal(opensPullRequest("gh pr newer"), false);
});

test("where no prompt can reach the person — bypassPermissions or dontAsk — an unmarked opening is denied, saying the person opens it", () => {
  for (const permissionMode of ["bypassPermissions", "dontAsk"]) {
    for (const toolName of ["Bash", "PowerShell"]) {
      const out = decide({ toolName, command: "gh pr create --draft", env: HERDR, permissionMode })?.hookSpecificOutput;
      assert.equal(out?.permissionDecision, "deny", `${permissionMode} ${toolName}`);
      assert.match(out.permissionDecisionReason, /Personal Validation/);
      assert.match(out.permissionDecisionReason, /!gh pr create/);
    }
    assert.equal(decide({ toolName: "Bash", command: "gh pr new", env: { ...HERDR, BACKLOG_UNATTENDED: "orchestrator" }, permissionMode }), null, `${permissionMode} marked`);
    assert.equal(decide({ toolName: "Bash", command: "gh pr view 1", env: HERDR, permissionMode }), null, `${permissionMode} other command`);
  }
});

test("every other mode, or none given, keeps asking, a sub-agent's call too", () => {
  for (const permissionMode of ["default", "acceptEdits", "plan", "auto", undefined]) {
    assert.equal(decide({ toolName: "Bash", command: "gh pr create", env: HERDR, permissionMode })?.hookSpecificOutput.permissionDecision, "ask", String(permissionMode));
  }
  const input = { tool_name: "Bash", tool_input: { command: "gh pr create" }, agent_id: "a1", permission_mode: "auto" };
  assert.equal(JSON.parse(hookAnswer(JSON.stringify(input), HERDR)).hookSpecificOutput.permissionDecision, "ask");
  assert.equal(JSON.parse(hookAnswer(JSON.stringify({ ...input, permission_mode: "dontAsk" }), HERDR)).hookSpecificOutput.permissionDecision, "deny", "the input's permission_mode is read");
});

test("other commands and other tools pass untouched", () => {
  for (const command of other) assert.equal(decide({ toolName: "Bash", command, env: HERDR }), null, command);
  assert.equal(decide({ toolName: "Write", command: "gh pr create", env: HERDR }), null);
  assert.equal(decide({ toolName: undefined, command: undefined, env: undefined }), null);
});

test("a sub-agent's call is decided the same as the main thread's", () => {
  const input = { session_id: "s", hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "gh pr create --draft" } };
  const main = hookAnswer(JSON.stringify(input), HERDR);
  const sub = hookAnswer(JSON.stringify({ ...input, agent_id: "a9bcb5d8a8104d005", agent_type: "general-purpose" }), HERDR);
  assert.equal(sub, main);
  assert.equal(JSON.parse(sub).hookSpecificOutput.permissionDecision, "ask");
  assert.equal(hookAnswer(JSON.stringify({ ...input, agent_id: "a1" }), { ...HERDR, BACKLOG_UNATTENDED: "plan" }), "");
});

test("input the hook cannot read answers nothing", () => {
  for (const raw of ["", "not json", "null", "[]"]) assert.equal(hookAnswer(raw, HERDR), "", raw);
});

test("the hook process answers on stdout and always exits 0", () => {
  const run = (input, env) => spawnSync(process.execPath, [HOOK], { input, encoding: "utf8", env: { PATH: process.env.PATH, ...env }, timeout: 30_000 });
  const asked = run(JSON.stringify({ tool_name: "PowerShell", tool_input: { command: "gh pr create --fill" } }), HERDR);
  assert.equal(asked.status, 0, asked.stderr);
  assert.equal(JSON.parse(asked.stdout).hookSpecificOutput.permissionDecision, "ask");
  const marked = run(JSON.stringify({ tool_name: "Bash", tool_input: { command: "gh pr create --fill" } }), { ...HERDR, BACKLOG_UNATTENDED: "orchestrator" });
  assert.equal(marked.status, 0, marked.stderr);
  assert.equal(marked.stdout, "");
  const desktop = run(JSON.stringify({ tool_name: "Bash", tool_input: { command: "gh pr create --draft" } }), {});
  assert.equal(desktop.status, 0, desktop.stderr);
  assert.equal(desktop.stdout, "", "no herdr terminal: the normal permission flow decides");
  const broken = run("{", HERDR);
  assert.equal(broken.status, 0, broken.stderr);
  assert.equal(broken.stdout, "");
});

test("hooks.json registers the hook for Bash and PowerShell before the tool runs", () => {
  const hooks = JSON.parse(fs.readFileSync(path.join(ROOT, "hooks", "hooks.json"), "utf8")).hooks;
  const entry = hooks.PreToolUse.find((h) => h.hooks.some((x) => x.command.includes("pr-policy.mjs")));
  assert.ok(entry, "a PreToolUse entry runs pr-policy.mjs");
  const matcher = new RegExp(entry.matcher);
  assert.ok(matcher.test("Bash") && matcher.test("PowerShell"));
  assert.ok(!matcher.test("BashOutput") && !matcher.test("Write"));
  assert.match(entry.hooks[0].command, /^node "\$\{CLAUDE_PLUGIN_ROOT\}\/hooks\/pr-policy\.mjs"$/);
  // Long enough for a slow start of node: past it the call goes through unasked (the hook's header).
  assert.equal(entry.hooks[0].timeout, 60);
});
