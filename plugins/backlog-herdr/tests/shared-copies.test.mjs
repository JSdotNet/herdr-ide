// An installed plugin reaches no sibling's files, so backlog-herdr ships its own copy of what it
// shares with backlog-tools and herdr-ide. The copies must not drift: each is its original, byte for
// byte.
//   node --test plugins/backlog-herdr/tests/shared-copies.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const IDE = path.join(ROOT, "..", "herdr-ide");
const SHARED = path.join(ROOT, "..", "backlog-tools");

// The dispatcher's host-neutral assets live in backlog-tools/resources/dispatch/assets; the
// orchestrator skill, their herdr adapter, runs its copies from its own assets folder.
const DISPATCH = "resources/dispatch/assets";
const ADAPTER = "skills/orchestrator/assets";
const OWN = ["herdr-host.mjs", "herdr-call.mjs", "orchestrator-logic.mjs", "agent-settings.mjs"];
const dispatchAssets = fs.readdirSync(path.join(SHARED, DISPATCH)).filter((file) => file !== "fake-session-host.mjs");

// The execute-plan brief, landing modes and handoff live in backlog-tools/resources/execute-plan/assets;
// herdr's execute-plan reads its copies beside its own child-start helper and the project managers'
// heartbeat reader it shares with the sequencer skill.
const PLAN = "resources/execute-plan/assets";
const PLAN_OWN_FOLDER = "skills/execute-plan/assets";
const PLAN_OWN = ["plan-children.mjs", "children-call.mjs", "agent-settings.mjs", "manager-heartbeats.mjs", "plan-file.mjs", "write-plan-file.mjs"];
const planAssets = fs.readdirSync(path.join(SHARED, PLAN));

const copies = [
  ...planAssets.map((file) => [`${PLAN_OWN_FOLDER}/${file}`, `${PLAN}/${file}`]),
  // manager-call.mjs and wait-requests.mjs import ../../../hooks/backlog-grant.mjs.
  ["hooks/backlog-grant.mjs", "hooks/backlog-grant.mjs"],
  ...dispatchAssets.map((file) => [`${ADAPTER}/${file}`, `${DISPATCH}/${file}`]),
];

for (const [own, shared] of copies) {
  test(`${own} is backlog-tools' ${shared}, unchanged`, () => {
    const mine = fs.readFileSync(path.join(ROOT, own), "utf8").replace(/\r\n/g, "\n");
    const theirs = fs.readFileSync(path.join(SHARED, shared), "utf8").replace(/\r\n/g, "\n");
    assert.equal(mine, theirs, `edit plugins/backlog-tools/${shared} and copy it to plugins/backlog-herdr/${own}`);
  });
}

// The orchestrator's and execute-plan's starts read the person's agent settings by the rules of
// herdr-ide's Agents mod, as .mjs so node loads the copy as a module.
for (const copy of [`${ADAPTER}/agent-settings.mjs`, `${PLAN_OWN_FOLDER}/agent-settings.mjs`]) {
  test(`${copy} is herdr-ide's mods/backlog-agents/agent-settings.js, unchanged`, () => {
    const mine = fs.readFileSync(path.join(ROOT, copy), "utf8").replace(/\r\n/g, "\n");
    const theirs = fs.readFileSync(path.join(IDE, "mods/backlog-agents/agent-settings.js"), "utf8").replace(/\r\n/g, "\n");
    assert.equal(mine, theirs, `edit plugins/herdr-ide/mods/backlog-agents/agent-settings.js and copy it to plugins/backlog-herdr/${copy}`);
  });
}

test("the adapter's assets folder holds every shared dispatch asset and the herdr adapter alone besides", () => {
  const held = fs.readdirSync(path.join(ROOT, ADAPTER)).sort();
  assert.deepEqual(held, [...dispatchAssets, ...OWN].sort());
});

test("execute-plan's assets folder holds every shared plan asset and its own helpers alone besides", () => {
  const held = fs.readdirSync(path.join(ROOT, PLAN_OWN_FOLDER)).sort();
  assert.deepEqual(held, [...planAssets, ...PLAN_OWN].sort());
});
