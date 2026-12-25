// Every changed file's diff as one list.
//   node --test plugins/herdr-ide/mods/backlog-changes/stack.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ALL_LINES, FILE_LINES, FOLDED, GAP, HEAD, ROW, SPACE, ago, fileAt, fileId, fileItems, fileStart, inTreeOrder, itemAt, keepPlace, monoFace,
  parseLog, sections, stack, startFolded, treeRows, withoutHeaders,
} from "./stack.js";
import { parse, unified } from "./diff.js";
import { language, spans } from "./syntax.js";

const files = (...paths) => paths.map((path) => ({ path, group: "files" }));
const line = (n) => ({ kind: " ", old: n, next: n, text: `line ${n}` });

test("the tree reads folders first, a folder that holds one folder alone on one row with it", () => {
  const rows = treeRows(files("plugins/x/README.md", "plugins/x/skills/run/SKILL.md", "plugins/x/skills/run/assets/a.md", ".agents/rules/b.md", "z.md"));
  assert.deepEqual(rows.map((r) => `${"  ".repeat(r.depth)}${r.name}${r.kind === "dir" ? "/" : ""}`), [
    ".agents/rules/", "  b.md", "plugins/x/", "  skills/run/", "    assets/", "      a.md", "    SKILL.md", "  README.md", "z.md",
  ]);
});

test("a closed folder hides what it holds and stays itself", () => {
  const rows = treeRows(files("a/b/c.md", "a/d.md"), new Set(["a"]));
  assert.deepEqual(rows, [{ kind: "dir", path: "a", name: "a", depth: 0, open: false }]);
});

test("the list is in the tree's order", () => {
  assert.deepEqual(inTreeOrder(files("README.md", "src/b.js", "src/A.js")).map((f) => f.path), ["src/A.js", "src/b.js", "README.md"]);
});

test("a very long file starts folded, and so does what follows once the list is long", () => {
  const f = (path, add) => ({ path, group: "files", add, del: 0 });
  assert.deepEqual([...startFolded([f("lock.json", FILE_LINES + 1), f("a.js", 3)])], [fileId(f("lock.json"))]);
  const many = Array.from({ length: ALL_LINES / 1000 + 1 }, (_, i) => f(`${i}.js`, 1000));
  assert.deepEqual([...startFolded(many)], [fileId(many.at(-1))]);
});

test("git's output is cut into the text it prints for each file, a line that quotes a header included", () => {
  const a = "diff --git a/a.md b/a.md\n--- a/a.md\n+++ b/a.md\n@@ -1 +1 @@\n-x\n+diff --git a/z b/z\n";
  const b = "diff --git a/b.md b/b.md\nold mode 100644\nnew mode 100755\n";
  assert.deepEqual(sections(a + b, ["a.md", "b.md"]), [a, b]);
  assert.equal(sections(a, ["a.md", "b.md"]), null, "a file without a diff");
  assert.equal(sections(a + b, ["b.md", "a.md"]), null, "another order");
  assert.equal(sections("", ["a.md"]), null);
});

test("no @@ row is drawn; a hunk that can be staged keeps its action beside the unchanged lines", () => {
  const parsed = parse("@@ -1,2 +1,2 @@\n-a\n+b\n c\n@@ -9,2 +9,2 @@\n-d\n+e\n f\n");
  const rows = unified(parsed);
  assert.deepEqual(withoutHeaders(rows).map((r) => r.kind), ["-", "+", " ", "gap", "-", "+", " "]);
  const staged = withoutHeaders(rows, ["patch", "patch"]);
  assert.deepEqual(staged.map((r) => [r.kind, r.stage]).filter(([, s]) => s !== undefined), [["hunk", 0], ["gap", 1]]);
});

test("a wrapped line takes a row a piece; other rows have their own heights", () => {
  const items = fileItems({ rows: [{ kind: "gap", action: "show" }, { kind: "+", next: 1, text: "abcdefghij" }], columns: 4 });
  assert.deepEqual(items.map((i) => [i.kind, i.part, i.height]), [["row", 0, GAP], ["row", 0, ROW], ["row", 1, ROW], ["row", 2, ROW], ["space", undefined, SPACE]]);
  assert.deepEqual(fileItems(), [{ kind: "space", height: FOLDED }], "folded");
});

test("the bar over the list is the first file's header, and a file picked starts under the bar", () => {
  const plan = stack([{ id: "a", items: fileItems({ rows: [line(1)] }) }, { id: "b", items: fileItems({ rows: [line(1)] }) }, { id: "c", items: fileItems() }]);
  assert.deepEqual(plan.items.map((i) => i.kind), ["row", "space", "head", "row", "space", "head", "space"]);
  const end = (ROW + SPACE + HEAD) * 2;
  assert.deepEqual(plan.tops, [0, ROW, ROW + SPACE, ROW + SPACE + HEAD, ROW * 2 + SPACE + HEAD, end - HEAD, end, end + FOLDED]);
  assert.equal(fileStart(plan, "a"), 0);
  assert.equal(fileStart(plan, "b"), 3);
  assert.equal(fileStart(plan, "c"), 6, "a folded file");
  assert.equal(fileStart(plan, "gone"), -1);
  assert.equal(fileAt(plan, ROW + SPACE + 1), "a", "the next file's header is still in the list");
  assert.equal(fileAt(plan, ROW + SPACE + HEAD), "b");
  assert.equal(fileAt(stack([]), 0), null);
  assert.equal(itemAt(stack([]), 0), -1);
});

test("the reader stays on the same line when a file above is read", () => {
  const b = { id: "b", items: fileItems({ rows: [line(1), line(2), line(3)] }) };
  const before = stack([{ id: "a", items: fileItems({ say: "Reading…" }) }, b]);
  const after = stack([{ id: "a", items: fileItems({ rows: [line(1), line(2), line(3), line(4)] }) }, b]);
  const y = before.tops[fileStart(before, "b") + 1];
  const to = keepPlace(before, after, y);
  assert.equal(after.ids[to], "b");
  assert.equal(after.items[to].row.next, 2);
  assert.equal(keepPlace(before, before, y), -1, "nothing moved");
  assert.equal(keepPlace(before, stack([]), y), -1, "the file is gone");
});

test("folding the file read stays on it", () => {
  const a = { id: "a", items: fileItems({ rows: [line(1)] }) }, c = { id: "c", items: fileItems({ rows: [line(1)] }) };
  const before = stack([a, { id: "b", items: fileItems({ rows: [line(1), line(2)] }) }, c]);
  const after = stack([a, { id: "b", items: fileItems() }, c]);
  const to = keepPlace(before, after, before.tops[fileStart(before, "b") + 1]);
  assert.deepEqual([after.ids[to], after.items[to].kind], ["b", "space"]);
});

test("code is drawn in an installed face, with that face's own width", () => {
  assert.deepEqual(monoFace(["Arial", "Consolas", "Cascadia Mono"], "Fira Code"), { face: "Cascadia Mono", advance: 0.586 });
  assert.equal(monoFace(["Fira Code", "Consolas"], "Fira Code").face, "Fira Code");
  assert.equal(monoFace(null, "Fira Code").face, "Fira Code");
});

test("the branch's commits, a merge compared with its first parent", () => {
  assert.deepEqual(parseLog("c3\x1fb2 a1\x1fMerge main\x1fPat\x1f60\nb2\x1f\x1ffirst\x1fPat\x1f0\n"), [
    { sha: "c3", parent: "b2", title: "Merge main", author: "Pat", at: 60000 },
    { sha: "b2", parent: null, title: "first", author: "Pat", at: 0 },
  ]);
  assert.deepEqual([0, 5, 130, 3000].map((m) => ago(0, m * 60000)), ["now", "5m ago", "2h ago", "2d ago"]);
});

test("Markdown colours a heading, a list's marker and inline code", () => {
  const toned = (text) => spans(text, language("a.md")).map((s) => [s.tone, text.slice(s.start, s.end)]);
  assert.deepEqual(toned("- runs `git` as is"), [["keyword", "-"], ["string", "`git`"]]);
  assert.deepEqual(toned("## A heading"), [["keyword", "## A heading"]]);
  assert.deepEqual(toned("plain - words"), []);
});
