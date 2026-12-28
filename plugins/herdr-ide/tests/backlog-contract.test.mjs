// The only checks that hold the plugin to Backlog's source (JSdotNet/Backlog): what a mod sends
// Backlog and reads back, the plan file backlog-herdr writes for the IDE, Backlog's copies of
// files whose original is here, and the delivery lanes both copy from devbook, whose repository is
// private. The plugin owns everything else it once copied — its theme (theme/tokens.json), its texts
// and its devbook fixtures — and follows no Backlog file.
//   node --test plugins/herdr-ide/tests/backlog-contract.test.mjs
//
// Backlog's source is read from BACKLOG_SOURCE, a Backlog checkout; unset, each check skips with its
// reason. Set, a Backlog file that is gone fails its check, so a rename there shows.
// .github/workflows/backlog-contract.yml runs this every week, never on a pull request.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readPlan } from "../mods/backlog-delivery/plan-file.js";
import { BUILT_IN, RELEASE } from "../mods/backlog-factory/built-in-lanes.js";
import { KIND_OF } from "../mods/backlog-area/sources-settings.js";
import { LANGUAGE, NO_EVIDENCE } from "../mods/backlog-notify/stages.js";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const MOD_ACCESS = "src/App/Backlog.Channel.Mcp/McpModAccess.cs";
const FENCE = "src/Core/Backlog.UI.Components/Feedback/RunStagesFence.cs";
const QUESTIONS = "src/Modules/Sessions/Backlog.Modules.Sessions/ValidationQuestions.cs";
const FACTORY = "src/Modules/Factory/Backlog.Modules.Factory/Contract";
const PLAN_WRITER = "plugins/backlog-herdr/skills/execute-plan/assets/write-plan-file.mjs";
// Backlog's copy -> its original in this plugin.
const COPIES = {
  "plugins/backlog-herdr/skills/orchestrator/assets/agent-settings.mjs": "mods/backlog-agents/agent-settings.js",
  "plugins/backlog-herdr/skills/execute-plan/assets/agent-settings.mjs": "mods/backlog-agents/agent-settings.js",
  "plugins/backlog-herdr/tests/fixtures/herdr-ide/start-claude.ps1": "scripts/start-claude.ps1",
  "plugins/backlog-herdr/tests/fixtures/herdr-ide/change-notes.js": "mods/backlog-changes/change-notes.js",
};

const backlog = process.env.BACKLOG_SOURCE;
const skip = backlog ? false : "no Backlog source: set BACKLOG_SOURCE to a Backlog checkout";
const read = (file) => fs.readFileSync(path.join(backlog, file), "utf8");

// Every Backlog tool a mod calls, as `call("name"` or `read("name"` in its own sources.
function calledTools() {
  const calls = new Map();
  const mods = path.join(PLUGIN, "mods");
  for (const mod of fs.readdirSync(mods)) {
    const folder = path.join(mods, mod);
    if (!fs.statSync(folder).isDirectory()) continue;
    for (const file of fs.readdirSync(folder).filter((f) => f.endsWith(".js"))) {
      for (const m of fs.readFileSync(path.join(folder, file), "utf8").matchAll(/\b(?:call|read)\(\s*"([a-z][a-z0-9_]*)"/g)) {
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

test("every tool a mod calls has a kind, and every tool with a kind is called by a mod", () => {
  assert.deepEqual([...calledTools().keys()].sort(), Object.keys(KIND_OF).sort());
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
  assert.deepEqual([...calls.get("get_plan_items")], ["backlog-queue/queue.js"]);
  const source = (file) => fs.readFileSync(path.join(PLUGIN, "mods", file), "utf8");
  assert.deepEqual([...source("backlog-delivery/main.js").matchAll(/this\.backlog\.(\w+)/g)].map((m) => m[1]), ["locate"]);
  assert.equal([...calls.get("answer_question")].some((at) => at.startsWith("backlog-projects/")), false);
  assert.doesNotMatch(source("backlog-projects/main.js"), /"\.\/sources\.js"|BacklogClient|backlogDown/);
  assert.equal(fs.existsSync(path.join(PLUGIN, "mods", "backlog-projects", "sources.js")), false);
});

test("every tool a mod calls is on the herdr mods grant's list in Backlog", { skip }, () => {
  const listed = new Set([...read(MOD_ACCESS).matchAll(/"([a-z][a-z0-9_]*)"/g)].map((m) => m[1]));
  for (const [tool, where] of calledTools()) {
    assert.ok(listed.has(tool), `${tool}, called by ${[...where].join(", ")}, is not in ${MOD_ACCESS}`);
  }
  for (const tool of Object.keys(KIND_OF)) assert.ok(listed.has(tool), `${tool}, in KIND_OF, is not in ${MOD_ACCESS}`);
});

test("the run-stages language and the no-evidence words are the ones Backlog writes", { skip }, () => {
  const fence = read(FENCE);
  assert.ok(fence.includes(`Language = "${LANGUAGE}"`), FENCE);
  assert.ok(fence.includes(`NoEvidence = "${NO_EVIDENCE}"`), FENCE);
  assert.ok(read(QUESTIONS).includes(`"\`\`\`${LANGUAGE}"`), QUESTIONS);
});

test("what execute-plan writes is what the Plan tab and Projects read", { skip }, async () => {
  const { writePlanFile } = await import(pathToFileURL(path.resolve(backlog, PLAN_WRITER)).href);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "plan-file-"));
  try {
    writePlanFile({ planId: "+demo", entries: [
      { id: "g1", planItemId: "first", title: "First", type: "Prompt", status: "in_progress", effort: 5, repositories: ["o/r"] },
      { id: "g2", planItemId: "second", title: "Second", type: "prompt", status: "ready", dependsOn: ["first", "outside"] },
    ] }, { appHome: home, title: "Demo" });
    const files = { readText: async (p) => fs.readFileSync(p, "utf8"), exists: async (p) => fs.existsSync(p) };
    const plan = await readPlan(files, home, "+demo");
    assert.equal(plan.title, "Demo");
    assert.equal(plan.source, "backlog");
    assert.deepEqual(plan.entries.map((e) => [e.id, e.status, e.effort, e.after, e.repo]), [["g1", "in-progress", 5, [], "o/r"], ["g2", "ready", null, ["g1", "outside"], null]]);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

// Backlog pins its copy to a delivery release by hash. The two repositories need not update on the
// same day, so the lanes are compared only while both name the same release.
test("the built-in lanes are the ones Backlog copied from the same delivery release", { skip }, (t) => {
  const { release } = JSON.parse(read(`${FACTORY}/release.json`));
  if (release !== RELEASE) return t.skip(`Backlog copies delivery ${release}, the IDE ${RELEASE}`);
  const { $schema, ...lanes } = JSON.parse(read(`${FACTORY}/lanes.json`));
  assert.deepEqual(BUILT_IN, lanes);
});

for (const [copy, original] of Object.entries(COPIES)) {
  test(`Backlog's ${copy} is ${original}, unchanged`, { skip }, () => {
    const lines = (text) => text.replace(/\r\n/g, "\n");
    assert.equal(lines(read(copy)), lines(fs.readFileSync(path.join(PLUGIN, original), "utf8")),
      `copy plugins/herdr-ide/${original} to ${copy} in JSdotNet/Backlog`);
  });
}
