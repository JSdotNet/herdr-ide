// node --test devbook.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { chapterName, followedAddress, tabAddress, isManager, sessionKindOf, groupOf, noteSection, repositoryOfRemote, slugOf, treeOf } from "./devbook.js";
import { planTagOf } from "./plan-session.js";

test("the followed terminal: the menu's pick while it lives, else the focused agent", () => {
  const live = new Set(["t1", "t2"]);
  assert.equal(followedAddress({ terminal: "t2" }, "t1", live), "t2");
  assert.equal(followedAddress({ terminal: "t9" }, "t1", live), "t1");
  assert.equal(followedAddress(null, null, live), null);
});

test("a GitHub remote's owner/name, in https and ssh spelling", () => {
  assert.equal(repositoryOfRemote("https://github.com/JSdotNet/Backlog.git"), "JSdotNet/Backlog");
  assert.equal(repositoryOfRemote("git@github.com:JSdotNet/Backlog.git\n"), "JSdotNet/Backlog");
  assert.equal(repositoryOfRemote("https://github.com/JSdotNet/jsdotnet-devbook"), "JSdotNet/jsdotnet-devbook");
  assert.equal(repositoryOfRemote("https://dev.azure.com/x/y/_git/z"), null);
  assert.equal(repositoryOfRemote(""), null);
});

test("a chapter's name and its folder in the tree", () => {
  assert.equal(chapterName(".devbook/arc42/adr/0038-session-dispatch.md"), "0038 session dispatch");
  assert.equal(chapterName(".devbook/domain/devbook/README.md"), "devbook");
  assert.equal(groupOf(".devbook/arc42/adr/0038-session-dispatch.md", ".devbook/arc42"), "adr");
  assert.equal(groupOf(".devbook/arc42/05-building-block-view.md", ".devbook/arc42"), "");
});

const answer = {
  repository: "JSdotNet/Backlog",
  contexts: [
    {
      context: { key: ".arc42", displayName: "Architecture", path: ".devbook/arc42", available: true },
      chapters: [
        { path: ".devbook/arc42/05-building-block-view.md", openNotes: 0 },
        { path: ".devbook/arc42/adr/0038-session-dispatch.md", openNotes: 2 },
        { path: ".devbook/arc42/adr/0041-answer-delivery.md", openNotes: 0 },
      ],
    },
    { context: { key: ".domain", displayName: "Domain", path: ".devbook/domain", available: false, message: "Not on this machine." }, chapters: [] },
  ],
};

test("the tree: folders, their subfolders and each chapter's open notes", () => {
  const tree = treeOf(answer);
  assert.deepEqual(tree.map((f) => [f.label, f.notes, f.available]), [["Architecture", 2, true], ["Domain", 0, false]]);
  assert.deepEqual(tree[0].groups.map((g) => [g.name, g.chapters.map((c) => c.notes)]), [["", [0]], ["adr", [2, 0]]]);
  assert.equal(tree[1].message, "Not on this machine.");
});

test("searching keeps the chapters every word matches, and drops folders with none", () => {
  const tree = treeOf(answer, "ADR dispatch");
  assert.equal(tree.length, 1);
  assert.deepEqual(tree[0].groups.flatMap((g) => g.chapters.map((c) => c.path)), [".devbook/arc42/adr/0038-session-dispatch.md"]);
  assert.deepEqual(treeOf(answer, "nothing-like-this"), []);
});

test("related chapters mark their folder and group; Only these keeps them alone", () => {
  const related = new Set([".devbook/arc42/adr/0041-answer-delivery.md"]);
  const tree = treeOf(answer, "", { related });
  assert.equal(tree[0].mine, true);
  assert.deepEqual(tree[0].groups.map((g) => [g.name, g.mine]), [["", false], ["adr", true]]);
  assert.deepEqual(tree[0].groups[1].chapters.map((c) => c.mine), [false, true]);
  assert.equal(tree[1].mine, false);
  const only = treeOf(answer, "", { related, only: true });
  assert.deepEqual(only.map((f) => f.label), ["Architecture"]);
  assert.deepEqual(only[0].groups.flatMap((g) => g.chapters.map((c) => c.path)), [".devbook/arc42/adr/0041-answer-delivery.md"]);
  assert.deepEqual(treeOf(answer, "", { related: new Set(), only: true }), []);
});

test("a heading's slug follows the devbook checker", () => {
  assert.equal(slugOf("## Decision"), "decision");
  assert.equal(slugOf("### 4. The grant: `herdr:mods`"), "4-the-grant-herdrmods");
  assert.equal(slugOf("# Über Café"), "über-café");
});

const chapter = "# 0038 · Session dispatch\n\nIntro.\n\n## Decision\n\nA dispatcher works.\n\n```md\n## Not a heading\n```\n\nAfter the fence.\n";

test("a selection's section is the last heading before it, outside code fences", () => {
  assert.equal(noteSection(chapter, { start: chapter.indexOf("Intro") }).section, "0038--session-dispatch");
  assert.equal(noteSection(chapter, { start: chapter.indexOf("A dispatcher") }).section, "decision");
  assert.equal(noteSection(chapter, { start: chapter.indexOf("After the fence") }).section, "decision");
  assert.equal(noteSection("No heading here.", { start: 3 }).section, null);
});

test("a setext heading counts, and only a long enough fence closes one", () => {
  const md = "Context\n=======\n\nSome text.\n\n````md\n```\n## Inside\n````\n\nTail.\n";
  assert.equal(noteSection(md, { start: md.indexOf("Some text") }).section, "context");
  assert.equal(noteSection(md, { start: md.indexOf("Tail") }).section, "context");
});

test("a note's section: the one the selection starts in, else the chapter as a whole", () => {
  const start = chapter.indexOf("A dispatcher");
  assert.deepEqual(noteSection(chapter, { start, end: start + 5 }), { section: "decision", heading: "Decision" });
  assert.deepEqual(noteSection(chapter, null), { section: null, heading: null });
  assert.deepEqual(noteSection("Lead words.\n\n## Later ##\n", { start: 0, end: 4 }), { section: null, heading: null });
  assert.deepEqual(noteSection("## Later ##\nx\n", { start: 13, end: 14 }), { section: "later-", heading: "Later" }, "the slug the checker makes");
});

test("a plan session: its tab named <tag>:execute-plan, or execute-plan +<tag> in its argv", () => {
  assert.equal(planTagOf({ name: "+pm-roles:execute-plan" }), "+pm-roles");
  assert.equal(planTagOf(null, "pm-roles:execute-plan"), "+pm-roles");
  assert.equal(planTagOf({ argv: ["pwsh", "-Command", "& 'claude' '/backlog-desktop:execute-plan +orchestrator-pm-roles branch'"] }, "Orchestrator plan"), "+orchestrator-pm-roles");
  assert.equal(planTagOf({ argv: ["claude", "/backlog-tools:run-plan-item"] }, "goofy-newton"), null);
});

test("a project manager by its backlog.agent label alone", () => {
  assert.equal(isManager({ labels: { "backlog.agent": "project-manager" } }), true);
  assert.equal(isManager({ labels: { "backlog.agent": "orchestrator" } }), false);
  assert.equal(isManager({ name: "project-manager" }), false);
});

test("the kind of session the tab follows: manager, plan with its slug, else task", () => {
  assert.deepEqual(sessionKindOf({ labels: { "backlog.agent": "project-manager" } }), { kind: "manager", slug: null });
  assert.deepEqual(sessionKindOf({ argv: ["x /backlog-herdr:execute-plan +my-plan"] }, ["Some title"]), { kind: "plan", slug: "my-plan" });
  assert.deepEqual(sessionKindOf({ argv: [] }, [null, "my-plan:execute-plan"]), { kind: "plan", slug: "my-plan" });
  assert.deepEqual(sessionKindOf({ argv: ["claude"] }, ["goofy-newton"]), { kind: "task", slug: null });
  assert.deepEqual(sessionKindOf(null), { kind: "task", slug: null });
});

test("Devbook follows nothing for a Notifications question with no live terminal", () => {
  const unlinked = { terminal: null, tab: null, from: "notifications", question: "q7", evidence: [] };
  assert.equal(followedAddress(unlinked, "t9", new Set(["t9"])), null);
});

test("Devbook still follows focus for any other pick without a terminal", () => {
  assert.equal(followedAddress({ terminal: null, from: "agents" }, "t9", new Set(["t9"])), "t9");
  assert.equal(followedAddress(null, "t9", new Set(["t9"])), "t9");
  assert.equal(followedAddress({ terminal: "t1", from: "notifications", question: "q7" }, "t9", new Set(["t1", "t9"])), "t1", "a linked question follows its terminal");
});

test("the Devbook tab follows a session newly picked in the menu, not the first one it showed", () => {
  const live = new Set(["t1", "t2"]);
  assert.equal(tabAddress({ terminal: "t2", tab: "b", from: "agents" }, null, "t1", live), "t2");
});

test("the Devbook tab follows nothing for a Notifications question with no live terminal", () => {
  const live = new Set(["t1", "t9"]);
  assert.equal(tabAddress({ terminal: null, tab: null, from: "notifications", question: "q7" }, "t9", "t1", live), null);
  assert.equal(tabAddress({ terminal: "t9", tab: "a", from: "notifications", question: "q7" }, null, "t1", live), "t9", "a linked question follows its terminal");
});

test("with nothing picked the Devbook tab follows focus, else keeps its session while it lives", () => {
  const live = new Set(["t1", "t3"]);
  assert.equal(tabAddress(null, "t3", "t1", live), "t3");
  assert.equal(tabAddress(null, null, "t1", live), "t1", "focus on the tool pane itself names no agent");
  assert.equal(tabAddress(null, null, "gone", live), null);
  assert.equal(tabAddress({ terminal: "gone", from: "agents" }, null, "t1", live), "t1", "a pick whose terminal ended falls back as Changes does");
});
