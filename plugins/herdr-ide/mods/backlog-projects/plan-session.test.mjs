// Which session runs a plan (./plan-session.js), and how each mod that draws a plan takes it.
//   node --test plugins/herdr-ide/mods/backlog-projects/plan-session.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { planSessionOf } from "./plan-session.js";
import { groupsOf } from "./projects.js";
import { sessionKind as artifactsKind } from "../backlog-artifacts/artifacts.js";
import { roleOf, sessionOf } from "../backlog-changes/changes.js";
import { sessionKind as deliveryKind } from "../backlog-delivery/gate.js";
import { sessionKindOf } from "../backlog-devbook/devbook.js";

const LINK = "https://claude.ai/artifact/2hMfZuuqoPx7moSYrj5dRp";
const launched = (prompt) => ({ address: "t1", state: "live", cwd: "D:/Repos/demo", argv: ["pwsh", "-File", "start-claude.ps1", "--session-id", "x", prompt] });
const byLink = launched(`/devbook-plan:execute-plan ${LINK}`);
const BRIEF = "You run one step of the plan `p`: `2 - Do it` (id `do-it`)";

test("a plan session is known by its title, with or without a repository behind it", () => {
  assert.deepEqual(planSessionOf({}, "+my-plan:execute-plan"), { plan: true, tag: "+my-plan" });
  assert.deepEqual(planSessionOf({}, "+my-plan:execute-plan @devbook"), { plan: true, tag: "+my-plan" });
});

test("a plan session is known by its launch line, whatever names the plan", () => {
  assert.deepEqual(planSessionOf(launched("/devbook-plan:execute-plan +my-plan stacked")), { plan: true, tag: "+my-plan" });
  assert.deepEqual(planSessionOf(launched("/backlog-herdr:execute-plan +my-plan")), { plan: true, tag: "+my-plan" });
  assert.deepEqual(planSessionOf(byLink, "3"), { plan: true, tag: null });
  assert.deepEqual(planSessionOf(launched("/devbook-plan:execute-plan docs/plan.md")), { plan: true, tag: null });
  assert.deepEqual(planSessionOf(byLink, "+my-plan:execute-plan"), { plan: true, tag: "+my-plan" }, "its title names the plan");
});

test("a session that only mentions the command, or runs one step, is no plan session", () => {
  for (const text of ["What does /devbook-plan:execute-plan do?", "/devbook-plan:execute-plan", "/devbook-plan:run-plan-item +p do-it", `${BRIEF}\n\nStarted by /devbook-plan:execute-plan +p`]) {
    assert.deepEqual(planSessionOf(launched(text)), { plan: false, tag: null }, text);
  }
  assert.deepEqual(planSessionOf(null), { plan: false, tag: null });
});

test("every pane takes a plan given by a link as a plan whose tag is not known yet", () => {
  assert.equal(artifactsKind(byLink, "3", []), "plan");
  assert.equal(roleOf(byLink, "3"), "plan");
  assert.equal(sessionOf({ terminal: "t1" }, [], [byLink]).plan, null);
  assert.deepEqual(deliveryKind(byLink, "3", 0), { kind: "plan", tag: null });
  assert.deepEqual(sessionKindOf(byLink, ["3"]), { kind: "plan", slug: null });
});

test("Projects lists a plan given by a link as a plan before it has a step's session", () => {
  const [group] = groupsOf([byLink]);
  assert.deepEqual(group.rows.map((r) => [r.address, r.plan?.tag, r.plan?.sessions]), [["t1", null, []]]);
});
