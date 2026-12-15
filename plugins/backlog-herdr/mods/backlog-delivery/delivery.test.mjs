// node --test plugins/backlog-herdr/mods/backlog-delivery/delivery.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { awaitsValidation, duration, followedAddress, hasContent, labelledSession, pickRun, runView, stageMark, stageNote, worktreeKey } from "./delivery.js";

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

test("Delivery's content is unknown before list_runs answers", () => {
  assert.equal(hasContent(undefined, RUN_SESSION), null);
});
