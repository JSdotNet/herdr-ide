// node --test plugins/herdr-ide/mods/backlog-area/tool-tabs.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  CONTENT, PENDING_MAX_MS, TOOLS_STARTED, WARM_MS, currentReports, toolKey, shownTabs, reported, emptyLabel, autoCollapse, tabMark, pendingTabs, warmTab, holdsOpen,
} from "./tool-tabs.js";

// The tool tabs Layout settings has on, in the stack's order (layouts/backlog.json tool-tabs).
const ALL = ["changes", "devbook", "artifacts", "delivery", "evidence"];
const has = (key, value) => ({ key, has: value, at: 1 });

test("the panes report under one shared key", () => {
  assert.equal(CONTENT, "backlog.toolContent");
});

test("the key is the followed terminal, a question with no terminal, or the focused agent", () => {
  const live = new Set(["t1", "t9"]);
  assert.equal(toolKey({ terminal: "t1", tab: "a", from: "agents" }, "t9", live), "t1");
  assert.equal(toolKey({ terminal: "t1", tab: "a", from: "notifications", question: "q7" }, "t9", live), "t1");
  assert.equal(toolKey({ terminal: null, tab: null, from: "notifications", question: "q7" }, "t9", live), "q:q7");
  assert.equal(toolKey({ terminal: null, from: "agents" }, "t9", live), "t9", "any other null pick follows focus, as today");
  assert.equal(toolKey(null, "t9", live), "t9");
  assert.equal(toolKey(null, null, live), null);
});

test("a pick whose terminal is gone gives way to the focused agent, as in every pane", async () => {
  const live = new Set(["t52"]);
  const gone = { terminal: "t4b", tab: "a", from: "agents" };
  assert.equal(toolKey(gone, "t52", live), "t52");
  assert.equal(toolKey(gone, null, live), null);
  const key = toolKey(gone, "t52", live);
  assert.deepEqual(shownTabs(["changes", "factory"], { changes: has("t52", false), factory: has("t52", true) }, key, "changes").tabs, ["factory"]);
  const panes = ["changes/changes", "devbook/devbook", "artifacts/artifacts", "delivery/delivery", "evidence/evidence", "factory/factory"];
  for (const pane of panes) {
    const { followedAddress } = await import(`../backlog-${pane}.js`);
    for (const picked of [gone, { ...gone, terminal: "t52" }, { ...gone, from: "notifications", question: "q7" }, null]) {
      assert.equal(toolKey(picked, "t52", live), followedAddress(picked, "t52", live), pane);
    }
  }
});

test("a tab shows only when it is on and has content for the followed session", () => {
  const content = { changes: has("t1", true), devbook: has("t1", false), artifacts: has("t1", true), delivery: has("t1", false), evidence: has("t1", false) };
  assert.deepEqual(shownTabs(ALL, content, "t1", "changes"), { tabs: ["changes", "artifacts"], select: null });
  assert.deepEqual(shownTabs(["changes", "devbook", "delivery"], content, "t1", "changes"), { tabs: ["changes"], select: null }, "Artifacts is off in Layout settings");
});

test("a tab whose pane has not reported is not drawn", () => {
  // A copy starts only once its block shows, so an unreported tab may never report until clicked;
  // drawn, it would vanish on that click.
  assert.deepEqual(shownTabs(ALL, { changes: has("t1", false), devbook: has("t1", true) }, "t1", "devbook"), { tabs: ["devbook"], select: null });
  assert.deepEqual(shownTabs(ALL, undefined, "t1", "changes").tabs, []);
});

test("a report for another session counts as not reported", () => {
  const content = { changes: has("t0", true), devbook: has("t0", true), artifacts: has("t1", false), delivery: has("t1", true), evidence: has("t0", true) };
  assert.deepEqual(shownTabs(ALL, content, "t1", "delivery").tabs, ["delivery"]);
});

test("an active tab that has not reported yet keeps its place until it does", () => {
  // Another session picked: the person's tab is not drawn, but not left for the first one that reports.
  const content = { changes: has("t0", true), devbook: has("t1", true) };
  assert.deepEqual(shownTabs(ALL, content, "t1", "changes"), { tabs: ["devbook"], select: null });
  assert.deepEqual(shownTabs(ALL, { ...content, changes: has("t1", false) }, "t1", "changes"), { tabs: ["devbook"], select: "devbook" });
});

test("evidence draws a tab whose pane has not reported", () => {
  assert.deepEqual(shownTabs(ALL, {}, "t1", "changes", ["delivery"]), { tabs: ["delivery"], select: null });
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

// Pending: a tab that is on has no report for the followed session yet.
test("a tab is pending while it is on and has no report for the followed session", () => {
  const content = { changes: has("t1", false), devbook: has("t1", true), artifacts: has("t0", true) };
  assert.deepEqual(pendingTabs(ALL, content, "t1"), ["artifacts", "delivery", "evidence"]);
  assert.deepEqual(pendingTabs(["changes", "artifacts"], content, "t1"), ["artifacts"], "a tab that is off is not waited on");
  assert.deepEqual(pendingTabs(ALL, content, null), [], "nothing followed: nothing to report for");
  assert.deepEqual(pendingTabs(ALL, content, "q:q7"), [], "a question with no live terminal: the panes follow nothing");
});

// Warm-up: a tab never shown never starts, so the header shows it for a moment to start it.
test("a tab pending longer than the warm-up wait is warmed", () => {
  const since = Object.fromEntries(ALL.map((id) => [id, 1_000]));
  const content = { changes: has("t1", true) };
  assert.equal(warmTab(ALL, content, "t1", "changes", since, 1_000 + WARM_MS), "devbook");
  assert.equal(warmTab(ALL, content, "t1", "changes", since, 1_000 + WARM_MS - 1), null, "a started pane may still be reporting");
});

test("the active tab, a reported tab and a tab not waited on are never warmed", () => {
  const content = { changes: has("t1", true), devbook: has("t1", false) };
  const at = 1_000 + WARM_MS;
  assert.equal(warmTab(ALL, content, "t1", "artifacts", { artifacts: 1_000, delivery: 1_000 }, at), "delivery");
  assert.equal(warmTab(ALL, content, "t1", "artifacts", { changes: 1_000, devbook: 1_000, artifacts: 1_000 }, at), null);
  assert.equal(warmTab(["changes", "devbook"], content, "t1", "changes", { evidence: 1_000 }, at), null, "a tab that is off is not warmed");
});

test("nothing followed, or a question with no live terminal, warms nothing", () => {
  const since = Object.fromEntries(ALL.map((id) => [id, 0]));
  assert.equal(warmTab(ALL, {}, null, "changes", since, WARM_MS * 10), null);
  assert.equal(warmTab(ALL, {}, "q:q7", "changes", since, WARM_MS * 10), null);
  assert.equal(warmTab(ALL, {}, "t1", "changes", undefined, WARM_MS * 10), null);
});

test("a pending tab holds the area open until the pending limit", () => {
  const content = { changes: has("t1", false) };
  assert.equal(holdsOpen(ALL, content, "t1", 1_000, 1_000 + PENDING_MAX_MS - 1), true);
  assert.equal(holdsOpen(ALL, content, "t1", 1_000, 1_000 + PENDING_MAX_MS), false, "past the limit pending counts as no content");
  const all = Object.fromEntries(ALL.map((id) => [id, has("t1", false)]));
  assert.equal(holdsOpen(ALL, all, "t1", 1_000, 1_001), false, "every tab has reported");
  assert.equal(holdsOpen(ALL, {}, "q:q7", 1_000, 1_001), false);
  assert.equal(holdsOpen(ALL, {}, null, 1_000, 1_001), false);
});

test("a pending tab keeps an open area from collapsing, and past the limit it collapses", () => {
  assert.deepEqual(autoCollapse([false, false], null, false, true), { action: "none", collapsedBy: null });
  assert.deepEqual(autoCollapse([false, false], "held", false, true), { action: "none", collapsedBy: "held" });
  assert.deepEqual(autoCollapse([false, false], null, false, false), { action: "collapse", collapsedBy: "auto" });
});

test("a pending tab does not reopen an area the rule collapsed", () => {
  assert.deepEqual(autoCollapse([false], "auto", true, true), { action: "none", collapsedBy: "auto" });
});

// The window's start: shared state outlives the window, so a report may come from an earlier one.
test("a report from before this window's start is pending, so its tab is warmed", () => {
  const start = 5_000;
  const left = { changes: { key: "t1", has: true, at: 4_999 }, evidence: { key: "t1", has: false, at: 4_000 }, plan: { key: "t1", has: true, at: 5_000 } };
  const on = ["changes", "plan", "evidence"];
  const now = currentReports(left, start);
  assert.deepEqual(pendingTabs(on, now, "t1"), ["changes", "evidence"]);
  assert.deepEqual(shownTabs(on, now, "t1", "plan"), { tabs: ["plan"], select: null });
  assert.equal(warmTab(["plan", "evidence"], now, "t1", "plan", { evidence: start }, start + WARM_MS), "evidence");
  assert.equal(holdsOpen(["evidence"], now, "t1", start, start + 1), true);
});

test("a pane writes the same answer again when its report is from an earlier window", () => {
  const left = { evidence: { key: "t1", has: true, at: 4_000 } };
  const again = reported(currentReports(left, 5_000), "evidence", "t1", true, 6_000);
  assert.deepEqual(again, { evidence: { key: "t1", has: true, at: 6_000 } });
  assert.equal(reported(currentReports(again, 5_000), "evidence", "t1", true, 7_000), null);
});

test("with no window start published every report stands, and no report stays none", () => {
  const content = { changes: has("t1", true) };
  assert.deepEqual(currentReports(content, undefined), content);
  assert.deepEqual(currentReports(undefined, 5_000), {});
});

test("every mod reads the reports through currentReports", () => {
  assert.equal(TOOLS_STARTED, "backlog.toolsStarted");
  const mods = new URL("../", import.meta.url);
  let readers = 0;
  for (const mod of fs.readdirSync(mods)) {
    const file = new URL(`${mod}/main.js`, mods);
    if (!fs.existsSync(file)) continue;
    const code = fs.readFileSync(file, "utf8");
    const reads = code.split("shared(CONTENT)").length - 1;
    const current = code.split("currentReports(shared(CONTENT), shared(TOOLS_STARTED))").length - 1;
    assert.equal(reads, current, `${mod}/main.js reads backlog.toolContent as another window may have left it`);
    if (reads) readers += 1;
  }
  assert.ok(readers >= 8, "the header, Notifications and each pane");
});
