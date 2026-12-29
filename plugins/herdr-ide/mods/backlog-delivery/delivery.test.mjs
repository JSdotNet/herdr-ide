// node --test plugins/herdr-ide/mods/backlog-delivery/delivery.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { FILE, INSTALLED, GRANTED, backlogWith, client as backlogClient, lockSettings, machine, saved } from "../../tests/fixtures/backlog-machine.mjs";
import {
  NO_PLAN, NO_RUN, agentIdsOf, awaitsValidation, claudeFoldersFrom, claudeProjectFolder, dueEntries, rereads, currentStage, duration, entryAgents, entryChildren, entryRow, followedAddress, hasContent, isManager,
  labelledSession, ownRun, pickRun, planEntries, planTagOf, runView, sessionCwd, sessionKind, stageMark, stageNote, worktreeKey,
  currentStepIndex, elapsedOf, executionChips, kindOf, pullRequestOf, pullRequestRef, recentMoves, runLine, runMark, slicesOf, statusChip, stepsOf,
} from "./delivery.js";

const SESSION = "145e7e7f-23b7-4d93-8e9d-4f195e3dcf51";
const stages = (...pairs) => pairs.map(([name, status]) => ({ name, status, durationMs: null, doneCount: status === "done" ? 1 : 0 }));
const parked = (decision = "pending") => ({
  id: "run-1", skillId: "flow-code", title: "Delivery mod", status: "parked", inProgress: false, changeKind: "new-functionality", repo: "JSdotNet/Backlog",
  sessionIds: [SESSION], approval: decision ? { decision } : null,
  stages: stages(["Scope", "done"], ["Verify", "done"], ["Personal Validation", "pending"], ["Create Pull Request", "done"], ["Summary", "pending"]),
});

test("follows the menu's pick while its terminal lives, else the focused agent", () => {
  const live = new Set(["t1", "t2"]);
  assert.equal(followedAddress({ terminal: "t1" }, "t2", live), "t1");
  assert.equal(followedAddress({ terminal: "gone" }, "t2", live), "t2");
  assert.equal(followedAddress(null, null, live), null);
});

test("reads the session from the terminal's claude.session label", () => {
  assert.equal(labelledSession({ labels: { "claude.session": SESSION.toUpperCase() } }), SESSION);
  assert.equal(labelledSession({ labels: { "claude.session": "nope" } }), null);
  assert.equal(labelledSession(undefined), null);
});

test("picks the session's own run, then an open one, then the newest", () => {
  const other = { id: "other", inProgress: true, sessionIds: ["x"] };
  const mineOld = { id: "mine-old", inProgress: false, sessionIds: [SESSION] };
  const newest = { id: "newest", inProgress: false, sessionIds: [] };
  assert.equal(pickRun([other, mineOld], SESSION).id, "mine-old");
  assert.equal(pickRun([newest, other], null).id, "other");
  assert.equal(pickRun([newest], "unknown").id, "newest");
  assert.equal(pickRun([], SESSION), null);
  assert.equal(pickRun(undefined, null), null);
});

test("the Delivery tab shows only a run that names its session, an open one first", () => {
  const other = { id: "other", inProgress: true, sessionIds: ["x"] };
  const unnamed = { id: "unnamed", inProgress: true, sessionIds: [] };
  const done = { id: "done", inProgress: false, sessionIds: [SESSION] };
  const open = { id: "open", inProgress: true, sessionIds: [SESSION] };
  assert.equal(ownRun([other, unnamed], SESSION), null);
  assert.equal(ownRun([other, done, open], SESSION.toUpperCase()).id, "open");
  assert.equal(ownRun([other, done], SESSION).id, "done");
  assert.equal(ownRun([other], null), null);
  assert.equal(ownRun(undefined, SESSION), null);
});

test("marks done and skipped as done, under way and blocked as waiting, the rest to do", () => {
  assert.deepEqual(["done", "skipped", "in_progress", "blocked", "pending", undefined].map(stageMark), ["done", "done", "waiting", "waiting", "todo", "todo"]);
});

test("Personal Validation waits while its stage runs or a pending decision stands", () => {
  assert.equal(awaitsValidation(parked()), true);
  assert.equal(awaitsValidation(parked("approved")), false);
  assert.equal(awaitsValidation(parked("rejected")), false);
  assert.equal(awaitsValidation(parked(null)), false);
  const running = { ...parked(null), status: "in_progress", stages: stages(["Ready", "done"], ["Personal Validation", "in_progress"]) };
  assert.equal(awaitsValidation(running), true);
  assert.equal(awaitsValidation({ ...running, status: "cancelled" }), false);
  assert.equal(awaitsValidation({ ...running, stages: stages(["Implement", "in_progress"]) }), false);
  assert.equal(awaitsValidation(null), false);
  // A Revise is recorded as rejected; the stage under way again still waits, an approval never does.
  assert.equal(awaitsValidation({ ...running, approval: { decision: "rejected" } }), true);
  assert.equal(awaitsValidation({ ...running, approval: { decision: "approved" } }), false);
});

// A run can record a pending decision long before it gets to the gate, and a session that never
// reports its stages leaves every stage pending (run-mxqmf5pd-3q0pci).
const early = () => ({
  ...parked(), status: "in_progress", inProgress: true,
  stages: stages(["Update Base", "pending"], ["Scope", "pending"], ["Implement", "pending"], ["Personal Validation", "pending"], ["Summary", "pending"]),
});

test("a pending decision waits only once the run has reached Personal Validation", () => {
  assert.equal(awaitsValidation(early()), false);
  const halfway = early();
  halfway.stages[0].status = "done";
  halfway.stages[1].status = "in_progress";
  assert.equal(awaitsValidation(halfway), false);
  const reached = early();
  reached.stages[0].status = "done";
  reached.stages[1].status = "done";
  reached.stages[2].status = "skipped";
  assert.equal(awaitsValidation(reached), true);
  const under = early();
  under.stages[3].status = "in_progress";
  assert.equal(awaitsValidation(under), true);
  const parkedAtGate = early();
  parkedAtGate.stages[3].status = "blocked";
  assert.equal(awaitsValidation(parkedAtGate), true);
});

test("a run that has not reached the gate reads as running at its first stage to do", () => {
  const run = early();
  assert.deepEqual(statusChip(run), { label: "Running", tone: "working" });
  assert.equal(currentStage(run), "Update Base");
  const steps = stepsOf(run);
  assert.equal(steps[currentStepIndex(steps)].name, "Update Base");
  assert.equal(steps.find((s) => s.gate).mark, "todo");
});

test("a waiting validation draws the stage as waiting on you, whatever its status says", () => {
  const view = runView(parked());
  assert.equal(view.waits, true);
  assert.equal(view.title, "flow-code · Delivery mod");
  assert.equal(view.sub, "new-functionality · JSdotNet/Backlog · parked");
  assert.deepEqual(view.stages.map((s) => s.mark), ["done", "done", "waiting", "done", "todo"]);
  assert.equal(view.stages[2].note, "waiting on you");
});

test("the key changes when a stage moves", () => {
  const before = runView(parked(null));
  const run = parked(null);
  run.stages[4] = { ...run.stages[4], status: "in_progress" };
  assert.notEqual(runView(run).key, before.key);
  assert.equal(runView(parked(null)).key, before.key);
  assert.equal(runView(null), null);
});

test("spells a Windows worktree with backslashes, as the surface files it", () => {
  assert.equal(worktreeKey("D:/worktrees/claude/Backlog/x"), "D:\\worktrees\\claude\\Backlog\\x");
  assert.equal(worktreeKey("D:\\a\\b\\"), "D:\\a\\b");
  assert.equal(worktreeKey("/home/me/repo/"), "/home/me/repo");
});

test("a parked run with Personal Validation blocked and a pending decision waits", () => {
  const run = { ...parked(), stages: stages(["Ready", "done"], ["Personal Validation", "blocked"], ["Create Pull Request", "done"]) };
  const view = runView(run);
  assert.equal(view.waits, true);
  assert.deepEqual(view.stages.map((s) => s.mark), ["done", "waiting", "done"]);
});

test("notes say how a stage went", () => {
  assert.equal(stageNote({ name: "Review", status: "done", doneCount: 2, durationMs: 125_000 }, false), "pass 2 · 2m 5s");
  assert.equal(stageNote({ name: "Plan", status: "skipped" }, false), "skipped");
  assert.equal(stageNote({ name: "Verify", status: "blocked" }, false), "blocked");
  assert.equal(stageNote({ name: "Build", status: "in_progress" }, false), "running");
  assert.equal(stageNote({ name: "Scope", status: "pending", doneCount: 0 }, false), "");
  assert.deepEqual([0, 42_000, 60_000, 3_725_000].map(duration), ["", "42s", "1m", "1h 2m"]);
});

const PLAN_ARGV = ["pwsh", "-Command", "& 'start-claude.ps1' '--session-id' 'a15c' '/backlog-desktop:execute-plan +orchestrator-pm-roles branch'"];

test("recognises a plan by its tab title or its launch argv, both execute-plan forms", () => {
  assert.equal(planTagOf({ name: null }, "+my-plan:execute-plan"), "+my-plan");
  assert.equal(planTagOf({ argv: PLAN_ARGV }, "Some title"), "+orchestrator-pm-roles");
  assert.equal(planTagOf({ argv: ["claude", "/backlog-herdr:execute-plan +p1"] }), "+p1");
  assert.equal(planTagOf({ argv: ["claude", "fix the bug"] }, "a task"), null);
});

test("names a session a project manager, a scout, a plan or a task, and says why one shows no run", () => {
  const pm = { labels: { "backlog.agent": "project-manager" }, argv: [] };
  assert.equal(isManager(pm), true);
  assert.deepEqual(sessionKind(pm, null, 0), { kind: "manager" });
  assert.deepEqual(sessionKind({ labels: { "backlog.agent": "scout" }, argv: [] }, null, 0), { kind: "scout" });
  assert.deepEqual([Object.keys(NO_PLAN), Object.keys(NO_RUN)], [["manager", "scout", "task"], ["manager", "scout", "plan"]]);
  assert.deepEqual([NO_PLAN.scout, NO_RUN.scout], ["A scout runs no plan.", "A scout runs no delivery flow."]);
  assert.deepEqual(sessionKind({ argv: PLAN_ARGV }, null, 0), { kind: "plan", tag: "+orchestrator-pm-roles" });
  // A session with entry children heads a plan even when neither title nor argv says so.
  assert.deepEqual(sessionKind({ argv: [] }, "plain", 2), { kind: "plan", tag: null });
  assert.deepEqual(sessionKind({ argv: [] }, "plain", 0), { kind: "task" });
  assert.deepEqual(sessionKind(undefined, null, 0), { kind: "task" });
});

test("a task session without a pane folder falls back to its terminal's folder", () => {
  assert.equal(sessionCwd("D:/a", { cwd: "D:/b" }), "D:/a");
  assert.equal(sessionCwd(null, { cwd: "D:/b" }), "D:/b");
  assert.equal(sessionCwd(undefined, undefined), null);
});

test("spells a folder the way Claude names its projects folder", () => {
  assert.equal(claudeProjectFolder("D:/worktrees/herdr/Backlog/orchestrator-pm-roles-a15c6d46"), "D--worktrees-herdr-Backlog-orchestrator-pm-roles-a15c6d46");
  assert.equal(claudeProjectFolder("D:\\Repos\\Backlog\\"), "D--Repos-Backlog");
  assert.equal(claudeProjectFolder(null), null);
});

test("reads the sub-agent ids from a subagents folder's meta files", () => {
  assert.deepEqual(agentIdsOf(["agent-a18.jsonl", "agent-a18.meta.json", "agent-b2.meta.json", "notes.txt"]), ["a18", "b2"]);
  assert.deepEqual(agentIdsOf(undefined), []);
});

const meta = (description, extra = {}) => ({ worktreePath: `D:\\Repos\\Backlog\\.claude\\worktrees\\agent-${description[0]}`, description, finished: false, spawnDepth: 1, ...extra });

test("an entry per top-level sub-agent with a worktree; its own helpers are not entries", () => {
  const entries = entryAgents([
    { id: "a1", meta: meta("1 - Amend the decision records", { finished: true }) },
    { id: "a7", meta: meta("7 - Clean up worktrees") },
    { id: "r1", meta: { inheritedWorktreePath: "D:\\x", description: "Review clean-up diff", parentAgentId: "a7", spawnDepth: 2 } },
    { id: "bad", meta: null },
  ]);
  assert.deepEqual(entries.map((e) => [e.key, e.description, e.finished]), [["agent-a1", "1 - Amend the decision records", true], ["agent-a7", "7 - Clean up worktrees", false]]);
  assert.equal(entries[0].worktree, "D:\\Repos\\Backlog\\.claude\\worktrees\\agent-1");
});

test("an entry per herdr child labelled backlog.entry, its folder the worktree", () => {
  const all = [
    { address: "t5", parent: "t1", cwd: "D:/wt/plan-3", state: "live", labels: { "backlog.entry": "3", "claude.session": SESSION } },
    { address: "t6", parent: "t1", cwd: "D:/wt/other", state: "live", labels: {} },
    { address: "t7", parent: "t2", cwd: "D:/wt/x", state: "live", labels: { "backlog.entry": "1" } },
    { address: "t8", parent: "t1", cwd: "D:/wt/plan-1", state: "exited", name: "First", labels: { "backlog.entry": "1" } },
  ];
  const entries = entryChildren(all, "t1", new Map([["t5", "Third entry"]]));
  assert.deepEqual(entries.map((e) => [e.key, e.description, e.worktree, e.sessionId, e.finished]), [
    ["t5", "Third entry", "D:\\wt\\plan-3", SESSION, false],
    ["t8", "First", "D:\\wt\\plan-1", null, true],
  ]);
  assert.ok(entries.every((e) => typeof e.entryId === "string" && e.entryId !== ""), "each child names the entry it runs");
  assert.deepEqual(entryChildren(all, null, new Map()), []);
});

test("merges both entry sources, one row per worktree, in entry order", () => {
  const agentsFound = [{ key: "agent-b", description: "10 - Last", worktree: "D:\\b", finished: false }, { key: "agent-a", description: "2 - Second", worktree: "D:\\a", finished: true }];
  const children = [{ key: "t5", description: "Second (tab)", worktree: "d:\\A", finished: false, sessionId: SESSION, address: "t5" }, { key: "t6", description: "1 - First", worktree: "D:\\c", finished: false }];
  const merged = planEntries(agentsFound, children);
  assert.deepEqual(merged.map((e) => e.key), ["t6", "t5", "agent-b"]);
  assert.equal(merged[1].sessionId, SESSION);
});

test("the current stage is the one under way, the one waiting on you, or the next to do", () => {
  const run = (status, ...pairs) => ({ status, stages: stages(...pairs) });
  assert.equal(currentStage(run("in_progress", ["Scope", "done"], ["Implement", "in_progress"], ["Verify", "pending"])), "Implement");
  assert.equal(currentStage(parked()), "Personal Validation");
  assert.equal(currentStage(run("in_progress", ["Scope", "done"], ["Plan", "skipped"], ["Implement", "pending"])), "Implement");
  assert.equal(currentStage(run("done", ["Scope", "done"], ["Summary", "done"])), null);
  assert.equal(currentStage(null), null);
});

test("an entry row reads its run's status, stage and whether validation waits", () => {
  const entry = { key: "agent-a", description: "2 - Second", worktree: "D:\\a", finished: false };
  const row = entryRow(entry, parked());
  assert.deepEqual({ ...row, key: undefined }, { key: undefined, entry: "agent-a", description: "2 - Second", status: "parked", stage: "Personal Validation", waits: true });
  assert.equal(entryRow(entry, null).status, "no run yet");
  assert.equal(entryRow({ ...entry, finished: true }, null).status, "finished, no run");
  assert.notEqual(entryRow(entry, null).key, row.key);
});

test("lists at most a few due entries a tick, the longest unlisted first, never a settled one", () => {
  const e = (key, finished = false) => ({ key, finished });
  const entries = [e("a"), e("b"), e("c"), e("d"), e("done"), e("gone", true), e("fresh")];
  const runs = new Map([
    ["a", { listedAt: 500, run: null }], ["b", { listedAt: 100, run: { status: "in_progress" } }],
    ["done", { listedAt: 0, run: { status: "done" } }], ["gone", { listedAt: 0, run: { status: "parked" } }],
    ["fresh", { listedAt: 99_000, run: null }],
  ]);
  // c and d were never listed; done ended and gone finished with its run found, so neither is listed again.
  assert.deepEqual(dueEntries(entries, runs, 100_000, 15_000, 3), ["c", "d", "b"]);
  assert.deepEqual(dueEntries(entries, runs, 100_000, 15_000, 10), ["c", "d", "b", "a"]);
  // A finished entry with no run found yet is still looked for.
  assert.deepEqual(dueEntries([e("x", true)], new Map(), 100_000, 15_000, 3), ["x"]);
  // ...but once one list found none, it settles: a finished entry starts no run later.
  assert.deepEqual(dueEntries([e("x", true)], new Map([["x", { listedAt: 1, run: null }]]), 100_000, 15_000, 3), []);
  assert.deepEqual(dueEntries(undefined, new Map(), 1, 15_000, 3), []);
});

test("reads the Claude folders: ~/.claude and every account folder under home, once each", () => {
  const settings = JSON.stringify({ accounts: [
    { id: "work", configDir: "C:\\Users\\me\\.claude-work" }, { id: "away", configDir: "E:/elsewhere" },
    { id: "dup", configDir: "C:/Users/me/.claude-work/" }, { id: "bad" },
  ] });
  assert.deepEqual(claudeFoldersFrom(settings, "C:\\Users\\me"), ["C:/Users/me/.claude", "C:/Users/me/.claude-work"]);
  assert.deepEqual(claudeFoldersFrom("not json", "C:/Users/me"), ["C:/Users/me/.claude"]);
  assert.deepEqual(claudeFoldersFrom(null, "/home/me/"), ["/home/me/.claude"]);
});

test("the opened entry's run is re-read only while it is found and not settled", () => {
  assert.equal(rereads({ finished: false }, { run: { id: "r", status: "in_progress" } }), true);
  assert.equal(rereads({ finished: false }, { run: { id: "r", status: "done" } }), false);
  assert.equal(rereads({ finished: true }, { run: { id: "r", status: "parked" } }), false);
  assert.equal(rereads({ finished: false }, { run: null }), false);
});

test("Delivery follows nothing for a Notifications question with no live terminal", () => {
  const unlinked = { terminal: null, tab: null, from: "notifications", question: "q7", evidence: [] };
  assert.equal(followedAddress(unlinked, "t9", new Set(["t9"])), null);
});

test("Delivery still follows focus for any other pick without a terminal", () => {
  assert.equal(followedAddress({ terminal: null, from: "agents" }, "t9", new Set(["t9"])), "t9");
  assert.equal(followedAddress(null, "t9", new Set(["t9"])), "t9");
  assert.equal(followedAddress({ terminal: "t1", from: "notifications", question: "q7" }, "t9", new Set(["t1", "t9"])), "t1", "a linked question follows its terminal");
});

const RUN_SESSION = "11111111-1111-1111-1111-111111111111";

test("Delivery has content when a run of the worktree names the session", () => {
  const runs = [{ id: "r2", sessionIds: [] }, { id: "r1", sessionIds: [RUN_SESSION.toUpperCase()] }];
  assert.equal(hasContent(runs, RUN_SESSION), true);
});

test("the newest run of the worktree alone is not the session's content", () => {
  assert.equal(hasContent([{ id: "r2", sessionIds: ["22222222-2222-2222-2222-222222222222"], inProgress: true }], RUN_SESSION), false);
  assert.equal(hasContent([{ id: "r2", sessionIds: [] }], null), false);
  assert.equal(hasContent([], RUN_SESSION), false);
});

test("a run question's run is content", () => {
  assert.equal(hasContent([{ id: "r2", sessionIds: [] }], RUN_SESSION, "r2"), true);
  assert.equal(hasContent([{ id: "r2", sessionIds: [] }], RUN_SESSION, "r9"), false);
});

test("Delivery's content is unknown before its worktree is first listed", () => {
  assert.equal(hasContent(undefined, RUN_SESSION), null);
});

// --- The Delivery tab's single run: stepper, detail and header.

const ENGINE = ["Update Base", "Scope", "Plan", "Implement", "Review", "Build & Test", "Verify", "Spec Check", "Ready", "Personal Validation", "Create Pull Request", "Report Back", "Summary"];
const flow = (statuses, over = {}) => ({
  id: "run-2", skillId: "flow-code", title: "Rule harness", status: "in_progress", inProgress: true, changeKind: "new-functionality", approval: null,
  startedAt: "2026-12-15T10:00:00Z", updatedAt: "2026-12-15T10:20:00Z", runContext: { kind: "feature" },
  stages: ENGINE.map((name, i) => ({ name, status: statuses[i] ?? "pending", durationMs: statuses[i] === "done" ? 60_000 : null, doneCount: statuses[i] === "done" ? 1 : 0, execution: null })),
  ...over,
});

test("the stepper folds Implement and Review into one loop step, in the run's order, Personal Validation a gate", () => {
  const r = flow(["done", "done", "skipped", "in_progress", "pending"]);
  r.stages[3].execution = { agent: "csharp-coding:coding", effort: "high", round: 2, slice: "2", mode: "fork" };
  const steps = stepsOf(r);
  assert.deepEqual(steps.map((s) => s.name), ["Update Base", "Scope", "Plan", "Implement ⇄ Review", "Build & Test", "Verify", "Spec Check", "Ready", "Personal Validation", "Create Pull Request", "Report Back", "Summary"]);
  assert.deepEqual(steps.slice(0, 5).map((s) => [s.mark, s.meta]), [["done", "1m"], ["done", "1m"], ["skipped", "skipped"], ["active", "slice 2 · round 2"], ["todo", ""]]);
  assert.deepEqual([steps[8].gate, steps[8].mark, steps[8].meta], [true, "todo", "gate"]);
  assert.equal(currentStepIndex(steps), 3);
  assert.deepEqual(executionChips(r.stages[3]), ["csharp-coding:coding", "effort high", "round 2", "fork"]);
});

test("the loop stays active between implement and review, and is done once both are", () => {
  assert.equal(stepsOf(flow(["done", "done", "skipped", "done", "pending"]))[3].mark, "active");
  assert.equal(stepsOf(flow(["done", "done", "skipped", "done", "done"]))[3].mark, "done");
  assert.equal(stepsOf(flow(["done", "done", "skipped", "done", "done"]))[3].meta, "2m");
  assert.equal(stepsOf(flow(["done", "done", "skipped", "done", "pending"], { status: "cancelled", inProgress: false }))[3].mark, "todo", "a cancelled run's half loop never comes");
});

test("Personal Validation waiting on the person is the current step, marked needs", () => {
  const r = flow(["done", "done", "skipped", "done", "done", "done", "done", "done", "done", "in_progress"]);
  const steps = stepsOf(r);
  assert.equal(steps[8].mark, "needs");
  assert.equal(currentStepIndex(steps), 8);
  assert.deepEqual(statusChip(r), { label: "Needs you", tone: "needsYou" });
});

test("Personal Validation parked on a draft into the plan branch is the run's to land, not the person's", () => {
  const r = flow(["done", "done", "skipped", "done", "done", "done", "done", "done", "done", "in_progress"]);
  const pr = { number: 2630, state: "OPEN", draft: true, base: "plan/code-comments" };
  assert.notEqual(stepsOf(r, pr)[8].mark, "needs");
  assert.deepEqual(statusChip(r, pr), { label: "Landing", tone: "working" });
  assert.deepEqual(statusChip(r, { ...pr, base: "main" }), { label: "Needs you", tone: "needsYou" });
});

test("a run without both loop stages keeps its stages as they are", () => {
  const r = { stages: [{ name: "Drafting", status: "done", durationMs: 5000 }, { name: "Check Review", status: "in_progress" }, { name: "Personal Validation", status: "pending" }] };
  assert.deepEqual(stepsOf(r).map((s) => [s.name, s.mark]), [["Drafting", "done"], ["Check Review", "active"], ["Personal Validation", "todo"]]);
  assert.equal(currentStepIndex([]), -1);
});

test("slices come from the loop's executions, each at its highest round", () => {
  const stagesWithRuns = [
    { execution: { runs: [{ slice: "1", round: 1 }, { slice: "1", round: 2 }, { slice: "2", round: 1 }] } },
    { execution: { slice: "3", round: 1 } }, { execution: null },
  ];
  assert.deepEqual(slicesOf(stagesWithRuns), [{ slice: "1", round: 2 }, { slice: "2", round: 1 }, { slice: "3", round: 1 }]);
  assert.deepEqual(slicesOf([]), []);
});

test("recent moves put the stage under way first, then the stages done from the last back", () => {
  const r = flow(["done", "done", "skipped", "in_progress"]);
  r.stages[1].doneCount = 2;
  assert.deepEqual(recentMoves(r), [
    { name: "Implement", what: "under way" }, { name: "Scope", what: "done, pass 2 · 1m" }, { name: "Update Base", what: "done · 1m" },
  ]);
});

test("the header reads elapsed time, flow · kind · branch → base, and the status chip", () => {
  const r = flow(["done"]);
  assert.equal(elapsedOf(r, Date.parse("2026-12-15T10:38:00Z")), "38m");
  assert.equal(elapsedOf({ ...r, inProgress: false }, Date.now()), "20m", "an ended run stops at its last update");
  assert.equal(elapsedOf({}, 0), "");
  assert.equal(kindOf(r), "feature");
  assert.equal(kindOf({ changeKind: "bug-fix" }), "bug-fix");
  assert.equal(runLine(r, "claude/rule-harness", "plan/rules"), "flow-code · feature · claude/rule-harness → plan/rules");
  assert.equal(runLine(r, "claude/rule-harness", null), "flow-code · feature · claude/rule-harness");
  assert.deepEqual(statusChip(r), { label: "Running", tone: "working" });
  assert.deepEqual(statusChip({ ...r, status: "done", inProgress: false }), { label: "Done", tone: "done" });
  assert.deepEqual(statusChip({ ...r, status: "parked", inProgress: false }), { label: "Parked", tone: "idle" });
  assert.equal(statusChip(null), null);
});

test("the tab title carries a live dot only while the run is under way", () => {
  assert.deepEqual(runMark(flow([])), { live: true });
  assert.equal(runMark({ ...flow([]), inProgress: false }), null);
  assert.equal(runMark({ ...flow([]), status: "done" }), null);
  assert.equal(runMark(null), null);
});

test("reads the branch's pull request from gh, the open one first, and names it", () => {
  const out = JSON.stringify([{ number: 9, state: "CLOSED", isDraft: false, baseRefName: "main" }, { number: 12, state: "OPEN", isDraft: true, baseRefName: "plan/rules" }]);
  assert.deepEqual(pullRequestOf(out), { number: 12, state: "OPEN", draft: true, base: "plan/rules" });
  assert.equal(pullRequestOf("[]"), null);
  assert.equal(pullRequestOf("not json"), null);
  assert.deepEqual(pullRequestRef({ number: 12, state: "OPEN", draft: true }), { text: "draft #12", tone: "working" });
  assert.deepEqual(pullRequestRef({ number: 12, state: "MERGED", draft: false }), { text: "#12 merged", tone: "done" });
  assert.deepEqual(pullRequestRef({ number: 12, state: "OPEN", draft: false }), { text: "#12 open", tone: "working" });
  assert.equal(pullRequestRef(null), null);
});

test("Approve types into an idle session's prompt, never into a box or a busy one", async () => {
  const { approveBlocker, APPROVAL } = await import("./delivery.js");
  assert.match(APPROVAL, /approved/i);
  assert.equal(approveBlocker("done", "❯ \n  ? for shortcuts"), null);
  assert.equal(approveBlocker("idle", ""), null);
  assert.equal(approveBlocker("done", "Should I open the pull request?\n❯ "), null);
  assert.equal(approveBlocker("blocked", "Should I open the pull request?\n❯ ").box, false);
  assert.match(approveBlocker("working", "").why, /working/);
  assert.match(approveBlocker(undefined, "").why, /not running/);
  assert.match(approveBlocker("idle", null).why, /could not be read/);
  assert.deepEqual(approveBlocker("idle", "❯ 1. Yes\n  2. No\r\nEnter to select · Esc to cancel"), { why: "the session asks in a question box: answer it there", box: true });
});

const AT_GATE = ["done", "done", "skipped", "done", "done", "done", "done", "done", "done", "in_progress"];
const PLAN_DRAFT = { number: 2898, state: "OPEN", draft: true, base: "plan/proof-of-intent" };
const HELD = { question: null, heldUntil: "2026-12-24T02:09:16.930Z" };
const DISMISSED = { question: null, dismissed: true, heldUntil: null };
const ASKED = { question: "839f4ef3-1606-4080-81ea-0fdb127304c3", heldUntil: null };

test("a gate Backlog holds for the project manager can be approved, on a draft into the plan branch too", async () => {
  const { gateCallout } = await import("./delivery.js");
  const r = flow(AT_GATE, { validation: HELD });
  assert.match(gateCallout(r, PLAN_DRAFT, Date.parse("2026-12-24T01:50:00Z"), () => "03:09"), /project manager until 03:09.*approve it now/);
  assert.match(gateCallout(r, PLAN_DRAFT, Date.parse("2026-12-24T02:10:00Z")), /did not decide/, "the hold is over and no question went out");
  assert.deepEqual(statusChip(r, PLAN_DRAFT), { label: "With project manager", tone: "working" });
});

test("a gate Backlog asks the person at waits on them, on a draft into the plan branch too", async () => {
  const { gateCallout } = await import("./delivery.js");
  const r = flow(AT_GATE, { validation: ASKED });
  assert.match(gateCallout(r, PLAN_DRAFT), /waits on you/);
  assert.equal(stepsOf(r, PLAN_DRAFT)[8].mark, "needs");
  assert.deepEqual(statusChip(r, PLAN_DRAFT), { label: "Needs you", tone: "needsYou" });
  assert.equal(statusChip(flow(AT_GATE, { validation: DISMISSED }), PLAN_DRAFT).label, "Needs you", "a dismissed question decided nothing");
});

test("a run parked for the plan to merge offers no approval, whatever question it left open", async () => {
  const { gateCallout } = await import("./delivery.js");
  const left = flow(AT_GATE, { status: "parked", inProgress: false, validation: ASKED });
  assert.equal(gateCallout(left, PLAN_DRAFT), null);
  assert.equal(statusChip(left, PLAN_DRAFT).label, "Landing");
  assert.equal(gateCallout(flow(AT_GATE), PLAN_DRAFT), null);
  assert.equal(gateCallout(flow(["done", "in_progress"], { validation: HELD }), PLAN_DRAFT), null, "not at the gate yet");
});

test("Approve answers Backlog's question for a session waiting on it, else types into the session", async () => {
  const { approvalRoute, approveBlocker, APPROVAL } = await import("./delivery.js");
  assert.deepEqual(approvalRoute("working", flow(AT_GATE, { validation: ASKED })), { via: "backlog", args: { notificationId: ASKED.question, choiceIds: ["approve"] } });
  assert.deepEqual(approvalRoute("working", flow(AT_GATE, { validation: HELD })), { via: "chat", text: "I approve Personal Validation of delivery run run-2. Record my approval on its gate and carry on.", midTurn: true });
  assert.equal(approvalRoute("working", flow(AT_GATE, { validation: DISMISSED })).midTurn, true);
  assert.deepEqual(approvalRoute("working", flow(AT_GATE)), { via: "chat", text: APPROVAL, midTurn: false });
  assert.deepEqual(approvalRoute("done", flow(AT_GATE, { validation: ASKED })), { via: "chat", text: APPROVAL, midTurn: false }, "an idle session goes on from its chat");
  assert.deepEqual(approvalRoute("working", flow(AT_GATE, { validation: ASKED }), false), approvalRoute("working", flow(AT_GATE, { validation: HELD })), "with questions off, as a gate that is held");
  assert.deepEqual(approvalRoute("done", flow(AT_GATE, { validation: ASKED }), false), { via: "chat", text: APPROVAL, midTurn: false });
  assert.equal(approveBlocker("working", "❯ \n  esc to interrupt", true), null);
  assert.equal(approveBlocker("working", "Enter to select · Esc to cancel", true).box, true);
  assert.match(approveBlocker("blocked", "", true).why, /working/);
});

test("Approve answers in Backlog while questions are on, and types mid-turn with no tool called while they are off", async () => {
  const { approveGate, gateCallout, heldApproval } = await import("./delivery.js");
  const run = flow(AT_GATE, { validation: ASKED });
  const approve = async (off) => {
    const { client, sent } = backlogWith(off);
    const typed = [];
    await approveGate({ shown: run, status: () => "working", again: async (r) => r, backlog: client, read: async () => "❯ \n  esc to interrupt", send: async (text) => { typed.push(text); } });
    return { sent, typed };
  };
  assert.deepEqual(await approve([]), { sent: ["answer_question"], typed: [] });
  assert.deepEqual(await approve(["questions"]), { sent: [], typed: [heldApproval(run)] });
  assert.match(gateCallout(run), /waits on you/, "the callout comes from the run files, whatever the source");
});

test("Approve sends and types nothing while the choice of sources was never read", async () => {
  const { approveGate } = await import("./delivery.js");
  const w = machine({ [INSTALLED]: GRANTED, [FILE]: saved({ questions: "off" }) });
  lockSettings(w);
  const typed = [];
  const approve = approveGate({
    shown: flow(AT_GATE, { validation: ASKED }), status: () => "working", again: async (r) => r, backlog: backlogClient(),
    read: async () => "❯ \n  esc to interrupt", send: async (text) => { typed.push(text); },
  });
  await assert.rejects(approve, /choice of sources could not be read just now/);
  assert.deepEqual([w.sent, typed], [[], []]);
});
