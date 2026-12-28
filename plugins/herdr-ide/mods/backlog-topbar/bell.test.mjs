// node --test plugins/herdr-ide/mods/backlog-topbar/bell.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { INSTALLED, backlogSetUp, backlogWith } from "../../tests/fixtures/backlog-machine.mjs";
import { BellPoll, actionsOf } from "./bell.js";

const question = (id) => ({ id, title: `Question ${id}`, createdAt: "2026-12-26T01:00:00Z", repository: "o/r" });

// The poll with what it did: `state.shared` is backlog.needsYou, `raised` the toasts.
function bell(off, answers, published = null) {
  const b = backlogWith(off, answers);
  const state = { shared: published, raised: [], reported: [], drawn: 0, now: 1_000_000 };
  const poll = new BellPoll(b.client, {
    published: () => state.shared, share: (value) => { state.shared = value; }, raise: (t) => state.raised.push(t.title),
    names: async () => ({ aliases: { "o/r": "Short" }, names: {} }), setUp: backlogSetUp, report: (operation) => state.reported.push(operation), now: () => state.now,
  });
  return { ...b, state, poll, tick: () => poll.tick(() => { state.drawn += 1; }) };
}

test("the bar draws the bell only while questions are on, and Stop all always", () => {
  assert.deepEqual(actionsOf(true), ["bell", "stop"]);
  assert.deepEqual(actionsOf(false), ["stop"]);
});

test("questions on: each new question is published under its project and raised once", async () => {
  const { tick, state, poll } = bell([], { list_needs_you: { questions: [question("a")] } });
  assert.equal(poll.asks, false, "no bell before the settings are read");
  await tick();
  await tick();
  assert.equal(poll.asks, true);
  assert.equal(state.shared.count, 1);
  assert.equal(state.shared.questions[0].project, "Short");
  assert.deepEqual(state.raised, ["Question a"]);
});

test("questions off: nothing is read, raised or drawn, and what an earlier run published goes", async () => {
  const { tick, state, sent, poll } = bell(["questions"], {}, { count: 1, questions: [question("a")], sessions: [] });
  await tick();
  assert.equal(poll.asks, false);
  assert.equal(state.shared, null);
  assert.deepEqual([sent, state.raised, state.reported, state.drawn], [[], [], [], 0]);
});

test("a read under way when questions go off is dropped", async () => {
  const b = bell([], { list_needs_you: () => { b.turn("questions", "off"); return { questions: [question("a")] }; } });
  await b.tick();
  assert.deepEqual([b.state.shared, b.state.raised], [null, []]);
  await b.tick();
  assert.equal(b.poll.asks, false);
  assert.deepEqual(b.sent, ["list_needs_you"]);
});

test("questions turned off empties what was published, and on again publishes it without a second toast", async () => {
  const { tick, state, turn } = bell([], { list_needs_you: { questions: [question("a")] } });
  await tick();
  turn("questions", "off");
  await tick();
  assert.equal(state.shared, null);
  turn("questions", "backlog");
  await tick();
  assert.equal(state.shared.count, 1);
  assert.deepEqual(state.raised, ["Question a"]);
});

test("what the settings emptied is published again though the questions stayed the same", async () => {
  const { tick, state } = bell([], { list_needs_you: { questions: [question("a")] } });
  await tick();
  state.shared = null;
  await tick();
  assert.equal(state.shared.count, 1);
});

test("a failure keeps the last list, waits before the next read, and goes at once when questions go off", async () => {
  let fails = false;
  const { tick, state, sent, turn, poll } = bell([], { list_needs_you: () => { if (fails) throw new Error("closed"); return { questions: [question("a")] }; } });
  await tick();
  fails = true;
  await tick();
  await tick();
  assert.equal(sent.length, 2);
  assert.deepEqual([state.shared.count, state.shared.error, poll.error], [1, true, "closed"]);
  assert.deepEqual(state.reported, ["read questions"]);
  turn("questions", "off");
  await tick();
  assert.deepEqual([state.shared, poll.error], [null, null]);
});

test("the bar speaks of Backlog where it is set up, whatever is off, and once it is found later", async () => {
  const off = bell(["questions", "entries", "queue", "sessions"], {});
  await off.tick();
  assert.equal(off.poll.backlog, true, "every source off");
  const { files, tick, turn, poll } = bell(["questions"], {});
  const settings = files[INSTALLED];
  delete files[INSTALLED];
  await tick();
  assert.equal(poll.backlog, false, "without Backlog, one source chosen or not");
  files[INSTALLED] = settings;
  turn("questions", "off");
  await tick();
  assert.equal(poll.backlog, true);
});
