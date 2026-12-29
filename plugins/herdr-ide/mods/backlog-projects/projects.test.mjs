// node --test projects.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { agentsFrom } from "../backlog-agents/agents.js";
import { skillsFrom } from "./sources-settings.js";
import { NEW_SESSION_COMMAND } from "../backlog-area/buttons.js";
import { NEW_SESSION_FOLDER as TAKEN_FOLDER } from "../backlog-sessions/sessions.js";
import { settingsFrom } from "./agent-settings.js";
import { HEADS, MANAGER, headLabels, headRowOf, headStartArguments, headStopCommand, headTabName, headsFound } from "./group-heads.js";
import { AGENT_LABEL, AGENT_SKILLS, ENTRY_LABEL, isAgentTerminal, MANAGER_KEY, NEW_SESSION_FOLDER, OPEN_NEW_SESSION, PENDING_STARTS, RANK, REPOSITORY_LABEL, UNREAD, agentSkillsOf, deliveryStateOf, duePullRequests, dueWorktrees, errorLineOf, ownRun, pullRequestOf, reasonOf, inPlan, pendingPickOf, pendingStarts, pickAfterClaim, sessionIdOf, startedTerminal, withStarts, withoutStart, cloneFolderOf, markedRead, unreadOf, groupsOf, isManager, ownerNameOf, planTagOf, progressOf, providerIconOf, providerOf, pullRequestLook, repositoryOf, segmentsOf, stateOf, toggled } from "./projects.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));

test("a folder's repository: git's common dir first, else the worktree layouts, else the folder", () => {
  assert.equal(repositoryOf("D:/x/y", "D:/Repos/Backlog/.git"), "Backlog");
  assert.equal(repositoryOf("D:\\worktrees\\herdr\\Backlog\\herdr-ide-13"), "Backlog");
  assert.equal(repositoryOf("D:/worktrees/claude/jsdotnet-devbook/brave-cat-1a2b3c"), "jsdotnet-devbook");
  assert.equal(repositoryOf("D:/Repos/Backlog/.claude/worktrees/elated-bohr"), "Backlog");
  assert.equal(repositoryOf("D:/Repos/Brain/"), "Brain");
  assert.equal(repositoryOf("D:/srv/thing", "D:/srv/thing.git"), "thing");
  assert.equal(repositoryOf(null), null);
});

test("a plan session's tag: its `<tag>:execute-plan` title, else its launch argv", () => {
  assert.equal(planTagOf({}, "+herdr-ide:execute-plan"), "+herdr-ide");
  assert.equal(planTagOf({}, "zero-trust-auth:execute-plan @Backlog"), "+zero-trust-auth");
  assert.equal(planTagOf({ name: "+agent-factory:execute-plan" }), "+agent-factory");
  assert.equal(planTagOf({ argv: ["pwsh", "-File", "start-claude.ps1", "/backlog-herdr:execute-plan +herdr-ide stacked"] }, "4"), "+herdr-ide");
  assert.equal(planTagOf({ argv: ["pwsh"] }, "fix the bug"), null);
  assert.equal(planTagOf({}), null);
});

test("a session's state: asked or blocked needs you; a finished terminal has ended", () => {
  const waiting = { sessions: ["s-1"] };
  assert.equal(stateOf({ state: "live", status: "blocked" }, null), "needs");
  assert.equal(stateOf({ state: "live", status: "idle", labels: { "claude.session": "s-1" } }, waiting), "needs");
  assert.equal(stateOf({ state: "live", status: "working" }, waiting), "working");
  assert.equal(stateOf({ state: "live" }, null), "starting");
  assert.equal(stateOf({ state: "finished", status: "done" }, null), "ended");
});

test("providers read as people say them", () => {
  assert.equal(providerOf("claude-code"), "Claude");
  assert.equal(providerOf("codex"), "Codex");
  assert.equal(providerOf("aider"), "aider");
  assert.equal(providerOf(null), "");
});

test("Claude shows as its icon, any other provider as its name", () => {
  assert.equal(providerIconOf(providerOf("claude-code")), "icons/claude.svg");
  assert.equal(providerIconOf(providerOf("claude")), "icons/claude.svg");
  assert.equal(providerIconOf(providerOf("codex")), null);
  assert.equal(providerIconOf(providerOf("aider")), null);
  assert.equal(providerIconOf(providerOf(null)), null);
});

const T = (address, over = {}) => ({ address, state: "live", status: "idle", cwd: "D:/Repos/Backlog", labels: {}, ...over });

test("one group per repository, in name order, rows ordered needs, working, idle, done", () => {
  const groups = groupsOf([
    T("t1", { name: "done one", status: "done" }),
    T("t2", { name: "idle one" }),
    T("t3", { name: "asks", labels: { "claude.session": "s-3" } }),
    T("t4", { name: "busy", status: "working" }),
    T("t5", { name: "brain", cwd: "D:/Repos/Brain" }),
    T("t6", { name: "orchestrator", status: "working", labels: { [AGENT_LABEL]: "orchestrator" } }),
    T("t7", { name: "a shell", status: null }),
    T("t8", { name: "gone", state: "finished" }),
  ], { waiting: { sessions: ["s-3"] } });
  assert.deepEqual(groups.map((g) => g.repository), ["Backlog", "Brain"]);
  assert.deepEqual(groups[0].rows.map((r) => r.title), ["asks", "busy", "idle one", "done one"]);
  assert.deepEqual(groups[0].rows.map((r) => r.needs), [true, false, false, false]);
  assert.equal(groups[0].needs, 1);
});

test("a plan folds its sub-sessions, live and finished, and takes their most urgent state", () => {
  const plan = T("p1", { name: "+herdr-ide:execute-plan", status: "idle" });
  const child = (address, over) => T(address, { parent: "p1", cwd: "D:/worktrees/herdr/Backlog/x", labels: { [ENTRY_LABEL]: address }, ...over });
  const groups = groupsOf([
    plan,
    child("c1", { name: "landed", state: "finished" }),
    child("c2", { name: "working", status: "working" }),
    child("c3", { name: "blocked", status: "blocked" }),
    T("t9", { name: "my own", status: "working" }),
  ], { info: (t) => (t.address === "c2" ? { app: "claude-code", reported: true, tab: "b2" } : {}) });
  const [g] = groups;
  assert.equal(g.rows.length, 2);
  const [planRow, own] = g.rows;
  assert.equal(planRow.plan.tag, "+herdr-ide");
  assert.equal(planRow.state, "needs");
  assert.equal(planRow.needs, true);
  assert.deepEqual(planRow.plan.sessions.map((s) => [s.title, s.state]), [["blocked", "needs"], ["working", "working"], ["landed", "ended"]]);
  assert.equal(planRow.plan.sessions[1].provider, "Claude");
  assert.equal(planRow.plan.sessions[1].tab, "b2");
  assert.equal(own.title, "my own");
  assert.equal(g.needs, 1);
});

test("a long-running agent stays in the Agents menu, even running a plan", () => {
  const groups = groupsOf([
    T("a1", { name: "+x:execute-plan", labels: { [AGENT_LABEL]: "assistant" } }),
    T("c1", { parent: "a1", labels: { [ENTRY_LABEL]: "e1" } }),
  ]);
  assert.deepEqual(groups.flatMap((g) => g.rows.map((r) => r.address)), []);
});

// An agent's tab as herdr shows it: the start-claude.ps1 launcher, with the /loop task appended.
const agentArgv = (task, id = "0f4e2a1c-9b3d-4c7e-8a2b-1d2e3f4a5b6c") => ["pwsh", "-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "C:/h/bin/start-claude.ps1", "--session-id", id, "--permission-mode", "acceptEdits", task];

test("an agent's terminal: its backlog.agent label, or a /loop of an agent skill in its argv; never a project manager", () => {
  assert.equal(isAgentTerminal(T("o", { labels: { [AGENT_LABEL]: "orchestrator" } })), true);
  assert.equal(isAgentTerminal(T("o", { labels: { [AGENT_LABEL]: "" }, argv: agentArgv("/loop /backlog-herdr:orchestrator") })), true, "a cleared label, its argv still says");
  assert.equal(isAgentTerminal(T("b", { argv: agentArgv("/loop 15m /backlog-tools:tend-brain") })), true, "with an interval");
  assert.equal(isAgentTerminal(T("g", { argv: ["claude", "/loop", "/backlog-tools:track-goals"] })), true, "split arguments");
  assert.equal(isAgentTerminal(T("pm", { labels: { [AGENT_LABEL]: MANAGER_KEY }, argv: agentArgv("/loop /backlog-herdr:project-manager JSdotNet/Backlog") })), false);
  assert.equal(isAgentTerminal(T("s", { argv: agentArgv("fix /backlog-herdr:orchestrator's tick") })), false, "a skill named in a task, not under /loop");
  assert.equal(isAgentTerminal(T("s", { argv: agentArgv("/loop /backlog-herdr:orchestrator-ish") })), false);
  assert.equal(isAgentTerminal(T("s", { name: "Orchestrator" })), false, "a tab's name alone says nothing");
  assert.equal(isAgentTerminal(null), false);
});

test("the agent skills are the Agents menu's own, the ones a /loop starts", () => {
  assert.deepEqual([...AGENT_SKILLS].sort(), agentsFrom().map((a) => a.skill).filter(Boolean).map((skill) => `/${skill}`).sort());
});

test("an agent is never listed in Projects: not by a cleared label, nor by argv alone; the project manager still heads its group", () => {
  const manager = { address: "pm", state: "live", status: "idle", cwd: "D:/Repos/Backlog", labels: { [AGENT_LABEL]: MANAGER_KEY, [REPOSITORY_LABEL]: "JSdotNet/Backlog" }, argv: agentArgv("/loop /backlog-herdr:project-manager JSdotNet/Backlog") };
  const [group] = groupsOf([
    T("s1", { name: "fix", argv: agentArgv("fix it") }),
    T("old", { status: null, labels: { [AGENT_LABEL]: "", "claude.session": "0f4e2a1c-9b3d-4c7e-8a2b-1d2e3f4a5b6c" }, argv: agentArgv("/loop /backlog-herdr:orchestrator") }),
    T("bare", { argv: agentArgv("/loop /backlog-tools:track-goals") }),
    manager,
  ]);
  assert.deepEqual(group.rows.map((r) => r.address), ["s1"]);
  assert.equal(group.manager.address, "pm");
});

test("a pending start never claims an agent's terminal, even one no label claims yet", () => {
  const start = { transcriptId: "s-1", before: [], folder: "D:/Repos/Backlog", name: "Orchestrator", since: 1 };
  const tabs = [{ id: "new", name: "Orchestrator" }];
  const agent = { address: "t2", state: "live", cwd: "D:/Repos/Backlog", labels: { "herdr.tab": "new" }, argv: agentArgv("/loop /backlog-herdr:orchestrator", "s-1") };
  assert.equal(startedTerminal(start, { tabs, terminals: [agent] }), null);
});

test("a sub-session whose plan is gone stands on its own", () => {
  const [g] = groupsOf([T("c1", { parent: "p9", labels: { [ENTRY_LABEL]: "e1" } })]);
  assert.deepEqual(g.rows.map((r) => r.address), ["c1"]);
  assert.equal(g.rows[0].plan, undefined);
});

test("a plan's progress counts its entries, in either source's words, the way the task list marks them", () => {
  const entries = [
    { status: "done" }, { status: "done" }, { status: "in_progress" }, { status: "ready" },
    { status: "draft" }, { status: "archived" },
  ];
  assert.deepEqual(progressOf({ entries }), { total: 5, done: 2, inSession: 1, ready: 1, from: "entries" });
  assert.deepEqual(progressOf({ entries: [{ status: "in-progress" }, { status: "done" }, { status: "unknown" }] }), { total: 3, done: 1, inSession: 1, ready: 0, from: "entries" });
  assert.deepEqual(progressOf({ sessions: [{ state: "ended" }, { state: "working" }, { state: "done" }] }), { total: 3, done: 1, inSession: 2, ready: 0, from: "sessions" });
  assert.deepEqual(segmentsOf({ total: 4, done: 2, inSession: 1, ready: 0 }), [{ mark: "done", part: 0.5 }, { mark: "inSession", part: 0.25 }]);
  assert.deepEqual(segmentsOf({ total: 0 }), []);
});

test("folding toggles one key and leaves the set it was given alone", () => {
  const before = new Set(["repo:Brain"]);
  const after = toggled(before, "plan:p1");
  assert.deepEqual([...after].sort(), ["plan:p1", "repo:Brain"]);
  assert.deepEqual([...toggled(after, "repo:Brain")], ["plan:p1"]);
  assert.equal(before.size, 1);
});

test("a repository's project manager heads its group and is no session row", () => {
  const manager = { address: "pm", state: "live", status: "idle", cwd: "D:/Repos/Backlog", labels: { [AGENT_LABEL]: MANAGER_KEY, [REPOSITORY_LABEL]: "JSdotNet/Backlog", "claude.session": "pm-1" } };
  const session = { address: "s1", state: "live", status: "working", cwd: "D:/Repos/Backlog/.claude/worktrees/x" };
  const orchestrator = { address: "o", state: "live", status: "idle", cwd: "D:/Repos/Backlog", labels: { [AGENT_LABEL]: "orchestrator" } };
  const [group] = groupsOf([session, manager, orchestrator]);
  assert.equal(group.repository, "Backlog");
  assert.equal(group.manager.address, "pm");
  assert.equal(group.manager.repository, "JSdotNet/Backlog");
  assert.deepEqual(group.rows.map((r) => r.address), ["s1"]);
  assert.equal(isManager(manager), true);
  assert.equal(isManager(orchestrator), false);
});

test("a project manager alone still makes its repository's group, and its question counts as needs you", () => {
  const manager = { address: "pm", state: "live", status: "idle", cwd: "D:/Repos/Brain", labels: { [AGENT_LABEL]: MANAGER_KEY, "claude.session": "pm-1" } };
  const [group] = groupsOf([manager], { waiting: { sessions: ["pm-1"] } });
  assert.equal(group.repository, "Brain");
  assert.equal(group.manager.state, "needs");
  assert.equal(group.needs, 1);
  assert.deepEqual(group.rows, []);
});

test("a project manager whose agent stopped reads stopped, and a running one started after it heads the group", () => {
  const labels = { [AGENT_LABEL]: MANAGER_KEY, [REPOSITORY_LABEL]: "JSdotNet/Backlog" };
  const stale = { address: "old", state: "live", cwd: "D:/Repos/Backlog", labels };
  const [alone] = groupsOf([stale]);
  assert.equal(alone.manager.address, "old");
  assert.equal(alone.manager.stopped, true);

  const fresh = { address: "new", state: "live", cwd: "D:/Repos/Backlog", labels };
  const [group] = groupsOf([stale, fresh], { reporting: new Set(["new"]) });
  assert.equal(group.manager.address, "new");
  assert.equal(group.manager.stopped, false);
});

test("a group with no project manager reads null, and a finished one is not its head", () => {
  const ended = { address: "pm", state: "finished", cwd: "D:/Repos/Backlog", labels: { [AGENT_LABEL]: MANAGER_KEY } };
  const session = { address: "s1", state: "live", status: "idle", cwd: "D:/Repos/Backlog" };
  const [group] = groupsOf([ended, session]);
  assert.equal(group.manager, null);
});

test("a project manager starts in its clone, under /loop, labelled for its repository", () => {
  const args = headStartArguments(MANAGER, { repository: "JSdotNet/Backlog", skill: "backlog-herdr:project-manager", folder: "D:/Repos/Backlog", launcher: "L.ps1", transcriptId: "t-1" });
  assert.equal(args.name, "PM Backlog");
  assert.equal(args.folder, "D:/Repos/Backlog");
  assert.equal(args.task, "/loop /backlog-herdr:project-manager JSdotNet/Backlog");
  assert.deepEqual(args.argv.slice(-6), ["-File", "L.ps1", "--session-id", "t-1", "--permission-mode", "auto"]);
  assert.equal(headTabName(MANAGER, "JSdotNet/Backlog"), "PM Backlog");
  assert.deepEqual(headLabels(MANAGER, { repository: "JSdotNet/Backlog", transcriptId: "t-1" }), ["backlog.agent=project-manager", "backlog.repository=JSdotNet/Backlog", "claude.session=t-1"]);
});

test("a project manager launches with the long-running agents' profile the person set, never bypassPermissions", () => {
  const file = "C:/Users/you/.config/herdr-app/backlog/plugin-cache-read.json";
  const args = headStartArguments(MANAGER, { repository: "JSdotNet/Backlog", skill: "backlog-herdr:project-manager", folder: "D:/Repos/Backlog", launcher: "L.ps1", transcriptId: "t-1", profile: { mode: "auto", pluginCache: true }, pluginCacheFile: file });
  assert.equal(args.folder, "D:/Repos/Backlog");
  assert.deepEqual(args.argv.slice(-6), ["--session-id", "t-1", "--permission-mode", "auto", "--settings", file]);
  const bypass = headStartArguments(MANAGER, { repository: "JSdotNet/Backlog", skill: "backlog-herdr:project-manager", folder: "D:/Repos/Backlog", launcher: "L.ps1", transcriptId: "t-1", profile: { mode: "bypassPermissions" } });
  assert.deepEqual(bypass.argv.slice(-2), ["--permission-mode", "auto"]);
});

test("a project manager runs under its account's config folder, given first; none for Default", () => {
  const args = headStartArguments(MANAGER, { repository: "JSdotNet/Backlog", skill: "backlog-herdr:project-manager", folder: "D:/Repos/Backlog", launcher: "L.ps1", transcriptId: "t-1", profile: { mode: "auto" }, configDir: "D:/claude-work" });
  assert.deepEqual(args.argv.slice(-6), ["--session-id", "t-1", "--config-dir", "D:/claude-work", "--permission-mode", "auto"]);
  const none = headStartArguments(MANAGER, { repository: "JSdotNet/Backlog", skill: "backlog-herdr:project-manager", folder: "D:/Repos/Backlog", launcher: "L.ps1", transcriptId: "t-1", configDir: null });
  assert.deepEqual(none.argv.slice(-4), ["--session-id", "t-1", "--permission-mode", "auto"]);
});

test("the clone folder and owner/name come from git's answers", () => {
  assert.equal(cloneFolderOf("D:/Repos/Backlog/.git"), "D:/Repos/Backlog");
  assert.equal(cloneFolderOf("D:\\Repos\\Backlog\\.git\\"), "D:/Repos/Backlog");
  assert.equal(cloneFolderOf("D:/srv/thing.git"), null);
  assert.equal(ownerNameOf("https://github.com/JSdotNet/Backlog.git"), "JSdotNet/Backlog");
  assert.equal(ownerNameOf("git@github.com:JSdotNet/Backlog.git"), "JSdotNet/Backlog");
  assert.equal(ownerNameOf("https://github.com/JSdotNet/Backlog"), "JSdotNet/Backlog");
  assert.equal(ownerNameOf("https://example.com/x/y"), null);
});

test("a group's head row: its project manager, else Start only for a clone with a GitHub origin where the skill is found", () => {
  const running = { repository: "Backlog", rows: [], manager: { address: "m1", stopped: false } };
  const stopped = { repository: "Backlog", rows: [], manager: { address: "m1", stopped: true } };
  const none = { repository: "Backlog", rows: [], manager: null };
  const row = (skill) => [running, stopped, none].map((group) => headRowOf(group.manager, "JSdotNet/Backlog", skill));
  const without = (skill) => [running, stopped, none].map((group) => headRowOf(group.manager, null, skill));
  const start = { value: "backlog-herdr:project-manager", chosen: false };
  assert.deepEqual(row({ ...start, found: true }), ["running", "start", "start"]);
  assert.deepEqual(without({ ...start, found: true }), ["running", "start", null]);
  assert.deepEqual(row({ ...start, found: false }), ["running", null, null], "a running one keeps its row and its Stop");
  assert.deepEqual(row({ value: "acme:pm", chosen: true, found: false }), ["running", "missing", "missing"]);
  assert.deepEqual(without({ value: "acme:pm", chosen: true, found: false }), ["running", "missing", null]);
  assert.deepEqual(row({ value: "off", chosen: true, found: false }), ["running", null, null]);
});

test("a project manager starts the skill the person set, a bare name too", () => {
  const task = (skill) => headStartArguments(MANAGER, { repository: "a/b", skill, folder: "D:/b", launcher: "l", transcriptId: "t" }).task;
  assert.equal(task("herdr-ide:project-manager"), "/loop /herdr-ide:project-manager a/b");
  assert.equal(task("my-pm"), "/loop /my-pm a/b");
});

test("headsFound looks in each repository's own account folder, and a read that says nothing changes no answer", async () => {
  const settings = settingsFrom({ accounts: [{ id: "work", name: "Work", provider: "claude", configDir: "D:/claude-work" }], repositories: { "acme/webshop": "work" } }, { home: "C:/Users/you" });
  const SKILL = "backlog-herdr:project-manager";
  const listing = (id) => JSON.stringify({ version: 2, plugins: { [id]: [{ installPath: `C:/cache/${id}` }] } });
  const read = async (files, { previous, skill = SKILL } = {}) => {
    const asked = [];
    const got = await headsFound(["JSdotNet/Backlog", "JSdotNet/Other", "acme/webshop"], { manager: { value: skill }, scout: { value: "off" } }, [], settings, {
      home: "C:\\Users\\you\\", previous, exists: (file) => file.startsWith("C:/cache/backlog-herdr@"),
      readText: (file) => { asked.push(file); return files[file] ?? null; },
    });
    return { asked, held: got, got: Object.fromEntries([...got].map(([key, { found }]) => [key.replace(/^manager:/, ""), found])) };
  };
  const mine = "C:/Users/you/.claude/plugins/installed_plugins.json";
  const work = "D:/claude-work/plugins/installed_plugins.json";
  const first = await read({ [mine]: listing("backlog-herdr@jsdotnet-backlog"), [work]: listing("herdr-ide@jsdotnet-herdr") });
  assert.deepEqual(first.asked, [mine, work]);
  assert.deepEqual(first.got, { "JSdotNet/Backlog": true, "JSdotNet/Other": true, "acme/webshop": false });
  assert.deepEqual((await read({})).got, {}, "not known yet: no row");
  assert.deepEqual((await read({}, { previous: first.held })).got, first.got);
  assert.deepEqual((await read({}, { previous: first.held, skill: "acme:pm" })).got, {}, "another skill's answer is none");
  assert.deepEqual((await read({ [mine]: listing("x@y") }, { skill: "off" })).asked, [], "off looks for nothing");
});

test("a replaced agent without its label is left out by its skill, the starting names too", () => {
  const agentSkills = agentSkillsOf(skillsFrom({ orchestrator: "acme:lead", inbox: "my-round", goals: "off" }, true));
  assert.deepEqual(agentSkills, [...AGENT_SKILLS, "/acme:lead", "/my-round"]);
  const live = (address, task) => ({ address, state: "live", status: "idle", cwd: "D:/Repos/Backlog", labels: {}, argv: agentArgv(task) });
  const all = [live("a", "/loop /acme:lead"), live("b", "/loop 15m /my-round"), live("c", "/loop /backlog-herdr:orchestrator"), live("d", "/loop /other")];
  assert.deepEqual(groupsOf(all, { agentSkills }).flatMap((g) => g.rows.map((r) => r.address)), ["d"]);
  assert.equal(startedTerminal({ transcriptId: "0f4e2a1c-9b3d-4c7e-8a2b-1d2e3f4a5b6c" }, { terminals: [all[0]], agentSkills }), null);
});

test("the unread marks: a row is unread while its address is listed; opening it clears the mark", () => {
  assert.equal(UNREAD, "backlog.unread");
  assert.deepEqual([...unreadOf(["t1", 2, "t2"])], ["t1", "t2"]);
  assert.equal(unreadOf(null).size, 0);
  assert.deepEqual(markedRead(["t1", "t2"], "t1"), ["t2"]);
  assert.equal(markedRead(["t2"], "t1"), null, "nothing to clear writes nothing");
  assert.equal(markedRead(undefined, "t1"), null);
});

test("a pending start: its new tab's unlabelled live terminal in its folder, named as asked", () => {
  assert.equal(PENDING_STARTS, "backlog.pendingStarts");
  const start = { transcriptId: "s-1", before: ["old"], folder: "D:/Repos/Backlog", name: "PLAN: x", since: 1 };
  const tabs = [{ id: "old", name: "PLAN: x" }, { id: "new", name: "PLAN: x" }, { id: "other", name: "y" }];
  const live = (address, tab, over = {}) => ({ address, state: "live", cwd: "D:\\Repos\\backlog", labels: { "herdr.tab": tab }, ...over });
  assert.equal(startedTerminal(start, { tabs, terminals: [live("t1", "old"), live("t2", "new")] })?.address, "t2");
  assert.equal(startedTerminal(start, { tabs, terminals: [live("t3", "other")] }), null, "another name is another tab");
  assert.equal(startedTerminal({ ...start, name: null }, { tabs, terminals: [live("t3", "other")] })?.address, "t3");
  assert.equal(startedTerminal(start, { tabs, terminals: [live("t2", "new", { labels: { "herdr.tab": "new", "claude.session": "z" } })] }), null, "already labelled");
  assert.equal(startedTerminal(start, { tabs, terminals: [live("t2", "new", { labels: { "herdr.tab": "new", [AGENT_LABEL]: "x" } })] }), null);
  assert.equal(startedTerminal(start, { tabs, terminals: [live("t2", "new", { cwd: "D:/elsewhere" })] }), null, "another folder");
  assert.equal(startedTerminal(start, { tabs, terminals: [live("t2", "new", { state: "finished" })] }), null);
});

test("the pending starts: well-formed entries only; a claimed or expired one leaves", () => {
  const a = { transcriptId: "s-1", before: [], folder: "D:/a", since: 1 };
  assert.deepEqual(pendingStarts([a, null, { folder: "D:/b" }, "x"]), [a]);
  assert.deepEqual(pendingStarts({}), []);
  assert.deepEqual(withoutStart([a, { ...a, transcriptId: "s-2" }], "s-1").map((s) => s.transcriptId), ["s-2"]);
});

test("a pending start claims the terminal whose argv names its conversation, never a project manager's", () => {
  const start = { transcriptId: "s-1", before: ["old"], folder: "D:/Repos/Backlog", name: null, since: 1 };
  const tabs = [{ id: "old" }, { id: "pm" }, { id: "mine" }];
  const run = (address, tab, id) => ({ address, state: "live", cwd: "D:/Repos/Backlog", labels: { "herdr.tab": tab },
    argv: ["pwsh", "-NoLogo", "-File", "start-claude.ps1", "--session-id", id, "--permission-mode", "acceptEdits"] });
  // A project manager's Start in the same clone, its tab new and its terminal not labelled yet.
  const pm = run("t-pm", "pm", "pm-1");
  const mine = run("t-mine", "mine", "s-1");
  assert.equal(startedTerminal(start, { tabs, terminals: [pm, mine] })?.address, "t-mine");
  assert.equal(startedTerminal(start, { tabs, terminals: [pm] }), null, "the project manager's terminal is not this start's");
});

test("two quick starts in one folder each claim their own terminal", () => {
  const tabs = [{ id: "a" }, { id: "b" }];
  const run = (address, tab, id) => ({ address, state: "live", cwd: "D:/Repos/Backlog", labels: { "herdr.tab": tab }, argv: ["pwsh", "--session-id", id] });
  const terminals = [run("t-a", "a", "s-2"), run("t-b", "b", "s-1")];
  const first = { transcriptId: "s-1", before: [], folder: "D:/Repos/Backlog", name: null, since: 1 };
  const second = { transcriptId: "s-2", before: [], folder: "D:/Repos/Backlog", name: null, since: 2 };
  assert.equal(startedTerminal(first, { tabs, terminals })?.address, "t-b");
  assert.equal(startedTerminal(second, { tabs, terminals })?.address, "t-a");
});

// A New session's terminal as herdr records it: tab.new wraps the argv in the default shell, so the
// launcher's arguments arrive as one quoted -Command string (hc get, live).
const wrappedArgv = (id) => ["C:\\Program Files\\PowerShell\\7\\pwsh.exe", "-NoExit", "-Command",
  `& 'pwsh' '-NoLogo' '-NoProfile' '-ExecutionPolicy' 'Bypass' '-File' 'C:\\Users\\you\\.config\\herdr-app\\backlog\\bin\\start-claude.ps1' '--session-id' '${id}' '--permission-mode' 'auto'`];

test("a conversation id is read from split, joined, shell-wrapped and foreground argv", () => {
  const id = "0434c4cf-01aa-4d4d-a81f-0891b64f9f0c";
  assert.equal(sessionIdOf({ argv: ["claude", "--session-id", id] }), id);
  assert.equal(sessionIdOf({ argv: ["claude", `--session-id=${id}`] }), id);
  assert.equal(sessionIdOf({ argv: wrappedArgv(id) }), id, "tab.new's pwsh -Command wrapping");
  assert.equal(sessionIdOf({ argv: ["pwsh", "-Command", `claude --session-id ${id} --permission-mode auto`] }), id, "unquoted in one string");
  assert.equal(sessionIdOf({ argv: ["pwsh", "-Command", `& 'claude' "--session-id=${id}"`] }), id);
  assert.equal(sessionIdOf({ argv: ["pwsh.exe"], foreground: { argv: ["pwsh", "-File", "start-claude.ps1", "--session-id", id] } }), id, "the foreground process's argv");
  assert.equal(sessionIdOf({ argv: ["pwsh", "-Command", "& 'claude' '--resume' 'abc'"] }), null);
  assert.equal(sessionIdOf({ argv: ["claude", "--session-id"] }), null, "a flag without its value");
  assert.equal(sessionIdOf({}), null);
  assert.equal(sessionIdOf(null), null);
});

test("a New session start claims its terminal through herdr's shell-wrapped argv", () => {
  const id = "0434c4cf-01aa-4d4d-a81f-0891b64f9f0c";
  const start = { transcriptId: id, before: ["old"], folder: "D:/Repos/Backlog", name: null, since: 1 };
  const tabs = [{ id: "old" }, { id: "pm" }, { id: "mine" }];
  const run = (address, tab, argv) => ({ address, state: "live", cwd: "D:/Repos/Backlog", labels: { "herdr.tab": tab }, argv });
  const pm = run("t-pm", "pm", wrappedArgv("9a8b7c6d-1111-4222-8333-444455556666"));
  const mine = run("t-mine", "mine", wrappedArgv(id));
  assert.equal(startedTerminal(start, { tabs, terminals: [pm, mine], fallback: false })?.address, "t-mine");
  assert.equal(startedTerminal(start, { tabs, terminals: [pm] }), null, "another conversation's wrapped terminal is not this start's");
});

test("an agent's /loop in a shell-wrapped argv still marks it an agent", () => {
  const wrapped = ["pwsh.exe", "-NoExit", "-Command", "& 'pwsh' '-File' 'start-claude.ps1' '--session-id' 'x' '/loop 15m /backlog-tools:tend-brain'"];
  assert.equal(isAgentTerminal({ argv: wrapped }), true);
  assert.equal(isAgentTerminal({ argv: ["pwsh.exe", "-Command", "& 'claude' 'fix /backlog-herdr:orchestrator tick'"] }), false);
});

test("without an argv a start falls back to its new tab, only when no project manager is starting", () => {
  const start = { transcriptId: "s-1", before: [], folder: "D:/Repos/Backlog", name: null, since: 1 };
  const bare = { address: "t1", state: "live", cwd: "D:/Repos/Backlog", labels: { "herdr.tab": "n" } };
  assert.equal(startedTerminal(start, { tabs: [{ id: "n" }], terminals: [bare] })?.address, "t1");
  assert.equal(startedTerminal(start, { tabs: [{ id: "n" }], terminals: [bare], fallback: false }), null);
});

test("a plan row and a plan's sub-session have no Move to Shaping, so their menu is shorter", () => {
  assert.equal(inPlan({ plan: { tag: null, sessions: [] } }, null), true);
  assert.equal(inPlan({ entry: "e1" }, null), true);
  assert.equal(inPlan({}, { parent: "t1" }), true);
  assert.equal(inPlan({}, { labels: { [ENTRY_LABEL]: "e1" } }), true);
  assert.equal(inPlan({}, { labels: {} }), false);
});

test("an error line: a plain string becomes { tone, text }, so the view never renders undefined", () => {
  // The New session start set this.error to a string; render read .tone and .text and child(undefined) threw.
  assert.deepEqual(errorLineOf("Could not label the new session's terminal 1:2: boom"), { tone: "error", text: "Could not label the new session's terminal 1:2: boom" });
  assert.deepEqual(errorLineOf("terminal not found", "warning"), { tone: "warning", text: "terminal not found" });
  assert.deepEqual(errorLineOf({ tone: "warning", text: "No clone folder" }), { tone: "warning", text: "No clone folder" });
  assert.deepEqual(errorLineOf({ text: "no tone" }), { tone: "error", text: "no tone" });
  assert.deepEqual(errorLineOf({ tone: "warning" }), { tone: "warning", text: "" });
  assert.equal(errorLineOf(null), null);
  assert.equal(errorLineOf(undefined), null);
  assert.equal(errorLineOf(""), null);
});

test("every error the view sets is a { tone, text } line", () => {
  const drawn = ["main.js", "head-rows.js"].map((file) => fs.readFileSync(path.join(HERE, file), "utf8")).join("\n");
  const assigned = [...drawn.matchAll(/\b(?:this|view)\.error = ([^;]+);/g)].map((m) => m[1].trim());
  for (const value of assigned) assert.ok(value === "null" || value.startsWith("{ tone:") || value.startsWith("errorLineOf("), `this.error = ${value}`);
});

test("each head row carries its own glyph, shipped beside the mod", () => {
  assert.deepEqual(HEADS.map((head) => head.icon), ["clipboard", "scout"]);
  for (const { icon } of HEADS) assert.ok(fs.existsSync(path.join(HERE, `${icon}.svg`)), icon);
});

test("a project manager under Default chosen on purpose passes the launcher's --default-account", () => {
  const args = headStartArguments(MANAGER, { repository: "JSdotNet/Backlog", skill: "backlog-herdr:project-manager", folder: "D:/Repos/Backlog", launcher: "L.ps1", transcriptId: "t-1", profile: { mode: "auto" }, configDir: null, defaultAccount: true });
  assert.deepEqual(args.argv.slice(-5), ["--session-id", "t-1", "--default-account", "--permission-mode", "auto"]);
});

const ID = "11111111-2222-4333-8444-555555555555";

test("a pick waiting on a New session start names its transcript id; a terminal pick or none does not", () => {
  assert.equal(pendingPickOf({ terminal: null, pending: ID, from: "new" }), ID);
  assert.equal(pendingPickOf({ terminal: "w:1", pending: ID }), null, "a terminal pick leads");
  assert.equal(pendingPickOf({ terminal: "w:1" }), null);
  assert.equal(pendingPickOf(null), null);
});

test("a claimed start takes the pick while it waits on it or nothing is picked, never one picked since", () => {
  const terminal = { address: "w:9", labels: { "herdr.tab": "tab9" } };
  const picked = { terminal: "w:9", tab: "tab9", from: "projects" };
  assert.deepEqual(pickAfterClaim({ terminal: null, pending: ID }, ID, terminal), picked);
  assert.deepEqual(pickAfterClaim(null, ID, terminal), picked);
  assert.equal(pickAfterClaim({ terminal: "w:2", tab: "t2" }, ID, terminal), undefined, "the person picked another session");
  assert.equal(pickAfterClaim({ terminal: null, pending: "other" }, ID, terminal), undefined, "a later start waits");
  assert.equal(pickAfterClaim({ terminal: null, pending: ID }, ID, null), null, "a start dropped unclaimed clears its pick");
  assert.equal(pickAfterClaim({ terminal: "w:2" }, ID, null), undefined);
});

test("an unclaimed start shows as a Starting row in its folder's group, selected while the pick waits on it", () => {
  const groups = [{ repository: "Backlog", rows: [{ address: "w:1", title: "old" }], needs: 0, manager: null }];
  const start = { transcriptId: ID, folder: "D:/Repos/Brain", name: "fix it" };
  const { groups: shown, selected } = withStarts(groups, [start], { repoOf: () => "Brain", terminalOf: () => null, pick: ID });
  assert.deepEqual(shown.map((g) => g.repository), ["Backlog", "Brain"]);
  assert.deepEqual(shown[1].starting, [{ key: ID, title: "fix it", selected: true }]);
  assert.equal(selected, null, "no listed row is selected");
  const unnamed = withStarts(groups, [{ ...start, name: null }], { repoOf: () => "Backlog", terminalOf: () => null, pick: null });
  assert.deepEqual(unnamed.groups[0].starting, [{ key: ID, title: "New session", selected: false }]);
  assert.equal(unnamed.groups[0].starting.length, 1);
});

test("a start whose terminal already lists is that row: no Starting row, and the row is selected for the pick", () => {
  const groups = [{ repository: "Backlog", rows: [{ address: "w:1" }, { address: "w:9" }], needs: 0, manager: null }];
  const start = { transcriptId: ID, folder: "D:/Repos/Backlog", name: "fix it" };
  const found = withStarts(groups, [start], { repoOf: () => "Backlog", terminalOf: () => ({ address: "w:9" }), pick: ID });
  assert.equal(found.groups[0].starting, undefined);
  assert.equal(found.selected, "w:9");
  assert.equal(withStarts(groups, [start], { repoOf: () => "Backlog", terminalOf: () => ({ address: "w:9" }), pick: null }).selected, null);
  const plan = [{ repository: "Backlog", rows: [{ address: "w:1", plan: { sessions: [{ address: "w:9" }] } }], needs: 0, manager: null }];
  assert.equal(withStarts(plan, [start], { repoOf: () => "Backlog", terminalOf: () => ({ address: "w:9" }), pick: ID }).selected, "w:9");
});

test("the project manager's Stop closes its tab, else kills its terminal; nothing without one", () => {
  assert.deepEqual(headStopCommand({ address: "t7", tab: "tab-4" }), { command: "tab.close", args: { id: "tab-4" } });
  assert.deepEqual(headStopCommand({ address: "t7", tab: null }), { command: "terminal.kill", args: { terminal: "t7" } });
  assert.equal(headStopCommand({ tab: "tab-4" }), null);
  assert.equal(headStopCommand(null), null);
});

test("a head's row: play and stop icon buttons shipped beside the mod, a spinner while starting, no PM pill", () => {
  for (const glyph of ["play", "stop", ...HEADS.map((head) => head.icon)]) assert.ok(fs.existsSync(path.join(HERE, `${glyph}.svg`)), `${glyph}.svg`);
  const main = fs.readFileSync(path.join(HERE, "main.js"), "utf8");
  const rows = fs.readFileSync(path.join(HERE, "head-rows.js"), "utf8");
  assert.match(rows, /svg\("mods\/backlog-projects\/play\.svg"\)/);
  assert.match(rows, /svg\("mods\/backlog-projects\/stop\.svg"\)/);
  assert.match(rows, /svg\("mods\/workspace-chrome\/spinner\.svg"\)\.size\(12\)\.spin\(900\), `Starting the \$\{head\.name\}`, true\)/);
  assert.match(rows, /`stop-\$\{id\}`[^\n]*`Stop the \$\{head\.name\}: closes its tab`/);
  assert.match(rows, /`start-\$\{id\}`[^\n]*`Start the \$\{head\.name\}`/);
  assert.match(main, /\.tooltip\(label\)\s*\.accessibility_label\(label\)/);
  assert.match(rows, /headStopCommand\(group\[head\.key\]\)/);
  for (const text of [main, rows]) {
    assert.doesNotMatch(text, /child\("PM"\)/);
    assert.doesNotMatch(text, /\.child\(starting \? "Starting" : "Start"\)/);
  }
});

test("a group's header carries a + that opens New session on its clone, and no session count", () => {
  assert.ok(fs.existsSync(path.join(HERE, "new.svg")));
  const main = fs.readFileSync(path.join(HERE, "main.js"), "utf8");
  assert.match(main, /svg\("mods\/backlog-projects\/new\.svg"\)/);
  assert.match(main, /cx\.stop_propagation\(\); this\.newSession\(group\)/, "a press on + does not fold the group");
  assert.doesNotMatch(main, /group\.count/);
  assert.equal(NEW_SESSION_FOLDER, TAKEN_FOLDER, "backlog-sessions reads the name this mod writes");
  assert.equal(OPEN_NEW_SESSION, `backlog-area.${NEW_SESSION_COMMAND}`);
});

// Delivery state: what each row's dot says, from herdr's turn, Backlog's questions and the
// session's delivery run, plus its plan entry and pull request where known.
const S1 = "145e7e7f-23b7-4d93-8e9d-4f195e3dcf51";
const S2 = "0f4e2a1c-9b3d-4c7e-8a2b-1d2e3f4a5b6c";
const live = (status, over = {}) => ({ address: "t", state: "live", status, labels: { "claude.session": S1 }, ...over });
const run = (over = {}) => ({ id: "r1", status: "in_progress", inProgress: true, sessionIds: [S1], approval: null, stages: [{ name: "Scope", status: "done" }, { name: "Implement", status: "in_progress" }], ...over });
const gate = (decision = "pending") => run({
  status: "parked", inProgress: false, approval: { decision },
  stages: [{ name: "Verify", status: "done" }, { name: "Personal Validation", status: "in_progress" }, { name: "Create Pull Request", status: "pending" }],
});

test("delivery state: an ended terminal, then needs you, then running, then landed, parked, idle", () => {
  const known = true;
  assert.equal(deliveryStateOf({ state: "finished", status: "done" }, { known, run: gate() }), "ended");
  assert.equal(deliveryStateOf(live("blocked"), { known }), "needs");
  assert.equal(deliveryStateOf(live("idle"), { known, waiting: { sessions: [S1] } }), "needs");
  assert.equal(deliveryStateOf(live("done"), { known, run: run({ status: "blocked", inProgress: false }) }), "needs", "a run left blocked waits on a person");
  assert.equal(deliveryStateOf(live("done"), { known, run: run({ stages: [{ name: "Review", status: "blocked" }] }) }), "needs", "an open run with a blocked stage");
  assert.equal(deliveryStateOf(live("working"), { known, run: run() }), "running");
  assert.equal(deliveryStateOf(live("starting"), { known }), "running");
  assert.equal(deliveryStateOf(live("working"), { known, run: gate() }), "needs", "the gate outranks a turn under way");
  assert.equal(deliveryStateOf(live("done"), { known, run: run({ status: "done", inProgress: false }) }), "landed");
  assert.equal(deliveryStateOf(live("done"), { known, run: run({ status: "done", inProgress: false }), pr: { number: 7, state: "OPEN", isDraft: false } }), "parked", "a finished run's open pull request is not landed");
  assert.equal(deliveryStateOf(live("idle"), { known, entry: { status: "done" } }), "landed");
  assert.equal(deliveryStateOf(live("done"), { known, pr: { number: 7, state: "MERGED", isDraft: false } }), "landed");
  assert.equal(deliveryStateOf(live("done"), { known, pr: { number: 7, state: "OPEN", isDraft: true } }), "parked");
  assert.equal(deliveryStateOf(live("idle"), { known, entry: { status: "in-progress" } }), "parked");
  assert.equal(deliveryStateOf(live("done"), { known, run: run() }), "parked");
  assert.equal(deliveryStateOf(live("done"), { known, run: run({ status: "parked", inProgress: false, stages: [] }) }), "parked");
  assert.equal(deliveryStateOf(live("done"), { known }), "idle", "a turn ended with nothing to show is idle, not green");
  assert.equal(deliveryStateOf(live("done"), { known, pr: { number: 7, state: "CLOSED", isDraft: false } }), "idle");
});

test("delivery state: a gate parked on a draft into the plan branch is parked, the run lands it", () => {
  const known = true;
  const draft = (base) => ({ number: 2630, state: "OPEN", isDraft: true, base });
  assert.equal(deliveryStateOf(live("done"), { known, run: gate(), pr: draft("plan/code-comments") }), "parked");
  assert.equal(reasonOf("parked", live("done"), { run: gate(), pr: draft("plan/code-comments") }), "PR #2630 draft");
  assert.equal(deliveryStateOf(live("done"), { known, run: gate(), pr: draft("herdr-ide/e8c9925d") }), "needs", "stacked: the person merges it");
  assert.equal(deliveryStateOf(live("done"), { known, run: gate(), pr: draft("main") }), "needs");
  assert.equal(deliveryStateOf(live("done"), { known, run: gate() }), "needs", "no pull request yet");
  assert.equal(deliveryStateOf(live("blocked"), { known, run: gate(), pr: draft("plan/code-comments") }), "needs", "its session is blocked on the person");
  assert.equal(reasonOf("needs", live("blocked"), { run: gate(), pr: draft("plan/code-comments") }), "Blocked", "the tooltip names herdr's block, not the gate the run lands");
});

test("delivery state: a session at Personal Validation whose turn ended needs you, not green (#2591)", () => {
  assert.equal(deliveryStateOf(live("done"), { known: true, run: gate("pending"), pr: { number: 2591, state: "OPEN", isDraft: true } }), "needs");
  assert.equal(reasonOf("needs", live("done"), { run: gate("pending") }), "Personal Validation");
});

test("delivery state: before its runs are read every row reads as herdr says, as before", () => {
  for (const status of ["blocked", "working", "idle", "done", null, "starting"]) {
    const t = live(status);
    assert.equal(deliveryStateOf(t, { known: false, run: gate() }), stateOf(t, null), `herdr ${status}`);
  }
  assert.equal(deliveryStateOf(live("done"), {}), "done");
  assert.equal(deliveryStateOf(live("idle"), { known: false, waiting: { sessions: [S1] } }), "needs");
  assert.equal(deliveryStateOf({ state: "finished" }, { known: false }), "ended");
});

test("a session's run: a labelled session's own run alone; an unlabelled one only its worktree's open run", () => {
  const old = run({ id: "old", status: "done", inProgress: false, sessionIds: [S2] });
  const mine = run({ id: "mine", sessionIds: [S1.toUpperCase()] });
  const open = run({ id: "open", sessionIds: [S2] });
  assert.equal(ownRun([open, mine, old], live("idle"))?.id, "mine");
  assert.equal(ownRun([old], live("idle")), null, "an old finished run in a shared clone is not the fresh session's");
  assert.equal(ownRun([old], live("idle", { labels: {} })), null);
  assert.equal(ownRun([old, open], live("idle", { labels: {} }))?.id, "open");
  assert.equal(ownRun(null, live("idle")), null);
  assert.equal(deliveryStateOf(live("done"), { known: true, run: ownRun([old], live("done")) }), "idle");
});

test("rows rank needs, running, parked, idle, landed, ended", () => {
  const order = ["ended", "landed", "idle", "parked", "running", "needs"].sort((a, b) => RANK[a] - RANK[b]);
  assert.deepEqual(order, ["needs", "running", "parked", "idle", "landed", "ended"]);
  assert.equal(RANK.done, RANK.landed);
  assert.equal(RANK.working, RANK.running);
  const facts = (t) => ({ known: true, run: t.run ?? null });
  const [g] = groupsOf([
    T("a", { name: "landed", status: "done", run: run({ status: "done", inProgress: false }) }),
    T("b", { name: "idle", status: "done" }),
    T("c", { name: "parked", status: "done", run: run() }),
    T("d", { name: "running", status: "working" }),
    T("e", { name: "gate", status: "done", labels: { "claude.session": S1 }, run: gate() }),
  ], { facts });
  assert.deepEqual(g.rows.map((r) => [r.title, r.state]), [["gate", "needs"], ["running", "running"], ["parked", "parked"], ["idle", "idle"], ["landed", "landed"]]);
  assert.equal(g.needs, 1, "a gate-waiting row counts as needs you");
  assert.equal(g.rows[0].needs, true);
  assert.equal(g.rows[0].reason, "Personal Validation");
  assert.equal(g.rows[2].reason, "Implement");
});

test("a plan row: needs you when any of its sessions does; landed only when every entry is done", () => {
  const E1 = "11111111-1111-4111-8111-111111111111";
  const E2 = "22222222-2222-4222-8222-222222222222";
  const plan = (over = {}) => T("p1", { name: "+herdr-ide:execute-plan", status: "done", ...over });
  const child = (address, entry, over = {}) => T(address, { parent: "p1", cwd: "D:/worktrees/herdr/Backlog/x", labels: { [ENTRY_LABEL]: entry }, ...over });
  const facts = (t) => ({ known: true, run: t.run ?? null });
  const stateFor = (terminals, entries) => groupsOf(terminals, { facts, entries: () => entries })[0].rows[0];

  const needs = stateFor([plan(), child("c1", E1, { status: "done", labels: { [ENTRY_LABEL]: E1, "claude.session": S1 }, run: gate() })], null);
  assert.equal(needs.state, "needs");
  assert.equal(needs.needs, true);
  assert.equal(needs.reason, "Personal Validation");

  const done = [{ id: E1, status: "done" }, { id: E2.toUpperCase(), status: "done" }, { id: "x", status: "archived" }];
  const landed = stateFor([plan(), child("c1", E1, { state: "finished" }), child("c2", E2, { status: "idle" })], done);
  assert.equal(landed.state, "landed");
  assert.deepEqual(landed.plan.sessions.map((s) => [s.address, s.state]), [["c2", "landed"], ["c1", "ended"]], "a sub-session's entry status comes from the plan's entries");
  assert.equal(stateFor([plan({ run: run({ status: "done", inProgress: false }) })], [{ id: E1, status: "ready" }]).state, "parked", "its own run done is not landed while an entry is open");
  assert.equal(stateFor([plan()], []).state, "parked", "no entries is not landed");

  const running = stateFor([plan(), child("c1", E1, { status: "working" })], [{ id: E1, status: "in-progress" }]);
  assert.equal(running.state, "running");
  const parked = stateFor([plan(), child("c1", E1, { status: "idle" })], [{ id: E1, status: "in-progress" }, { id: E2, status: "ready" }]);
  assert.equal(parked.state, "parked");
  assert.equal(parked.plan.sessions[0].state, "parked");
  assert.equal(parked.plan.sessions[0].reason, "Entry in progress");
});

test("a plan row with nothing read takes its most urgent session's state, as before", () => {
  const plan = T("p1", { name: "+herdr-ide:execute-plan", status: "idle" });
  const child = (address, over) => T(address, { parent: "p1", labels: { [ENTRY_LABEL]: address }, ...over });
  const [g] = groupsOf([plan, child("c1", { status: "done" }), child("c2", { status: "working" })], { facts: () => ({ known: false }), entries: () => null });
  assert.equal(g.rows[0].state, "working");
  assert.equal(g.rows[0].reason, null);
});

test("between two writes of the plan file, a merged pull request and an open run count on the plan row", () => {
  const E = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222", "33333333-3333-4333-8333-333333333333"];
  const plan = T("p1", { name: "+herdr-ide:execute-plan", status: "idle" });
  const child = (address, entry, over = {}) => T(address, { parent: "p1", status: "done", labels: { [ENTRY_LABEL]: entry }, ...over });
  const rowOf = (terminals, entries) => groupsOf(terminals, { facts: (t) => ({ known: true, run: t.run ?? null, pr: t.pr ?? null }), entries: () => entries })[0].rows[0];
  const merged = { number: 7, state: "MERGED", isDraft: false };
  const row = rowOf([plan, child("c1", E[0].toUpperCase(), { pr: merged }), child("c2", E[1], { run: run() })], E.map((id) => ({ id, status: "ready" })));
  assert.deepEqual(row.plan.entries.map((e) => e.status), ["done", "in-progress", "ready"]);
  assert.deepEqual(progressOf({ entries: row.plan.entries }), { total: 3, done: 1, inSession: 1, ready: 1, from: "entries" });
  assert.equal(rowOf([plan, child("c0", E[0]), child("c1", E[0], { pr: merged })], [{ id: E[0], status: "in-progress" }]).state, "landed", "a second session of an entry counts too");
  const exited = rowOf([plan, child("c1", E[0], { state: "finished", status: null, pr: merged })], [{ id: E[0], status: "in-progress" }]);
  assert.deepEqual([exited.state, exited.plan.sessions[0].state, exited.plan.entries[0].status], ["landed", "ended", "done"], "its session exited after the merge");
  const closed = groupsOf([plan], { facts: () => ({ known: true }), entries: () => [{ id: E[0], status: "in-progress" }], merged: (tag, id) => tag === "+herdr-ide" && id === E[0] })[0].rows[0];
  assert.equal(closed.state, "landed", "its session is gone, the merge was seen");
  assert.equal(rowOf([plan, child("c1", E[0])], null).plan.entries, null, "no plan file: the bar counts the sessions");
});

test("a row's reason: the gate, a question or a block; a pull request, a stage or an entry; nothing else", () => {
  const t = live("done");
  assert.equal(reasonOf("needs", t, { run: gate() }), "Personal Validation");
  assert.equal(reasonOf("needs", t, { waiting: { sessions: [S1] } }), "Question waiting");
  assert.equal(reasonOf("needs", live("blocked"), {}), "Blocked");
  assert.equal(reasonOf("needs", t, { run: run({ status: "blocked", inProgress: false }) }), "Blocked");
  assert.equal(reasonOf("parked", t, { pr: { number: 12, state: "OPEN", isDraft: true }, run: run() }), "PR #12 draft");
  assert.equal(reasonOf("parked", t, { pr: { number: 12, state: "OPEN", isDraft: false } }), "PR #12 open");
  assert.equal(reasonOf("parked", t, { run: run() }), "Implement");
  assert.equal(reasonOf("parked", t, { entry: { status: "in-progress" } }), "Entry in progress");
  assert.equal(reasonOf("landed", t, { pr: { number: 12, state: "MERGED" } }), "PR #12 merged");
  assert.equal(reasonOf("landed", t, { entry: { status: "done" } }), "Entry done");
  assert.equal(reasonOf("landed", t, { run: run({ status: "done", inProgress: false }) }), "Run done");
  for (const state of ["idle", "running", "ended", "working", "done"]) assert.equal(reasonOf(state, t, { run: gate() }), null, state);
});

test("the worktrees to list this tick: the longest unlisted first, at most max, none listed lately; gone ones dropped", () => {
  const held = new Map([["D:\\w\\a", { listedAt: 100 }], ["D:\\w\\b", { listedAt: 50 }], ["D:\\w\\gone", { listedAt: 0 }], ["D:\\w\\c", { listedAt: 990 }]]);
  const worktrees = ["D:\\w\\a", "D:\\w\\b", "D:\\w\\c", "D:\\w\\new", "D:\\w\\a", null];
  assert.deepEqual(dueWorktrees(worktrees, held, 1000, 30, 3), { due: ["D:\\w\\new", "D:\\w\\b", "D:\\w\\a"], gone: ["D:\\w\\gone"] });
  assert.deepEqual(dueWorktrees(worktrees, held, 1000, 30, 1).due, ["D:\\w\\new"]);
  assert.deepEqual(dueWorktrees(worktrees, new Map([["D:\\w\\a", { listedAt: 990, busy: false }]]), 1000, 30, 4).due, ["D:\\w\\b", "D:\\w\\c", "D:\\w\\new"]);
  assert.deepEqual(dueWorktrees(["x"], new Map([["x", { listedAt: 0, busy: true }]]), 1000, 30, 4).due, [], "one being read is not asked again");
  assert.deepEqual(dueWorktrees(null, null, 1000, 30, 4), { due: [], gone: [] });
});

test("a live session is asked for its pull request, working or not; a plan's finished session is asked for its pull request until that merged, and the merge is kept", () => {
  const at = (cwd, over) => ({ cwd, state: "live", status: "idle", ...over });
  const exited = { state: "finished", status: null };
  const list = [at("idle"), at("busy", { status: "working" }), at("open", exited), at("merged", exited), at("again")];
  const held = new Map([["open", { listedAt: 1, pr: { state: "OPEN" } }], ["merged", { listedAt: 1, pr: { state: "MERGED" } }], ["again", { listedAt: 2, pr: { state: "MERGED" } }], ["left", { listedAt: 1, pr: { state: "MERGED" } }]]);
  assert.deepEqual(duePullRequests(list, (t) => t.cwd, held, 1000, 30, 9), { due: ["idle", "busy", "open", "again"], gone: ["left"] });
});

test("a pull request from gh pr view: its number, state and draft flag, else none", () => {
  assert.deepEqual(pullRequestOf('{"number":2591,"state":"OPEN","isDraft":true,"baseRefName":"plan/herdr-ide"}'), { number: 2591, state: "OPEN", isDraft: true, base: "plan/herdr-ide" });
  assert.deepEqual(pullRequestOf('{"number":7,"state":"MERGED","isDraft":false}\n'), { number: 7, state: "MERGED", isDraft: false, base: null });
  assert.equal(pullRequestOf("no pull requests found"), null);
  assert.equal(pullRequestOf('{"state":"OPEN"}'), null);
  assert.equal(pullRequestOf(""), null);
});

test("a row carries its pull request, drawn by its state", () => {
  const pr = { number: 7, state: "OPEN", isDraft: false };
  const row = (facts) => groupsOf([live("working")], { facts: () => facts })[0].rows[0];
  assert.deepEqual(row({ known: true, pr }).pr, pr, "a running session's too");
  assert.equal(row({ known: true }).pr, null);
  assert.deepEqual(pullRequestLook(pr), { icon: "pull-request", tone: "successText", text: "PR #7 open" });
  assert.deepEqual(pullRequestLook({ ...pr, isDraft: true }), { icon: "pull-request", tone: "muted", text: "PR #7 draft" });
  assert.deepEqual(pullRequestLook({ ...pr, state: "MERGED" }), { icon: "merged", tone: "merged", text: "PR #7 merged" });
  assert.deepEqual(pullRequestLook({ ...pr, state: "CLOSED", isDraft: true }), { icon: "pull-request", tone: "errorText", text: "PR #7 closed" });
  assert.equal(pullRequestLook(null), null);
  for (const icon of ["pull-request", "merged"]) assert.ok(fs.existsSync(path.join(HERE, `${icon}.svg`)));
});

test("the view draws each delivery state's dot, the parked one in the brand yellow, with the reason as its tooltip", () => {
  const main = fs.readFileSync(path.join(HERE, "main.js"), "utf8");
  assert.match(main, /running: "working"/);
  assert.match(main, /landed: "done"/);
  assert.match(main, /state === "parked" \? colors\.primary/);
  assert.match(main, /\.tooltip\(row\.reason\)/);
  assert.match(main, /this\.runFiles\.list\(worktree,/);
  assert.doesNotMatch(main, /"list_runs"|"get_run"/);
  assert.match(main, /"--show-toplevel"/);
  assert.match(main, /\["pr", "view", "--json", "number,state,isDraft,baseRefName"\]/);
});

test("a repository's + and its heads' buttons show on hover only, the starting spinner always", () => {
  const main = fs.readFileSync(path.join(HERE, "main.js"), "utf8");
  const rows = fs.readFileSync(path.join(HERE, "head-rows.js"), "utf8");
  assert.match(main, /hoverItem\(h_flex\(\)\.id\(id\), this, id\)/);
  assert.match(rows, /hoverItem\(h_flex\(\)\.id\(id\), view, id\)/);
  assert.match(rows, /shown = view\.hovered === id;/);
  assert.match(rows, /`Stop the \$\{head\.name\}: closes its tab`, shown\)/);
  assert.match(rows, /`Start the \$\{head\.name\}`, shown\)/);
  assert.match(main, /"New session", this\.hovered === id\)/);
  assert.match(main, /hoverButton\(button\(div\(\)\.id\(id\)\), shown\)/);
});
