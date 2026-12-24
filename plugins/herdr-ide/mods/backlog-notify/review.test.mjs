import test from "node:test";
import assert from "node:assert/strict";
import { candidates, findNode, reviewSteps, runOf, selection, tabsFor, terminalOf } from "./review.js";

const S1 = "11111111-1111-1111-1111-111111111111";
const S2 = "22222222-2222-2222-2222-222222222222";
const gate = { id: "q1", subject: { context: "sessions", type: "run", id: "run-7" }, bodyMarkdown: "Check the draft." };

test("a run question names its run; a session's does not", () => {
  assert.equal(runOf(gate), "run-7");
  assert.equal(runOf({ subject: { context: "sessions", type: "session", id: S1 } }), null);
  assert.equal(runOf({}), null);
});

test("Devbook is offered only when the evidence names the devbook", () => {
  assert.deepEqual(tabsFor(gate).map((t) => t.child), ["changes", "delivery", "artifacts", "evidence"]);
  const spec = { ...gate, bodyMarkdown: "Edits .devbook/arc42/adr/0081.md" };
  assert.deepEqual(tabsFor(spec).map((t) => t.child), ["changes", "delivery", "artifacts", "evidence", "devbook"]);
});

test("live terminals group by their pane's worktree, as the surface files runs", () => {
  const panes = [
    { terminal: "t1", tab: "a", cwd: "D:/w/one/" },
    { terminal: "t1", tab: "a", cwd: "D:/w/one" },
    { terminal: "t2", tab: "b", cwd: "D:/w/one" },
    { terminal: "gone", tab: "c", cwd: "D:/w/two" },
    { terminal: "t3", tab: "d" },
  ];
  const terms = [{ address: "t1", labels: { "claude.session": S1.toUpperCase() } }, { address: "t2" }, { address: "t3" }];
  assert.deepEqual(candidates(panes, terms), [{
    worktree: "D:\\w\\one",
    terminals: [{ address: "t1", tab: "a", session: S1 }, { address: "t2", tab: "b", session: null }],
  }]);
});

test("the run's terminal is the one whose session it recorded, else the only one", () => {
  const two = [{ address: "t1", session: S1 }, { address: "t2", session: S2 }];
  assert.equal(terminalOf({ sessionIds: [S2.toUpperCase()] }, two).address, "t2");
  assert.equal(terminalOf({ sessionIds: [] }, two), null);
  assert.equal(terminalOf({ sessionIds: [] }, [two[0]]).address, "t1");
  assert.equal(terminalOf(null, two), null);
});

test("review keeps the page, expands a collapsed Tool panes area and picks the tab", () => {
  const collapsed = { tools: true, "tools-rail": false };
  assert.deepEqual(reviewSteps("delivery", (id) => collapsed[id]), [
    { command: "layout.toggle", args: { id: "tools" } },
    { command: "layout.toggle", args: { id: "tools-rail" } },
    { command: "layout.select", args: { stack: "tool-tabs", child: "delivery" } },
  ]);
  const open = { tools: false, "tools-rail": true };
  assert.deepEqual(reviewSteps("changes", (id) => open[id]).map((s) => s.command), ["layout.select"]);
});

test("the layout tree is searched by id, and the selection is the menu's shape", () => {
  const tree = { id: "root", children: [{ id: "tools", hidden: true, children: [] }] };
  assert.equal(findNode(tree, "tools").hidden, true);
  assert.equal(findNode(tree, "nope"), null);
  assert.deepEqual(selection({ address: "t1", tab: "a" }), { terminal: "t1", tab: "a", from: "needs-you" });
});

test("a question picked in Notifications selects its terminal and names itself", () => {
  assert.deepEqual(selection({ address: "t1", tab: "a" }, "notifications", "q7"), { terminal: "t1", tab: "a", from: "notifications", question: "q7" });
});

test("a question's own evidence travels with the selection, for the tools header", () => {
  assert.deepEqual(selection(null, "notifications", "q7", ["delivery"]), { terminal: null, tab: null, from: "notifications", question: "q7", evidence: ["delivery"] });
  assert.deepEqual(selection({ address: "t1", tab: "a" }, "notifications", "q7", []), { terminal: "t1", tab: "a", from: "notifications", question: "q7", evidence: [] });
});

test("a question with no live terminal selects nothing to follow, not the focused agent", () => {
  assert.deepEqual(selection(null, "notifications", "q7"), { terminal: null, tab: null, from: "notifications", question: "q7" });
});
