// The start-claude.ps1 launcher every herdr start goes through, run in PowerShell 7 (skipped where
// pwsh is not installed): it refuses bypassPermissions however it is asked for, and the resume
// command it announces keeps the launch profile's flags.
//   node --test plugins/herdr-ide/tests/start-claude.test.mjs

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { resumeWords } from "../mods/backlog-chat/stopped.js";

const LAUNCHER = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "scripts", "start-claude.ps1");
const found = spawnSync("pwsh", ["-NoLogo", "-NoProfile", "-Command", "(Get-Process -Id $PID).Path"], { encoding: "utf8" });
const PWSH = found.status === 0 ? found.stdout.trim() : null;
const skip = PWSH ? false : "pwsh is not installed";

// The launcher with no claude reachable and no herdr terminal around it, so nothing but its own
// checks can run: a refusal answers 2, getting past them answers 127 (claude is not on PATH).
function launch(args) {
  const env = { ...process.env, PATH: path.dirname(PWSH), OSC7577_TOKEN: "" };
  return spawnSync(PWSH, ["-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", LAUNCHER, ...args], { encoding: "utf8", env, timeout: 60_000 });
}

test("after claude ends the launcher turns mouse and focus reporting, bracketed paste and the keyboard protocol off and keeps claude's exit code", { skip: skip || (process.platform !== "win32" && "the stand-in claude is a .cmd") }, () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "start-claude-"));
  try {
    fs.writeFileSync(path.join(folder, "claude.cmd"), "@exit /b 3\r\n");
    const env = { ...process.env, PATH: `${folder}${path.delimiter}${path.dirname(PWSH)}`, OSC7577_TOKEN: "" };
    const ran = spawnSync(PWSH, ["-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", LAUNCHER, "task"], { encoding: "utf8", env, timeout: 60_000 });
    assert.equal(ran.status, 3, ran.stderr);
    for (const mode of [1000, 1002, 1003, 1005, 1006, 1015, 1004, 2004]) assert.ok(ran.stdout.includes(`\x1b[?${mode}l`), `?${mode}l missing`);
    assert.ok(ran.stdout.includes("\x1b[<9u"), "the keyboard protocol stays on");
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test("the launcher refuses bypassPermissions in every spelling, before it looks for claude", { skip }, () => {
  for (const args of [
    ["--permission-mode", "bypassPermissions", "task"],
    ["--permission-mode=bypassPermissions"],
    ["--permission-mode", "BYPASSPERMISSIONS"],
    ["--dangerously-skip-permissions"],
    ["--allow-dangerously-skip-permissions"],
  ]) {
    const ran = launch(args);
    assert.equal(ran.status, 2, `${args.join(" ")}: ${ran.stderr}`);
    assert.match(ran.stderr, /bypassPermissions/);
  }
});

// Settings as Claude Code reads them: JSON, whose \u escapes it decodes.
const ESCAPED = '{"permissions":{"defaultMode":"\\u0062ypassPermissions"}}';

test("the launcher refuses settings whose defaultMode is bypassPermissions, inline or in a file, escaped or not", { skip }, () => {
  assert.equal(JSON.parse(ESCAPED).permissions.defaultMode, "bypassPermissions");
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "start-claude-"));
  try {
    const bypassing = path.join(folder, "bypass.json");
    fs.writeFileSync(bypassing, JSON.stringify({ permissions: { defaultMode: "BypassPermissions" } }));
    const escaped = path.join(folder, "escaped.json");
    fs.writeFileSync(escaped, ESCAPED);
    for (const args of [
      ["--settings", '{"permissions":{"defaultMode":"bypassPermissions"}}', "task"],
      ["--settings", ESCAPED, "task"],
      ["--settings", bypassing, "task"],
      ["--settings", escaped],
      ["--permission-mode", "dontAsk", "--settings", bypassing],
    ]) {
      const ran = launch(args);
      assert.equal(ran.status, 2, `${args.join(" ")}: ${ran.stderr}`);
      assert.match(ran.stderr, /defaultMode is bypassPermissions/);
    }
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test("the launcher refuses settings it cannot check: unreadable or not JSON", { skip }, () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "start-claude-"));
  try {
    const broken = path.join(folder, "broken.json");
    fs.writeFileSync(broken, "{ not json");
    for (const args of [
      ["--settings", path.join(folder, "missing.json")],
      ["--settings", broken],
      ["--settings", "{ not json"],
    ]) {
      const ran = launch(args);
      assert.equal(ran.status, 2, `${args.join(" ")}: ${ran.stderr}`);
      assert.match(ran.stderr, /cannot check/);
    }
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

// PowerShell hands '--settings=C:\…' over as '--settings=C' and '\…'; a path with no drive letter
// stays whole, so there is nothing to split elsewhere.
test("the launcher refuses a --settings= value PowerShell split at the drive letter", { skip: skip || (process.platform !== "win32" && "only a drive-letter path is split") }, () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "start-claude-"));
  try {
    const cache = path.join(folder, "plugin-cache-read.json");
    fs.writeFileSync(cache, "{}");
    const ran = launch([`--settings=${cache}`]);
    assert.equal(ran.status, 2, ran.stderr);
    assert.match(ran.stderr, /cannot check/);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test("a prompt or other text naming bypassPermissions is no reason to refuse", { skip }, () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "start-claude-"));
  try {
    const guarded = path.join(folder, "guarded.json");
    fs.writeFileSync(guarded, JSON.stringify({ permissions: { disableBypassPermissionsMode: "disable" } }));
    for (const args of [
      ["--permission-mode", "acceptEdits", "Refuse bypassPermissions in the launcher"],
      ["--append-system-prompt", "never use bypassPermissions", "task"],
      ["--settings", guarded, "task"],
    ]) {
      const ran = launch(args);
      assert.equal(ran.status, 127, `${args.join(" ")}: ${ran.stderr}`);
    }
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test("the launcher lets the offered modes and the plugin-cache settings file through", { skip }, () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "start-claude-"));
  try {
    const cache = path.join(folder, "plugin-cache-read.json");
    fs.writeFileSync(cache, JSON.stringify({ permissions: { allow: ["Read(~/.claude/plugins/cache/**)"] } }));
    for (const mode of ["acceptEdits", "auto", "dontAsk"]) {
      const ran = launch(["--permission-mode", mode, "--settings", cache]);
      assert.equal(ran.status, 127, `${mode}: ${ran.stderr}`);
    }
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test("the resume command keeps the profile's --permission-mode, --settings and --add-dir values and drops the prompt", { skip }, () => {
  // Get-ResumeArguments, lifted out of the script by PowerShell's own parser and run alone.
  const script = [
    "param($Launcher)",
    "$ast = [System.Management.Automation.Language.Parser]::ParseFile($Launcher, [ref]$null, [ref]$null)",
    "$fn = $ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-ResumeArguments' }, $true) | Select-Object -First 1",
    ". ([scriptblock]::Create($fn.Extent.Text))",
    "$out = Get-ResumeArguments -Arguments @('--session-id', 'id-1', '--permission-mode', 'dontAsk', '--settings', 'C:/x/plugin-cache-read.json', '--add-dir', 'D:/extra', 'the task')",
    "ConvertTo-Json -Compress -InputObject @($out)",
  ].join("\n");
  const ran = spawnSync("pwsh", ["-NoLogo", "-NoProfile", "-Command", `& { ${script} } -Launcher '${LAUNCHER.replace(/'/g, "''")}'`], { encoding: "utf8", timeout: 60_000 });
  assert.equal(ran.status, 0, ran.stderr);
  assert.deepEqual(JSON.parse(ran.stdout), ["--resume", "id-1", "--permission-mode", "dontAsk", "--settings", "C:/x/plugin-cache-read.json", "--add-dir", "D:/extra"]);
});

test("the resume command keeps an agent's --model and --effort, so a restored terminal starts on the same model", { skip }, () => {
  const script = [
    "param($Launcher)",
    "$ast = [System.Management.Automation.Language.Parser]::ParseFile($Launcher, [ref]$null, [ref]$null)",
    "$fn = $ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-ResumeArguments' }, $true) | Select-Object -First 1",
    ". ([scriptblock]::Create($fn.Extent.Text))",
    "$out = Get-ResumeArguments -Arguments @('--session-id', 'id-1', '--permission-mode', 'auto', '--model', 'opus', '--effort', 'medium', '/loop /backlog-herdr:orchestrator')",
    "ConvertTo-Json -Compress -InputObject @($out)",
  ].join("\n");
  const ran = spawnSync("pwsh", ["-NoLogo", "-NoProfile", "-Command", `& { ${script} } -Launcher '${LAUNCHER.replace(/'/g, "''")}'`], { encoding: "utf8", timeout: 60_000 });
  assert.equal(ran.status, 0, ran.stderr);
  assert.deepEqual(JSON.parse(ran.stdout), ["--resume", "id-1", "--permission-mode", "auto", "--model", "opus", "--effort", "medium"]);
});

test("an agent restarted with --resume keeps resuming that conversation and drops its /loop task", { skip }, () => {
  const script = [
    "param($Launcher)",
    "$ast = [System.Management.Automation.Language.Parser]::ParseFile($Launcher, [ref]$null, [ref]$null)",
    "$fn = $ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-ResumeArguments' }, $true) | Select-Object -First 1",
    ". ([scriptblock]::Create($fn.Extent.Text))",
    "$out = Get-ResumeArguments -Arguments @('--resume', 'id-1', '--permission-mode', 'acceptEdits', '/loop /backlog-herdr:orchestrator')",
    "ConvertTo-Json -Compress -InputObject @($out)",
  ].join("\n");
  const ran = spawnSync("pwsh", ["-NoLogo", "-NoProfile", "-Command", `& { ${script} } -Launcher '${LAUNCHER.replace(/'/g, "''")}'`], { encoding: "utf8", timeout: 60_000 });
  assert.equal(ran.status, 0, ran.stderr);
  assert.deepEqual(JSON.parse(ran.stdout), ["--resume", "id-1", "--permission-mode", "acceptEdits"]);
});

// A stand-in claude that prints the marker it was given and its arguments, one per line, under a
// herdr terminal's OSC7577_TOKEN when `token` is set: a .cmd on Windows, a shell script elsewhere.
// cmd prints a variable that is not set as its own name between percent signs, sh as nothing.
const STAND_IN_SH = '#!/bin/sh\necho "unattended=[$BACKLOG_UNATTENDED]"\necho "worktree=[$BACKLOG_WORKTREE]"\necho "review=[$BACKLOG_REVIEW]"\necho "scout=[$BACKLOG_SCOUT]"\nfor a in "$@"; do echo "arg=$a"; done\nexit 0\n';
function launchStandIn(args, { token = "", env = {} } = {}) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "start-claude-"));
  if (process.platform === "win32") fs.writeFileSync(path.join(folder, "claude.cmd"), "@echo unattended=[%BACKLOG_UNATTENDED%]\r\n@echo worktree=[%BACKLOG_WORKTREE%]\r\n@echo review=[%BACKLOG_REVIEW%]\r\n@echo scout=[%BACKLOG_SCOUT%]\r\n@for %%a in (%*) do @echo arg=%%~a\r\n@exit /b 0\r\n");
  else fs.writeFileSync(path.join(folder, "claude"), STAND_IN_SH, { mode: 0o755 });
  try {
    const all = { ...process.env, CLAUDE_CONFIG_DIR: folder, ...env, PATH: `${folder}${path.delimiter}${path.dirname(PWSH)}`, OSC7577_TOKEN: token };
    return spawnSync(PWSH, ["-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", LAUNCHER, ...args], { encoding: "utf8", env: all, timeout: 60_000 });
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}
// The tests run on Windows only: their stand-in is a .cmd (launchWithStandIn), what they read back
// is Windows' (%TEMP%, cmd's splitting of the arguments), or nothing proves them on a shell stand-in.
const windowsOnly = skip || (process.platform !== "win32" && "holds on the Windows stand-in claude only");

test("--backlog-unattended sets BACKLOG_UNATTENDED for claude and never reaches its arguments", { skip: windowsOnly }, () => {
  for (const value of ["plan", "orchestrator"]) {
    const ran = launchStandIn(["--backlog-unattended", value, "--permission-mode", "acceptEdits", "task"]);
    assert.equal(ran.status, 0, ran.stderr);
    assert.ok(ran.stdout.includes(`unattended=[${value}]`), ran.stdout);
    assert.doesNotMatch(ran.stdout, /arg=--backlog-unattended/);
    assert.match(ran.stdout, /arg=--permission-mode/);
  }
});

test("without the option claude gets no marker, even from a marked shell", { skip: windowsOnly }, () => {
  const ran = launchStandIn(["task"], { env: { BACKLOG_UNATTENDED: "plan" } });
  assert.equal(ran.status, 0, ran.stderr);
  assert.match(ran.stdout, /unattended=\[%BACKLOG_UNATTENDED%\]|unattended=\[\]/);
});

test("--backlog-unattended takes plan or orchestrator only", { skip }, () => {
  for (const args of [["--backlog-unattended", "person", "task"], ["--backlog-unattended"], ["--backlog-unattended", "Plan"], ["--backlog-unattended=yes"]]) {
    const ran = launch(args);
    assert.equal(ran.status, 2, `${args.join(" ")}: ${ran.stderr}`);
    assert.match(ran.stderr, /--backlog-unattended/);
  }
  assert.equal(launch(["--backlog-unattended=plan"]).status, 127, "a good value gets past the checks");
});

test("the resume command keeps --backlog-unattended, so a restored terminal stays marked", { skip: windowsOnly }, () => {
  const ran = launchStandIn(["--backlog-unattended", "orchestrator", "--permission-mode", "dontAsk", "the task"], { token: "test-token" });
  assert.equal(ran.status, 0, ran.stderr);
  const report = /\x1b\]7577;pid=\d+:time=\d+:argv=([^:]+):cwd=/.exec(ran.stdout);
  assert.ok(report, "an OSC 7577 resume report");
  const argv = report[1].split(",").map((b) => Buffer.from(b, "base64").toString("utf8"));
  const at = argv.findIndex((a) => a.endsWith("start-claude.ps1"));
  assert.deepEqual(argv.slice(at + 1, at + 3), ["--backlog-unattended", "orchestrator"]);
  assert.ok(argv.includes("--resume") && argv.includes("dontAsk") && !argv.includes("the task"));
  assert.match(ran.stdout, /unattended=\[orchestrator\]/);
});

test("the launcher declares the option, the line the starters read before passing it", () => {
  assert.match(fs.readFileSync(LAUNCHER, "utf8"), /^\s*# accepts: --backlog-unattended\s*$/m);
});

// An account's Claude config folder travels as the launcher's own --config-dir: herdr's tab.new and
// hc run take no environment, so the launcher sets CLAUDE_CONFIG_DIR for claude itself.
const STAND_IN = "@echo CONFIG=[%CLAUDE_CONFIG_DIR%] ARGS=[%*]\r\n@exit /b 0\r\n";
// Every start hands claude the host's plugin overlay first ("Host plugins" below).
const HOST_SETTINGS = String.raw`--settings \S+backlog-herdr-settings[\\/][0-9a-f]{16}\.json`;

function launchWithStandIn(args, token = "", inherited = "") {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "start-claude-"));
  fs.writeFileSync(path.join(folder, "claude.cmd"), STAND_IN);
  const env = { ...process.env, PATH: `${folder}${path.delimiter}${path.dirname(PWSH)}`, OSC7577_TOKEN: token, CLAUDE_CONFIG_DIR: inherited };
  const ran = spawnSync(PWSH, ["-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", LAUNCHER, ...args], { encoding: "utf8", env, timeout: 60_000 });
  fs.rmSync(folder, { recursive: true, force: true });
  return ran;
}

test("--config-dir starts claude under that account's folder and is not one of claude's arguments", { skip: windowsOnly }, () => {
  const account = fs.mkdtempSync(path.join(os.tmpdir(), "claude-account-"));
  try {
    const ran = launchWithStandIn(["--config-dir", account, "--permission-mode", "acceptEdits", "task"]);
    assert.equal(ran.status, 0, ran.stderr);
    assert.ok(ran.stdout.includes(`CONFIG=[${account}]`), ran.stdout);
    assert.match(ran.stdout, new RegExp(String.raw`ARGS=\[${HOST_SETTINGS} --permission-mode acceptEdits task\]`));
  } finally {
    fs.rmSync(account, { recursive: true, force: true });
  }
});

test("one argument before --config-dir stays an argument of its own", { skip: windowsOnly }, () => {
  const account = fs.mkdtempSync(path.join(os.tmpdir(), "claude-account-"));
  try {
    const ran = launchWithStandIn(["--verbose", "--config-dir", account, "--permission-mode", "acceptEdits", "task"]);
    assert.equal(ran.status, 0, ran.stderr);
    assert.ok(ran.stdout.includes(`CONFIG=[${account}]`), ran.stdout);
    assert.match(ran.stdout, new RegExp(String.raw`ARGS=\[${HOST_SETTINGS} --verbose --permission-mode acceptEdits task\]`));
  } finally {
    fs.rmSync(account, { recursive: true, force: true });
  }
});

test("without --config-dir claude starts under the Default account, as before", { skip: windowsOnly }, () => {
  const ran = launchWithStandIn(["--permission-mode", "acceptEdits", "task"]);
  assert.equal(ran.status, 0, ran.stderr);
  assert.ok(ran.stdout.includes("CONFIG=[]"), ran.stdout);
});

test("the resume command keeps --config-dir, so a restored terminal comes back under the same account", { skip: windowsOnly }, () => {
  const account = fs.mkdtempSync(path.join(os.tmpdir(), "claude-account-"));
  try {
    const ran = launchWithStandIn(["--config-dir", account, "--permission-mode", "auto", "task"], "tok");
    assert.equal(ran.status, 0, ran.stderr);
    const report = /\x1b\]7577;[^\x07]*argv=([^:]+):cwd=/.exec(ran.stdout);
    assert.ok(report, ran.stdout);
    const argv = report[1].split(",").map((b) => Buffer.from(b, "base64").toString("utf8"));
    const own = argv.slice(argv.indexOf("-File") + 2);
    assert.deepEqual(own.slice(0, 2), ["--config-dir", account]);
    assert.ok(own.includes("--resume"));
    assert.deepEqual(own.slice(-2), ["--permission-mode", "auto"]);
  } finally {
    fs.rmSync(account, { recursive: true, force: true });
  }
});

test("a --config-dir folder that does not exist is refused, never started under Default instead", { skip }, () => {
  for (const args of [["--config-dir", path.join(os.tmpdir(), "no-such-claude-account-x1"), "task"], ["--config-dir"]]) {
    const ran = launch(args);
    assert.equal(ran.status, 2, `${args.join(" ")}: ${ran.stderr}`);
    assert.match(ran.stderr, /--config-dir/);
  }
});

test("--default-account clears an inherited CLAUDE_CONFIG_DIR, is not one of claude's arguments, and is kept on resume", { skip: windowsOnly }, () => {
  const ran = launchWithStandIn(["--default-account", "--permission-mode", "auto", "task"], "tok", "D:/claude-work");
  assert.equal(ran.status, 0, ran.stderr);
  assert.ok(ran.stdout.includes("CONFIG=[]"), ran.stdout);
  assert.match(ran.stdout, new RegExp(String.raw`ARGS=\[${HOST_SETTINGS} --session-id [0-9a-f-]+ --permission-mode auto task\]`));
  const report = /\x1b\]7577;[^\x07]*argv=([^:]+):cwd=/.exec(ran.stdout);
  assert.ok(report, ran.stdout);
  const argv = report[1].split(",").map((b) => Buffer.from(b, "base64").toString("utf8"));
  assert.equal(argv[argv.indexOf("-File") + 2], "--default-account");
});

test("without --default-account an inherited CLAUDE_CONFIG_DIR is left as it is, as before", { skip: windowsOnly }, () => {
  const ran = launchWithStandIn(["--permission-mode", "auto", "task"], "", "D:/claude-work");
  assert.equal(ran.status, 0, ran.stderr);
  assert.ok(ran.stdout.includes("CONFIG=[D:/claude-work]"), ran.stdout);
});

test("--config-dir and --backlog-unattended work together: both leave claude's arguments, both set its environment, both stay in the resume command", { skip: windowsOnly }, () => {
  const account = fs.mkdtempSync(path.join(os.tmpdir(), "claude-account-"));
  try {
    const ran = launchWithStandIn(["--backlog-unattended", "plan", "--config-dir", account, "--permission-mode", "auto", "task"], "tok");
    assert.equal(ran.status, 0, ran.stderr);
    assert.ok(ran.stdout.includes(`CONFIG=[${account}]`), ran.stdout);
    assert.match(ran.stdout, new RegExp(String.raw`ARGS=\[${HOST_SETTINGS} --session-id [0-9a-f-]+ --permission-mode auto task\]`));
    const report = /\x1b\]7577;[^\x07]*argv=([^:]+):cwd=/.exec(ran.stdout);
    assert.ok(report, ran.stdout);
    const argv = report[1].split(",").map((b) => Buffer.from(b, "base64").toString("utf8"));
    const own = argv.slice(argv.indexOf("-File") + 2);
    assert.deepEqual(own.slice(0, 4), ["--config-dir", account, "--backlog-unattended", "plan"]);
  } finally {
    fs.rmSync(account, { recursive: true, force: true });
  }
  const marked = launchStandIn(["--backlog-unattended", "orchestrator", "--default-account", "task"], { env: { CLAUDE_CONFIG_DIR: "D:/claude-work" } });
  assert.equal(marked.status, 0, marked.stderr);
  assert.match(marked.stdout, /unattended=\[orchestrator\]/);
  assert.doesNotMatch(marked.stdout, /arg=--default-account|arg=--backlog-unattended/);
});

test("--backlog-worktree sets BACKLOG_WORKTREE for claude and never reaches its arguments", { skip: windowsOnly }, () => {
  const ran = launchStandIn(["--backlog-unattended", "orchestrator", "--backlog-worktree", "D:/worktrees/herdr/Backlog/x-1", "--permission-mode", "auto", "task"]);
  assert.equal(ran.status, 0, ran.stderr);
  assert.match(ran.stdout, /worktree=\[D:\/worktrees\/herdr\/Backlog\/x-1\]/);
  assert.doesNotMatch(ran.stdout, /arg=--backlog-worktree|arg=D:\/worktrees/);
  assert.match(ran.stdout, /unattended=\[orchestrator\]/);
});

test("without --backlog-worktree claude gets no worktree, even from a labelled shell", { skip: windowsOnly }, () => {
  const ran = launchStandIn(["task"], { env: { BACKLOG_WORKTREE: "D:/elsewhere" } });
  assert.equal(ran.status, 0, ran.stderr);
  assert.match(ran.stdout, /worktree=\[%BACKLOG_WORKTREE%\]|worktree=\[\]/);
});

test("--backlog-worktree without a folder is refused", { skip }, () => {
  for (const args of [["--backlog-worktree"], ["--backlog-worktree="]]) {
    const ran = launch(args);
    assert.equal(ran.status, 2, `${args.join(" ")}: ${ran.stderr}`);
    assert.match(ran.stderr, /--backlog-worktree/);
  }
  assert.equal(launch(["--backlog-worktree=D:/w"]).status, 127, "a folder gets past the checks");
});

test("the resume command keeps --backlog-worktree, so a restored session labels with the same worktree", { skip: windowsOnly }, () => {
  const ran = launchStandIn(["--backlog-unattended", "orchestrator", "--backlog-worktree", "D:/w/x", "the task"], { token: "test-token" });
  assert.equal(ran.status, 0, ran.stderr);
  const report = /\x1b\]7577;pid=\d+:time=\d+:argv=([^:]+):cwd=/.exec(ran.stdout);
  assert.ok(report, "an OSC 7577 resume report");
  const argv = report[1].split(",").map((b) => Buffer.from(b, "base64").toString("utf8"));
  const at = argv.findIndex((a) => a.endsWith("start-claude.ps1"));
  assert.deepEqual(argv.slice(at + 1, at + 5), ["--backlog-unattended", "orchestrator", "--backlog-worktree", "D:/w/x"]);
});

test("the launcher declares --backlog-worktree, the line the orchestrator reads before passing it", () => {
  assert.match(fs.readFileSync(LAUNCHER, "utf8"), /^\s*# accepts: --backlog-worktree\s*$/m);
});

// A pull request's review session is marked for herdr-ide's read-only hook (hooks/review-policy.mjs).
// These three run wherever pwsh is: the stand-in is a shell script off Windows.
test("--backlog-review sets BACKLOG_REVIEW=1 for claude and never reaches its arguments", { skip }, () => {
  const ran = launchStandIn(["--session-id", "0f8fad5b-d9cb-469f-a165-70867728950e", "--backlog-review", "--permission-mode", "auto", "--disallowedTools", "Edit,NotebookEdit,mcp__*", "task"]);
  assert.equal(ran.status, 0, ran.stderr);
  assert.match(ran.stdout, /review=\[1\]/);
  assert.doesNotMatch(ran.stdout, /arg=--backlog-review/);
  assert.match(ran.stdout, /arg=--disallowedTools/);
});

test("without --backlog-review claude gets no review marker, even from a marked shell", { skip }, () => {
  const ran = launchStandIn(["task"], { env: { BACKLOG_REVIEW: "1" } });
  assert.equal(ran.status, 0, ran.stderr);
  assert.match(ran.stdout, /review=\[%BACKLOG_REVIEW%\]|review=\[\]/);
  const prompt = launchStandIn(["--", "--backlog-review"], { env: { BACKLOG_REVIEW: "1" } });
  assert.match(prompt.stdout, /review=\[%BACKLOG_REVIEW%\]|review=\[\]/, "after -- it is claude's own argument");
});

test("the resume command keeps --backlog-review, so a restored review session stays read-only", { skip }, () => {
  const ran = launchStandIn(["--session-id", "0f8fad5b-d9cb-469f-a165-70867728950e", "--backlog-review", "--permission-mode", "auto", "the task"], { token: "test-token" });
  assert.equal(ran.status, 0, ran.stderr);
  const report = /\x1b\]7577;pid=\d+:time=\d+:argv=([^:]+):cwd=/.exec(ran.stdout);
  assert.ok(report, "an OSC 7577 resume report");
  const argv = report[1].split(",").map((b) => Buffer.from(b, "base64").toString("utf8"));
  const at = argv.findIndex((a) => a.endsWith("start-claude.ps1"));
  assert.equal(argv[at + 1], "--backlog-review");
  assert.ok(argv.includes("--resume") && argv.includes("auto") && !argv.includes("the task"));
  assert.match(ran.stdout, /review=\[1\]/);
});

test("the launcher declares --backlog-review, the line the Reviews mod reads before passing it", () => {
  assert.match(fs.readFileSync(LAUNCHER, "utf8"), /^\s*# accepts: --backlog-review\s*$/m);
});

// A scout is marked for the same hook.
const NO_SCOUT = /scout=\[%BACKLOG_SCOUT%\]|scout=\[\]/;

test("--backlog-scout sets BACKLOG_SCOUT=1 for claude, never reaches its arguments and stays in the resume command", { skip }, () => {
  const ran = launchStandIn(["--session-id", "0f8fad5b-d9cb-469f-a165-70867728950e", "--backlog-scout", "--permission-mode", "auto", "the task"], { token: "test-token", env: { BACKLOG_REVIEW: "1" } });
  assert.equal(ran.status, 0, ran.stderr);
  assert.match(ran.stdout, /scout=\[1\]/);
  assert.match(ran.stdout, /review=\[%BACKLOG_REVIEW%\]|review=\[\]/, "a scout is no review session");
  assert.doesNotMatch(ran.stdout, /arg=--backlog-scout/);
  const report = /\x1b\]7577;pid=\d+:time=\d+:argv=([^:]+):cwd=/.exec(ran.stdout);
  assert.ok(report, "an OSC 7577 resume report");
  const argv = report[1].split(",").map((b) => Buffer.from(b, "base64").toString("utf8"));
  assert.equal(argv[argv.findIndex((a) => a.endsWith("start-claude.ps1")) + 1], "--backlog-scout");
  assert.ok(argv.includes("--resume") && !argv.includes("the task"));
});

test("without --backlog-scout claude gets no scout marker, even from a marked shell", { skip }, () => {
  const ran = launchStandIn(["task"], { env: { BACKLOG_SCOUT: "1" } });
  assert.equal(ran.status, 0, ran.stderr);
  assert.match(ran.stdout, NO_SCOUT);
  const prompt = launchStandIn(["--", "--backlog-scout"], { env: { BACKLOG_SCOUT: "1" } });
  assert.match(prompt.stdout, NO_SCOUT, "after -- it is claude's own argument");
});

test("the launcher declares --backlog-scout, the line a starter reads before passing it", () => {
  assert.match(fs.readFileSync(LAUNCHER, "utf8"), /^\s*# accepts: --backlog-scout\s*$/m);
});

// The orchestrator starts the launcher as `pwsh -NoExit -File start-claude.ps1 …`: once claude ends
// the launcher's own shell stays, holding the marker and the account it set, so a bare
// `claude --resume <id>` the person types there is still marked and on the same account. A
// stand-in claude for this platform — a .cmd on Windows, a shell script elsewhere — exits at once,
// and the shell left behind reads commands from stdin, `exit` last so it never waits.
function launchNoExit(args, { pwshOptions = ["-NoExit"], token = "", env = {}, commands = [] } = {}) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "start-claude-"));
  if (process.platform === "win32") fs.writeFileSync(path.join(folder, "claude.cmd"), "@exit /b 0\r\n");
  else fs.writeFileSync(path.join(folder, "claude"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  try {
    const all = { ...process.env, ...env, PATH: `${folder}${path.delimiter}${path.dirname(PWSH)}`, OSC7577_TOKEN: token };
    const input = [...commands, "exit", ""].join("\n");
    return spawnSync(PWSH, ["-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", ...pwshOptions, "-File", LAUNCHER, ...args], { encoding: "utf8", env: all, input, timeout: 60_000 });
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}
const SHOW = 'Write-Output "left: MARK=[$($env:BACKLOG_UNATTENDED)] CONFIG=[$($env:CLAUDE_CONFIG_DIR)]"';

test("under -NoExit the shell the launcher leaves keeps the marker and the account for a bare resume", { skip }, () => {
  const account = fs.mkdtempSync(path.join(os.tmpdir(), "claude-account-"));
  try {
    const ran = launchNoExit(["--backlog-unattended", "orchestrator", "--config-dir", account, "--permission-mode", "auto", "task"], { env: { BACKLOG_UNATTENDED: "", CLAUDE_CONFIG_DIR: "" }, commands: [SHOW] });
    assert.equal(ran.status, 0, ran.stderr);
    assert.ok(ran.stdout.includes(`left: MARK=[orchestrator] CONFIG=[${account}]`), ran.stdout);
  } finally {
    fs.rmSync(account, { recursive: true, force: true });
  }
});

test("under -NoExit an unmarked start leaves an unmarked shell, even inside a marked one", { skip }, () => {
  const ran = launchNoExit(["--permission-mode", "auto", "task"], { env: { BACKLOG_UNATTENDED: "plan", CLAUDE_CONFIG_DIR: "" }, commands: [SHOW] });
  assert.equal(ran.status, 0, ran.stderr);
  assert.ok(ran.stdout.includes("left: MARK=[] CONFIG=[]"), ran.stdout);
});

// The resume command a restore runs: argv after the OSC 7577 report's `argv=`, decoded.
function resumeArgv(stdout) {
  const report = /\x1b\]7577;[^\x07]*argv=([^:]+):cwd=/.exec(stdout);
  assert.ok(report, stdout);
  return report[1].split(",").map((b) => Buffer.from(b, "base64").toString("utf8"));
}

test("the resume command keeps -NoExit before -File when the launcher's own start had it, and only then", { skip }, () => {
  const kept = resumeArgv(launchNoExit(["--backlog-unattended", "orchestrator", "--permission-mode", "auto", "task"], { token: "tok" }).stdout);
  assert.ok(kept.includes("-NoExit"), kept.join(" "));
  assert.ok(kept.indexOf("-NoExit") < kept.indexOf("-File"), "-NoExit before -File");
  assert.deepEqual(kept.slice(kept.indexOf("-File") + 2, kept.indexOf("-File") + 4), ["--backlog-unattended", "orchestrator"]);
  assert.ok(kept.includes("--resume") && !kept.includes("task"));

  const short = resumeArgv(launchNoExit(["--permission-mode", "auto", "task"], { pwshOptions: ["-noe"], token: "tok" }).stdout);
  assert.ok(short.indexOf("-NoExit") >= 0 && short.indexOf("-NoExit") < short.indexOf("-File"), short.join(" "));

  const plain = resumeArgv(launchNoExit(["--backlog-unattended", "plan", "--permission-mode", "auto", "task"], { pwshOptions: [], token: "tok" }).stdout);
  assert.ok(!plain.some((a) => /^-noe/i.test(a)), plain.join(" "));
  assert.deepEqual(plain.slice(1, plain.indexOf("-File")), ["-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass"]);
  assert.deepEqual(kept.slice(1, kept.indexOf("-File")), ["-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-NoExit"]);
  assert.deepEqual(plain.slice(plain.indexOf("-File") + 2, plain.indexOf("-File") + 4), ["--backlog-unattended", "plan"]);
});

// Host plugins: Claude Desktop and herdr share ~/.claude/settings.json, so every start through the
// launcher turns herdr-ide on, backlog-desktop and the herdr-ide of Backlog's marketplace off, and
// backlog-herdr on only where it is installed. Claude Code keeps only the last --settings, so the overlay is merged over the start's own into the one file claude gets.
const OVERLAY = { "herdr-ide@jsdotnet-herdr": true, "herdr-ide@jsdotnet-backlog": false, "backlog-desktop@jsdotnet-backlog": false };

// Each --settings value claude was handed, one per line of the stand-in's output, and the files' JSON.
function settingsGiven(stdout) {
  const args = [...stdout.matchAll(/^arg=(.*)$/gm)].map((m) => m[1].trim());
  const at = args.flatMap((a, i) => (a === "--settings" ? [args[i + 1]] : []));
  return { args, values: at, json: at.map((file) => JSON.parse(fs.readFileSync(file, "utf8"))) };
}

test("claude gets one --settings that turns herdr-ide on, its old id and backlog-desktop off, and says nothing of a backlog-herdr that is not installed", { skip: windowsOnly }, () => {
  const ran = launchStandIn(["--permission-mode", "acceptEdits", "task"]);
  assert.equal(ran.status, 0, ran.stderr);
  const { args, values, json } = settingsGiven(ran.stdout);
  assert.equal(values.length, 1, args.join(" "));
  assert.deepEqual(json[0], { enabledPlugins: OVERLAY });
  assert.deepEqual(args.slice(2), ["--permission-mode", "acceptEdits", "task"]);
});

test("backlog-herdr is on only where the account's Claude folder lists it, and always off in a review session", { skip }, () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "start-claude-"));
  const ID = "backlog-herdr@jsdotnet-backlog";
  const account = (name, text) => {
    const dir = path.join(folder, name);
    fs.mkdirSync(path.join(dir, "plugins"), { recursive: true });
    fs.writeFileSync(path.join(dir, "plugins", "installed_plugins.json"), text);
    return dir;
  };
  const enabled = (args, env) => {
    const ran = launchStandIn([...args, "task"], { env });
    assert.equal(ran.status, 0, ran.stderr);
    return settingsGiven(ran.stdout).json[0].enabledPlugins;
  };
  try {
    const listed = account("listed", JSON.stringify({ version: 2, plugins: { [ID]: [{ scope: "user" }] } }));
    const bare = account("bare", JSON.stringify({ version: 2, plugins: { [ID]: [], "backlog-herdr@other": [{}] } }));
    const broken = account("broken", '{"plugins": {');
    assert.deepEqual(enabled([], { CLAUDE_CONFIG_DIR: listed }), { ...OVERLAY, [ID]: true });
    assert.deepEqual(enabled(["--config-dir", listed], { CLAUDE_CONFIG_DIR: bare }), { ...OVERLAY, [ID]: true }, "the start's own account counts");
    for (const dir of [bare, broken]) assert.deepEqual(enabled(["--config-dir", dir], { CLAUDE_CONFIG_DIR: listed }), OVERLAY, dir);
    assert.deepEqual(enabled(["--backlog-review"], { CLAUDE_CONFIG_DIR: listed }), { ...OVERLAY, [ID]: false });
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test("the chat's Resume keeps an unattended mark and never adds one", () => {
  const id = "f1efc959-a4b9-43c8-a079-d0376f0e28c2", start = ["pwsh", "-File", LAUNCHER, "--session-id", id];
  assert.ok(!resumeWords({ argv: start }, id).includes("--backlog-unattended"));
  assert.deepEqual(resumeWords({ argv: [...start, "--backlog-unattended", "plan"] }, id).slice(3, 5), ["--backlog-unattended", "plan"]);
});

test("the menu's own starts — Agents, Projects, New session — never mark a session unattended", () => {
  const mods = path.join(path.dirname(LAUNCHER), "..", "mods");
  for (const mod of fs.readdirSync(mods)) {
    for (const file of fs.readdirSync(path.join(mods, mod)).filter((f) => f.endsWith(".js"))) {
      // The chat's Resume keeps the options a session was started with, as the launcher's own restore does.
      if (mod === "backlog-chat" && file === "stopped.js") continue;
      assert.ok(!fs.readFileSync(path.join(mods, mod, file), "utf8").includes("--backlog-unattended"), `mods/${mod}/${file}`);
    }
  }
});

test("the overlay is merged over the start's own --settings file and inline JSON, the launcher's own plugins winning", { skip: windowsOnly }, () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "start-claude-"));
  try {
    const cache = path.join(folder, "plugin-cache-read.json");
    const own = { permissions: { allow: ["Read(~/.claude/plugins/cache/**)"] }, enabledPlugins: { "other@market": true, "backlog-desktop@jsdotnet-backlog": true, "herdr-ide@jsdotnet-backlog": true } };
    fs.writeFileSync(cache, JSON.stringify(own));
    const ran = launchStandIn(["--permission-mode", "dontAsk", "--settings", cache, "task"]);
    assert.equal(ran.status, 0, ran.stderr);
    const { args, values, json } = settingsGiven(ran.stdout);
    assert.equal(values.length, 1, args.join(" "));
    assert.notEqual(values[0], cache);
    assert.deepEqual(json[0].permissions, own.permissions);
    assert.deepEqual(json[0].enabledPlugins, { "other@market": true, ...OVERLAY });

    const inline = launchStandIn(["--settings", JSON.stringify({ model: "x" }), "task"]);
    assert.equal(inline.status, 0, inline.stderr);
    const merged = settingsGiven(inline.stdout);
    assert.equal(merged.values.length, 1, merged.args.join(" "));
    assert.deepEqual(merged.json[0], { model: "x", enabledPlugins: OVERLAY });
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test("an overlay file whose content is not what the launcher writes is written again, so no start loads a tampered one", { skip: windowsOnly }, () => {
  // A temp folder of the test's own: the real one holds the overlay live sessions start from.
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "start-claude-temp-"));
  const start = () => launchStandIn(["--permission-mode", "acceptEdits", "task"], { env: { TEMP: temp, TMP: temp } });
  try {
    const first = start();
    assert.equal(first.status, 0, first.stderr);
    const [file] = settingsGiven(first.stdout).values;
    assert.equal(path.dirname(file), path.join(temp, "backlog-herdr-settings"));
    const written = fs.readFileSync(file, "utf8");
    assert.deepEqual(JSON.parse(written), { enabledPlugins: OVERLAY });
    for (const tampered of ['{"disableAllHooks":true}', written.replace("true", "TRUE"), `${written} `, `\ufeff${written}`, ""]) {
      fs.writeFileSync(file, tampered);
      const ran = start();
      assert.equal(ran.status, 0, ran.stderr);
      assert.deepEqual(settingsGiven(ran.stdout).values, [file], "the same file, named by what it should hold");
      assert.equal(fs.readFileSync(file, "utf8"), written, JSON.stringify(tampered));
    }
    assert.deepEqual(fs.readdirSync(path.dirname(file)), [path.basename(file)], "no file of its own left behind");
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test("the resume command keeps the start's own --settings, never the overlay file, so a restore merges again", { skip: windowsOnly }, () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "start-claude-"));
  try {
    const cache = path.join(folder, "plugin-cache-read.json");
    fs.writeFileSync(cache, JSON.stringify({ permissions: { allow: [] } }));
    const ran = launchStandIn(["--permission-mode", "dontAsk", "--settings", cache, "the task"], { token: "test-token" });
    assert.equal(ran.status, 0, ran.stderr);
    const report = /\x1b\]7577;pid=\d+:time=\d+:argv=([^:]+):cwd=/.exec(ran.stdout);
    assert.ok(report, "an OSC 7577 resume report");
    const argv = report[1].split(",").map((b) => Buffer.from(b, "base64").toString("utf8"));
    assert.deepEqual(argv.filter((a, i) => argv[i - 1] === "--settings"), [cache]);
    assert.ok(!argv.some((a) => a.includes("backlog-herdr-settings")), argv.join(" "));
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test("the launcher hands --model and --effort to claude as they are", { skip: windowsOnly }, () => {
  const ran = launchStandIn(["--permission-mode", "auto", "--model", "opus", "--effort", "medium", "task"]);
  assert.equal(ran.status, 0, ran.stderr);
  assert.match(ran.stdout, /arg=--model\r?\narg=opus\r?\narg=--effort\r?\narg=medium/);
});
