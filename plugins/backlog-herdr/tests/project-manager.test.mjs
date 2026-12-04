// The project manager's decisions (skills/project-manager/assets/pm-logic.mjs): the answer routing
// of local ADR 0079 §3 and the next ready entry it queues.
//   node --test plugins/backlog-herdr/tests/project-manager.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryInbox, routeInbox } from "../skills/orchestrator/assets/orchestrator-logic.mjs";
import { aboutOf, holdsOf, nextReady, passUpOf, returnedOf, routeAll, routeQuestion, sessionOf, takenEntries } from "../skills/project-manager/assets/pm-logic.mjs";

const REPO = "JSdotNet/Backlog";
const MINE = "11111111-1111-4111-8111-111111111111";
const THEIRS = "22222222-2222-4222-8222-222222222222";
const context = { repository: REPO, sessions: new Set([MINE]), repositories: [REPO, "JSdotNet/devbook-marketplace"] };

const question = (title, { session = MINE, summary = "", id = "q1", sourceContext = "sessions" } = {}) => ({
  id,
  title,
  summary,
  sourceContext,
  subject: session ? { context: "sessions", type: "session", id: session } : null,
});

test("a question its plan or chapters can settle is the project manager's to answer", () => {
  const r = routeQuestion(question("Which folder should the new mod live in?"), context);
  assert.equal(r.mine, true);
  assert.equal(r.route, "answer");
  assert.equal(r.session, MINE);
});

test("a question of another repository's session is left alone", () => {
  assert.deepEqual(routeQuestion(question("Which folder?", { session: THEIRS }), context).mine, false);
  assert.equal(routeQuestion(question("No subject", { session: null }), context).mine, false);
});

test("a gate always goes to the person, never answered by an agent", () => {
  for (const title of [
    "Personal Validation: approve this change?",
    "Approve the draft pull request?",
    "Ready to create the pull request?",
    "Merge #2280 into plan/herdr-ide?",
    "Sign off the plan",
  ]) {
    assert.equal(routeQuestion(question(title), context).route, "person", title);
  }
});

test("a question that crosses projects goes up to the orchestrator", () => {
  for (const title of [
    "The daily budget is reached — wait or raise it?",
    "This entry hit its per-item cap; try again?",
    "Capacity is full, should I hold?",
    "The repository is paused after three failures",
    "Should I also change JSdotNet/devbook-marketplace?",
  ]) {
    assert.equal(routeQuestion(question(title), context).route, "orchestrator", title);
  }
});

test("its own repository named in owner/name form does not make a question cross projects", () => {
  assert.equal(routeQuestion(question(`Is ${REPO} the right target?`), context).route, "answer");
  assert.equal(routeQuestion(question("See https://github.com/JSdotNet/Backlog/pull/1"), context).route, "answer");
});

test("a file path is not a repository: only one Backlog knows crosses projects", () => {
  assert.equal(routeQuestion(question("Edit plugins/backlog-herdr or src/App?"), context).route, "answer");
  assert.equal(routeQuestion(question("Touch jsdotnet/devbook-marketplace too?"), context).route, "orchestrator");
});

test("a question another context asked about the session goes to the person", () => {
  assert.equal(routeQuestion(question("Stage blocked", { sourceContext: "runs" }), context).route, "person");
});

test("a question already routed keeps its route and is not routed again", () => {
  const passed = new Map([["q1", "orchestrator"]]);
  const r = routeQuestion(question("Which folder?"), { ...context, passed });
  assert.equal(r.route, "orchestrator");
  assert.equal(r.already, true);
});

test("routeAll keeps only this repository's questions, each with its route", () => {
  const routed = routeAll(
    [question("Which folder?", { id: "a" }), question("Budget reached?", { id: "b" }), question("Which folder?", { id: "c", session: THEIRS })],
    context,
  );
  assert.deepEqual(routed.map((r) => [r.question.id, r.route]), [["a", "answer"], ["b", "orchestrator"]]);
});

test("sessionOf reads the transcript id off a sessions/session subject only", () => {
  assert.equal(sessionOf(question("x")), MINE);
  assert.equal(sessionOf({ subject: { context: "runs", type: "run", id: "r" } }), null);
});

// ── Passing up: the orchestrator's inbox (skills/orchestrator/assets/orchestrator-logic.mjs) ──

const AT = () => "2026-12-04T09:00:00.000Z";

test("a question passed up is written in the orchestrator's inbox shape", () => {
  const q = question("Is there budget left today?", { id: "q9", summary: "The run is long." });
  assert.deepEqual(passUpOf({ question: q, repository: REPO, entryId: "e1", sessionId: MINE, now: AT }), {
    id: "q9",
    repository: REPO,
    question: "Is there budget left today?\nThe run is long.",
    passedAt: AT(),
    about: "budget",
    entryId: "e1",
    sessionId: MINE,
  });
  // Words the orchestrator would not place carry no `about`, and absent ids are left out.
  const plain = passUpOf({ question: question("Does JSdotNet/devbook-marketplace ship this first?", { id: "q8" }), repository: REPO, now: AT });
  assert.deepEqual(Object.keys(plain).sort(), ["id", "passedAt", "question", "repository"]);
});

test("aboutOf is the orchestrator's own reading of the words", () => {
  assert.equal(aboutOf("Is the kill switch on?"), "kill-switch");
  assert.equal(aboutOf("Is this repository paused?"), "paused");
  assert.equal(aboutOf("How many sessions at once?"), "capacity");
  assert.equal(aboutOf("Which folder?"), null);
});

test("returnedOf reads only this repository's answered files, as answer or person", () => {
  const files = [
    { id: "a", repository: REPO, routed: { to: "project-manager", answer: "Today's budget has 10k left.", about: "budget" } },
    { id: "b", repository: REPO, routed: { to: "person", reason: "Only the person sets or clears the kill switch.", about: "kill-switch" } },
    { id: "c", repository: REPO },
    { id: "d", repository: "JSdotNet/devbook-marketplace", routed: { to: "person", reason: "x" } },
  ];
  assert.deepEqual(returnedOf(files, REPO), [
    { id: "a", act: "answer", text: "Today's budget has 10k left.", about: "budget" },
    { id: "b", act: "person", reason: "Only the person sets or clears the kill switch.", about: "kill-switch" },
  ]);
});

test("a passed-up file round-trips through the orchestrator's routeInbox and back", () => {
  const budget = passUpOf({ question: question("Is there budget left today?", { id: "q1" }), repository: REPO, now: AT });
  const kill = passUpOf({ question: question("Can you turn the kill switch off?", { id: "q2" }), repository: REPO, now: AT });
  const theirs = passUpOf({ question: question("Is there budget?", { id: "q3" }), repository: "JSdotNet/devbook-marketplace", now: AT });
  const inbox = memoryInbox([budget, kill, theirs]);
  const limits = { killSwitch: false, budget: { reached: false, leftTodayTokens: 10_000, dailyTokens: 50_000 } };

  const { routed } = routeInbox({ inbox, limits, capacity: null, now: AT });
  assert.equal(routed.length, 3);

  const back = returnedOf(inbox.all(), REPO);
  assert.deepEqual(back.map((r) => [r.id, r.act, r.about]), [["q1", "answer", "budget"], ["q2", "person", "kill-switch"]]);
  assert.match(back[0].text, /budget/);
  assert.match(back[1].reason, /kill switch/);
});

test("a plan's entry is held for its plan, not queued alone", () => {
  const { entry: next, held } = nextReady({ entries: [entry("p1", { planId: "plan-1" }), entry("e2")], repository: REPO });
  assert.equal(next.id, "e2");
  assert.deepEqual(held, [{ id: "p1", title: "p1", why: "plan", plan: "plan-1" }]);
});

const entry = (id, over = {}) => ({ id, title: id, type: "prompt", status: "ready", repositories: [REPO], dependsOn: [], ...over });

test("the next entry is the first ready prompt of the repository whose dependencies are done", () => {
  const entries = [
    entry("done-1", { status: "done" }),
    entry("task-1", { type: "task" }),
    entry("other-repo", { repositories: ["JSdotNet/Other"] }),
    entry("waits", { dependsOn: ["in-progress-1"] }),
    entry("in-progress-1", { status: "in_progress" }),
    entry("next", { dependsOn: ["done-1"] }),
    entry("later"),
  ];
  const { entry: picked, held } = nextReady({ entries, repository: REPO });
  assert.equal(picked.id, "next");
  assert.deepEqual(held.map((h) => [h.id, h.why]), [["waits", "after"]]);
});

test("an entry an open request holds is not queued twice; a cancelled request frees it", () => {
  const entries = [entry("a"), entry("b")];
  assert.equal(nextReady({ entries, repository: REPO, requests: [{ entryId: "a", state: "started" }] }).entry.id, "b");
  assert.equal(nextReady({ entries, repository: REPO, requests: [{ entryId: "a", state: "cancelled" }] }).entry.id, "a");
  assert.deepEqual([...takenEntries([{ entryId: "a", state: "requested" }, { entryId: "b", state: "cancelled" }])], ["a"]);
});

test("a dependency outside the list counts by what Backlog said of it, and an unknown one has not landed", () => {
  const entries = [entry("a", { dependsOn: ["elsewhere"] })];
  assert.equal(nextReady({ entries, repository: REPO }).entry, null);
  assert.equal(nextReady({ entries, repository: REPO, known: new Map([["elsewhere", { status: "done" }]]) }).entry.id, "a");
});

test("the kill switch stops the tick; a paused queue or repository stops queueing only", () => {
  assert.deepEqual(holdsOf({ killSwitch: true }, REPO).stop, true);
  assert.equal(holdsOf({ paused: true }, REPO).queue, false);
  assert.equal(holdsOf({ pausedRepositories: [{ repository: "jsdotnet/backlog" }] }, REPO).queue, false);
  assert.equal(holdsOf({ pausedRepositories: [{ repository: "JSdotNet/Other" }] }, REPO).queue, true);
  assert.equal(holdsOf({}, REPO).stop, false);
});
