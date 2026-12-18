// node --test devbook-source.test.mjs — over the fixture devbook in tests/fixtures/devbook.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { anchorOf, chapterOf, chapterPaths, devbookOf, folderOf, headingTree, headingsOf, sectionLinesOf, statusOf, subjectStatusOf } from "./devbook-source.js";
import { treeOf } from "./devbook.js";

const ROOT = fileURLToPath(new URL("../../tests/fixtures/devbook/", import.meta.url));

// What `git ls-files .devbook` prints in the fixture, a non-Markdown file added.
function lsFiles(dir = join(ROOT, ".devbook")) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? lsFiles(join(dir, e.name)) : [relative(ROOT, join(dir, e.name)).replace(/\\/g, "/")]);
}
const listed = [...lsFiles(), ".devbook/domain/work/assets/board.png", ".devbook/scenarios/profiles.json"].join("\n");
const paths = chapterPaths(listed);
const chapters = paths.map((p) => chapterOf(p, readFileSync(join(ROOT, p), "utf8")));
const byPath = (p) => chapters.find((c) => c.path === p);

test("the chapters: Markdown under a devbook folder, never under _tools or outside a folder", () => {
  assert.deepEqual(paths, [
    ".devbook/ai/agents.md",
    ".devbook/arc42/05-building-block-view.md",
    ".devbook/arc42/adr/0001-local-first.md",
    ".devbook/design/README.md",
    ".devbook/domain/work/domain.task.md",
    ".devbook/tech/desktop.md",
  ]);
  assert.equal(folderOf(".devbook/arc42/_meta/graph.md"), null);
  assert.equal(folderOf(".devbook/notes.md"), null);
  assert.equal(folderOf("docs/arc42/x.md"), null);
  assert.equal(folderOf(".devbook\\tech\\desktop.md")?.label, "Tech");
});

test("each chapter's folder, display name and title", () => {
  assert.deepEqual(chapters.map((c) => [c.folder, c.name, c.title]), [
    ["ai", "agents", "Agents"],
    ["arc42", "05 building block view", "05 · Building Block View"],
    ["arc42", "0001 local first", "0001 · Local first"],
    ["design", "design", "Design"],
    ["domain", "domain.task", "Task"],
    ["tech", "desktop", "Desktop"],
  ]);
});

test("the meta block under each heading, lists and nulls as the generator reads them", () => {
  const bbv = byPath(".devbook/arc42/05-building-block-view.md");
  assert.deepEqual(bbv.meta, { type: "building-block", related: ["arc42/adr/0001-local-first.md"] });
  assert.deepEqual(bbv.headings[1].meta, { c4: "container", "c4-touches": ["backlog-app", "sync, cloud"] });
  assert.equal(bbv.headings[2].meta, null);
  const adr = byPath(".devbook/arc42/adr/0001-local-first.md");
  assert.deepEqual(adr.meta, { type: "adr", status: "proposed", date: "2026-01-02", "depends-on": ["arc42/05-building-block-view.md"] });
  const task = byPath(".devbook/domain/work/domain.task.md");
  assert.deepEqual(task.meta, { type: "aggregate", status: "approved", code: ["src/Modules/Work/Task.cs"], tests: null });
  assert.deepEqual(task.headings[1].meta, { type: "invariant", tests: ["tests/Work/TaskTests.cs"] });
});

test("the heading tree and its slugs, with fenced # lines left out", () => {
  const bbv = byPath(".devbook/arc42/05-building-block-view.md");
  assert.deepEqual(bbv.headings.map((h) => [h.level, h.slug, h.line]), [
    [1, "05--building-block-view", 1], [2, "level-1", 10], [3, "screen-reader--announcements", 19],
  ]);
  assert.equal(bbv.tree.length, 1);
  assert.equal(bbv.tree[0].children[0].children[0].text, "Screen Reader / Announcements");
  assert.deepEqual(byPath(".devbook/arc42/adr/0001-local-first.md").headings.map((h) => h.slug), ["0001--local-first", "decision", "consequences"]);
  assert.deepEqual(byPath(".devbook/tech/desktop.md").headings.map((h) => h.text), ["Desktop", "Blazor Hybrid"]);
  assert.equal(anchorOf("Über Café_1"), "über-café_1");
  assert.deepEqual(headingTree([{ level: 2, text: "a" }, { level: 1, text: "b" }]).map((n) => n.text), ["a", "b"]);
});

test("a chapter's status: the folder's word and the desktop's tone", () => {
  assert.deepEqual(chapters.map((c) => c.status && [c.status.word, c.status.tone, c.status.modifier]), [
    ["someday", "unknown", ""],
    null,
    ["proposed", "planned", "ready"],
    ["deprecated", "retired", "archived"],
    ["approved", "planned", "ready"],
    ["adopted", "active", "active"],
  ]);
});

test("the status table follows DevbookStatus.cs folder by folder", () => {
  const tone = (folder, word) => statusOf(folder, word)?.tone;
  for (const folder of ["arc42", "domain"]) {
    assert.deepEqual(["draft", "proposed", "active", "deprecated"].map((w) => tone(folder, w)), ["provisional", "planned", "active", "retired"]);
  }
  assert.deepEqual(["draft", "proposed", "active", "deprecated"].map((w) => tone("design", w)), ["provisional", "unknown", "active", "retired"]);
  assert.deepEqual(["approved", "accepted"].map((w) => tone("domain", w)), ["planned", "complete"]);
  assert.equal(tone("arc42", "accepted"), "unknown");
  for (const folder of ["tech", "ai"]) {
    assert.deepEqual(["candidate", "trial", "adopted", "hold", "retired"].map((w) => tone(folder, w)), ["planned", "provisional", "active", "attention", "retired"]);
  }
  assert.equal(statusOf("arc42", "  "), null);
  assert.equal(tone(null, "active"), "unknown");
});

test("decision, debt and proposal states take the desktop's subject tones", () => {
  const tone = (kind, state) => subjectStatusOf(kind, state).tone;
  assert.deepEqual([null, "proposed", "decided", "declined", "odd"].map((s) => tone("decision", s)), ["provisional", "provisional", "complete", "retired", "unknown"]);
  assert.deepEqual([null, "identified", "planned", "in-progress", "resolved"].map((s) => tone("debt", s)), ["provisional", "provisional", "active", "active", "complete"]);
  assert.deepEqual([null, "draft", "approved", "accepted"].map((s) => tone("proposal", s)), ["provisional", "provisional", "active", "complete"]);
  assert.equal(subjectStatusOf("blueprint", "draft").modifier, "");
});

test("the devbook in the tree's shape: folders in order, the default branch's note counts", () => {
  const notes = {
    repository: "JSdotNet/Backlog",
    contexts: [{ context: { key: ".arc42" }, chapters: [{ path: ".devbook/arc42/adr/0001-local-first.md", openNotes: 2 }, { path: ".devbook/arc42/gone.md", openNotes: 5 }] }],
  };
  const answer = devbookOf(chapters, notes);
  assert.equal(answer.repository, "JSdotNet/Backlog");
  const tree = treeOf(answer);
  assert.deepEqual(tree.map((f) => [f.label, f.notes]), [["Domain", 0], ["arc42", 2], ["Tech", 0], ["Design", 0], ["AI", 0]]);
  assert.deepEqual(tree[1].groups.map((g) => [g.name, g.chapters.map((c) => [c.name, c.notes, c.status?.word ?? null])]), [
    ["", [["05 building block view", 0, null]]],
    ["adr", [["0001 local first", 2, "proposed"]]],
  ]);
  assert.deepEqual(treeOf(devbookOf(chapters), "desktop").map((f) => f.label), ["Tech"]);
  assert.deepEqual(devbookOf([]).contexts, []);
});

test("sectionLinesOf gives a section's lines, its heading left out, up to the next heading at its level or above", () => {
  const markdown = "# T\n\n## A\n\none\n### A.1\n\ntwo\n## B\n\nthree";
  const lines = markdown.split("\n");
  const headings = headingsOf(markdown);
  assert.deepEqual(sectionLinesOf(lines, headings, 1), { lines: ["", "one", "### A.1", "", "two"], start: 3, end: 8 });
  assert.deepEqual(sectionLinesOf(lines, headings, 2).lines, ["", "two"]);
  assert.deepEqual(sectionLinesOf(lines, headings, 3).lines, ["", "three"]);
  assert.deepEqual(sectionLinesOf(lines, headings, -1), { lines: [], start: -1, end: -1 });
});
