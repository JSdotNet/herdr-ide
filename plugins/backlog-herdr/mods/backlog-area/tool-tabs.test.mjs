// node --test plugins/backlog-herdr/mods/backlog-area/tool-tabs.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { CONTENT, toolKey, shownTabs, reported, emptyLabel, autoCollapse, tabMark } from "./tool-tabs.js";

// The tool tabs Layout settings has on, in the stack's order (layouts/backlog.json tool-tabs).
const ALL = ["changes", "devbook", "artifacts", "delivery", "evidence"];
const has = (key, value) => ({ key, has: value, at: 1 });

test("the panes report under one shared key", () => {
  assert.equal(CONTENT, "backlog.toolContent");
});

test("the key is the followed terminal, a question with no terminal, or the focused agent", () => {
  assert.equal(toolKey({ terminal: "t1", tab: "a", from: "agents" }, "t9"), "t1");
  assert.equal(toolKey({ terminal: "t1", tab: "a", from: "notifications", question: "q7" }, "t9"), "t1");
  assert.equal(toolKey({ terminal: null, tab: null, from: "notifications", question: "q7" }, "t9"), "q:q7");
  assert.equal(toolKey({ terminal: null, from: "agents" }, "t9"), "t9", "any other null pick follows focus, as today");
  assert.equal(toolKey(null, "t9"), "t9");
  assert.equal(toolKey(null, null), null);
});

test("a tab shows only when it is on and has content for the followed session", () => {
  const content = { changes: has("t1", true), devbook: has("t1", false), artifacts: has("t1", true), delivery: has("t1", false), evidence: has("t1", false) };
  assert.deepEqual(shownTabs(ALL, content, "t1", "changes"), { tabs: ["changes", "artifacts"], select: null });
  assert.deepEqual(shownTabs(["changes", "devbook", "delivery"], content, "t1", "changes"), { tabs: ["changes"], select: null }, "Artifacts is off in Layout settings");
});

test("a tab whose pane has not reported counts as shown", () => {
  assert.deepEqual(shownTabs(ALL, { changes: has("t1", false) }, "t1", "devbook"), { tabs: ["devbook", "artifacts", "delivery", "evidence"], select: null });
  assert.deepEqual(shownTabs(ALL, undefined, "t1", "changes").tabs, ALL);
});

test("a report for another session counts as not reported", () => {
  const content = { changes: has("t0", false), devbook: has("t0", false), artifacts: has("t1", false), delivery: has("t1", true), evidence: has("t0", false) };
  assert.deepEqual(shownTabs(ALL, content, "t1", "delivery").tabs, ["changes", "devbook", "delivery", "evidence"]);
});

test("when the active tab is not shown the first shown one is selected", () => {
  const content = { changes: has("t1", false), devbook: has("t1", true), artifacts: has("t1", false), delivery: has("t1", true), evidence: has("t1", false) };
  assert.deepEqual(shownTabs(ALL, content, "t1", "changes"), { tabs: ["devbook", "delivery"], select: "devbook" });
});

test("with no tab to show none is drawn and none selected", () => {
  const content = Object.fromEntries(ALL.map((id) => [id, has("t1", false)]));
  assert.deepEqual(shownTabs(ALL, content, "t1", "changes"), { tabs: [], select: null });
});

test("a question with no live terminal shows only the tabs its own evidence supports", () => {
  // The panes follow nothing; what they reported for an earlier session does not count.
  const content = Object.fromEntries(ALL.map((id) => [id, has("t1", true)]));
  assert.deepEqual(shownTabs(ALL, content, "q:q7", "changes", ["delivery", "devbook"]), { tabs: ["devbook", "delivery"], select: "devbook" });
  assert.deepEqual(shownTabs(ALL, content, "q:q7", "delivery", ["delivery"]), { tabs: ["delivery"], select: null });
  assert.deepEqual(shownTabs(ALL, {}, "q:q7", "changes", []), { tabs: [], select: null });
  assert.deepEqual(shownTabs(ALL, {}, "q:q7", "changes"), { tabs: [], select: null });
});

test("a linked question's evidence adds a tab its pane found empty", () => {
  const content = Object.fromEntries(ALL.map((id) => [id, has("t1", false)]));
  assert.deepEqual(shownTabs(ALL, content, "t1", "changes", ["delivery"]), { tabs: ["delivery"], select: "delivery" });
});

test("evidence never shows a tab Layout settings has off", () => {
  assert.deepEqual(shownTabs(["changes"], {}, "q:q7", "changes", ["delivery"]).tabs, []);
});

test("nothing followed at all keeps every tab that is on", () => {
  assert.deepEqual(shownTabs(ALL, {}, null, "changes"), { tabs: ALL, select: null });
});

test("a pane reports what it has for the session it follows, once per change", () => {
  assert.deepEqual(reported(undefined, "changes", "t1", true, 5), { changes: { key: "t1", has: true, at: 5 } });
  const content = { changes: { key: "t1", has: true, at: 5 }, devbook: { key: "t1", has: false, at: 4 } };
  assert.equal(reported(content, "changes", "t1", true, 9), null, "the same answer is not written again");
  assert.deepEqual(reported(content, "changes", "t1", false, 9), { ...content, changes: { key: "t1", has: false, at: 9 } });
  assert.deepEqual(reported(content, "changes", "t2", true, 9), { ...content, changes: { key: "t2", has: true, at: 9 } });
});

test("a pane reports its tab's title mark, and a changed mark is written again", () => {
  assert.deepEqual(reported({}, "plan", "t1", true, 5, { count: "4/9" }), { plan: { key: "t1", has: true, at: 5, mark: { count: "4/9" } } });
  const content = { plan: { key: "t1", has: true, at: 5, mark: { count: "4/9" } } };
  assert.equal(reported(content, "plan", "t1", true, 9, { count: "4/9" }), null);
  assert.deepEqual(reported(content, "plan", "t1", true, 9, { count: "5/9" }).plan.mark, { count: "5/9" });
  assert.equal("mark" in reported(content, "plan", "t1", true, 9).plan, false, "no mark drops the old one");
  assert.deepEqual(reported({}, "delivery", "t1", true, 5, { live: true, count: "" }).delivery.mark, { live: true });
});

test("a tab's mark shows only for the key the panes follow", () => {
  const content = { plan: { key: "t1", has: true, at: 5, mark: { count: "4/9" } }, delivery: { key: "t1", has: true, at: 5 } };
  assert.deepEqual(tabMark(content, "plan", "t1"), { count: "4/9" });
  assert.equal(tabMark(content, "plan", "t2"), null);
  assert.equal(tabMark(content, "delivery", "t1"), null);
  assert.equal(tabMark(content, "artifacts", "t1"), null);
});

test("a pane that follows nothing, or does not know yet, reports nothing", () => {
  assert.equal(reported({}, "changes", null, true, 9), null);
  assert.equal(reported({}, "changes", "t1", null, 9), null);
});

test("with no tab to show the header says so, for a session or a question", () => {
  assert.equal(emptyLabel({ terminal: "t1", from: "agents" }), "Nothing to show for this session");
  assert.equal(emptyLabel({ terminal: null, from: "notifications", question: "q7" }), "Nothing to show for this question");
  assert.equal(emptyLabel({ terminal: "t1", from: "notifications", question: "q7" }), "Nothing to show for this question");
  assert.equal(emptyLabel(null), "Nothing to show for this session");
});

// N1: the Tool panes collapse to their rail when no tab has content, and reopen only over their own
// collapse. `collapsed`: the area is on its rail.
test("no tab with content collapses an open area, as the rule's own", () => {
  assert.deepEqual(autoCollapse([false, false], null, false), { action: "collapse", collapsedBy: "auto" });
  assert.deepEqual(autoCollapse([], null, false), { action: "collapse", collapsedBy: "auto" });
});

test("a tab gaining content reopens an area the rule collapsed", () => {
  assert.deepEqual(autoCollapse([false, true], "auto", true), { action: "expand", collapsedBy: null });
  assert.deepEqual(autoCollapse([false, false], "auto", true), { action: "none", collapsedBy: "auto" });
});

test("a collapse the person made is never undone", () => {
  assert.deepEqual(autoCollapse([true], "person", true), { action: "none", collapsedBy: "person" });
  // Collapsed, but not by the rule (by hand, or before this window started): the person's.
  assert.deepEqual(autoCollapse([true], null, true), { action: "none", collapsedBy: "person" });
});

test("an area the person opened with nothing to show stays open until content comes and goes", () => {
  // The person expanded over the rule's collapse, or over their own.
  assert.deepEqual(autoCollapse([false], "auto", false), { action: "none", collapsedBy: "held" });
  assert.deepEqual(autoCollapse([false], "person", false), { action: "none", collapsedBy: "held" });
  assert.deepEqual(autoCollapse([false], "held", false), { action: "none", collapsedBy: "held" });
  assert.deepEqual(autoCollapse([true], "held", false), { action: "none", collapsedBy: null });
});

test("an open area with content is left alone", () => {
  assert.deepEqual(autoCollapse([true, false], null, false), { action: "none", collapsedBy: null });
});
