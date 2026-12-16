// node --test plugins/backlog-herdr/mods/backlog-notify/notifications.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { FROM, PART, reviewTabs, rowsFrom, pageShown, pageOrder, currentOf, settledPick, leftPick, linkTarget, nextAfterAnswer, evidenceOf } from "./notifications.js";

const NOW = Date.parse("2026-12-04T12:00:00Z");
const S1 = "11111111-1111-1111-1111-111111111111";

// backlog.needsYou as the menu part publishes it: list_needs_you's order, newest first.
const published = {
  count: 3,
  sessions: [S1],
  questions: [
    { id: "q3", title: "Newest", session: null, askedAt: "2026-12-04T11:58:00Z" },
    { id: "q1", title: "Oldest", session: S1, askedAt: "2026-12-04T09:00:00Z" },
    { id: "q2", title: "Middle", session: null, askedAt: "2026-12-04T11:00:00Z" },
  ],
  error: false,
};

// A layout shaped as layouts/backlog.json's Session area, the page in the views stack.
const tree = (over = {}) => ({
  id: "root", type: "row", children: [
    { id: "session", type: "column", hidden: over.session ?? false, children: [
      { id: "views", type: "stack", active: over.active ?? "chat", children: [
        { id: "chat" }, { id: "main" }, { id: "new" }, ...(over.noPage ? [] : [{ id: "question" }]),
      ] },
    ] },
    { id: "session-rail", hidden: over.rail ?? true },
    { id: "sidebar", type: "column", hidden: over.sidebar ?? false, children: [
      { id: "menu-modes", type: "stack", active: "menu-work", children: [{ id: "menu-work" }, { id: "backlog-notifications" }] },
    ] },
  ],
});

test("the part's node and the selection's origin", () => {
  assert.equal(PART, "backlog-notifications");
  assert.equal(FROM, "notifications");
});

test("the rows list every open question oldest first, the picked one highlighted", () => {
  const list = rowsFrom(published, { id: "q2", at: NOW }, NOW);
  assert.equal(list.count, 3);
  assert.deepEqual(list.rows.map((r) => r.id), ["q1", "q2", "q3"]);
  assert.deepEqual(list.rows.map((r) => r.selected), [false, true, false]);
  assert.deepEqual(list.rows.map((r) => r.age), ["3h", "1h", "2m"]);
  assert.equal(list.rows[0].title, "Oldest");
  assert.equal(list.empty, null);
});

test("nothing open reads as nothing waiting", () => {
  assert.deepEqual(rowsFrom({ count: 0, questions: [], error: false }, null, NOW), { count: 0, rows: [], empty: "Nothing waiting on you.", error: false });
  assert.equal(rowsFrom(undefined, null, NOW).empty, "Nothing waiting on you.");
});

test("an unreachable Backlog keeps the rows it last had", () => {
  const list = rowsFrom({ ...published, error: true }, null, NOW);
  assert.equal(list.error, true);
  assert.equal(list.rows.length, 3);
});

test("an untitled question still has a row", () => {
  const list = rowsFrom({ count: 1, questions: [{ id: "x", title: "", askedAt: "2026-12-04T11:59:30Z" }] }, null, NOW);
  assert.deepEqual(list.rows, [{ id: "x", title: "Backlog needs you", age: "just now", selected: false }]);
});

test("the page shows only while it is the Session area's view and the area shows", () => {
  assert.equal(pageShown(tree({ active: "question" })), true);
  assert.equal(pageShown(tree()), false, "the chat is the active view");
  assert.equal(pageShown(tree({ active: "question", session: true })), false, "the Session area is collapsed");
  assert.equal(pageShown(tree({ noPage: true, active: "question" })), false);
  assert.equal(pageShown(null), false);
});

// list_needs_you's full questions, newest first.
const full = [
  { id: "q3", createdAt: "2026-12-04T11:58:00Z" },
  { id: "q1", createdAt: "2026-12-04T09:00:00Z" },
  { id: "q2", createdAt: "2026-12-04T11:00:00Z" },
];

test("the page pages oldest first, as the part lists them", () => {
  assert.deepEqual(pageOrder(full).map((q) => q.id), ["q1", "q2", "q3"]);
  assert.deepEqual(pageOrder(undefined), []);
});

test("the page shows the picked question", () => {
  const open = pageOrder(full);
  assert.deepEqual(currentOf(open, { id: "q2", at: 1 }), { question: open[1], index: 1 });
});

test("a pick no longer open, or none, shows the first open question", () => {
  const open = pageOrder(full);
  assert.deepEqual(currentOf(open, { id: "gone", at: 1 }), { question: open[0], index: 0 });
  assert.deepEqual(currentOf(open, null), { question: open[0], index: 0 });
  assert.deepEqual(currentOf([], { id: "q1" }), { question: null, index: -1 });
});

// backlog-notify's review.js candidates(): live terminals grouped by worktree.
const groups = [
  { worktree: "D:\\w\\one", terminals: [{ address: "t1", tab: "a", session: S1 }, { address: "t2", tab: "b", session: null }] },
];

test("a session question links to the terminal its session runs in", () => {
  const q = { id: "q1", subject: { context: "sessions", type: "session", id: S1.toUpperCase() } };
  assert.deepEqual(linkTarget(q, groups), { terminal: { address: "t1", tab: "a", session: S1 } });
});

test("a session question whose session runs nowhere here has no link", () => {
  const q = { id: "q1", subject: { context: "sessions", type: "session", id: "22222222-2222-2222-2222-222222222222" } };
  assert.equal(linkTarget(q, groups), null);
  assert.equal(linkTarget({ id: "q1", subject: { context: "sessions", type: "session", id: "not-a-guid" } }, groups), null);
});

test("a run question names its run, for get_run to find its terminal", () => {
  assert.deepEqual(linkTarget({ id: "q2", subject: { context: "sessions", type: "run", id: "run-7" } }, groups), { run: "run-7" });
});

test("a question about nothing live has no link", () => {
  assert.equal(linkTarget({ id: "q4", subject: { context: "agents", type: "ask", id: "pm" } }, groups), null);
  assert.equal(linkTarget({ id: "q5" }, []), null);
  assert.equal(linkTarget(null, groups), null);
});

test("after an answer the page moves to the next open question", () => {
  // q2 answered at position 1 of [q1, q2, q3]: q3 is next.
  assert.equal(nextAfterAnswer(["q1", "q3"], "q2", 1), "q3");
  // The answered one may still be listed until the next read confirms it.
  assert.equal(nextAfterAnswer(["q1", "q2", "q3"], "q2", 1), "q3");
});

test("after the last one it wraps to the first", () => {
  assert.equal(nextAfterAnswer(["q1", "q2"], "q3", 2), "q1");
});

test("with nothing left there is no next question", () => {
  assert.equal(nextAfterAnswer([], "q1", 0), null);
  assert.equal(nextAfterAnswer(["q1"], "q1", 0), null);
  assert.equal(nextAfterAnswer(undefined, "q1", 0), null);
});

test("a question's own evidence supports Delivery for a run and Devbook when it names the devbook", () => {
  assert.deepEqual(evidenceOf({ subject: { context: "sessions", type: "run", id: "r" }, bodyMarkdown: "Check it." }), ["delivery"]);
  assert.deepEqual(evidenceOf({ subject: { context: "sessions", type: "run", id: "r" }, summary: "Edits .devbook/arc42" }), ["delivery", "devbook"]);
  assert.deepEqual(evidenceOf({ subject: { context: "sessions", type: "session", id: S1 }, bodyMarkdown: "the Devbook chapter" }), ["devbook"]);
  assert.deepEqual(evidenceOf({ subject: { context: "agents", type: "ask", id: "pm" } }), []);
  assert.deepEqual(evidenceOf(null), []);
});

test("after a read a pick no longer open settles on the question shown, once", () => {
  const open = pageOrder(full);
  assert.deepEqual(settledPick(open, { id: "gone", at: 1 }, 9, 1), { id: "q1", at: 9 });
  assert.equal(settledPick(open, { id: "q1", at: 9 }, 10, 9), null, "settled: nothing more to write");
});

test("after a read with nothing open the pick settles on none", () => {
  assert.deepEqual(settledPick([], { id: "gone", at: 1 }, 9, 1), { id: null, at: 9 });
  assert.equal(settledPick([], { id: null, at: 9 }, 10, 9), null);
  assert.equal(settledPick([], null, 10, null), null);
});

test("no pick at all settles on the question shown, so its row is highlighted", () => {
  assert.deepEqual(settledPick(pageOrder(full), null, 9, null), { id: "q1", at: 9 });
  assert.deepEqual(settledPick(pageOrder(full), { id: null, at: 1 }, 9, 1), { id: "q1", at: 9 });
});

test("leaving the page releases a question pick that follows nothing", () => {
  const unlinked = { terminal: null, tab: null, from: "notifications", question: "q7" };
  assert.equal(leftPick(unlinked, false), true);
  assert.equal(leftPick(unlinked, true), false, "still on the page");
  assert.equal(leftPick({ terminal: "t1", tab: "a", from: "notifications", question: "q7" }, false), false, "a linked pick is a session to follow");
  assert.equal(leftPick({ terminal: null, from: "agents" }, false), false);
  assert.equal(leftPick(null, false), false);
});

test("a pick made while the read was out is the person's, and is not settled over", () => {
  // The read started with the pick at 1; a toast or a row picked a newer question at 5 meanwhile.
  assert.equal(settledPick(pageOrder(full), { id: "q-new", at: 5 }, 9, 1), null);
  assert.equal(settledPick(pageOrder(full), { id: "q-new", at: 5 }, 9, null), null, "no pick when the read started");
});

test("the page offers a run's review tabs only where the Tool panes header shows them", () => {
  const run = { subject: { context: "sessions", type: "run", id: "r" }, bodyMarkdown: "Edits .devbook/arc42" };
  assert.deepEqual(reviewTabs(run, ["delivery", "devbook"]).map((t) => t.child), ["delivery", "devbook"]);
  assert.deepEqual(reviewTabs(run, ["changes", "delivery", "artifacts", "devbook"]).map((t) => t.child), ["changes", "delivery", "artifacts", "devbook"]);
  assert.deepEqual(reviewTabs(run, ["changes", "delivery", "artifacts", "devbook", "evidence"]).map((t) => t.child), ["changes", "delivery", "artifacts", "evidence", "devbook"],
    "Evidence is offered while the header draws it");
  assert.deepEqual(reviewTabs(run, []), []);
  assert.deepEqual(reviewTabs({ subject: { context: "sessions", type: "session", id: "s" } }, ["changes"]), [], "only a run question offers them");
});
