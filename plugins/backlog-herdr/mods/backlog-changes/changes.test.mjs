// node --test plugins/backlog-herdr/mods/backlog-changes/changes.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { KEEP, added, choicesOf, countText, deliveryText, markedSent, noteOf, notesFor, repositoryOf, requestOf, sessionOf } from "./changes.js";

const terminals = [
  { address: "t7", state: "live", labels: { "claude.session": "0b7c-transcript", "backlog.entry": "aa0235cc-a197-474c-99f9-b7a7b9b0eb8d" } },
  { address: "t9", state: "live", labels: {} },
];
const panes = [
  { pane: "p1", terminal: "t7", tab: "tab-2", cwd: "D:/worktrees/herdr/Backlog/entry-16" },
  { pane: "p2", terminal: null, mod: "backlog-changes", tab: "tab-2", cwd: null },
];

test("the selected session is its terminal, the folder its pane shows and the labels it carries", () => {
  assert.deepEqual(sessionOf({ terminal: "t7", tab: "tab-2", from: "projects" }, panes, terminals), {
    terminal: "t7", tab: "tab-2", cwd: "D:/worktrees/herdr/Backlog/entry-16",
    claudeSession: "0b7c-transcript", entry: "aa0235cc-a197-474c-99f9-b7a7b9b0eb8d",
  });
});

test("a session no pane shows takes the folder its terminal row reports, and none is null", () => {
  assert.equal(sessionOf({ terminal: "t9" }, panes, terminals).cwd, null);
  assert.equal(sessionOf({ terminal: "t9" }, panes, [{ address: "t9", cwd: "D:/x" }]).cwd, "D:/x");
  assert.equal(sessionOf(null, panes, terminals), null);
  assert.equal(sessionOf({ terminal: "t404" }, panes, terminals), null);
});

test("a remote's URL names its repository, https, ssh or scp-like, with or without .git", () => {
  assert.equal(repositoryOf("https://github.com/JSdotNet/Backlog.git\n"), "JSdotNet/Backlog");
  assert.equal(repositoryOf("https://github.com/JSdotNet/Backlog"), "JSdotNet/Backlog");
  assert.equal(repositoryOf("git@github.com:JSdotNet/Backlog.git"), "JSdotNet/Backlog");
  assert.equal(repositoryOf("ssh://git@github.com/JSdotNet/Backlog.git"), "JSdotNet/Backlog");
  assert.equal(repositoryOf(""), null);
  assert.equal(repositoryOf("not a remote"), null);
});

test("a click notes a removed line on its old side and an added or unchanged line on its new side", () => {
  assert.deepEqual(choicesOf({ kind: "-", old: 40, next: null, text: "const cap = 4;" }, false), [{ side: "old", line: 40, text: "const cap = 4;" }]);
  assert.deepEqual(choicesOf({ kind: "+", old: null, next: 42, text: "if (x) return 0;" }, false), [{ side: "new", line: 42, text: "if (x) return 0;" }]);
  assert.deepEqual(choicesOf({ kind: " ", old: 43, next: 43, text: "return cap;" }, false), [{ side: "new", line: 43, text: "return cap;" }]);
  assert.deepEqual(choicesOf({ kind: "hunk" }, false), []);
  assert.deepEqual(choicesOf(null, false), []);
});

test("a split row with both sides changed offers both, removed first", () => {
  const row = { left: { kind: "-", n: 40, text: "a" }, right: { kind: "+", n: 40, text: "b" } };
  assert.deepEqual(choicesOf(row, true).map((c) => c.side), ["old", "new"]);
  assert.deepEqual(choicesOf({ left: null, right: { kind: "+", n: 3, text: "c" } }, true), [{ side: "new", line: 3, text: "c" }]);
});

test("a note posts the line, its side and text, and the session and entry it was left for", () => {
  const session = { terminal: "t7", claudeSession: "0b7c", entry: "aa02" };
  assert.deepEqual(requestOf(session, "JSdotNet/Backlog", "src/a.cs", { side: "new", line: 12, text: "x();" }, "Why?"), {
    repository: "JSdotNet/Backlog", path: "src/a.cs", line: 12, side: "new", excerpt: "x();", body: "Why?", session: "0b7c", entry: "aa02",
  });
});

test("a saved note joins the session's list, and Send to session marks it sent", () => {
  const saved = { repository: "JSdotNet/Backlog", chapterPath: "src/a.cs", line: 12, side: "new", note: { id: "n1", body: "Why?" } };
  const note = noteOf(saved, { terminal: "t7" }, 1000);
  assert.deepEqual(note, { id: "n1", terminal: "t7", repository: "JSdotNet/Backlog", path: "src/a.cs", line: 12, side: "new", body: "Why?", at: 1000, sent: false });
  const list = added([{ id: "n0", terminal: "t9" }], note);
  assert.deepEqual(notesFor(list, "t7").map((n) => n.id), ["n1"]);
  assert.equal(markedSent(list, "n1").find((n) => n.id === "n1").sent, true);
  assert.equal(markedSent(list, "n1").find((n) => n.id === "n0").sent, undefined);
});

test("the list keeps the newest notes only", () => {
  let list = null;
  for (let i = 0; i < KEEP + 5; i++) list = added(list, { id: `n${i}` });
  assert.equal(list.length, KEEP);
  assert.equal(list[0].id, "n5");
});

test("Send to session types where the note is and how to read it, never the note itself", () => {
  const text = deliveryText({ id: "n1", repository: "JSdotNet/Backlog", path: "src/a.cs", line: 12, side: "old", body: "secret words" });
  assert.match(text, /list_annotations/);
  assert.match(text, /repository "JSdotNet\/Backlog"/);
  assert.match(text, /chapterPath "src\/a.cs"/);
  assert.match(text, /line 12 \(a removed line\)/);
  assert.match(text, /resolve_annotation/);
  assert.doesNotMatch(text, /secret words/);
  assert.doesNotMatch(text, /\n/);
});

test("the footer counts the notes", () => {
  assert.equal(countText(1), "1 note · picked up through Backlog annotations");
  assert.equal(countText(3), "3 notes · picked up through Backlog annotations");
});
