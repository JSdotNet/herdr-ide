// node --test status-line.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { backgroundTitles, callUnderWay, clock, gateText, onlyBackground, statusLine } from "./status-line.js";

const user = { kind: "user", text: "go" };
const said = { kind: "claude", text: "On it." };
const call = (over = {}) => ({ kind: "tool", id: "t1", name: "Bash", input: { description: "Run the tests" }, ...over });
const describe = (item) => item.input.description;
const now = new Date(2026, 11, 25, 13, 0).getTime();
const atGate = (over = {}) => ({
  id: "r1", title: "Fix the tab", status: "in_progress", inProgress: true,
  stages: [{ name: "Verify", status: "done" }, { name: "Personal Validation", status: "in_progress" }],
  approval: { decision: "pending" }, validation: null, ...over,
});
const line = (over) => statusLine({ status: "working", items: [user, said], describe, now, ...over });

test("a working session says what Claude reports, on one line", () => {
  assert.deepEqual(line({ msg: "Resume waiting\n on the gate" }), { text: "Resume waiting on the gate", state: "working" });
  assert.equal(line({ msg: "Running tests", items: [user, call()], run: atGate() }).text, "Running tests", "over all else");
});

test("with no report it says the call under way, then the sub-agents, then that it thinks", () => {
  assert.equal(line({ items: [user, said, call()], subs: ["Verify"] }).text, "Run the tests");
  assert.equal(line({ subs: ["Verify the fix"] }).text, "Waiting on a sub-agent: Verify the fix");
  assert.equal(line({ subs: ["Verify", "Review", "Plan"] }).text, "Waiting on sub-agents: Verify and 2 more");
  assert.equal(line({}).text, "Thinking…");
  assert.equal(line({ items: [user, call()], describe: () => "" }).text, "Thinking…", "a call with no words");
  assert.equal(line({ items: [] }).text, "Working…", "no transcript yet");
});

test("the call under way is the last one unanswered in this turn", () => {
  const open = call();
  assert.equal(callUnderWay([user, open, call({ id: "t2", result: "ok" })]), open, "beside an answered one");
  assert.equal(callUnderWay([user, open, { kind: "user", text: "also", mid: true }]), open, "a message sent mid-turn");
  assert.equal(callUnderWay([open, user]), null, "a turn cut off");
  assert.equal(callUnderWay([user, call({ result: "" })]), null, "an empty answer is one");
  assert.equal(callUnderWay([]), null);
});

test("background work left running is named", () => {
  assert.ok(onlyBackground("1 shell still running"));
  assert.ok(onlyBackground("2 background tasks still running"));
  assert.ok(!onlyBackground("Checking whether it is still running"));
  const msg = "1 monitor still running";
  assert.equal(line({ msg, background: ["The queue"] }).text, "Waiting on a background task: The queue");
  assert.equal(line({ msg, background: ["The queue", "Tests"] }).text, "Waiting on a background task: The queue and 1 more");
  assert.equal(line({ msg }).text, msg, "no title known");
  assert.equal(line({ msg, background: ["Poll"], run: atGate() }).text, "Waiting at Personal Validation: Fix the tab");
});

test("the titles come from hc get's records at work", () => {
  const records = { a: { state: "working", title: " Tests " }, b: { state: "done", title: "Old" }, c: { state: "working" } };
  assert.deepEqual(backgroundTitles(JSON.stringify({ records })), ["Tests"]);
  assert.deepEqual(backgroundTitles("{}"), []);
  assert.deepEqual(backgroundTitles("no such terminal"), []);
});

test("a stopped session at its gate says whom it waits for", () => {
  const stopped = (run) => line({ status: "done", since: now, run });
  assert.deepEqual(stopped(atGate({ validation: { question: "q1" } })), { text: "Waiting for your approval: Fix the tab", state: "waiting" });
  assert.equal(stopped(atGate({ validation: { dismissed: true } })).text, "Waiting for your approval: Fix the tab");
  assert.equal(stopped(atGate({ validation: { heldUntil: new Date(now + 60_000).toISOString() } })).text, "Waiting for the project manager's approval: Fix the tab");
  assert.equal(stopped(atGate({ validation: { heldUntil: new Date(now - 60_000).toISOString() } })).text, "Waiting for your approval: Fix the tab", "the hold ran out");
  assert.equal(stopped(atGate({ status: "parked", inProgress: false })).text, "Parked at Personal Validation: Fix the tab");
  assert.equal(gateText(atGate({ approval: { decision: "approved" } })), null);
  assert.equal(gateText(null), null);
});

test("a stopped session says when it finished, or was stopped", () => {
  const since = new Date(2026, 11, 25, 12, 4).getTime();
  assert.deepEqual(line({ status: "idle", since }), { text: "Finished 12:04", state: "idle" });
  assert.equal(line({ status: "done", since, items: [user, said, { kind: "note", text: "Interrupted" }] }).text, "Stopped 12:04");
  const after = [{ kind: "note", text: "Interrupted" }, { kind: "user", text: "/model" }, { kind: "note", text: "Set model", mono: true }];
  assert.equal(line({ status: "done", since, items: [user, said, ...after] }).text, "Stopped 12:04", "a settings command after it");
  assert.equal(clock(new Date(2026, 11, 24, 9, 5).getTime(), now), "24 Dec 09:05");
});

test("nothing is said before the first reply, without a time, or while Claude asks", () => {
  assert.equal(line({ status: "idle", since: now, items: [] }), null);
  assert.equal(line({ status: "idle", since: now, items: [user] }), null);
  assert.equal(line({ status: "idle" }), null);
  assert.equal(line({ status: "blocked", since: now }), null);
});
