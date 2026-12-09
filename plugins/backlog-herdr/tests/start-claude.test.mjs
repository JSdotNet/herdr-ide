// The start-claude.ps1 launcher every herdr start goes through, run in PowerShell 7 (skipped where
// pwsh is not installed): it refuses bypassPermissions however it is asked for, and the resume
// command it announces keeps the launch profile's flags.
//   node --test plugins/backlog-herdr/tests/start-claude.test.mjs

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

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

test("after claude ends the launcher turns mouse and focus reporting off and keeps claude's exit code", { skip: skip || (process.platform !== "win32" && "the stand-in claude is a .cmd") }, () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "start-claude-"));
  try {
    fs.writeFileSync(path.join(folder, "claude.cmd"), "@exit /b 3\r\n");
    const env = { ...process.env, PATH: `${folder}${path.delimiter}${path.dirname(PWSH)}`, OSC7577_TOKEN: "" };
    const ran = spawnSync(PWSH, ["-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", LAUNCHER, "task"], { encoding: "utf8", env, timeout: 60_000 });
    assert.equal(ran.status, 3, ran.stderr);
    for (const mode of [1000, 1002, 1003, 1005, 1006, 1015, 1004]) assert.ok(ran.stdout.includes(`\x1b[?${mode}l`), `?${mode}l missing`);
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
// herdr terminal's OSC7577_TOKEN when `token` is set.
function launchStandIn(args, { token = "", env = {} } = {}) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "start-claude-"));
  fs.writeFileSync(path.join(folder, "claude.cmd"), "@echo unattended=[%BACKLOG_UNATTENDED%]\r\n@for %%a in (%*) do @echo arg=%%~a\r\n@exit /b 0\r\n");
  try {
    const all = { ...process.env, ...env, PATH: `${folder}${path.delimiter}${path.dirname(PWSH)}`, OSC7577_TOKEN: token };
    return spawnSync(PWSH, ["-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", LAUNCHER, ...args], { encoding: "utf8", env: all, timeout: 60_000 });
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}
const windowsOnly = skip || (process.platform !== "win32" && "the stand-in claude is a .cmd");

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
