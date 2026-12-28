// What the plugin's hooks record of themselves, and of a session's failed call of an IDE script.
//   node --test plugins/herdr-ide/tests/tool-failure.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { failureOf as read } from "../hooks/tool-failure.mjs";
import { OTHER_COMPONENTS, publicFields } from "../scripts/error-draft.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = "C:/Users/jane doe/.claude/plugins/cache/jsdotnet-herdr/herdr-ide/1.2.3";
const WALK = `${CACHE}/skills/pr-walkthrough/assets/walkthrough.mjs`;
const NOTES = "C:/Users/jane doe/.config/herdr-app/mods/backlog-changes/change-notes.mjs";
const failureOf = (input) => read(input, ["backlog-changes"]);
const url = (file) => `file:///${file.replace(/ /g, "%20")}`;
// As node prints an uncaught error, and as Claude Code hands it to the hook.
const crash = (file, line = "TypeError: Cannot read properties of null (reading 'acme')") =>
  `Exit code 1\nprivate output\n${url(file)}:12\r\n    code\r\n    ^\r\n\r\n${line}\r\n    at stepLines (${url(file)}:12:3)\r\n    at async node:internal/modules/esm/loader:647:26\r\n\r\nNode.js v24.0.0`;
const call = (command, error, more = {}) => ({ session_id: "s1", tool_name: "Bash", tool_input: { command }, error, is_interrupt: false, ...more });

test("a bug in an installed script is recorded, without the command or the other output", () => {
  const got = failureOf(call(`node "${WALK}" read acme/secret#1`, crash(WALK)));
  assert.equal(got.component, "skills/pr-walkthrough");
  assert.equal(got.kind, "TypeError");
  assert.equal(got.pluginVersion, "1.2.3");
  assert.match(got.stack, /at stepLines/);
  assert.doesNotMatch(JSON.stringify(got), /secret|private output/);
  const fields = publicFields(got, ["backlog-changes"]);
  assert.deepEqual(fields.frames[0], { at: "stepLines", file: "skills/pr-walkthrough/assets/walkthrough.mjs", line: 12 });
  assert.equal(fields.operation, "run by a session");
  assert.doesNotMatch(JSON.stringify(fields), /acme|jane/);
});

test("the script is known however the shell writes its path", () => {
  for (const command of [
    `node "${WALK.replace(/\//g, "\\")}" read 1`, `node "${WALK.replace("C:", "/c")}" read 1`, `cd /tmp && node '${WALK}' read 1`,
    `W="${WALK}"; node "$W" read 1`, `node "${CACHE}/skills/pr-review/../pr-walkthrough/assets/walkthrough.mjs" read 1`,
  ]) {
    assert.equal(failureOf(call(command, crash(WALK)))?.component, "skills/pr-walkthrough", command);
    assert.equal(failureOf(call(command, crash(WALK), { tool_name: "PowerShell" }))?.component, "skills/pr-walkthrough", command);
  }
  assert.equal(failureOf(call('cd "$ASSETS" && node walkthrough.mjs read 1', crash(WALK)))?.component, "skills/pr-walkthrough");
  // As PowerShell colours what 2>&1 took in.
  const coloured = crash(WALK).split("\r\n").map((l) => `\x1b[31;1m${l}\x1b[0m`).join("\r\n");
  assert.equal(failureOf(call(`node "${WALK}" read 1 2>&1`, coloured, { tool_name: "PowerShell" }))?.component, "skills/pr-walkthrough");
  assert.equal(failureOf(call(`node "${NOTES}" resolve --id n1`, crash(NOTES)))?.component, "mods/backlog-changes");
});

test("the record names the script that broke, not the first one in the command", () => {
  const got = failureOf(call(`node "${WALK}" read 1; node "${NOTES}" read --id n1`, crash(NOTES)));
  assert.equal(got.component, "mods/backlog-changes");
  assert.equal(got.pluginVersion, undefined);
});

test("a file of the plugin that does not load is recorded at once, by its name", () => {
  const syntax = `Exit code 1\n${url(WALK)}:3\nimport { x } from "./y.mjs";\n         ^\nSyntaxError: The requested module './y.mjs' does not provide an export named 'x'\n    at #asyncInstantiate (node:internal/modules/esm/module_job:302:21)\n`;
  const top = (error) => {
    const got = failureOf(call(`node "${WALK}"`, error));
    assert.equal(got.urgent, true);
    return [got.kind, publicFields(got, []).frames[0]];
  };
  assert.deepEqual(top(syntax), ["SyntaxError", { at: null, file: "skills/pr-walkthrough/assets/walkthrough.mjs", line: 3 }]);
  const missing = `Exit code 1\nnode:internal/modules/esm/resolve:283\n    throw new X();\n\nError [ERR_MODULE_NOT_FOUND]: Cannot find module '${CACHE}/skills/pr-walkthrough/assets/y.mjs' imported from ${WALK}\n    at finalizeResolution (node:internal/modules/esm/resolve:283:11)\n`;
  assert.deepEqual(top(missing), ["Error", { at: null, file: "skills/pr-walkthrough/assets/walkthrough.mjs", line: null }]);
});

test("what is not a bug of the installed IDE is left out", () => {
  const checkout = "D:/Repos/herdr-ide/plugins/herdr-ide/skills/pr-walkthrough/assets/walkthrough.mjs";
  const mistyped = `${CACHE}/skills/pr-walkthrough/walkthrough.mjs`;
  for (const [why, input] of [
    ["a refusal", call(`node "${WALK}" read x`, "Exit code 1\nnot a pull request: x")],
    ["a person's own script", call("node build.mjs", crash("D:/work/build.mjs"))],
    ["a checkout of this repository", call(`node "${checkout}" read 1`, crash(checkout))],
    ["a person's own mod", call("node C:/x/herdr-app/mods/my-mod/x.mjs", crash("C:/x/herdr-app/mods/my-mod/x.mjs"))],
    ["another script in the same command", call(`node "${WALK}" read 1 && node build.mjs`, crash("D:/work/build.mjs"))],
    ["a script only read", call(`grep x "${WALK}"`, crash(WALK))],
    ["a mistyped path", call(`node "${mistyped}"`, `Exit code 1\nnode:internal/modules/cjs/loader:1568\n  throw err;\n\nError: Cannot find module '${mistyped}'\n    at Module._load (node:internal/modules/cjs/loader:1341:5)\n`)],
    ["bad JSON", call(`node "${WALK}" save 1 @x`, `Exit code 1\n<anonymous_script>:1\nx\n^\n\nSyntaxError: Unexpected token 'x', "x" is not valid JSON\n    at JSON.parse (<anonymous>)\n    at readJson (${url(WALK)}:12:3)\n`)],
    ["a stopped call", call(`node "${WALK}" read 1`, crash(WALK), { is_interrupt: true })],
    ["another tool", call(`node "${WALK}" read 1`, crash(WALK), { tool_name: "Read" })],
    ["no input", undefined], ["no command", { tool_name: "Bash", error: "x" }],
  ]) assert.equal(failureOf(input), null, why);
});

test("a long output is read in no time", () => {
  const at = Date.now();
  for (const text of ["Error: ".repeat(50_000), "    at x\n".repeat(50_000), "a/".repeat(100_000), "\\".repeat(200_000), "/herdr-app/mods/x/a".repeat(20_000), "/plugins/cache/x/herdr-ide/1.2.3/skills/x/a".repeat(10_000), "TypeError: x\n    at ".repeat(20_000)]) {
    failureOf(call(`node "${WALK}" ${text}`, text));
  }
  assert.ok(Date.now() - at < 3_000, `${Date.now() - at} ms`);
});

// --- the hooks as Claude Code runs them -------------------------------------------------------------

function world(t, mode = "dry-run") {
  const user = fs.mkdtempSync(path.join(os.tmpdir(), "tool-failure-"));
  t.after(() => fs.rmSync(user, { recursive: true, force: true }));
  const root = path.join(user, ".config", "herdr-app", "herdr-ide");
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, "error-reporting.json"), JSON.stringify({ mode }));
  const env = { ...process.env, USERPROFILE: user, HOME: user, HERDR_APP_HOME: "", HC_SESSION: "", HC_TERMINAL_ID: "t7", BACKLOG_REVIEW: "" };
  const records = () => {
    const inbox = path.join(root, "errors", "inbox");
    return fs.existsSync(inbox) ? fs.readdirSync(inbox).map((f) => JSON.parse(fs.readFileSync(path.join(inbox, f), "utf8"))) : [];
  };
  return { user, env, records };
}
const hook = (file, input, env) => spawnSync(process.execPath, [file], { input, env, encoding: "utf8" });

test("the hook records and says nothing; with reporting off it only says nothing", (t) => {
  for (const [mode, count] of [["dry-run", 1], ["off", 0]]) {
    const w = world(t, mode);
    const r = hook(path.join(PLUGIN, "hooks", "tool-failure.mjs"), JSON.stringify(call(`node "${WALK}" read 1`, crash(WALK))), w.env);
    assert.deepEqual([r.status, r.stdout, r.stderr], [0, "", ""]);
    assert.equal(w.records().length, count);
    if (count) assert.equal(w.records()[0].run, "s1");
  }
});

test("a session outside a herdr terminal records nothing", (t) => {
  const w = world(t);
  const r = hook(path.join(PLUGIN, "hooks", "tool-failure.mjs"), JSON.stringify(call(`node "${WALK}" read 1`, crash(WALK))), { ...w.env, HC_TERMINAL_ID: "" });
  assert.deepEqual([r.status, r.stdout, r.stderr], [0, "", ""]);
  assert.equal(w.records().length, 0);
});

// A copy of the plugin whose policy hook has a bug where it answers.
function broken(t, w, file) {
  const plugin = path.join(w.user, "herdr-ide", "9.9.9");
  for (const part of ["hooks", "scripts", ".claude-plugin"]) fs.cpSync(path.join(PLUGIN, part), path.join(plugin, part), { recursive: true });
  const at = path.join(plugin, "hooks", file);
  const source = fs.readFileSync(at, "utf8").replace(/\r\n/g, "\n");
  const bug = source.replace(/(export function hookAnswer\([^\n]*\{\n)/, "$1  null.answer;\n");
  assert.notEqual(bug, source);
  fs.writeFileSync(at, bug);
  return { at, plugin };
}

for (const [file, marked, status] of [["pr-policy.mjs", "", 0], ["review-policy.mjs", "", 0], ["review-policy.mjs", "1", 2]]) {
  test(`${file} records its own bug and answers as before${marked ? ", still blocking a review session" : ""}`, (t) => {
    const w = world(t);
    const { at, plugin } = broken(t, w, file);
    const env = { ...w.env, BACKLOG_REVIEW: marked };
    const r = hook(at, "{}", env);
    assert.equal(r.status, status);
    assert.equal(r.stdout, "");
    assert.equal(r.stderr.startsWith("herdr-ide: this is a pull request's review session"), marked === "1");
    const [record] = w.records();
    assert.equal(record.component, `hooks/${file}`);
    assert.match(record.pluginVersion, /^\d+\.\d+\.\d+$/);
    assert.equal(publicFields(record, []).frames[0].file, `hooks/${file}`);
    // Without its recorder the hook still answers the same.
    for (const gone of ["scripts", "hooks/own-failure.mjs"]) {
      fs.rmSync(path.join(plugin, gone), { recursive: true });
      const again = hook(at, "{}", env);
      assert.deepEqual([again.status, again.stdout, again.stderr], [status, "", r.stderr], gone);
    }
  });
}

test("a hook whose pipe closed records nothing", (t) => {
  const w = world(t);
  const own = JSON.stringify(url(path.join(PLUGIN, "hooks", "own-failure.mjs").replace(/\\/g, "/")));
  const run = (error) => spawnSync(process.execPath, ["--input-type=module", "-e", `import { recordFailure } from ${own}; await recordFailure("pr-policy.mjs", ${error});`], { env: w.env, encoding: "utf8" });
  assert.equal(run('Object.assign(new Error("write EPIPE"), { code: "EPIPE" })').status, 0);
  assert.equal(w.records().length, 0);
  assert.equal(run('new TypeError("x")').status, 0);
  assert.equal(w.records().length, 1);
});

test("hooks.json runs the hook in the background, on failed node commands only", () => {
  const { PostToolUseFailure: entries } = JSON.parse(fs.readFileSync(path.join(PLUGIN, "hooks", "hooks.json"), "utf8")).hooks;
  assert.equal(entries.length, 1);
  for (const tool of ["Bash", "PowerShell"]) assert.match(tool, new RegExp(entries[0].matcher));
  assert.deepEqual(entries[0].hooks.map((h) => h.if), ["Bash(node *)", "PowerShell(node *)"]);
  for (const h of entries[0].hooks) {
    assert.equal(h.async, true);
    assert.equal(h.timeout, 60);
    assert.match(h.command, /hooks\/tool-failure\.mjs/);
  }
});

test("a bug in the installer or the reporter is recorded, wherever it runs from", () => {
  const bin = "C:/Users/jane doe/.config/herdr-app/bin";
  for (const [ran, broke, component, version] of [
    [`${CACHE}/scripts/install-mods.mjs`, `${CACHE}/scripts/install-mods.mjs`, "scripts/install-mods.mjs", "1.2.3"],
    [`${CACHE}/scripts/install-mods.mjs`, `${CACHE}/mods/backlog-area/versions.js`, "scripts/install-mods.mjs", "1.2.3"],
    [`${CACHE}/scripts/report-errors.mjs`, `${CACHE}/scripts/error-file.mjs`, "scripts/report-errors.mjs", "1.2.3"],
    [`${bin}/report-errors.mjs`, `${bin}/report-errors.mjs`, "scripts/report-errors.mjs", undefined],
    [`${bin}/report-errors.mjs`, `${bin}/error-draft.mjs`, "scripts/report-errors.mjs", undefined],
  ]) {
    const got = failureOf(call(`node "${ran}" --json`, crash(broke)));
    assert.deepEqual([got?.component, got?.pluginVersion], [component, version], broke);
    assert.ok(publicFields(got, ["backlog-area"]).frames[0].file.endsWith(`/${broke.split("/").at(-1)}`), broke);
  }
  assert.equal(failureOf(call(`node "${bin}/mine.mjs"`, crash(`${bin}/mine.mjs`))), null);
});

test("every skill with a script, every hook and every script the hook names can be drafted", () => {
  const holds = (folder) => fs.readdirSync(path.join(PLUGIN, folder), { recursive: true }).some((f) => /\.m?js$/.test(f));
  const skills = fs.readdirSync(path.join(PLUGIN, "skills")).map((s) => `skills/${s}`).filter(holds);
  assert.ok(skills.length > 1);
  const hooks = fs.readdirSync(path.join(PLUGIN, "hooks")).filter((f) => f.endsWith(".mjs") && f !== "own-failure.mjs").map((f) => `hooks/${f}`);
  for (const component of [...skills, ...hooks]) assert.ok(OTHER_COMPONENTS.includes(component), component);
});

test("every file a draft may name exists", () => {
  for (const component of OTHER_COMPONENTS.filter((c) => !c.startsWith("layouts/"))) assert.ok(fs.existsSync(path.join(PLUGIN, component)), component);
});

test("the two scripts a session runs show a bug's stack, and a refusal as its message", (t) => {
  const w = world(t);
  const copy = path.join(w.user, "s");
  const env = { ...w.env, CLAUDECODE: "1" };
  for (const [folder, name, entry] of [["skills/pr-walkthrough/assets", "walkthrough.mjs", /(await main\(process\.argv)/], ["mods/backlog-changes", "change-notes.mjs", /(run\(process\.argv)/]]) {
    fs.cpSync(path.join(PLUGIN, folder), path.join(copy, folder), { recursive: true });
    const file = path.join(copy, folder, name);
    const refused = spawnSync(process.execPath, [file, "nonsense"], { env, encoding: "utf8" });
    assert.notEqual(refused.status, 0);
    assert.doesNotMatch(refused.stderr, /^\s+at /m, name);
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace(entry, "null.x ?? $1"));
    const bug = spawnSync(process.execPath, [file, "nonsense"], { env, encoding: "utf8" });
    assert.match(bug.stderr, /^TypeError: .*\n\s+at /m, name);
    // A pane shows the message alone.
    const { CLAUDECODE: _, ...pane } = env;
    if (name === "change-notes.mjs") assert.doesNotMatch(spawnSync(process.execPath, [file, "nonsense"], { env: pane, encoding: "utf8" }).stderr, /^\s+at /m);
  }
});
