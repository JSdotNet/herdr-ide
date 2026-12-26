// node --test section-notes.test.mjs — the open notes per section and the body split at them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { HEADING_SIZES, chapterNoteCount, chapterNoteCounts, notedRuns, openChapterNotes, sectionNoteCounts } from "./section-notes.js";

const PATH = ".devbook/arc42/06-runtime-view.md";
// A chapter note as change-notes.js keeps it, at `address` (path#section).
const note = (address, state = "open", over = {}) => {
  const [path, section = null] = address.split("#");
  return { id: address, kind: "chapter", repository: "acme/shop", worktree: "D:/w/a", path, section, side: null, line: null, state, ...over };
};

test("the open chapter notes of a repository, from any of its worktrees; a worktree without a remote keeps its own", () => {
  const notes = [
    note(`${PATH}#a`), note(`${PATH}#b`, "resolved"), note(PATH, "open", { worktree: "D:/w/b" }),
    note(PATH, "open", { repository: "acme/other" }), { id: "line", repository: "acme/shop", worktree: "D:/w/a", path: "src/a.cs", side: "new", line: 3, state: "open" },
    note(PATH, "open", { repository: null, worktree: "D:/w/c" }),
  ];
  assert.deepEqual(openChapterNotes(notes, { repository: "acme/shop", worktree: "D:/w/a" }).map((n) => n.worktree), ["D:/w/a", "D:/w/b"]);
  assert.deepEqual(openChapterNotes(notes, { repository: null, worktree: "D:\\w\\c\\" }).map((n) => n.worktree), ["D:/w/c"]);
  assert.deepEqual(openChapterNotes(notes, {}), []);
  assert.deepEqual(openChapterNotes(null, { repository: "acme/shop" }), []);
});

test("the open notes per chapter count a section's and the chapter's own, in any spelling of its path", () => {
  const counts = chapterNoteCounts([note(`${PATH}#a`), note(PATH), note(".arc42/06-runtime-view.md#b"), note(".devbook/tech/x.md")]);
  assert.equal(chapterNoteCount(counts, PATH), 3);
  assert.equal(chapterNoteCount(counts, ".devbook/tech/x.md"), 1);
  assert.equal(chapterNoteCount(counts, ".devbook/tech/y.md"), 0);
  assert.equal(chapterNoteCount(null, PATH), 0);
});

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

test("each spelling given counts, and a legacy spelling is the same chapter", () => {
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

test("no file of the mod calls the Backlog app", async () => {
  const fs = await import("node:fs");
  const here = new URL(".", import.meta.url);
  for (const file of fs.readdirSync(here).filter((f) => /\.m?js$/.test(f) && !f.includes(".test."))) {
    const source = fs.readFileSync(new URL(file, here), "utf8");
    assert.doesNotMatch(source, /\bfetch\(|127\.0\.0\.1|BacklogClient|["']\.\/sources\.js|devbook_(?:list_notes|post_note|resolve_note|list_chapters)|backlog-mcp-headers|mcpServer/, file);
  }
});
