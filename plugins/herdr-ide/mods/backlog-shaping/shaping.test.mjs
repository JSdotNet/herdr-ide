// node --test shaping.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { COLLAPSED_PX, OPEN_WEIGHT, UNREAD, clean, elsewhere, markedRead, parse, resizeFor, rowsFrom, runsFinalCheck, stateOf, unreadOf } from "./shaping.js";

test("a shaping name is a prefix, a separator, then its title", () => {
  assert.deepEqual(parse("PLAN: Agent factory, revised"), { prefix: "PLAN", title: "Agent factory, revised" });
  assert.deepEqual(parse("+PLAN Orca runner"), { prefix: "+PLAN", title: "Orca runner" });
  assert.deepEqual(parse("RESEARCH - herdr as a Backlog IDE"), { prefix: "RESEARCH", title: "herdr as a Backlog IDE" });
  assert.deepEqual(parse("ARTIFACT"), { prefix: "ARTIFACT", title: "ARTIFACT" });
  assert.deepEqual(parse("DESIGN: Backlog mod for herdr").prefix, "DESIGN");
  assert.deepEqual(parse("final-check: devbook sync"), { prefix: "CHECK", title: "final-check: devbook sync" });
});

test("Claude's spinner is not part of the name; other names are not shaping", () => {
  assert.equal(clean("✳ PLAN: x"), "PLAN: x");
  assert.equal(clean("⠋ +PLAN y"), "+PLAN y");
  assert.equal(parse("✳ PLAN: x").prefix, "PLAN");
  assert.equal(parse("PLANNING the week"), null);
  assert.equal(parse("plan: lower case"), null);
  assert.equal(parse("HOLD: parked"), null);
  assert.equal(parse("herdr-ide:12 - Build the Shaping menu mod"), null);
  assert.equal(parse(null), null);
});

test("a final-check run is known by its argv", () => {
  assert.equal(runsFinalCheck({ argv: ["pwsh", "-File", "start-claude.ps1", "/backlog-tools:final-check"] }), true);
  assert.equal(runsFinalCheck({ argv: ["claude"] }), false);
  assert.equal(runsFinalCheck(null), false);
});

test("agents and plan children belong to other parts of the menu", () => {
  assert.equal(elsewhere({ parent: "t3" }), true);
  assert.equal(elsewhere({ labels: { "backlog.agent": "orchestrator" } }), true);
  assert.equal(elsewhere({ labels: { "backlog.entry": "abc" } }), true);
  assert.equal(elsewhere({ labels: { "backlog.request": "r1" } }), false);
  assert.equal(elsewhere({ labels: { "claude.session": "s1" } }), false);
  assert.equal(elsewhere(null), false);
});

test("state: blocked or a waiting question needs you, else herdr's status, idle when unknown", () => {
  const waiting = { sessions: ["s1"] };
  assert.equal(stateOf("blocked", null, null), "needs");
  assert.equal(stateOf("idle", "s1", waiting), "needs");
  assert.equal(stateOf("working", "s2", waiting), "working");
  assert.equal(stateOf("done", null, waiting), "done");
  assert.equal(stateOf(null, null, null), "idle");
});

test("rows: shaping sessions only, ordered needs you, working, idle, done, then latest activity", () => {
  const agents = [
    { address: "t1", tab: "a", title: "✳ PLAN: Agent factory", status: "idle", seq: 1 },
    { address: "t2", tab: "b", title: "x", tab_name: "RESEARCH: herdr", status: "working", seq: 2 },
    { address: "t3", tab: "c", title: "ARTIFACT: Runners", status: "idle", seq: 3 },
    { address: "t4", tab: "d", title: "+PLAN Orca runner", status: "idle", seq: 4 },
    { address: "t5", tab: "e", title: "DESIGN: mod", status: "done", seq: 5 },
    { address: "t6", tab: "f", title: "Claude Code", tab_name: "Claude Code", status: "done", seq: 6 },
    { address: "t7", tab: "g", title: "PLAN: child", status: "working", seq: 7 },
    { address: "t8", tab: "h", title: "Orchestrator", pane_name: "PLAN: named pane", status: "blocked", seq: 8 },
    { address: "t9", tab: "i", title: "Claude Code", status: "idle", seq: 9 },
  ];
  const terminals = [
    { address: "t1", labels: { "claude.session": "s1" } },
    { address: "t7", parent: "t4" },
    { address: "t8", labels: { "backlog.agent": "orchestrator" } },
    { address: "t9", argv: ["claude", "/backlog-tools:final-check"] },
  ];
  const tabs = new Map([["a", { changed_at: 10 }], ["c", { changed_at: 30 }], ["d", { changed_at: 20 }], ["i", { changed_at: 5 }]]);
  const rows = rowsFrom({ agents, terminals, tabs, waiting: { sessions: ["s1"] } });
  assert.deepEqual(rows.map((r) => [r.prefix, r.title, r.state]), [
    ["PLAN", "Agent factory", "needs"],
    ["RESEARCH", "herdr", "working"],
    ["ARTIFACT", "Runners", "idle"],
    ["+PLAN", "Orca runner", "idle"],
    ["CHECK", "Claude Code", "idle"],
    ["DESIGN", "mod", "done"],
  ]);
  assert.deepEqual(rowsFrom({}), []);
});

test("the unread marks: a row is unread while its address is listed; opening it clears the mark", () => {
  assert.equal(UNREAD, "backlog.unread");
  assert.deepEqual([...unreadOf(["t1", 2, "t2"])], ["t1", "t2"]);
  assert.equal(unreadOf("x").size, 0);
  assert.deepEqual(markedRead(["t1", "t2"], "t1"), ["t2"]);
  assert.equal(markedRead(["t2"], "t1"), null);
});

test("an empty Shaping shrinks to its header and a row gives it its weight back, once each", () => {
  assert.deepEqual(resizeFor(0, { weight: 1 }), { px: COLLAPSED_PX }, "emptied: collapse");
  assert.equal(resizeFor(0, { px: COLLAPSED_PX }), null, "already collapsed: no resize");
  assert.deepEqual(resizeFor(0, { px: 200 }), { px: COLLAPSED_PX }, "dragged open while empty: back to the header");
  assert.deepEqual(resizeFor(1, { px: COLLAPSED_PX }), { weight: OPEN_WEIGHT }, "a row appears: open");
  assert.equal(resizeFor(3, { weight: 1 }), null, "already open: no resize");
  assert.equal(resizeFor(2, { weight: 2.5 }), null, "a weight the person dragged stays");
  assert.equal(resizeFor(2, { px: 180 }), null, "a height the person dragged a filled section to stays");
  assert.equal(resizeFor(0, undefined), null, "not in this layout");
  assert.equal(resizeFor(1, null), null);
});

test("the shipped layout lets Shaping collapse to its header", async () => {
  const layout = JSON.parse(await readFile(new URL("../../layouts/backlog.json", import.meta.url), "utf8"));
  const find = (n) => (n?.id === "backlog-shaping" ? n : (n?.children ?? []).map(find).find(Boolean));
  const block = find(layout.root ?? layout);
  assert.ok(block, "backlog-shaping is in the layout");
  assert.equal(block.size.weight, 1, "it starts open, as the design draws it");
  assert.ok((block.min ?? 0) <= COLLAPSED_PX, `its min (${block.min}) does not hold it open`);
});
