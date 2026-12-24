// node --test change-lines.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { CHANGES, chapterChanges, changeIn, changeRuns, changedBlocks, isC4Source, itemChange, joinedChange, markdownBlocks, sectionChanges } from "./change-lines.js";

const base = "# Title\n\nIntro.\n\n## One\n\nFirst.\n\nSecond.\n\n## Two\n\nTail.\n";
const said = (now, was) => changedBlocks(now, was).filter((b) => b.change).map((b) => [now.slice(b.start, b.end).trim(), b.change]);

test("blocks cover the chapter, a fence, a comment and a list item's own lines kept whole", () => {
  const md = "# T\ntext\nmore\n\n```meta\na: 1\n\nb: 2\n```\nafter\n\n<!-- x\n\ny -->\n\n- a\n\n  more of a\n- b\n\n- c\n\n1. one\n\n2. two\n";
  const blocks = markdownBlocks(md);
  assert.deepEqual(blocks.map((b) => md.slice(b.start, b.end).trim()), [
    "# T", "text\nmore", "```meta\na: 1\n\nb: 2\n```", "after", "<!-- x\n\ny -->", "- a\n\n  more of a\n- b", "- c", "1. one\n\n2. two",
  ]);
  assert.equal(blocks.map((b) => md.slice(b.start, b.end)).join(""), md);
  assert.deepEqual(markdownBlocks(""), []);
});

test("an added block, a changed one, and a removed one that has no line", () => {
  assert.deepEqual(said(base.replace("Second.", "Second, edited."), base), [["Second, edited.", "changed"]]);
  assert.deepEqual(said(base.replace("## Two", "New.\n\n## Two"), base), [["New.", "added"]]);
  assert.deepEqual(said(base.replace("Second.\n\n", ""), base), []);
  // One removed, two added in its place: the first changed it, the second is new.
  assert.deepEqual(said(base.replace("Second.", "Other.\n\nMore."), base), [["Other.", "changed"], ["More.", "added"]]);
});

test("a new chapter is all added, an unchanged one has no blocks; wrapping and CRLF change nothing", () => {
  assert.ok(changedBlocks(base, null).every((b) => b.change === "added"));
  assert.deepEqual(changedBlocks(base, undefined), []);
  assert.deepEqual(said(base.replace(/\n/g, "\r\n"), base), []);
  assert.deepEqual(said("One two\nthree.\n", "One\ntwo three.\n"), []);
  // Inside a fence a line break is a change.
  assert.deepEqual(said("```\na\nb\n```\n", "```\na b\n```\n").map(([, c]) => c), ["changed"]);
});

test("a chapter too large to match in order still marks what its copy does not hold", () => {
  const many = (word) => Array.from({ length: 700 }, (_, i) => `${word} ${i}.`).join("\n\n");
  const was = `${many("a")}\n\nkept\n\n${many("b")}\n`;
  const now = `${many("c")}\n\nkept\n\n${many("d")}\n`;
  const lines = said(now, was);
  assert.equal(lines.length, 1400);
  assert.ok(!lines.some(([text]) => text === "kept"));
});

test("edits far apart in a long chapter keep their kinds", () => {
  const was = Array.from({ length: 1500 }, (_, i) => `Line ${i}.`).join("\n\n");
  const now = `${was.replace("Line 5.", "Line 5.\n\nNew A.").replace("Line 700.", "Edited.")}\n\nNew B.`;
  assert.deepEqual(said(now, was), [["New A.", "added"], ["Edited.", "changed"], ["New B.", "added"]]);
});

test("the matching finds the longest common order, against a plain table of it", () => {
  let seed = 7;
  const next = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let round = 0; round < 300; round++) {
    const [a, b] = [0, 0].map(() => Array.from({ length: 1 + next(12) }, () => `w${next(4)}`));
    const longest = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
    for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) longest[i][j] = a[i] === b[j] ? longest[i + 1][j + 1] + 1 : Math.max(longest[i + 1][j], longest[i][j + 1]);
    const blocks = changedBlocks(b.join("\n\n"), a.join("\n\n"));
    assert.equal(blocks.filter((x) => !x.change).length, longest[0][0], `${a} → ${b}`);
  }
});

test("a deeper list item is a change; a comment's opening in code starts none", () => {
  assert.deepEqual(said("- a\n  - b\n", "- a\n- b\n").map(([, c]) => c), ["changed"]);
  assert.equal(markdownBlocks("Write `<!--` first.\n\nThen.\n").length, 2);
});

test("a section's change: all new is added, some of it changed; the title's ends at the first ##", () => {
  const now = base.replace("Second.", "Edited.").replace("## Two", "### New\n\nBody.\n\n## Two");
  const sections = sectionChanges(now, changedBlocks(now, base));
  assert.deepEqual([...sections], [["one", "changed"], ["new", "added"]]);
  assert.equal(changeIn(changedBlocks(now, base), 0, 10), null);
});

test("the words split where the change differs, neighbours alike joined, in the chapter's offsets", () => {
  const now = base.replace("Second.", "Second.\n\nA.\n\nB.");
  const blocks = changedBlocks(now, base);
  const offset = now.indexOf("Intro.");
  const runs = changeRuns(now.slice(offset), offset, blocks);
  assert.deepEqual(runs.map((r) => r.change), [null, "added", null]);
  assert.equal(now.slice(runs[1].start, runs[1].end).trim(), "A.\n\nB.");
  assert.equal(runs[0].start, offset);
  assert.equal(changeRuns("Intro.", now.indexOf("Intro."), blocks), null);
});

test("a table row by its id, whatever its spacing", () => {
  const was = "| Q1 | fast |\n| **Q2** | safe |\n";
  const now = "| Q1  | fast |\n| **Q2** | safer |\n| Q3 | new |\n";
  assert.deepEqual(["Q1", "Q2", "Q3", "Q4"].map((id) => itemChange(now, was, id)), [null, "changed", "added", null]);
  assert.equal(itemChange(now, null, "Q1"), "added");
  assert.equal(itemChange(now, undefined, "Q2"), null);
  // The bullet that opens with the id counts with its row.
  assert.equal(itemChange(`${was}\n- **Q1:** a note\n  in two lines\n`, `${was}\n- **Q1:** a note\n  in three lines\n`, "Q1"), "changed");
});

test("chapters: each one's change, and several joined", () => {
  assert.deepEqual([...chapterChanges(["a.md", "b.md"], ["b.md", "c.png"])], [["a.md", "changed"], ["b.md", "added"]]);
  assert.equal(joinedChange([null, "added"]), "added");
  assert.equal(joinedChange(["added", "changed"]), "changed");
  assert.equal(joinedChange([null, undefined]), null);
  assert.ok(isC4Source(".devbook/arc42/c4/generated/components.dsl") && !isC4Source(".devbook/arc42/05-x.md"));
  assert.notEqual(CHANGES.added.colour, CHANGES.changed.colour);
});
