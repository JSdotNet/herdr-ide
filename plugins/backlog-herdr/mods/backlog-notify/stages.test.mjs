import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { LANGUAGE, NO_EVIDENCE, openAtFirst, parseStages, splitBody, toggled } from "./stages.js";

const FENCE = [
  "```run-stages",
  "Scope · done: Seven criteria: two chapters.",
  "Review · blocked: One finding is open.",
  "Build & Test · done: No evidence was reported.",
  "Verify · skipped: Nothing to run.",
  "```",
].join("\n");
const BODY = `## Ready\n\nNothing open.\n\n## Stages\n\n${FENCE}\n\n## Handoff\n\nCheck it.`;

test("the body is cut around its stages, in the order written", () => {
  const { before, stages, after } = splitBody(BODY);
  assert.equal(before, "## Ready\n\nNothing open.\n\n## Stages");
  assert.equal(after, "## Handoff\n\nCheck it.");
  assert.deepEqual(stages.map((s) => [s.name, s.word]), [["Scope", "Done"], ["Review", "Blocked"], ["Build & Test", "Done"], ["Verify", "Skipped"]]);
  assert.equal(stages[0].output, "Seven criteria: two chapters.");
});

test("a body with Windows line ends reads the same", () => {
  assert.deepEqual(splitBody(BODY.replace(/\n/g, "\r\n")).stages, splitBody(BODY).stages);
});

test("a body with no fence, another fence, or a line that is no stage stays whole", () => {
  for (const body of ["", "## Stages\n\n- **Scope** · done: Fine.", "```js\nlet a;\n```", "```run-stages\nScope · done: Fine.\nnot a stage\n```", "```run-stages\n```"]) {
    assert.deepEqual(splitBody(body), { before: body, stages: [], after: "" });
  }
  assert.deepEqual(splitBody(null), { before: "", stages: [], after: "" });
  assert.deepEqual(parseStages("Scope · running: Busy."), []);
});

test("a blocked stage and one without evidence start open; a press opens or closes one", () => {
  const { stages } = splitBody(BODY);
  assert.deepEqual(openAtFirst(stages), [1, 2]);
  assert.deepEqual(toggled([1, 2], 0), [0, 1, 2]);
  assert.deepEqual(toggled([0, 1, 2], 1), [0, 2]);
});

test("the language and the no-evidence words are the ones Backlog writes", () => {
  const read = (p) => fs.readFileSync(new URL(`../../../../src/${p}`, import.meta.url), "utf8");
  const fence = read("Core/Backlog.UI.Components/Feedback/RunStagesFence.cs");
  assert.ok(fence.includes(`Language = "${LANGUAGE}"`));
  assert.ok(fence.includes(`NoEvidence = "${NO_EVIDENCE}"`));
  assert.ok(read("Modules/Sessions/Backlog.Modules.Sessions/ValidationQuestions.cs").includes(`"\`\`\`${LANGUAGE}"`));
});
