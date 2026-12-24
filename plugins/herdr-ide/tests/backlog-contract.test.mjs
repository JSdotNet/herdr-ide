// The only checks that hold the plugin to Backlog's source: what a mod sends Backlog and reads back
// can really break a mod, so these two stay. The plugin owns everything else it once copied — its
// theme (theme/tokens.json), its texts and its devbook fixtures — and follows no Backlog file.
//   node --test plugins/herdr-ide/tests/backlog-contract.test.mjs
//
// Backlog's source is read from BACKLOG_SOURCE, else from the checkout this plugin sits in; with
// neither, each check skips with its reason.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LANGUAGE, NO_EVIDENCE } from "../mods/backlog-notify/stages.js";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const MOD_ACCESS = "src/App/Backlog.Channel.Mcp/McpModAccess.cs";
const FENCE = "src/Core/Backlog.UI.Components/Feedback/RunStagesFence.cs";
const QUESTIONS = "src/Modules/Sessions/Backlog.Modules.Sessions/ValidationQuestions.cs";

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

// The IDE holds its own pickup quotas (local ADR 0094 §18 and §20): no mod reads or sets Backlog's limits.
test("no mod calls Backlog's agent limits or its kill switch", () => {
  const calls = calledTools();
  for (const tool of ["get_agent_limits", "set_kill_switch"]) assert.equal(calls.has(tool), false, `${tool} is called by ${[...(calls.get(tool) ?? [])].join(", ")}`);
});

// Plans reach the IDE through the plan file (local ADR 0094 §29), so its tool panes' Delivery and Plan
// tabs and Projects read nothing from Backlog. The Delivery tab keeps the client to find whether the app
// is set up, for Open in Backlog, and to send the person's Approve on a gate Backlog asks them about.
test("the Delivery and Plan tabs and Projects read no Backlog tool, and only the Queue reads a plan from Backlog", () => {
  const calls = calledTools();
  for (const [tool, where] of calls) {
    if (tool === "answer_question") continue;
    for (const at of where) assert.doesNotMatch(at, /^backlog-(delivery|projects)\//, `${at} calls ${tool}`);
  }
  assert.deepEqual([...calls.get("get_plan_items")], ["backlog-queue/main.js"]);
  const source = (file) => fs.readFileSync(path.join(PLUGIN, "mods", file), "utf8");
  assert.deepEqual([...source("backlog-delivery/main.js").matchAll(/this\.backlog\.(\w+)/g)].map((m) => m[1]), ["locate", "call", "forget"]);
  assert.equal([...calls.get("answer_question")].some((at) => at.startsWith("backlog-projects/")), false);
  assert.doesNotMatch(source("backlog-projects/main.js"), /"\.\/backlog\.js"|BacklogClient|backlogDown/);
  assert.equal(fs.existsSync(path.join(PLUGIN, "mods", "backlog-projects", "backlog.js")), false);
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
