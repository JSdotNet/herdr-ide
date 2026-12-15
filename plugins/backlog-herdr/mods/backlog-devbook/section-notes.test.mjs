// node --test section-notes.test.mjs — the open notes per section and the body split at them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { HEADING_SIZES, notedRuns, sectionNoteCounts } from "./section-notes.js";

const PATH = ".devbook/arc42/06-runtime-view.md";
const note = (address, status = "open") => ({ id: address, address, kind: "comment", status, body: "", by: "", at: "", replies: [] });

test("the open notes per section: resolved, chapter-wide and other chapters' notes count for none", () => {
  const counts = sectionNoteCounts([
    note(`${PATH}#queue-a-plan`),
    note(`${PATH}#queue-a-plan`),
    note(`${PATH}#Claim-Next`),
    note(`${PATH}#claim-next`, "resolved"),
    note(PATH),
    note(".devbook/arc42/05-building-block-view.md#queue-a-plan"),
  ], [PATH]);
  assert.deepEqual([...counts], [["queue-a-plan", 2], ["claim-next", 1]]);
});

test("a renamed chapter's notes at its default-branch path count, and a legacy spelling is the same chapter", () => {
  const was = ".devbook/arc42/06-runtime.md";
  assert.deepEqual([...sectionNoteCounts([note(`${was}#a`), note(`.arc42/06-runtime-view.md#b`)], [PATH, was])], [["a", 1], ["b", 1]]);
  assert.equal(sectionNoteCounts(null, [PATH]).size, 0);
  assert.equal(sectionNoteCounts([note(`${PATH}#a`)], []).size, 0);
});

test("the body splits at each heading with notes, the heading's line left for the pane to draw", () => {
  const body = "Intro words.\n\n## Queue a plan\n\nThe plan queues.\n\n## Quiet\n\nNo notes here.\n\n### Claim `next`\nClaimed.\n";
  const runs = notedRuns(body, new Map([["queue-a-plan", 2], ["claim-next", 1]]));
  assert.deepEqual(runs.map((r) => [r.heading?.text ?? null, r.heading?.notes ?? 0, body.slice(r.start, r.end)]), [
    [null, 0, "Intro words.\n\n"],
    ["Queue a plan", 2, "\nThe plan queues.\n\n## Quiet\n\nNo notes here.\n\n"],
    ["Claim next", 1, "Claimed.\n"],
  ]);
  assert.deepEqual(runs.slice(1).map((r) => [r.heading.level, r.heading.slug]), [[2, "queue-a-plan"], [3, "claim-next"]]);
});

test("a heading at the very top leaves no empty run above it; a setext heading's two lines go", () => {
  const body = "## First\nwords\n\nSecond\n------\nmore";
  const runs = notedRuns(body, new Map([["first", 1], ["second", 3]]));
  assert.deepEqual(runs.map((r) => [r.heading.text, body.slice(r.start, r.end)]), [["First", "words\n\n"], ["Second", "more"]]);
});

test("no heading with notes keeps the body whole, and a heading in a fence is no heading", () => {
  assert.equal(notedRuns("## A\ntext", new Map()), null);
  assert.equal(notedRuns("## A\ntext", null), null);
  assert.equal(notedRuns("```md\n## A\n```\n", new Map([["a", 1]])), null);
  assert.equal(HEADING_SIZES[2], 18);
});
