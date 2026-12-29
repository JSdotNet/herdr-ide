// The three rules that hold a session back (.devbook/architecture/adr/0006-tests.md), each switched off in
// a copy of the plugin: the tests that guard it must then fail. A test that passes either way proves
// nothing, and this keeps that proof when the tests or the rules change.
//   node --test plugins/herdr-ide/tests/safety-rules.test.mjs
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const noPwsh = spawnSync("pwsh", ["-NoLogo", "-NoProfile", "-Command", "exit 0"]).status !== 0 && "pwsh is not installed";

// `off` replaces the one place in `file` that applies the rule; `guard` names tests in `tests` that hold it.
const RULES = [
  {
    rule: "a session not marked unattended asks before it opens a pull request",
    file: "hooks/pr-policy.mjs", tests: "tests/pr-policy.test.mjs",
    guard: "an unmarked session's gh pr create asks the person",
    on: "if (!opensPullRequest(command)) return null;", off: "return null;",
  },
  {
    rule: "only a prompt that gives a session a plan lets it open a pull request unasked",
    file: "hooks/pr-policy.mjs", tests: "tests/pr-policy.test.mjs",
    guard: "text that gives the session no plan still asks",
    on: "return PLAN_COMMAND.test(prompt) || STEP_BRIEF.test(prompt);", off: 'return prompt.includes("/devbook-plan:execute-plan");',
  },
  {
    rule: "a review session stays read-only",
    file: "hooks/review-policy.mjs", tests: "tests/review-policy.test.mjs",
    guard: "a review session is refused",
    on: 'export const marked = (env) => env?.[MARKER] === "1";', off: "export const marked = () => false;",
  },
  {
    rule: "the launcher refuses bypassPermissions as a permission mode",
    file: "scripts/start-claude.ps1", tests: "tests/start-claude.test.mjs", skip: noPwsh,
    guard: "the launcher refuses bypassPermissions in every spelling",
    on: "if ([string]$mode -eq 'bypassPermissions') {\n    Stop-Refused", off: "if ($false) {\n    Stop-Refused",
  },
  {
    rule: "the launcher refuses the flags that skip permissions",
    file: "scripts/start-claude.ps1", tests: "tests/start-claude.test.mjs", skip: noPwsh,
    guard: "the launcher refuses bypassPermissions in every spelling",
    on: "if ($argument -in @('--dangerously-skip-permissions', '--allow-dangerously-skip-permissions')) {", off: "if ($false) {",
  },
  {
    rule: "the launcher refuses settings that ask for bypassPermissions",
    file: "scripts/start-claude.ps1", tests: "tests/start-claude.test.mjs", skip: noPwsh,
    guard: "the launcher refuses settings whose defaultMode is bypassPermissions",
    on: "if ([string]$mode -eq 'bypassPermissions') { return 'bypass' }", off: "",
  },
];

// A copy of the plugin to change, removed when the test ends.
function copyOf(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "safety-rules-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  for (const part of ["hooks", "scripts", "tests", "mods", "skills", ".claude-plugin", "mods.lock.json"]) {
    fs.cpSync(path.join(PLUGIN, part), path.join(folder, part), { recursive: true });
  }
  return folder;
}

// Runs the guarding tests in a copy with `source` as the rule's file; answers what node --test counted.
async function guarded(t, { file, tests, guard }, source) {
  const folder = copyOf(t);
  fs.writeFileSync(path.join(folder, file), source);
  // Without NODE_TEST_CONTEXT the inner run reports as a run of its own.
  const { NODE_TEST_CONTEXT: _, ...env } = process.env;
  const args = ["--test", "--test-reporter=tap", `--test-name-pattern=${guard}`, path.join(folder, tests)];
  const output = await new Promise((resolve) => execFile(process.execPath, args, { env, timeout: 120_000 }, (_error, stdout, stderr) => resolve(stdout + stderr)));
  const count = (what) => Number(new RegExp(`^# ${what} (\\d+)$`, "m").exec(output)?.[1] ?? NaN);
  return { pass: count("pass"), fail: count("fail"), output };
}

// Each rule and its two runs at once, three rules at a time: starting PowerShell is most of the wait.
describe("switched off, a test fails", { concurrency: 3 }, () => {
  for (const r of RULES) {
    test(r.rule, { skip: r.skip ?? false }, async (t) => {
      const source = fs.readFileSync(path.join(PLUGIN, r.file), "utf8").replace(/\r\n/g, "\n");
      assert.equal(source.split(r.on).length, 2, `${r.file} no longer holds the one line this test switches off: ${r.on}`);
      const [on, off] = await Promise.all([guarded(t, r, source), guarded(t, r, source.replace(r.on, () => r.off))]);
      assert.ok(on.pass > 0 && on.fail === 0, `with the rule on its tests pass:\n${on.output}`);
      assert.ok(off.fail > 0, `with the rule off no test fails:\n${off.output}`);
    });
  }
});
