// The only checks that hold the plugin to Backlog's source: what a mod sends Backlog and reads back
// can really break a mod, and the project manager and the app must send the same devbook paths to
// the person (local ADR 0080 §3), so these stay. The plugin owns everything else it once copied — its
// theme (theme/tokens.json), its texts and its devbook fixtures — and follows no Backlog file.
//   node --test plugins/backlog-herdr/tests/backlog-contract.test.mjs
//
// Backlog's source is read from BACKLOG_SOURCE, else from the checkout this plugin sits in; with
// neither, each check skips with its reason.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LANGUAGE, NO_EVIDENCE } from "../mods/backlog-notify/stages.js";
import { DECISION_RECORDS, SPECS } from "../skills/project-manager/assets/pm-logic.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const MOD_ACCESS = "src/App/Backlog.Desktop.UI/Mcp/McpModAccess.cs";
const FENCE = "src/Core/Backlog.UI.Components/Feedback/RunStagesFence.cs";
const QUESTIONS = "src/Modules/Sessions/Backlog.Modules.Sessions/ValidationQuestions.cs";
const STAND_IN = "src/Modules/Factory/Backlog.Modules.Factory/Sequencing/StandIn.cs";

const backlog = [process.env.BACKLOG_SOURCE, path.join(PLUGIN, "..", "..")]
  .find((root) => root && fs.existsSync(path.join(root, MOD_ACCESS)));
const skip = backlog ? false : "no Backlog source: set BACKLOG_SOURCE to a Backlog checkout";
const read = (file) => fs.readFileSync(path.join(backlog, file), "utf8");

// Every Backlog tool a mod calls, as `call("name"` or `backlog.call("name"` in its own sources.
function calledTools() {
  const calls = new Map();
  const mods = path.join(PLUGIN, "mods");
  for (const mod of fs.readdirSync(mods)) {
    const folder = path.join(mods, mod);
    if (!fs.statSync(folder).isDirectory()) continue;
    for (const file of fs.readdirSync(folder).filter((f) => f.endsWith(".js"))) {
      for (const m of fs.readFileSync(path.join(folder, file), "utf8").matchAll(/\bcall\(\s*"([a-z][a-z0-9_]*)"/g)) {
        if (!calls.has(m[1])) calls.set(m[1], new Set());
        calls.get(m[1]).add(`${mod}/${file}`);
      }
    }
  }
  return calls;
}

test("the mods' calls are found", () => {
  const calls = calledTools();
  for (const tool of ["list_needs_you", "answer_question", "list_session_requests"]) assert.ok(calls.has(tool), tool);
});

test("every tool a mod calls is on the herdr mods grant's list in Backlog", { skip }, () => {
  const listed = new Set([...read(MOD_ACCESS).matchAll(/"([a-z][a-z0-9_]*)"/g)].map((m) => m[1]));
  for (const [tool, where] of calledTools()) {
    assert.ok(listed.has(tool), `${tool}, called by ${[...where].join(", ")}, is not in ${MOD_ACCESS}`);
  }
});

test("the run-stages language and the no-evidence words are the ones Backlog writes", { skip }, () => {
  const fence = read(FENCE);
  assert.ok(fence.includes(`Language = "${LANGUAGE}"`), FENCE);
  assert.ok(fence.includes(`NoEvidence = "${NO_EVIDENCE}"`), FENCE);
  assert.ok(read(QUESTIONS).includes(`"\`\`\`${LANGUAGE}"`), QUESTIONS);
});

test("the project manager's devbook paths are the app stand-in's", { skip }, () => {
  const source = read(STAND_IN);
  const listed = (name) => {
    const list = source.match(new RegExp(`IReadOnlyList<string> ${name} \\{ get; \\} =\\s*\\[([^\\]]*)\\]`));
    assert.ok(list, `${name} is not in ${STAND_IN}`);
    return [...list[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  };
  assert.deepEqual(DECISION_RECORDS, listed("DecisionRecords"));
  assert.deepEqual(SPECS, listed("Specs"));
});
