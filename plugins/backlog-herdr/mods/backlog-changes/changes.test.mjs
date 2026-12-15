// node --test plugins/backlog-herdr/mods/backlog-changes/changes.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  KEEP, added, baseRefOf, branchSource, choicesOf, countText, countStatus, deliveryText, followedAddress, followedSession, latestCwd, markedSent, normalisePath,
  noteOf, notesFor, partsOf, repositoryOf, requestOf, sessionCwd, sessionOf, worktreeOf, hasContent
} from "./changes.js";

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

test("the pane follows the menu's pick while it is live, else the focused tab's agent", () => {
  const live = new Set(["t7", "t9"]);
  assert.equal(followedAddress({ terminal: "t9" }, "t7", live), "t9");
  assert.equal(followedAddress(null, "t7", live), "t7", "nothing picked: the focused agent");
  assert.equal(followedAddress({ terminal: "gone" }, "t7", live), "t7", "a pick whose terminal is gone");
  assert.equal(followedAddress(null, null, live), null);
});

test("with nothing picked the followed session is the focused agent's, with its folder and labels", () => {
  const session = followedSession(null, "t7", panes, terminals);
  assert.equal(session.terminal, "t7");
  assert.equal(session.cwd, "D:/worktrees/herdr/Backlog/entry-16");
  assert.equal(session.claudeSession, "0b7c-transcript");
  assert.equal(followedSession({ terminal: "t9", tab: "tab-5" }, "t7", panes, terminals).tab, "tab-5", "a live pick wins");
  assert.equal(followedSession(null, null, panes, terminals), null);
});

test("a folder as Git Bash writes it reads as the Windows folder; others keep their drive and lose a trailing slash", () => {
  assert.equal(normalisePath("/d/worktrees/herdr/Backlog/claude-can-we-solve-this"), "D:/worktrees/herdr/Backlog/claude-can-we-solve-this");
  assert.equal(normalisePath("/c"), "C:/");
  assert.equal(normalisePath("D:\\worktrees\\claude\\x\\"), "D:/worktrees/claude/x");
  assert.equal(normalisePath("/home/you/src"), "/home/you/src", "a real POSIX folder stays");
  assert.equal(normalisePath(""), null);
  assert.equal(normalisePath(null), null);
});

test("the session's folder: its transcript's latest cwd, then its sessions file's, then the pane's", () => {
  assert.equal(worktreeOf({ transcriptCwd: "/d/w/x/.claude/worktrees/flow", sessionCwd: "D:/w/x", paneCwd: "D:/w/x" }), "D:/w/x/.claude/worktrees/flow");
  assert.equal(worktreeOf({ transcriptCwd: null, sessionCwd: "D:\\w\\y", paneCwd: "D:/w/x" }), "D:/w/y");
  assert.equal(worktreeOf({ transcriptCwd: "", sessionCwd: undefined, paneCwd: "D:/w/x" }), "D:/w/x");
  assert.equal(worktreeOf({}), null);
});

test("the latest cwd is the last main-thread line's, never a sub-agent's, and a torn first line is skipped", () => {
  const text = [
    '{"cwd":"/d/w/x/sr',
    JSON.stringify({ type: "user", cwd: "/d/w/x" }),
    JSON.stringify({ type: "assistant", cwd: "/d/w/x/.claude/worktrees/flow" }),
    JSON.stringify({ type: "assistant", isSidechain: true, cwd: "/d/elsewhere" }),
    "",
  ].join("\n");
  assert.equal(latestCwd(text), "/d/w/x/.claude/worktrees/flow");
  assert.equal(latestCwd("not json\n"), null);
});

test("the sessions file that names the transcript gives its cwd", () => {
  const files = [{ pid: 1, sessionId: "other", cwd: "D:/a" }, { pid: 2, sessionId: "0b7c-transcript", cwd: "D:/b" }, null];
  assert.equal(sessionCwd(files, "0b7c-transcript"), "D:/b");
  assert.equal(sessionCwd(files, "none"), null);
  assert.equal(sessionCwd(files, null), null);
});

test("the base: the pull request's base on origin, else origin's HEAD, else origin/main; a ref that does not resolve is passed over", () => {
  assert.equal(baseRefOf({ prBase: "plan/x", originHead: "refs/remotes/origin/main" }), "refs/remotes/origin/plan/x");
  assert.equal(baseRefOf({ prBase: null, originHead: "refs/remotes/origin/develop" }), "refs/remotes/origin/develop");
  assert.equal(baseRefOf({}), "refs/remotes/origin/main");
  const exists = (ref) => ref !== "refs/remotes/origin/gone";
  assert.equal(baseRefOf({ prBase: "gone", originHead: "refs/remotes/origin/main", exists }), "refs/remotes/origin/main");
  assert.equal(baseRefOf({ exists: () => false }), null);
});

test("the branch part compares the branch with its base, but not on the base itself or on a detached HEAD", () => {
  assert.deepEqual(branchSource({ head: "claude/x", base: "refs/remotes/origin/main" }), { kind: "branch", branch: "refs/heads/claude/x", base: "refs/remotes/origin/main" });
  assert.equal(branchSource({ head: "main", base: "refs/remotes/origin/main" }), null, "on the base branch");
  assert.equal(branchSource({ head: null, base: "refs/remotes/origin/main" }), null, "detached");
  assert.equal(branchSource({ head: "claude/x", base: null }), null, "no base");
});

test("git status -z counts each changed or new file once, a rename's old name not again", () => {
  assert.equal(countStatus(" M a.js\0?? b.js\0A  c.js\0"), 3);
  assert.equal(countStatus("R  new.js\0old.js\0 M d.js\0"), 2);
  assert.equal(countStatus(""), 0);
});

test("the parts: uncommitted and the branch against its base, each counted; the uncommitted ones first unless there are none", () => {
  const base = "refs/remotes/origin/main";
  assert.deepEqual(partsOf({ work: 2, branch: 5, base }), {
    parts: [{ kind: "work", count: 2, label: "Uncommitted · 2" }, { kind: "branch", count: 5, label: "Branch vs origin/main · 5" }],
    preferred: "work",
  });
  assert.equal(partsOf({ work: 0, branch: 5, base }).preferred, "branch", "all committed: the committed diff");
  assert.deepEqual(partsOf({ work: 0, branch: null, base: null }), { parts: [{ kind: "work", count: 0, label: "Uncommitted · 0" }], preferred: "work" }, "on the base: uncommitted only");
});

test("Changes follows nothing for a Notifications question with no live terminal", () => {
  const unlinked = { terminal: null, tab: null, from: "notifications", question: "q7", evidence: [] };
  assert.equal(followedAddress(unlinked, "t9", new Set(["t9"])), null);
});

test("Changes still follows focus for any other pick without a terminal", () => {
  assert.equal(followedAddress({ terminal: null, from: "agents" }, "t9", new Set(["t9"])), "t9");
  assert.equal(followedAddress(null, "t9", new Set(["t9"])), "t9");
  assert.equal(followedAddress({ terminal: "t1", from: "notifications", question: "q7" }, "t9", new Set(["t1", "t9"])), "t1", "a linked question follows its terminal");
});

test("Changes reads no session for a Notifications question with no live terminal", () => {
  const unlinked = { terminal: null, tab: null, from: "notifications", question: "q7" };
  assert.equal(followedSession(unlinked, "t9", [{ terminal: "t9", tab: "a", cwd: "D:/w" }], [{ address: "t9", state: "idle" }]), null);
});

test("Changes has content when the checkout has uncommitted or branch files", () => {
  assert.equal(hasContent(partsOf({ work: 2, branch: 0, base: "refs/remotes/origin/main" })), true);
  assert.equal(hasContent(partsOf({ work: 0, branch: 3, base: "refs/remotes/origin/main" })), true);
});

test("Changes has none for a clean checkout level with its base, and unknown before it is read", () => {
  assert.equal(hasContent(partsOf({ work: 0, branch: 0, base: "refs/remotes/origin/main" })), false);
  assert.equal(hasContent(partsOf({ work: 0, branch: null, base: null })), false);
  assert.equal(hasContent(null), null);
});
