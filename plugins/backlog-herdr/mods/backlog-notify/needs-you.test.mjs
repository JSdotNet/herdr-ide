// node --test plugins/backlog-herdr/mods/backlog-notify/needs-you.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import * as needsYou from "./needs-you.js";
import { SHARED, MOD, TOPBAR, PICKED, OPEN_PAGE, FILTER, ALL, metaOf, ageOf, sessionOf, publish, unreachable, without, fresh, toast, answerArgs, bellLabel, pickOf, kindOf, aliasesOf, projectOf, projectKey, sessionNames, sourceOf, passes, revealing, firstListed } from "./needs-you.js";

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
      { id: "q3", title: relay.title, session: "s-1", askedAt: sameSession.createdAt, repository: null, project: null, kind: "question", source: "Claude session" },
      { id: "q2", title: relay.title, session: "s-1", askedAt: relay.createdAt, repository: null, project: null, kind: "question", source: "Claude session" },
      { id: "q1", title: gate.title, session: null, askedAt: gate.createdAt, repository: null, project: null, kind: "approval", source: "Delivery run" },
    ],
    error: false,
  });
  assert.equal(publish([], "down").error, true);
});

test("a delivery run's question is an approval, every other one a question", () => {
  assert.equal(kindOf(gate), "approval");
  assert.equal(kindOf(relay), "question");
  assert.equal(kindOf({ id: "x", subject: { context: "agents", type: "ask", id: "pm" } }), "question");
  assert.equal(kindOf(null), "question");
});

test("a project goes by its repository's alias, else its owner/name; none without a repository", () => {
  const aliases = aliasesOf({ repositories: [{ fullName: "JSdotNet/Backlog", alias: "backlog" }, { fullName: "JSdotNet/devbook", alias: " " }, { alias: "x" }] });
  assert.deepEqual(aliases, { "jsdotnet/backlog": "backlog" });
  assert.equal(projectOf("jsdotnet/BACKLOG", aliases), "backlog");
  assert.equal(projectOf("JSdotNet/devbook", aliases), "JSdotNet/devbook");
  assert.equal(projectOf(null, aliases), null);
  assert.equal(projectOf("  ", aliases), null);
  assert.equal(projectKey(" JSdotNet/Backlog "), "jsdotnet/backlog");
  assert.deepEqual(aliasesOf(null), {});
});

test("a session question comes from its session, named as herdr's tab names it", () => {
  const names = sessionNames(
    [{ address: "t1", name: "claude", labels: { "claude.session": "S-1" } }, { address: "t2", name: "pwsh", labels: {} }, { address: "t3", name: "Other", labels: { "claude.session": "s-9" } }],
    [{ terminal: "t1", tab: "tab-1" }, { terminal: "t3", tab: "gone" }],
    [{ tabs: [{ id: "tab-1", name: "Domain refactor prep" }] }],
  );
  assert.deepEqual(names, { "s-1": "Domain refactor prep", "s-9": "Other" });
  assert.equal(sourceOf(relay, names), "Domain refactor prep");
  assert.equal(sourceOf(relay, {}), "Claude session", "its session runs nowhere here");
  assert.equal(sourceOf(gate, names), "Delivery run");
  assert.equal(sourceOf({ id: "x", origin: { system: "Backlog", via: "Agent ask" } }), "Agent ask");
  assert.equal(sourceOf({ id: "x", origin: { system: "spec-manager", place: "Goal tracker" } }), "Goal tracker");
  assert.equal(sourceOf({ id: "x" }), "Backlog");
});

test("backlog.needsYou carries each question's repository, project, kind and source", () => {
  const published = publish([{ ...gate, repository: "JSdotNet/Backlog" }, { ...relay, repository: " " }], false, { aliases: { "jsdotnet/backlog": "backlog" }, names: { "s-1": "Prep" } });
  assert.deepEqual(published.questions.map(({ id, repository, project, kind, source }) => ({ id, repository, project, kind, source })), [
    { id: "q1", repository: "JSdotNet/Backlog", project: "backlog", kind: "approval", source: "Delivery run" },
    { id: "q2", repository: null, project: null, kind: "question", source: "Prep" },
  ]);
});

test("the filters let through a project, a kind, or both", () => {
  const item = { repository: "JSdotNet/Backlog", kind: "approval" };
  assert.equal(FILTER, "backlog.notificationFilter");
  assert.equal(passes(ALL, item), true);
  assert.equal(passes(undefined, item), true);
  assert.equal(passes({ project: "jsdotnet/backlog", kind: "all" }, item), true);
  assert.equal(passes({ project: "jsdotnet/devbook", kind: "all" }, item), false);
  assert.equal(passes({ project: "", kind: "all" }, item), false, "No project holds only questions without one");
  assert.equal(passes({ project: "", kind: "all" }, { repository: null, kind: "question" }), true);
  assert.equal(passes({ project: null, kind: "question" }, item), false);
  assert.equal(passes({ project: null, kind: "approval" }, item), true);
});

test("opening a question the filters hide clears them; one they show leaves them", () => {
  const published = publish([{ ...gate, repository: "JSdotNet/Backlog" }, relay]);
  const approvals = { project: null, kind: "approval" };
  assert.deepEqual(revealing(approvals, published, "q2"), ALL);
  assert.equal(revealing(approvals, published, "q1"), null);
  assert.deepEqual(revealing({ project: "jsdotnet/backlog", kind: "all" }, published, "q2"), ALL);
  assert.equal(revealing(approvals, published, "gone"), null, "a question no longer open changes nothing");
  assert.equal(revealing(undefined, published, "q2"), null);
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

test("the toast's click asks the top bar to open the Notifications page on that question", () => {
  const n = toast(relay);
  assert.equal(n.title, relay.title);
  assert.equal(n.level, "warning");
  assert.match(n.body, /permission mode.*click to answer/);
  assert.deepEqual(n.action, { name: "backlog-topbar.notification-q2" });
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

test("the dialog is retired: nothing opens the answer card at a size", () => {
  assert.equal(needsYou.CARD, undefined);
});

test("the page opens through backlog-area's own command", () => {
  assert.equal(OPEN_PAGE, "backlog-area.notifications");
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

test("the top bar's commands and the picked question's shared key", () => {
  assert.equal(TOPBAR, "backlog-topbar");
  assert.equal(PICKED, "backlog.selectedQuestion");
});

test("a toast's command picks its own question", () => {
  assert.deepEqual(pickOf("notification-q7", publish([relay, gate]), 5), { id: "q7", at: 5 });
});

test("the bell's command picks the oldest open question when none has a project", () => {
  // list_needs_you answers newest first; the page pages oldest first. The palette's command is
  // backlog-area's, not the top bar's, so pickOf is never asked for it.
  assert.deepEqual(pickOf("notifications", publish([sameSession, relay, gate]), 5), { id: "q1", at: 5 });
});

test("the bell opens the list's first row: projects first, No project last", () => {
  // gate (oldest) has no repository; relay and sameSession belong to Backlog.
  const published = publish([{ ...sameSession, repository: "JSdotNet/Backlog" }, { ...relay, repository: "JSdotNet/Backlog" }, gate]);
  assert.deepEqual(pickOf("notifications", published, 5), { id: "q2", at: 5 });
  // Under the Approvals filter the first row is the gate, and the filters stay (revealing: null).
  const approvals = { project: null, kind: "approval" };
  assert.deepEqual(pickOf("notifications", published, 5, approvals), { id: "q1", at: 5 });
  assert.equal(revealing(approvals, published, "q1"), null);
  // A filter that hides every question falls back to the first row unfiltered, which clears it.
  const none = { project: "jsdotnet/gone", kind: "all" };
  assert.deepEqual(pickOf("notifications", published, 5, none), { id: "q2", at: 5 });
  assert.deepEqual(revealing(none, published, "q2"), ALL);
});

test("firstListed follows the list's order and filter", () => {
  const published = publish([{ ...relay, repository: "a/b" }, gate]);
  assert.equal(firstListed(published, ALL).id, "q2");
  assert.equal(firstListed(published, { project: "", kind: "all" }).id, "q1");
  assert.equal(firstListed(undefined, ALL), null);
});

test("with nothing open the bell still opens the page, on nothing", () => {
  assert.deepEqual(pickOf("notifications", publish([]), 5), { id: null, at: 5 });
  assert.deepEqual(pickOf("notifications", undefined, 5), { id: null, at: 5 });
});

test("any other command is not the top bar's to open the page with", () => {
  assert.equal(pickOf("notification-", publish([relay]), 5), null);
  assert.equal(pickOf("focus", publish([relay]), 5), null);
  assert.equal(pickOf(undefined, publish([relay]), 5), null);
});

test("the bell's tooltip says what waits, or that Backlog is unreachable", () => {
  assert.equal(bellLabel({ count: 2 }, null), "Notifications, 2 waiting on you");
  assert.equal(bellLabel({ count: 0 }, null), "Notifications, nothing waiting on you");
  assert.equal(bellLabel(undefined, null), "Notifications, nothing waiting on you");
  assert.equal(bellLabel({ count: 2 }, "refused"), "Backlog unreachable: refused");
});
