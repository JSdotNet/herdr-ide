// node --test plugins/backlog-herdr/mods/backlog-notify/needs-you.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { SHARED, MOD, CARD, metaOf, ageOf, sessionOf, publish, unreachable, without, fresh, toast, answerArgs } from "./needs-you.js";

// As list_needs_you answers them, newest first.
const relay = {
  id: "q2", title: "Dispatcher script needs you", summary: "Which permission mode should dispatched sessions start in?",
  sourceContext: "sessions", subject: { context: "sessions", type: "session", id: "s-1" }, createdAt: "2026-12-04T10:05:00Z",
  answer: { choices: [{ id: "a", label: "acceptEdits", takesText: false }, { id: "d", label: "default", takesText: false }], allowMultiple: false, takesText: true, takesNote: false },
};
const gate = {
  id: "q1", title: "Personal Validation", summary: "Validate the draft pull request.",
  sourceContext: "sessions", subject: { context: "sessions", type: "run", id: "run-1" }, createdAt: "2026-12-04T10:00:00Z",
  answer: { choices: [{ id: "ok", label: "Approve", takesText: false }, { id: "no", label: "Reject", takesText: true }], allowMultiple: false, takesText: false, takesNote: false },
};
const sameSession = { ...relay, id: "q3", createdAt: "2026-12-04T10:06:00Z" };

test("the shared key and the card's mod", () => {
  assert.equal(SHARED, "backlog.needsYou");
  assert.equal(MOD, "backlog-notify");
});

test("a relay question names its session; a run's gate and a bare ask name none", () => {
  assert.equal(sessionOf(relay), "s-1");
  assert.equal(sessionOf(gate), null);
  assert.equal(sessionOf({ id: "x" }), null);
});

test("backlog.needsYou lists every open question and each waiting session once", () => {
  assert.deepEqual(publish([sameSession, relay, gate]), {
    count: 3,
    sessions: ["s-1"],
    questions: [
      { id: "q3", title: relay.title, session: "s-1", askedAt: sameSession.createdAt },
      { id: "q2", title: relay.title, session: "s-1", askedAt: relay.createdAt },
      { id: "q1", title: gate.title, session: null, askedAt: gate.createdAt },
    ],
    error: false,
  });
  assert.equal(publish([], "down").error, true);
});

test("an unreachable Backlog keeps what was published, flagged", () => {
  const before = publish([relay, gate]);
  assert.deepEqual(unreachable(before), { ...before, error: true });
  assert.deepEqual(unreachable(null), { count: 0, sessions: [], questions: [], error: true });
});

test("answering one here drops it and a session left with none", () => {
  const after = without(publish([relay, gate]), "q2");
  assert.deepEqual(after.sessions, []);
  assert.equal(after.count, 1);
  assert.equal(without(null, "q2").count, 0);
});

test("each question is raised once, oldest first, and a settled one is forgotten", () => {
  const seen = new Set();
  assert.deepEqual(fresh([relay, gate], seen).map((q) => q.id), ["q1", "q2"]);
  assert.deepEqual(fresh([sameSession, relay, gate], seen).map((q) => q.id), ["q3"]);
  assert.deepEqual(fresh([gate], seen), []);
  assert.deepEqual([...seen], ["q1"]);
});

test("the toast's click opens the answer card", () => {
  const n = toast(relay);
  assert.equal(n.title, relay.title);
  assert.equal(n.level, "warning");
  assert.match(n.body, /permission mode.*click to answer/);
  assert.deepEqual(n.action, { name: "mod.open", args: { name: "backlog-notify" } });
  assert.equal(toast({ id: "x", title: "" }).title, "Backlog needs you");
});

test("a pick or words make answer_question's arguments", () => {
  assert.deepEqual(answerArgs(relay, { choices: ["a"] }), { args: { notificationId: "q2", choiceIds: ["a"] } });
  assert.deepEqual(answerArgs(relay, { text: " plan " }), { args: { notificationId: "q2", text: "plan" } });
  // Backlog takes a choice or an open answer, not both: words typed beside a plain pick stay here.
  assert.deepEqual(answerArgs(relay, { choices: ["a"], text: "typed first" }), { args: { notificationId: "q2", choiceIds: ["a"] } });
  assert.deepEqual(answerArgs(gate, { choices: ["no"], text: "tests fail" }), { args: { notificationId: "q1", choiceIds: ["no"], text: "tests fail" } });
});

test("what the question would refuse is refused before it is sent", () => {
  assert.match(answerArgs(relay, {}).error, /Pick an answer or write one/);
  assert.match(answerArgs(relay, { choices: ["a", "d"] }).error, /Pick one/);
  assert.match(answerArgs(gate, { text: "words" }).error, /Pick an answer/);
  assert.match(answerArgs(gate, { choices: ["no"] }).error, /needs a few words/);
  assert.match(answerArgs(gate, { choices: ["zz"] }).error, /Pick an answer/);
  assert.match(answerArgs({ id: "x" }, { text: "hi" }).error, /answer it in Backlog/);
});

test("the card opens big enough for the evidence", () => {
  assert.ok(CARD.width >= 700 && CARD.height >= 600);
});

test("the meta line reads as the phone's: severity, origin and age", () => {
  const now = Date.parse("2026-12-04T12:05:00Z");
  const asked = { ...relay, severity: "warning", origin: { system: "Claude Code", place: "maatschappelijke-pas" } };
  assert.deepEqual(metaOf(asked, now), {
    kind: "question", severity: "warning", severityLabel: "Warning",
    origin: { system: "Claude Code", place: "maatschappelijke-pas" }, age: "2h",
  });
  // An older Backlog sends neither: info, no origin.
  const bare = metaOf(relay, now);
  assert.equal(bare.severity, "info");
  assert.equal(bare.origin, null);
});

test("an age in the phone's short words", () => {
  const at = "2026-12-04T10:00:00Z";
  const after = (ms) => Date.parse(at) + ms;
  assert.equal(ageOf(at, after(30_000)), "just now");
  assert.equal(ageOf(at, after(5 * 60_000)), "5m");
  assert.equal(ageOf(at, after(3 * 3_600_000)), "3h");
  assert.equal(ageOf(at, after(50 * 3_600_000)), "2d");
  assert.equal(ageOf("not a date", after(0)), "just now");
});
