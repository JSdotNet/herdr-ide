// node --test plugins/backlog-herdr/mods/backlog-changes/changes.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  KEEP, added, baseRefOf, branchSource, choicesOf, countText, countStatus, deliveryText, followedAddress, followedSession, latestCwd, markedSent, normalisePath,
  noteOf, notesFor, partsOf, repositoryOf, requestOf, sessionCwd, sessionOf, worktreeOf,
  MANAGER_NOTE, PLAN_BRANCH, isManager, planBaseOf, planBranchOf, planSlugOf, planSource, planTagOf, roleOf, hasContent,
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
    claudeSession: "0b7c-transcript", entry: "aa0235cc-a197-474c-99f9-b7a7b9b0eb8d", role: "task", plan: null,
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

test("a plan session's tag: its tab titled <tag>:execute-plan, or execute-plan +<tag> in its launch argv", () => {
  assert.equal(planTagOf({ name: "+fix-x:execute-plan" }), "+fix-x");
  assert.equal(planTagOf({}, "fix-x:execute-plan"), "+fix-x", "the title passed wins over the name");
  assert.equal(planTagOf({ argv: ["pwsh", "-Command", "'/backlog-desktop:execute-plan +orchestrator-pm-roles branch'"] }), "+orchestrator-pm-roles", "backlog-desktop's form");
  assert.equal(planTagOf({ argv: ["claude", "/backlog-herdr:execute-plan +p2"] }), "+p2", "backlog-herdr's form");
  assert.equal(planTagOf({ name: "a task", argv: ["claude"] }), null);
  assert.equal(planTagOf(null), null);
  assert.equal(planSlugOf("+fix-x"), "fix-x");
  assert.equal(planSlugOf(null), null);
});

test("a project manager carries backlog.agent=project-manager; a plan and a task are told apart by the tag", () => {
  const manager = { labels: { "backlog.agent": "project-manager" } };
  assert.equal(isManager(manager), true);
  assert.equal(isManager({ labels: { "backlog.agent": "orchestrator" } }), false);
  assert.equal(roleOf(manager), "manager");
  assert.equal(roleOf({ argv: ["/backlog-desktop:execute-plan +p"] }), "plan");
  assert.equal(roleOf({ labels: {} }), "task");
  assert.equal(roleOf(null), "task");
  assert.equal(MANAGER_NOTE, "A project manager changes no files");
});

test("the session says which it is: a plan's slug from its tab title or argv, a manager's role", () => {
  const rows = [
    { address: "t22", cwd: "D:/w/plan", argv: ["pwsh", "/backlog-desktop:execute-plan +orchestrator-pm-roles branch"], labels: { "claude.session": "a15c" } },
    { address: "t20", cwd: "D:/Repos/Backlog", labels: { "backlog.agent": "project-manager" } },
  ];
  const plan = sessionOf({ terminal: "t22" }, [], rows);
  assert.equal(plan.role, "plan");
  assert.equal(plan.plan, "orchestrator-pm-roles");
  assert.equal(sessionOf({ terminal: "t20" }, [], rows).role, "manager");
  assert.equal(sessionOf({ terminal: "t20" }, [], rows).plan, null);
  assert.equal(sessionOf({ terminal: "t22" }, [], [{ address: "t22" }], () => "p9:execute-plan").plan, "p9", "the tab's title, when given");
  assert.equal(followedSession({ terminal: "t22" }, null, [], rows, () => null).plan, "orchestrator-pm-roles");
});

test("the plan's branch: plan/{slug} on origin, or the repository's integrationBranch pattern", () => {
  assert.equal(PLAN_BRANCH, "plan/{slug}");
  assert.equal(planBranchOf("fix-x"), "refs/remotes/origin/plan/fix-x");
  assert.equal(planBranchOf("fix-x", { integrationBranch: "integration/{slug}-work" }), "refs/remotes/origin/integration/fix-x-work");
  assert.equal(planBranchOf("fix-x", { integrationBranch: "" }), "refs/remotes/origin/plan/fix-x", "an empty key is the default");
  assert.equal(planBranchOf("fix-x", { integrationBranch: 7 }), "refs/remotes/origin/plan/fix-x", "a key that is not text is the default");
  assert.equal(planBranchOf("fix-x", { integrationBranch: "{ticket}/{slug}" }), null, "a ticket the pane cannot know");
  assert.equal(planBranchOf("fix-x", { integrationBranch: "plan/latest" }), null, "a pattern without {slug}");
  assert.equal(planBranchOf(null), null);
});

test("the plan's base: origin's HEAD, else origin/main, never a pull request's", () => {
  assert.equal(planBaseOf({ originHead: "refs/remotes/origin/develop", exists: () => true }), "refs/remotes/origin/develop");
  assert.equal(planBaseOf({ originHead: null }), "refs/remotes/origin/main");
  assert.equal(planBaseOf({ originHead: "refs/remotes/origin/gone", exists: (r) => r !== "refs/remotes/origin/gone" }), "refs/remotes/origin/main");
  assert.equal(planBaseOf({ originHead: null, exists: () => false }), null);
});

test("the plan part's source compares the plan branch with its base, the branch kind the pane already draws", () => {
  assert.deepEqual(planSource({ branch: "refs/remotes/origin/plan/x", base: "refs/remotes/origin/main" }),
    { kind: "branch", branch: "refs/remotes/origin/plan/x", base: "refs/remotes/origin/main" });
  assert.equal(planSource({ branch: null, base: "refs/remotes/origin/main" }), null);
  assert.equal(planSource({ branch: "refs/remotes/origin/plan/x", base: null }), null);
  assert.equal(planSource({ branch: "refs/remotes/origin/main", base: "refs/remotes/origin/main" }), null, "the base itself");
});

test("a plan session's parts: Plan beside the others, shown first when nothing is uncommitted", () => {
  const base = "refs/remotes/origin/main";
  const parts = partsOf({ work: 0, branch: null, base: null, plan: 4 });
  assert.deepEqual(parts, {
    parts: [{ kind: "work", count: 0, label: "Uncommitted · 0" }, { kind: "plan", count: 4, label: "Plan · 4" }],
    preferred: "plan",
  });
  assert.equal(partsOf({ work: 0, branch: 3, base, plan: 4 }).preferred, "plan", "the plan over the checkout's own branch");
  assert.deepEqual(partsOf({ work: 0, branch: 3, base, plan: 4 }).parts.map((p) => p.kind), ["work", "branch", "plan"]);
  assert.equal(partsOf({ work: 2, branch: null, base: null, plan: 4 }).preferred, "work", "uncommitted files still first");
  assert.equal(partsOf({ work: 0, branch: null, base: null, plan: 0 }).preferred, "plan", "an empty plan is still the plan's");
  assert.deepEqual(partsOf({ work: 0, branch: null, base: null, plan: null }).parts.map((p) => p.kind), ["work"], "no plan branch yet");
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

// ---- a walkthrough step's jump (REVIEW_JUMP)

test("a jump marks its lines on the side it names, and scrolls to the first", async () => {
  const { jumpRows, rowMarked } = await import("./changes.js");
  const diff = await import("./diff.js");
  // Line 17 replaced by two lines; line 40 removed further down.
  const patch = "@@ -15,4 +15,5 @@ class SignIn\n var guest = 1;\n context();\n-var basket = Basket.Empty(account);\n+await baskets.Delete(guest);\n+await baskets.Save(merged);\n done();\n@@ -38,3 +39,2 @@\n a();\n-b();\n c();\n";
  const parsed = diff.parse(patch, true);
  const unified = diff.unified(parsed), split = diff.split(parsed);
  const texts = (rows, marked, pick) => [...marked].map((i) => pick(rows[i]));
  const added = jumpRows(unified, { start: 17, end: 18, side: "new" });
  assert.deepEqual(texts(unified, added.marked, (r) => `${r.kind}${r.text}`), ["+await baskets.Delete(guest);", "+await baskets.Save(merged);"]);
  assert.equal(unified[added.first].text, "await baskets.Delete(guest);");
  const removed = jumpRows(unified, { start: 17, end: 17, side: "old" });
  assert.deepEqual(texts(unified, removed.marked, (r) => `${r.kind}${r.text}`), ["-var basket = Basket.Empty(account);"]);
  assert.deepEqual(texts(unified, jumpRows(unified, { start: 39, end: 39, side: "old" }).marked, (r) => `${r.kind}${r.text}`), ["-b();"]);
  // Side by side: the half on the jump's side.
  const left = jumpRows(split, { start: 17, end: 17, side: "old" }, true);
  assert.deepEqual(texts(split, left.marked, (r) => r.left.text), ["var basket = Basket.Empty(account);"]);
  const right = jumpRows(split, { start: 17, end: 18, side: "new" }, true);
  assert.deepEqual(texts(split, right.marked, (r) => r.right.text), ["await baskets.Delete(guest);", "await baskets.Save(merged);"]);
  // Nothing drawn there, no lines, or a header: nothing marked.
  assert.equal(jumpRows(unified, { start: 90, end: 95, side: "new" }).first, -1);
  assert.equal(jumpRows(unified, { file: "a.png" }).first, -1);
  assert.equal(rowMarked({ kind: "hunk", old: 17, next: 17 }, { start: 17, end: 17, side: "new" }), false);
});

// ---- a picked remark under its line, and a remark of your own

test("a picked remark is drawn under its line, its words never a line of code", async () => {
  const { withRemark, remarkLines } = await import("./changes.js");
  const rows = [{ kind: " ", old: 16, next: 16, text: "a" }, { kind: "-", old: 17, next: null, text: "b" }, { kind: "+", old: null, next: 17, text: "c" }, { kind: " ", old: 18, next: 18, text: "d" }];
  const remark = { id: "r1", kind: "Problem", text: "Save first, then delete.", decision: null, line: 17, side: "new" };
  const out = withRemark(rows, { start: 17, end: 17, side: "new", remark }, false, 80);
  assert.deepEqual(out.map((r) => r.kind), [" ", "-", "+", "remark", "remark", " "]);
  assert.deepEqual(out.slice(3, 5).map((r) => [r.head, r.words, r.text]), [[true, "Problem on line 17, to decide", undefined], [false, "Save first, then delete.", undefined]]);
  const old = withRemark(rows, { start: 17, end: 17, side: "old", remark: { ...remark, side: "old", decision: "rejected" } });
  assert.deepEqual(old.map((r) => r.kind), [" ", "-", "remark", "remark", "+", " "]);
  assert.equal(old[2].words, "Problem on removed line 17, rejected");
  // No remark, or its line not drawn: the rows as they are.
  assert.equal(withRemark(rows, { start: 17, end: 17, side: "new" }), rows);
  assert.equal(withRemark(rows, { start: 90, end: 90, side: "new", remark }), rows);
  assert.deepEqual(remarkLines("one two three four", 9), ["one two", "three", "four"]);
});

test("a remark of your own is added through remarks.mjs, never as a change note", async () => {
  const { ownRemarkArgs } = await import("./changes.js");
  assert.deepEqual(ownRemarkArgs({ review: "acme/webshop#412", path: "Basket/MergeBasket.cs", choice: { side: "old", line: 29 }, kind: "Question", text: " Why? ", head: "abc" }),
    ["add", "--repository", "acme/webshop", "--number", "412", "--kind", "Question", "--file", "Basket/MergeBasket.cs", "--line", "29", "--side", "old", "--head", "abc", "--text", "Why?"]);
  assert.throws(() => ownRemarkArgs({ review: "acme/webshop", path: "a", choice: { line: 1 }, kind: "Problem", text: "x" }), /names no pull request/);
  assert.throws(() => ownRemarkArgs({ review: "a/b#1", path: "a", choice: { line: 1 }, kind: "Nit", text: "x" }), /kind is one of/);
  assert.throws(() => ownRemarkArgs({ review: "a/b#1", path: "a", choice: { line: 1 }, kind: "Problem", text: "" }), /text is empty/);
});
