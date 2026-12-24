// node --test plugins/herdr-ide/mods/backlog-delivery/plan.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  asksPerson, assignSessions, dependencyTitles, integrationOf, itemLine, itemState, planItemsOf, planMark, planModel, planName, planSegments, sessionOfItem, wavesOf,
} from "./plan.js";

const item = (id, title, { status = "ready", after = [], effort = null, type = "prompt" } = {}) =>
  ({ id, title, status, type, effort, after, repo: null });
const items = (...list) => planItemsOf(list);

const run = (over = {}) => ({
  id: "run-1", skillId: "flow-code", status: "in_progress", inProgress: true, approval: null,
  stages: [{ name: "Scope", status: "done" }, { name: "Implement", status: "in_progress", execution: { slice: "2", round: 1 } }, { name: "Personal Validation", status: "pending" }],
  ...over,
});
const waiting = () => run({ approval: { decision: "pending" }, stages: [{ name: "Implement", status: "done" }, { name: "Personal Validation", status: "in_progress" }] });

test("reads the plan's work entries, leaving out archived ones; none for an unknown plan", () => {
  const got = items(item("a", "First", { effort: 3 }), item("z", "Gone", { status: "archived" }));
  assert.deepEqual(got.map((i) => [i.id, i.title, i.effort]), [["a", "First", 3]]);
  assert.deepEqual(planItemsOf(null), []);
});

test("derives waves from `after`, in any case, ignoring outside edges and cycles", () => {
  const list = items(
    item("a", "A"), item("b", "B"),
    item("c", "C", { after: ["A"] }), item("d", "D", { after: ["B", "c"] }),
    item("e", "E", { after: ["outside-guid"] }),
    item("x", "X", { after: ["y"] }), item("y", "Y", { after: ["x"] }),
  );
  const w = wavesOf(list);
  assert.deepEqual(["a", "b", "c", "d", "e"].map((id) => w.get(id)), [1, 1, 2, 3, 1]);
  assert.ok(w.get("x") >= 1 && w.get("y") >= 1, "a cycle still gets a wave");
  assert.deepEqual(dependencyTitles(list[3], list), ["B", "C"]);
});

test("matches an item to the herdr child labelled with its id, else the sub-agent named like it", () => {
  const sessions = [{ key: "t5", entryId: "A-GUID", description: "tab" }, { key: "agent-1", entryId: null, description: "second entry" }];
  assert.equal(sessionOfItem({ id: "a-guid", title: "x" }, sessions).key, "t5");
  assert.equal(sessionOfItem({ id: "b", title: "Second entry" }, sessions).key, "agent-1");
  assert.equal(sessionOfItem({ id: "c", title: "Nope" }, sessions), null);
});

test("an item is done, needs you, working or waiting from the plan file, its run and its pull request", () => {
  assert.equal(itemState({ status: "done" }, null, null), "done");
  assert.equal(itemState({ status: "in-progress" }, run(), { state: "MERGED" }), "done");
  assert.equal(itemState({ status: "in-progress" }, waiting(), null), "needs");
  assert.equal(itemState({ status: "in-progress" }, null, null), "working");
  assert.equal(itemState({ status: "ready" }, run(), null), "working");
  assert.equal(itemState({ status: "ready" }, null, null), "waiting");
});

test("a parked Personal Validation on a draft into the plan branch is the run's to land, not the person's", () => {
  const draft = (base, over = {}) => ({ number: 2630, state: "OPEN", draft: true, base, ...over });
  assert.equal(itemState({ status: "in-progress" }, waiting(), draft("plan/code-comments")), "working", "branch mode: execute-plan merges it once its checks pass");
  assert.equal(itemState({ status: "in-progress" }, waiting(), draft("herdr-ide/e8c9925d")), "needs", "stacked mode: the person merges bottom-up");
  assert.equal(itemState({ status: "in-progress" }, waiting(), draft("main")), "needs", "a draft into the base is the person's");
  assert.equal(itemState({ status: "in-progress" }, waiting(), draft("plan/code-comments", { draft: false })), "needs", "out of draft, nothing the run does is left");
  assert.equal(itemState({ status: "in-progress" }, waiting(), draft("plan/code-comments"), true), "needs", "its session asks the person");
  assert.equal(itemState({ status: "in-progress" }, { ...waiting(), inProgress: true, validation: { question: "q1", heldUntil: null } }, draft("plan/code-comments")), "needs", "Backlog asks the person at its gate");
  assert.equal(planModel([{ id: "a", title: "A", status: "in-progress", after: [] }], [{ key: "t1", entryId: "a", run: waiting(), pr: draft("plan/code-comments"), blocked: true }]).counts.needs, 1);
  const model = planModel(
    [{ id: "a", title: "1 - A", status: "in-progress", after: [] }],
    [{ key: "t1", entryId: "a", run: waiting(), pr: draft("plan/code-comments") }],
  );
  assert.equal(model.counts.needs, 0);
  assert.equal(model.status.label, "Running");
  assert.deepEqual(model.needs, []);
});

test("a session asks the person when herdr reports it blocked or a question waits for it", () => {
  const session = { address: "t5", sessionId: "abc-1" };
  assert.equal(asksPerson(session, [{ address: "t5", status: "blocked" }], null), true);
  assert.equal(asksPerson(session, [{ address: "t5", status: "idle" }, { address: "t6", status: "blocked" }], { sessions: ["other"] }), false);
  assert.equal(asksPerson(session, [], { sessions: ["ABC-1"] }), true);
  assert.equal(asksPerson({ address: null, sessionId: null }, [{ address: null, status: "blocked" }], { sessions: [null] }), false, "a sub-agent has neither");
});

test("an item's line names its flow, stage with slice and round, what it needs, and points until it runs", () => {
  assert.equal(itemLine({ status: "in-progress", effort: 5 }, run(), ["Rule harness"]), "flow-code · Implement, slice 2, round 1 · needs Rule harness");
  assert.equal(itemLine({ status: "ready", effort: 2 }, null, []), "2 pts");
  assert.equal(itemLine({ status: "done", effort: 2 }, null, ["A"]), "2 pts", "a done item no longer needs anything");
});

test("the plan model groups rows by wave, counts states and names the current wave", () => {
  const list = items(
    item("a", "A", { status: "done" }), item("b", "B", { status: "in-progress" }),
    item("c", "C", { status: "in-progress", after: ["a"] }), item("d", "D", { after: ["c"] }),
  );
  const sessions = [
    { key: "t1", entryId: "b", address: "t1", run: waiting(), pr: { number: 12, state: "OPEN", draft: true, base: "rules/a" } },
    { key: "t2", entryId: "c", address: "t2", run: run(), pr: { number: 13, state: "OPEN", draft: true, base: "plan/rules" } },
  ];
  const m = planModel(list, sessions);
  assert.deepEqual(m.counts, { done: 1, working: 1, needs: 1, waiting: 1 });
  assert.equal(m.total, 4);
  assert.equal(m.current, 1, "wave 1 still has B under way");
  assert.equal(m.waveCount, 3);
  assert.deepEqual(m.waves.map((w) => w.label), ["Wave 1 · running", "Wave 2 · running", "Wave 3 · waiting on wave 2"]);
  assert.deepEqual(m.status, { label: "Needs you", tone: "needsYou" });
  assert.deepEqual(m.needs.map((r) => [r.title, r.address, r.pr.text]), [["B", "t1", "draft #12"]]);
  assert.equal(m.integration, "plan/rules");
  const d = m.waves[2].rows[0];
  assert.equal(d.queued, true);
  assert.equal(d.pr, null);
  assert.deepEqual(planMark(m), { count: "1/4" });
});

test("a finished plan reads Done, every wave done", () => {
  const m = planModel(items(item("a", "A", { status: "done" }), item("b", "B", { status: "done", after: ["a"] })), []);
  assert.deepEqual(m.status, { label: "Done", tone: "done" });
  assert.deepEqual(m.waves.map((w) => w.label), ["Wave 1 · done", "Wave 2 · done"]);
  assert.equal(m.current, 2);
});

test("the bar's segments are fractions in done, working, needs you, waiting order", () => {
  assert.deepEqual(planSegments({ done: 2, working: 1, needs: 0, waiting: 1 }, 4).map((s) => [s.state, s.tone, s.part]),
    [["done", "done", 0.5], ["working", "working", 0.25], ["waiting", "idle", 0.25]]);
  assert.deepEqual(planSegments({}, 0), []);
});

test("the integration branch is the plan/ branch most entry pull requests target", () => {
  assert.equal(integrationOf(["plan/a", "main", "plan/a", "plan/b", null]), "plan/a");
  assert.equal(integrationOf(["main", null]), null);
});

test("names the plan by its tag, and marks no title for an empty plan", () => {
  assert.equal(planName("+proven-domain-rules"), "proven-domain-rules");
  assert.equal(planName(null), null);
  assert.equal(planMark({ total: 0, done: 0 }), null);
});

test("matches a backlog-desktop sub-agent named `<n> - <Title>`, cut to 60 characters", () => {
  const long = "Migrate the Inbox rules onto the enforced-at checker and its harness";
  const sessions = [{ key: "agent-1", entryId: null, description: "3 - Rule test harness" }, { key: "agent-2", entryId: null, description: `4 - ${long}`.slice(0, 60) }];
  assert.equal(sessionOfItem({ id: "a", title: "Rule test harness" }, sessions).key, "agent-1");
  assert.equal(sessionOfItem({ id: "b", title: long }, sessions).key, "agent-2");
});

test("a session that matches no item is listed apart, counted nowhere", () => {
  const m = planModel(items(item("a", "A")), [{ key: "t9", entryId: "elsewhere", description: "Stray entry", address: "t9", run: run(), pr: null }]);
  assert.deepEqual(m.waves[0].rows.map((r) => r.title), ["A"]);
  assert.deepEqual(m.others.map((r) => [r.title, r.state, r.address]), [["Stray entry", "working", "t9"]]);
  assert.equal(m.total, 1);
  assert.deepEqual(m.status, { label: "Waiting", tone: "idle" });
  const asks = planModel(items(item("a", "A")), [{ key: "t9", entryId: "elsewhere", description: "Stray entry", address: "t9", run: waiting(), pr: null }]);
  assert.deepEqual(asks.needs.map((r) => r.address), ["t9"], "a wait on the person is still called out");
});

test("a session goes to one item only, an exact title before a prefix, a prefix only for a cut name", () => {
  const list = items(item("a", "Inbox"), item("b", "Inbox rules"));
  const sessions = [{ key: "a1", entryId: null, description: "1 - Inbox" }, { key: "a2", entryId: null, description: "2 - Inbox rules" }];
  const got = assignSessions(list, sessions);
  assert.equal(got.get("a").key, "a1");
  assert.equal(got.get("b").key, "a2");
  const one = assignSessions(items(item("x", "Plan tab marks and more"), item("y", "Plan tab marks")), [{ key: "s", entryId: null, description: "2 - Plan tab marks" }]);
  assert.equal(one.get("y").key, "s");
  assert.equal(one.has("x"), false, "an uncut name is no prefix of a longer title");
  assert.equal(sessionOfItem({ id: "q", title: "2024 - Q1 cleanup" }, [{ key: "k", entryId: null, description: "2024 - Q1 cleanup" }]).key, "k", "a title's own number is kept");
});
