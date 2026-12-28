// node --test plugins/herdr-ide/mods/backlog-notify/notifications.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { backlogWith } from "../../tests/fixtures/backlog-machine.mjs";
import { FROM, PART, EMPTY, NOTHING_MATCHES, ANSWER_LABEL, ANSWER_PLACEHOLDER, reviewTabs, listOf, sectionsOf, pageEmpty, answerField, moved, refiltered, pageShown, pageOrder, currentOf, settledPick, leftPick, linkTarget, nextAfterAnswer, evidenceOf, partOf, picking, readQuestions } from "./notifications.js";
import { ALL, publish } from "./needs-you.js";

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

const rowIds = (list) => list.groups.flatMap((g) => g.rows.map((r) => r.id));

test("with one project the rows read oldest first, the picked one highlighted", () => {
  const list = listOf(published, ALL, { id: "q2", at: NOW }, NOW);
  assert.equal(list.count, 3);
  assert.deepEqual(list.groups.map((g) => [g.name, g.count]), [["No project", 3]]);
  const rows = list.groups[0].rows;
  assert.deepEqual(rows.map((r) => r.id), ["q1", "q2", "q3"]);
  assert.deepEqual(rows.map((r) => r.selected), [false, true, false]);
  assert.deepEqual(rows.map((r) => r.age), ["3h", "1h", "2m"]);
  assert.equal(rows[0].title, "Oldest");
  assert.equal(rows[0].kind, "Question", "an entry without a kind reads as a question");
  assert.equal(list.empty, null);
  assert.equal(list.filters, true);
});

test("nothing open reads as nothing waiting, with the filters hidden", () => {
  const list = listOf({ count: 0, questions: [], error: false }, ALL, null, NOW);
  assert.deepEqual(list.groups, []);
  assert.equal(list.empty, EMPTY);
  assert.equal(list.empty, "Nothing waiting on you.");
  assert.equal(list.filters, false);
  assert.equal(listOf(undefined, undefined, null, NOW).empty, EMPTY);
});

test("with nothing to list, a Backlog that cannot be read is not taken for nothing waiting", () => {
  assert.equal(listOf({ count: 0, questions: [], error: true }, ALL, null, NOW).empty, "Backlog could not be read. The bell in the top bar says why.");
});

test("an unreachable Backlog keeps the rows it last had", () => {
  const list = listOf({ ...published, error: true }, ALL, null, NOW);
  assert.deepEqual(rowIds(list), ["q1", "q2", "q3"]);
  assert.equal("error" in list, false, "nothing draws the flag, so the list carries none");
});

test("an untitled question still has a row", () => {
  const list = listOf({ count: 1, questions: [{ id: "x", title: "", askedAt: "2026-12-04T11:59:30Z" }] }, ALL, null, NOW);
  assert.deepEqual(list.groups[0].rows, [{ id: "x", title: "Backlog needs you", kind: "Question", source: null, age: "just now", selected: false }]);
});

// list_needs_you's questions over three projects and none, newest first, as the bell publishes them.
const ask = (id, at, over = {}) => ({ id, title: id, createdAt: `2026-12-04T${at}:00Z`, subject: { context: "sessions", type: "session", id: S1 }, ...over });
const run = { subject: { context: "sessions", type: "run", id: "run-1" } };
const asked = [
  ask("dev-late", "11:50", { repository: "JSdotNet/devbook" }),
  ask("loose-early", "08:00"),
  ask("bl-run", "11:18", { ...run, repository: "JSdotNet/Backlog" }),
  ask("dev-early", "10:00", { repository: "JSdotNet/devbook" }),
  ask("bl-early", "09:30", { repository: "jsdotnet/backlog" }),
  ask("fin", "11:00", { ...run, repository: "innovadis-dev/Fincent" }),
];
const many = publish(asked, false, { aliases: { "jsdotnet/backlog": "backlog", "jsdotnet/devbook": "devbook" }, names: { [S1]: "Prep" } });

test("one group per project, named by its alias, by its oldest question; No project last", () => {
  const list = listOf(many, ALL, null, NOW);
  assert.deepEqual(list.groups.map((g) => [g.name, g.count]), [["backlog", 2], ["devbook", 2], ["innovadis-dev/Fincent", 1], ["No project", 1]],
    "the questions without a project are oldest of all and still go last; a project without an alias goes by owner/name");
  assert.deepEqual(rowIds(list), ["bl-early", "bl-run", "dev-early", "dev-late", "fin", "loose-early"], "oldest first inside a group");
  assert.deepEqual(list.groups[0].rows.map((r) => [r.kind, r.source]), [["Question", "Prep"], ["Approval", "Delivery run"]]);
});

test("the project dropdown lists All projects, then each project in the list's order", () => {
  const list = listOf(many, { project: "jsdotnet/devbook", kind: "all" }, null, NOW);
  assert.deepEqual(list.projects.map((p) => [p.key, p.label, p.on]), [
    [null, "All projects", false], ["jsdotnet/backlog", "backlog", false], ["jsdotnet/devbook", "devbook", true],
    ["innovadis-dev/fincent", "innovadis-dev/Fincent", false], ["", "No project", false],
  ]);
  assert.deepEqual(rowIds(list), ["dev-early", "dev-late"]);
});

test("All, Approvals and Questions count the chosen project, and the kind narrows the list", () => {
  const all = listOf(many, ALL, null, NOW);
  assert.deepEqual(all.kinds.map((k) => [k.label, k.count, k.on]), [["All", 6, true], ["Approvals", 2, false], ["Questions", 4, false]]);
  const approvals = listOf(many, { project: null, kind: "approval" }, null, NOW);
  assert.deepEqual(rowIds(approvals), ["bl-run", "fin"]);
  assert.deepEqual(approvals.kinds.map((k) => k.count), [6, 2, 4], "the counts ignore the kind chosen");
  const backlog = listOf(many, { project: "jsdotnet/backlog", kind: "question" }, null, NOW);
  assert.deepEqual(backlog.kinds.map((k) => k.count), [2, 1, 1]);
  assert.deepEqual(rowIds(backlog), ["bl-early"]);
  assert.deepEqual(rowIds(listOf(many, { project: "", kind: "all" }, null, NOW)), ["loose-early"]);
});

test("nothing left after filtering says so, and the filters stay", () => {
  const list = listOf(many, { project: "", kind: "approval" }, null, NOW);
  assert.deepEqual(list.groups, []);
  assert.equal(list.empty, NOTHING_MATCHES);
  assert.equal(list.empty, "Nothing matches these filters.");
  assert.equal(list.filters, true);
  const gone = listOf(many, { project: "jsdotnet/gone", kind: "all" }, null, NOW);
  assert.equal(gone.empty, NOTHING_MATCHES);
  assert.equal(gone.projects.at(-1).on, true, "a chosen project with nothing left stays in the dropdown");
});

test("the bell mode draws no header of its own: the filters come first, under the switcher", () => {
  assert.deepEqual(sectionsOf(listOf(many, ALL, null, NOW)).map((s) => s.part), ["filters", "groups"]);
});

test("with nothing open the bell mode draws the empty text alone, at 13 px", () => {
  assert.deepEqual(sectionsOf(listOf(publish([]), ALL, null, NOW)), [{ part: "empty", text: EMPTY, size: 13 }]);
});

test("with nothing let through the bell mode keeps the filters above the text", () => {
  const list = listOf(many, { project: "", kind: "approval" }, null, NOW);
  assert.deepEqual(sectionsOf(list), [{ part: "filters" }, { part: "empty", text: NOTHING_MATCHES, size: 13 }]);
});

test("the page with nothing open reads as the list does, at 13 px", () => {
  assert.deepEqual(pageEmpty({ loaded: true, total: 0 }), { text: EMPTY, size: 13 });
});

test("the page says it is reading until its first read answers", () => {
  assert.equal(pageEmpty({ loaded: false, total: 0 }).text, "Reading Backlog…");
});

test("the page with every question filtered out says nothing matches", () => {
  assert.equal(pageEmpty({ loaded: true, total: 2 }).text, NOTHING_MATCHES);
});

// answer specs as list_needs_you sends them.
const choice = (id, takesText = false) => ({ id, label: id, takesText });
const spec = (over = {}) => ({ choices: [], allowMultiple: false, takesText: false, takesNote: false, ...over });

test("the answer field's label reads Or answer in your words", () => {
  assert.equal(ANSWER_LABEL, "Or answer in your words");
});

test("the answer field's placeholder reads Type your answer", () => {
  assert.equal(ANSWER_PLACEHOLDER, "Type your answer");
});

test("a question whose spec takes text has the labelled answer field", () => {
  assert.deepEqual(answerField({ id: "q", answer: spec({ takesText: true }) }), { label: ANSWER_LABEL });
});

test("a question with a choice that takes text has the labelled answer field", () => {
  assert.deepEqual(answerField({ id: "q", answer: spec({ choices: [choice("ok"), choice("other", true)] }) }), { label: ANSWER_LABEL });
});

test("a choices-only question has no answer field: its words could not be sent", () => {
  assert.equal(answerField({ id: "q", answer: spec({ choices: [choice("ok"), choice("no")] }) }), null);
});

test("a question that takes no answer here has no answer field", () => {
  assert.equal(answerField({ id: "q" }), null);
});

test("no question has no answer field", () => {
  assert.equal(answerField(null), null);
});

// Three open questions in the order the page pages them.
const three = [{ id: "q1" }, { id: "q2" }, { id: "q3" }];

test("Next moves the pick to the question after the one shown", () => {
  assert.deepEqual(moved(three, { id: "q1", at: 1 }, 1, 9), { id: "q2", at: 9 });
});

test("Previous from the first question wraps to the last", () => {
  assert.deepEqual(moved(three, { id: "q1", at: 1 }, -1, 9), { id: "q3", at: 9 });
});

test("Next from the last question wraps to the first", () => {
  assert.deepEqual(moved(three, { id: "q3", at: 1 }, 1, 9), { id: "q1", at: 9 });
});

test("Next skips the questions the filters hide", () => {
  const open = pageOrder(asked, { project: null, kind: "approval" });
  assert.deepEqual(moved(open, { id: "bl-run", at: 1 }, 1, 9), { id: "fin", at: 9 });
});

test("with one question open Previous and Next move nothing", () => {
  assert.equal(moved(three.slice(0, 1), { id: "q1", at: 1 }, 1, 9), null);
});

test("with no question open Previous and Next move nothing", () => {
  assert.equal(moved([], null, 1, 9), null);
});

test("a filter that hides the picked question moves the pick to the list's first row", () => {
  const next = refiltered(ALL, { kind: "approval" }, many, { id: "dev-early", at: 1 }, 9);
  assert.deepEqual(next, { filter: { project: null, kind: "approval" }, pick: { id: "bl-run", at: 9 } });
});

test("a filter that still shows the picked question leaves the pick", () => {
  const next = refiltered(ALL, { project: "jsdotnet/devbook" }, many, { id: "dev-late", at: 1 }, 9);
  assert.deepEqual(next, { filter: { project: "jsdotnet/devbook", kind: "all" }, pick: null });
});

test("a filter that hides every question leaves the pick", () => {
  const next = refiltered({ project: "", kind: "all" }, { kind: "approval" }, many, { id: "loose-early", at: 1 }, 9);
  assert.deepEqual(next, { filter: { project: "", kind: "approval" }, pick: null });
});

test("a filter change with no filter kept yet starts from every project and kind", () => {
  assert.deepEqual(refiltered(undefined, { kind: "question" }, many, null, 9), { filter: { project: null, kind: "question" }, pick: null });
});

test("the page pages in the list's order, through what the filters let through", () => {
  assert.deepEqual(pageOrder(asked).map((q) => q.id), ["bl-early", "bl-run", "dev-early", "dev-late", "fin", "loose-early"]);
  assert.deepEqual(pageOrder(asked, { project: null, kind: "approval" }).map((q) => q.id), ["bl-run", "fin"]);
  assert.deepEqual(pageOrder(asked, { project: "jsdotnet/devbook", kind: "all" }).map((q) => q.id), ["dev-early", "dev-late"]);
});

test("Previous and the move after an answer follow the filtered order", () => {
  const open = pageOrder(asked, { project: null, kind: "approval" });
  const at = currentOf(open, { id: "bl-run", at: 1 });
  assert.equal(at.index, 0);
  assert.deepEqual(moved(open, { id: "bl-run", at: 1 }, -1, 9), { id: "fin", at: 9 }, "Previous wraps within the filtered list");
  assert.equal(nextAfterAnswer(open.map((q) => q.id), "bl-run", at.index), "fin");
  assert.deepEqual(currentOf(open, { id: "dev-early", at: 1 }).question.id, "bl-run", "a pick the filters hide shows the first they let through");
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

test("with no repository at all the page pages oldest first", () => {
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

test("a run question names its run, for the run files to find its terminal", () => {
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

test("each copy draws its part while questions are on, and nothing while they are off", () => {
  assert.equal(partOf({ role: "menu" }, true), "menu");
  assert.equal(partOf({ view: "question" }, true), "page");
  assert.equal(partOf({}, true), null);
  for (const props of [{ role: "menu" }, { view: "question" }, undefined]) assert.equal(partOf(props, false), null);
});

test("the page reads the questions while they are on, and asks nothing while they are off", async () => {
  const answers = { list_needs_you: { questions: [{ id: "a" }] } };
  assert.deepEqual(await readQuestions(backlogWith([], answers).client), [{ id: "a" }]);
  const off = backlogWith(["questions"], answers);
  assert.equal(await readQuestions(off.client), null);
  assert.deepEqual(off.sent, []);
});

test("a read of the page under way when questions go off is dropped", async () => {
  const b = backlogWith([], { list_needs_you: () => { b.turn("questions", "off"); return { questions: [{ id: "a" }] }; } });
  assert.equal(await readQuestions(b.client), null);
});

test("a press picks a choice, and answers when it is the only one and needs no words", () => {
  const spec = { choices: [{ id: "a" }, { id: "b", takesText: true }] };
  assert.deepEqual(picking(spec, [], "a", " "), { picked: ["a"], answers: true });
  assert.deepEqual(picking(spec, [], "a", "words"), { picked: ["a"], answers: false });
  assert.deepEqual(picking(spec, ["a"], "a", ""), { picked: [], answers: false });
  assert.deepEqual(picking(spec, ["a"], "b", ""), { picked: ["b"], answers: false });
  assert.deepEqual(picking({ ...spec, allowMultiple: true }, ["a"], "b", ""), { picked: ["a", "b"], answers: false });
  assert.deepEqual(picking({ ...spec, allowMultiple: true }, ["a", "b"], "a", ""), { picked: ["b"], answers: false });
});
