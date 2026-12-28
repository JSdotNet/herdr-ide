// node --test sessions.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PERMISSION_MODE, DEFAULT_ROOT, PENDING_STARTS, PERMISSION_MODES, RECENT_LIMIT, SHAPING_PREFIXES, UNREAD, addPendingStart, askedFolder,
  DEFAULT, MODELS, attachmentFolders, branchFrom, launchChoiceFrom, launchChoiceText, branchProblem, defaultFolder, effortLabel, folderChoices, greeting, loginEmail, loginFile, modeDescription, modeLabel, projectChoices, usableRepositories, modelLabel, sessionNameFrom, menuFor, newTranscriptId, rememberFolder, repositoryOf,
  shapingName, slugOf, spaceAfter, startArguments, unreadList, withUnread, worktreePlan, worktreeRoot,
} from "./sessions.js";
import { MODELS as MODEL_NAMES, modelName } from "./models.js";
import { attachmentsFrom, composeMessage } from "./attachments.js";
import { insertAt } from "./composer.js";

test("a folder's repository: git's common dir first, else the worktree layouts, else the folder", () => {
  assert.equal(repositoryOf("D:/x/y", "D:/Repos/Backlog/.git"), "Backlog");
  assert.equal(repositoryOf("D:\\worktrees\\herdr\\Backlog\\herdr-ide-13"), "Backlog");
  assert.equal(repositoryOf("D:/Repos/Backlog/.claude/worktrees/elated-bohr"), "Backlog");
  assert.equal(repositoryOf("D:/Repos/Brain/"), "Brain");
  assert.equal(repositoryOf(null), null);
});

test("folders: clones first, then live sessions', then recent starts, once each, capped", () => {
  const choices = folderChoices({
    clones: [{ folder: "D:\\Repos\\Backlog", repository: "Backlog" }, { folder: "D:/Repos/Brain", repository: "Brain" }],
    liveFolders: ["D:/worktrees/herdr/Backlog/fix-1", "d:/repos/backlog/", { folder: "D:/x/odd", repository: "Odd" }],
    recent: ["D:/Repos/Brain", "C:\\Users\\me\\notes", "D:/worktrees/herdr/Backlog/FIX-1"],
  });
  assert.deepEqual(choices.map((c) => [c.kind, c.folder, c.label]), [
    ["clone", "D:/Repos/Backlog", "Backlog"],
    ["clone", "D:/Repos/Brain", "Brain"],
    ["live", "D:/worktrees/herdr/Backlog/fix-1", "Backlog"],
    ["live", "D:/x/odd", "Odd"],
    ["recent", "C:/Users/me/notes", "notes"],
  ]);
  assert.equal(choices[2].detail, "D:/worktrees/herdr/Backlog/fix-1", "a worktree shows under its repository, its path beside");
  assert.equal(folderChoices({ recent: ["a/1", "a/2", "a/3"], limit: 2 }).length, 2);
  assert.equal(folderChoices({ recent: ["D:/A", "D:/a"], windows: false }).length, 2, "case counts off Windows");
  assert.deepEqual(folderChoices({}), []);
  assert.deepEqual(folderChoices({ clones: [null, ""], liveFolders: [undefined], recent: [" "] }), []);
});

test("a recent folder: most recent first, once, forward slashes, capped", () => {
  assert.deepEqual(rememberFolder(["D:/a", "D:/b"], "D:\\b\\"), ["D:/b", "D:/a"]);
  assert.deepEqual(rememberFolder(["D:/A"], "d:/a"), ["d:/a"]);
  assert.deepEqual(rememberFolder(null, "D:/a"), ["D:/a"]);
  assert.deepEqual(rememberFolder(["D:/a"], ""), ["D:/a"]);
  assert.deepEqual(rememberFolder([], "D:\\"), ["D:/"], "a drive root keeps its slash");
  const many = Array.from({ length: RECENT_LIMIT }, (_, i) => `D:/f${i}`);
  const next = rememberFolder(many, "D:/new");
  assert.equal(next.length, RECENT_LIMIT);
  assert.equal(next[0], "D:/new");
  assert.equal(next.at(-1), `D:/f${RECENT_LIMIT - 2}`);
  assert.deepEqual(rememberFolder(["D:/a", "D:/b", "D:/c"], "D:/d", 2), ["D:/d", "D:/a"]);
});

test("the worktree root: BACKLOG_HERDR_WORKTREES when set, else the orchestrator's", () => {
  assert.equal(DEFAULT_ROOT, "D:/worktrees/herdr");
  assert.equal(worktreeRoot(""), DEFAULT_ROOT);
  assert.equal(worktreeRoot(null), DEFAULT_ROOT);
  assert.equal(worktreeRoot("  E:\\wt\\herdr\\ \r\n"), "E:/wt/herdr");
});

test("a branch name git takes, and its folder's slug", () => {
  assert.equal(branchProblem("claude/new-session"), null);
  for (const bad of ["", "  ", "has space", "-lead", "/lead", "trail/", "a..b", "a//b", "x.lock", "dot.", "a~b", "a^b", "a:b", "a?b", "a*b", "a[b", "a\\b", "a@{b", "@"]) {
    assert.ok(branchProblem(bad), `${JSON.stringify(bad)} is no branch`);
  }
  assert.equal(slugOf("claude/new-session"), "claude-new-session");
  assert.equal(slugOf("feat/Ünïcode_1.2"), "feat-Ünïcode_1.2");
});

test("a worktree plan: git -C <clone> worktree add -b <branch> <root>/<repo>/<slug>", () => {
  assert.deepEqual(worktreePlan({ clone: "D:\\Repos\\Backlog", repository: "Backlog", branch: "claude/menu", root: "D:/worktrees/herdr" }), {
    folder: "D:/worktrees/herdr/Backlog/claude-menu",
    args: ["-C", "D:/Repos/Backlog", "worktree", "add", "-b", "claude/menu", "D:/worktrees/herdr/Backlog/claude-menu"],
  });
  assert.throws(() => worktreePlan({ clone: "D:/Repos/Backlog", repository: "Backlog", branch: "bad name", root: DEFAULT_ROOT }), /branch/i);
  assert.throws(() => worktreePlan({ clone: null, repository: "Backlog", branch: "ok", root: DEFAULT_ROOT }), /clone/i);
  assert.throws(() => worktreePlan({ clone: "D:/Repos/Backlog", repository: "", branch: "ok", root: DEFAULT_ROOT }), /repository/i);
});

const ID = "11111111-2222-4333-8444-555555555555";
const BASE = { folder: "D:\\Repos\\Backlog", launcher: "C:/h/bin/start-claude.ps1", transcriptId: ID };
const LAUNCH = ["pwsh", "-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "C:/h/bin/start-claude.ps1", "--session-id", ID];

test("start: the launcher on a named conversation in auto, the folder, focused, no name or task unless given", () => {
  assert.deepEqual(startArguments(BASE), {
    folder: "D:/Repos/Backlog",
    argv: [...LAUNCH, "--permission-mode", "auto"],
    focus: true,
  });
});

test("start: each setting maps onto its flag in a fixed order; Default adds none", () => {
  const args = startArguments({ ...BASE, name: "  PLAN: menu  ", permissionMode: "plan", model: "opus", effort: "high", task: "  do it\n" });
  assert.deepEqual(args, {
    name: "PLAN: menu",
    folder: "D:/Repos/Backlog",
    argv: [...LAUNCH, "--permission-mode", "plan", "--model", "opus", "--effort", "high"],
    task: "do it",
    focus: true,
  });
  assert.deepEqual(startArguments({ ...BASE, model: "default", effort: "default" }).argv, [...LAUNCH, "--permission-mode", "auto"]);
  assert.deepEqual(startArguments({ ...BASE, model: "", effort: null, name: "", task: "  " }).argv, [...LAUNCH, "--permission-mode", "auto"]);
  for (const mode of ["acceptEdits", "plan", "auto", "manual", "dontAsk"]) {
    assert.equal(startArguments({ ...BASE, permissionMode: mode }).argv.at(-1), mode);
  }
  for (const model of ["opus", "fable", "sonnet", "haiku"]) assert.equal(startArguments({ ...BASE, model }).argv.at(-1), model);
  for (const effort of ["low", "medium", "high", "xhigh", "max"]) assert.equal(startArguments({ ...BASE, effort }).argv.at(-1), effort);
});

test("start: the account picked runs Claude under its config folder, --config-dir before the mode; Default adds none", () => {
  assert.deepEqual(startArguments({ ...BASE, configDir: "D:/claude-work" }).argv, [...LAUNCH, "--config-dir", "D:/claude-work", "--permission-mode", "auto"]);
  assert.deepEqual(startArguments({ ...BASE, configDir: null }).argv, [...LAUNCH, "--permission-mode", "auto"]);
});

test("start: an unknown value is refused, never passed on", () => {
  assert.throws(() => startArguments({ ...BASE, permissionMode: "yolo" }), /permission mode/i);
  assert.throws(() => startArguments({ ...BASE, permissionMode: "default" }), /permission mode/i);
  // start-claude.ps1 refuses bypassPermissions (exit 2), so the dialog never offers or passes it.
  assert.throws(() => startArguments({ ...BASE, permissionMode: "bypassPermissions" }), /permission mode/i);
  assert.throws(() => startArguments({ ...BASE, model: "gpt" }), /model/i);
  assert.throws(() => startArguments({ ...BASE, effort: "--print" }), /effort/i);
  assert.throws(() => startArguments({ ...BASE, folder: "" }), /folder/i);
  assert.throws(() => startArguments({ ...BASE, launcher: null }), /launcher/i);
  assert.throws(() => startArguments({ ...BASE, transcriptId: "not-a-uuid" }), /transcript/i);
});

test("start: each added folder becomes one --add-dir before the settings, in order, normalised like the folder", () => {
  const args = startArguments({ ...BASE, model: "opus", addDirs: ["D:\\Repos\\Brain\\", "C:/My Files/notes", "//server/share/x"] });
  assert.deepEqual(args.argv, [
    ...LAUNCH, "--add-dir", "D:/Repos/Brain", "--add-dir", "C:/My Files/notes", "--add-dir", "//server/share/x",
    "--permission-mode", "auto", "--model", "opus",
  ]);
  assert.deepEqual(startArguments({ ...BASE, addDirs: ["D:\\"] }).argv.slice(LAUNCH.length, LAUNCH.length + 2), ["--add-dir", "D:/"]);
});

test("start: the first message herdr puts after the arguments never follows a folder's list", () => {
  const { argv, task } = startArguments({ ...BASE, addDirs: ["D:/Repos/Brain"], task: "Fix it" });
  assert.equal(task, "Fix it");
  assert.notEqual(argv.at(-2), "--add-dir");
});

test("start: no --add-dir when no folder is added", () => {
  const plain = [...LAUNCH, "--permission-mode", "auto"];
  assert.deepEqual(startArguments({ ...BASE, addDirs: [] }).argv, plain);
  assert.deepEqual(startArguments({ ...BASE, addDirs: undefined }).argv, plain);
  assert.deepEqual(startArguments({ ...BASE, addDirs: null }).argv, plain);
});

test("start: an added folder that is not an absolute path is refused", () => {
  for (const bad of ["notes", "./notes", "..\\up", "D:notes", "", "   ", "--print"]) {
    assert.throws(() => startArguments({ ...BASE, addDirs: [bad] }), /added folder/i, bad);
  }
  assert.throws(() => startArguments({ ...BASE, addDirs: ["D:/ok", null] }), /added folder/i);
});

test("a transcript id is a version-4 UUID", () => {
  assert.match(newTranscriptId(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(newTranscriptId(() => 0), "00000000-0000-4000-8000-000000000000");
});

test("Move to Shaping: the prefix, a colon, then the name as a person reads it", () => {
  assert.deepEqual(SHAPING_PREFIXES, ["PLAN", "ARTIFACT", "DESIGN", "RESEARCH"]);
  assert.equal(shapingName("PLAN", "✳ fix the menu"), "PLAN: fix the menu");
  assert.equal(shapingName("RESEARCH", "PLAN: herdr menus"), "RESEARCH: herdr menus", "an earlier prefix gives way");
  assert.equal(shapingName("DESIGN", "+PLAN orca"), "DESIGN: orca");
  assert.equal(shapingName("ARTIFACT", "PLANNING week"), "ARTIFACT: PLANNING week", "PLANNING is no prefix");
  assert.equal(shapingName("ARTIFACT", ""), "ARTIFACT");
  assert.equal(shapingName("PLAN", "PLAN"), "PLAN");
  assert.throws(() => shapingName("CHECK", "x"), /prefix/i);
  assert.throws(() => shapingName("+PLAN", "x"), /prefix/i);
});

const row = { address: "t5", tab: "tab-5", title: "✳ fix the menu" };

test("the session menu: Rename, Move to Shaping, Mark as unread, Archive, each herdr's command", () => {
  const items = menuFor(row, { address: "t5", labels: { "claude.session": "s" } }, { from: "projects", unread: [] });
  assert.deepEqual(items.map((i) => i.id), ["rename", "shaping", "unread", "archive"]);
  assert.deepEqual([items[0].command, items[0].args], ["tab.rename", { id: "tab-5" }]);
  assert.deepEqual(items[1].items.map((i) => [i.label, i.command, i.args]), [
    ["PLAN", "tab.rename", { id: "tab-5", name: "PLAN: fix the menu" }],
    ["ARTIFACT", "tab.rename", { id: "tab-5", name: "ARTIFACT: fix the menu" }],
    ["DESIGN", "tab.rename", { id: "tab-5", name: "DESIGN: fix the menu" }],
    ["RESEARCH", "tab.rename", { id: "tab-5", name: "RESEARCH: fix the menu" }],
  ]);
  assert.deepEqual([items[2].label, items[2].unread], ["Mark as unread", true]);
  assert.deepEqual([items[3].label, items[3].command, items[3].args], ["Archive", "tab.close", { id: "tab-5" }]);
});

test("the session menu: an unread row offers Mark as read; a Shaping row no Move to Shaping", () => {
  const unread = menuFor(row, { address: "t5" }, { from: "projects", unread: ["t5"] });
  assert.deepEqual(unread.find((i) => i.id === "read")?.unread, false);
  assert.equal(unread.find((i) => i.id === "unread"), undefined);
  const shaping = menuFor(row, { address: "t5" }, { from: "shaping" });
  assert.deepEqual(shaping.map((i) => i.id), ["rename", "unread", "archive"]);
});

test("the session menu: none for a long-running agent or a project manager, whatever mod draws it", () => {
  assert.equal(menuFor(row, { address: "t5", labels: { "backlog.agent": "orchestrator" } }, { from: "projects" }), null);
  assert.equal(menuFor(row, { address: "t5", labels: { "backlog.agent": "project-manager" } }, { from: "shaping" }), null);
  assert.equal(menuFor(row, { address: "t5" }, { from: "agents" }), null);
  assert.equal(menuFor(null, null, {}), null);
  // A row whose tab is gone keeps only the unread mark.
  assert.deepEqual(menuFor({ address: "t9" }, { address: "t9" }, { from: "projects" }).map((i) => i.id), ["unread"]);
});

test("the unread marks: a list of terminal addresses, kept to the live ones", () => {
  assert.equal(UNREAD, "backlog.unread");
  assert.deepEqual(unreadList(["t1", 3, null, "t1", "t2"]), ["t1", "t2"]);
  assert.deepEqual(unreadList({ not: "a list" }), []);
  assert.deepEqual(withUnread(["t1"], "t2", true), ["t1", "t2"]);
  assert.deepEqual(withUnread(["t1", "t2"], "t1", false), ["t2"]);
  assert.deepEqual(withUnread(["t1"], "t1", true), ["t1"]);
  assert.deepEqual(withUnread(["gone", "t1"], "t2", true, new Set(["t1", "t2"])), ["t1", "t2"]);
});

test("a Browse… folder leads the list and outlives the cap", () => {
  const clones = Array.from({ length: 14 }, (_, i) => ({ folder: `D:/Repos/r${i}`, repository: `r${i}` }));
  const choices = folderChoices({ picked: ["E:\\elsewhere"], clones, liveFolders: ["E:/elsewhere"] });
  assert.equal(choices.length, 12);
  assert.deepEqual([choices[0].kind, choices[0].folder], ["picked", "E:/elsewhere"]);
  assert.equal(choices.filter((c) => c.folder === "E:/elsewhere").length, 1);
});

test("Move to Shaping is not offered on a plan's sub-session or on a plan row", () => {
  const ids = (r, term) => menuFor(r, term, { from: "projects" }).map((i) => i.id);
  assert.deepEqual(ids(row, { address: "t5", parent: "t1", labels: { "backlog.entry": "e1" } }), ["rename", "unread", "archive"]);
  assert.deepEqual(ids(row, { address: "t5", labels: { "backlog.entry": "e1" } }), ["rename", "unread", "archive"]);
  assert.deepEqual(ids(row, { address: "t5", parent: "t1" }), ["rename", "unread", "archive"]);
  assert.deepEqual(ids({ ...row, plan: true }, { address: "t5" }), ["rename", "unread", "archive"]);
  assert.deepEqual(ids(row, { address: "t5" }), ["rename", "shaping", "unread", "archive"]);
});

test("a started session is handed on as a pending start, which backlog-projects claims", () => {
  assert.equal(PENDING_STARTS, "backlog.pendingStarts");
  const start = { transcriptId: ID, before: ["a", "b"], folder: "D:\\Repos\\Backlog", name: "PLAN: x", since: 5 };
  assert.deepEqual(addPendingStart(null, start), [{ transcriptId: ID, before: ["a", "b"], folder: "D:/Repos/Backlog", name: "PLAN: x", since: 5 }]);
  const other = { transcriptId: "22222222-2222-4333-8444-555555555555", before: [], folder: "D:/a", since: 6 };
  assert.deepEqual(addPendingStart([other, "junk"], start).map((s) => s.transcriptId), [other.transcriptId, ID]);
  assert.equal(addPendingStart([start], start).length, 1, "the same start once");
  assert.deepEqual(addPendingStart([], { ...start, name: "" }).at(0).name, null);
  assert.throws(() => addPendingStart([], { ...start, transcriptId: "nope" }), /transcript/i);
});

test("a session's name comes from its first message: a Shaping prefix kept, then its first words", () => {
  assert.equal(sessionNameFrom("Fix the menu column's right-click so it opens at the pointer"), "Fix the menu column's right-click so");
  assert.equal(sessionNameFrom("PLAN: a herdr menu for new sessions and more words here"), "PLAN: a herdr menu for new sessions");
  assert.equal(sessionNameFrom("research - how herdr draws popovers"), "research - how herdr draws popovers", "lower case is no prefix");
  assert.equal(sessionNameFrom("  first line\nsecond line"), "first line");
  assert.equal(sessionNameFrom("PLAN"), "PLAN");
  assert.equal(sessionNameFrom(""), null);
  assert.equal(sessionNameFrom("   \n "), null);
  assert.ok(sessionNameFrom("x".repeat(200)).length <= 60, "a long word is cut");
});

test("a worktree's branch comes from the first message, else a short generated name; git takes both", () => {
  assert.equal(branchFrom("Fix the menu column's right-click"), "claude/fix-the-menu-column-s");
  assert.equal(branchFrom("PLAN: herdr new session view"), "claude/herdr-new-session-view", "the prefix is no part of it");
  assert.equal(branchFrom("Ünïcode café ok"), "claude/ünïcode-café-ok");
  assert.equal(branchFrom("", () => 0), "claude/session-0000");
  assert.equal(branchFrom("!!! ???", () => 0.5), "claude/session-8888");
  for (const m of ["Fix the menu column's right-click", "a..b ~ c", "-x", "x.lock", "", "!!!"]) {
    assert.equal(branchProblem(branchFrom(m)), null, m);
  }
  assert.ok(branchFrom("word ".repeat(40)).length <= 48);
});

test("the chips name their setting as a person reads it", () => {
  assert.equal(modelLabel("default", "default"), "Default model");
  assert.equal(modelLabel("opus", "medium"), "Opus 5.6 · Medium");
  assert.equal(modelLabel("default", "high"), "Default model · High");
  assert.equal(modelLabel("sonnet", "default"), "Sonnet 5.6");
  assert.equal(modelLabel("opus", "medium", ["Opus 6"]), "Opus 6 · Medium");
  assert.equal(effortLabel("xhigh"), "Extra high");
  assert.equal(modeLabel("acceptEdits"), "Accept edits");
  assert.equal(modeLabel("dontAsk"), "Don't ask");
  assert.equal(modeLabel("auto"), "Auto");
});

test("the permission modes read as Claude Code's picker, from the most permission to the least", () => {
  assert.deepEqual(PERMISSION_MODES, ["auto", "acceptEdits", "manual", "plan", "dontAsk"]);
  assert.deepEqual(PERMISSION_MODES.map(modeLabel), ["Auto", "Accept edits", "Manual", "Plan", "Don't ask"]);
  assert.equal(modeDescription("acceptEdits"), "Edits and deletes project files without asking");
  for (const mode of PERMISSION_MODES) assert.ok(modeDescription(mode), `${mode} has a description`);
  assert.equal(DEFAULT_PERMISSION_MODE, "auto");
});

// ---- the project select: the list's repositories, then recent folders, then Browse

const REPOS = [
  { repository: "JSdotNet/Backlog", alias: "backlog", folder: "D:\\Repos\\Backlog", shown: true },
  { repository: "JSdotNet/Almanac", alias: "almanac", folder: "D:/Repos/Almanac", shown: false },
  { repository: "JSdotNet/Brain", alias: "brain", folder: null, shown: true },
  { repository: "JSdotNet/Zebra", alias: "zebra", folder: null, shown: true },
  { repository: "JSdotNet/Devbook", alias: "devbook", folder: "D:/Repos/Devbook/", shown: true },
];

test("the repositories offered skip the hidden ones and those with no clone folder, in the list's order", () => {
  assert.deepEqual(usableRepositories(REPOS).map((r) => r.alias), ["backlog", "devbook"]);
  assert.deepEqual(usableRepositories(null), []);
});

test("the project select lists the repositories by alias, owner/name beside, then the recent folders", () => {
  const choices = projectChoices({ repositories: REPOS, recent: ["D:/worktrees/herdr/Backlog/x", "E:/notes"] });
  assert.deepEqual(choices, [
    { folder: "D:/Repos/Backlog", label: "backlog", detail: "JSdotNet/Backlog", kind: "repository" },
    { folder: "D:/Repos/Devbook", label: "devbook", detail: "JSdotNet/Devbook", kind: "repository" },
    { folder: "D:/worktrees/herdr/Backlog/x", label: "Backlog", detail: "D:/worktrees/herdr/Backlog/x", kind: "recent" },
    { folder: "E:/notes", label: "notes", detail: "E:/notes", kind: "recent" },
  ]);
});

test("a recent folder that is a repository's clone is listed once, as the repository, whatever its spelling", () => {
  const choices = projectChoices({ repositories: REPOS, recent: ["d:\\repos\\backlog\\","D:/Repos/Devbook", "E:/notes", "e:/NOTES"] });
  assert.deepEqual(choices.map((c) => [c.kind, c.folder]), [
    ["repository", "D:/Repos/Backlog"],
    ["repository", "D:/Repos/Devbook"],
    ["recent", "E:/notes"],
  ]);
  const posix = projectChoices({ repositories: [{ repository: "o/a", alias: "a", folder: "/src/A", shown: true }], recent: ["/src/a", "/src/A"], windows: false });
  assert.deepEqual(posix.map((c) => c.folder), ["/src/A", "/src/a"], "case counts off Windows");
});

test("a folder picked with Browse comes before the recent ones, and the cap never drops a repository", () => {
  const choices = projectChoices({ repositories: REPOS, picked: ["F:\\picked"], recent: ["a/1", "a/2", "a/3"], limit: 2 });
  assert.deepEqual(choices.map((c) => [c.kind, c.folder]), [
    ["repository", "D:/Repos/Backlog"],
    ["repository", "D:/Repos/Devbook"],
    ["picked", "F:/picked"],
    ["recent", "a/1"],
  ]);
});

test("without a repository to offer the select falls back to the folders herdr knows", () => {
  assert.equal(projectChoices({ repositories: [], recent: ["E:/notes"] }), null, "no list yet");
  assert.equal(projectChoices({ repositories: undefined }), null);
  assert.equal(projectChoices({ repositories: [REPOS[1], REPOS[2]], recent: ["E:/notes"] }), null, "none shown with a clone");
});

test("the default is the last folder used while it is offered, else the first repository", () => {
  const choices = projectChoices({ repositories: REPOS, recent: ["E:/notes"] });
  assert.equal(defaultFolder(choices, "e:\\notes"), "E:/notes");
  assert.equal(defaultFolder(choices, "d:/repos/devbook/"), "D:/Repos/Devbook");
  assert.equal(defaultFolder(choices, "Z:/gone"), "D:/Repos/Backlog");
  assert.equal(defaultFolder(choices, null), "D:/Repos/Backlog");
  assert.equal(defaultFolder([{ folder: "E:/notes", kind: "recent" }], null), "E:/notes", "no repository: the first offered");
  assert.equal(defaultFolder([], "E:/notes"), null);
  assert.equal(defaultFolder(choices, "E:/NOTES", false), "D:/Repos/Backlog", "case counts off Windows");
});

test("start with attachments: the task carries their lines; the name and branch come from the text alone", () => {
  const text = "Fix the header";
  const task = composeMessage(text, attachmentsFrom(["C:\\T\\backlog-herdr\\x\\paste-1.png", "D:/specs/a.md"]));
  const args = startArguments({ ...BASE, name: sessionNameFrom(text), task });
  assert.equal(args.task, "Fix the header\n[Image: C:\\T\\backlog-herdr\\x\\paste-1.png]\n[File: D:/specs/a.md]");
  assert.equal(args.name, "Fix the header");
  assert.equal(branchFrom(text), "claude/fix-the-header");
  // Attachments alone: no name, a spare branch, the lines the whole first message.
  const bare = startArguments({ ...BASE, name: sessionNameFrom(""), task: composeMessage("", attachmentsFrom(["D:/specs/a.md"])) });
  assert.equal(bare.name, undefined);
  assert.equal(bare.task, "[File: D:/specs/a.md]");
});

test("attachment folders kept: every tab, every labelled conversation, the pending starts and the one being drafted", () => {
  const keep = attachmentFolders({
    spaces: [{ tabs: [{ id: "t1" }, { id: "t:2" }] }, { tabs: null }],
    terminals: [{ labels: { "claude.session": ID } }, { labels: null }, null],
    pending: [{ transcriptId: "22222222-2222-4333-8444-555555555555" }, "junk"],
    drafting: "33333333-2222-4333-8444-555555555555",
  });
  assert.deepEqual([...keep].sort(), ["22222222-2222-4333-8444-555555555555", "33333333-2222-4333-8444-555555555555", ID, "t1", "t_2"].sort());
  assert.equal(attachmentFolders({}).size, 0);
});

test("an insert leaves a space after it on its own line: steps over a space, else puts one in", () => {
  // The caret at the end of "fix this", a line break after it: the reference keeps the caret on that line.
  assert.deepEqual(spaceAfter(insertAt("fix this\nthen that", 8, "@a.png")), { text: "fix this @a.png \nthen that", caret: 16 });
  assert.deepEqual(spaceAfter(insertAt("fix this", 8, "@a.png")), { text: "fix this @a.png ", caret: 16 });
  assert.deepEqual(spaceAfter(insertAt("fix  this", 4, "@a.png")), { text: "fix @a.png this", caret: 11 });
  assert.deepEqual(spaceAfter(insertAt("", 0, "/plugin:skill")), { text: "/plugin:skill ", caret: 14 });
});

test("the launch choice read back: each of model, effort and mode kept only when valid, else its default", () => {
  const fallback = { model: DEFAULT, effort: DEFAULT, mode: DEFAULT_PERMISSION_MODE };
  assert.deepEqual(launchChoiceFrom('{"model":"sonnet","effort":"high","mode":"plan"}'), { model: "sonnet", effort: "high", mode: "plan" });
  assert.deepEqual(launchChoiceFrom('{"model":"default","effort":"default","mode":"dontAsk"}'), { model: DEFAULT, effort: DEFAULT, mode: "dontAsk" });
  assert.deepEqual(launchChoiceFrom('{"model":"gpt","effort":9,"mode":"bypassPermissions"}'), fallback);
  assert.deepEqual(launchChoiceFrom('{"model":"opus"}'), { ...fallback, model: "opus" });
  assert.equal(launchChoiceFrom('{"mode":"yolo"}').mode, "auto");
  assert.equal(launchChoiceFrom('{"mode":"acceptEdits"}').mode, "acceptEdits");
  for (const text of [null, undefined, "", "not json", "[]", "null", "7"]) assert.deepEqual(launchChoiceFrom(text), fallback, String(text));
});

test("a model's version: Claude's own list when it names a newer one, else the built-in name", () => {
  for (const [alias] of MODEL_NAMES) assert.match(modelName(alias), /^[A-Z][a-z]+ \d+(\.\d+)*$/);
  assert.deepEqual(MODEL_NAMES.map(([alias]) => alias), MODELS);
  assert.equal(modelName("opus", ["Opus 5.10", "Sonnet 9"]), "Opus 5.10");
  assert.equal(modelName("opus", ["Opus 6 (1M context)"]), "Opus 6");
  assert.equal(modelName("opus", ["Opus 4.7", "Opus 5"]), "Opus 5.6", "an older one in the list");
  for (const names of [undefined, null, [], "Opus 9", [null, 7, "Opus", "Opus next"]]) assert.equal(modelName("opus", names), "Opus 5.6");
  assert.equal(modelName("other"), "other");
});

test("the launch choice written is read back as itself", () => {
  const choice = { model: "haiku", effort: "max", mode: "auto" };
  assert.deepEqual(launchChoiceFrom(launchChoiceText(choice)), choice);
  assert.deepEqual(JSON.parse(launchChoiceText({ ...choice, extra: 1 })), choice);
});

test("start: Default picked while accounts exist passes the launcher's --default-account before the mode", () => {
  assert.deepEqual(startArguments({ ...BASE, configDir: null, defaultAccount: true }).argv, [...LAUNCH, "--default-account", "--permission-mode", "auto"]);
  assert.deepEqual(startArguments({ ...BASE, configDir: "D:/claude-work", defaultAccount: true }).argv, [...LAUNCH, "--config-dir", "D:/claude-work", "--permission-mode", "auto"]);
});

test("an account's login file: in its config folder, wherever that is; Default's is in home itself", () => {
  assert.equal(loginFile({ id: "default", configDir: null }, "C:\\Users\\me"), "C:/Users/me/.claude.json");
  assert.equal(loginFile({ id: "work", configDir: "D:\\claude-work\\" }, "C:/Users/me"), "D:/claude-work/.claude.json");
});

test("an account's login email: the one its .claude.json names, else null", () => {
  assert.equal(loginEmail(JSON.stringify({ oauthAccount: { emailAddress: "you@example.com" } })), "you@example.com");
  for (const none of [null, undefined, "", "{not json", "null", "{}", '{"oauthAccount":null}', '{"oauthAccount":{}}', '{"oauthAccount":{"emailAddress":" "}}', '{"oauthAccount":{"emailAddress":3}}']) {
    assert.equal(loginEmail(none), null, String(none));
  }
});

test("the folder a project's + asks for: slashed as the choices are, null when the ask names none", () => {
  assert.equal(askedFolder({ folder: "D:\\Repos\\Backlog\\" }), "D:/Repos/Backlog");
  for (const none of [null, undefined, {}, { folder: "" }, { folder: 3 }]) assert.equal(askedFolder(none), null);
});

test("the greeting over the New session box follows the hour", () => {
  const at = { 0: "Working late?", 4: "Working late?", 5: "Good morning", 11: "Good morning", 12: "Good afternoon", 17: "Good afternoon", 18: "Good evening", 21: "Good evening", 22: "Working late?" };
  for (const [hour, line] of Object.entries(at)) assert.equal(greeting(Number(hour)), line, hour);
});
