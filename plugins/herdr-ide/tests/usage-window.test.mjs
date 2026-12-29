// Counting opened tool panes in a window: backlog-area's own main.js run over stand-ins, a copy per header
// and rail as the layout has them, and the switch in the Sources tab.
//   node --test plugins/herdr-ide/tests/usage-window.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { nodeOf, textsOf, windowWith } from "./fixtures/mod-window.mjs";

const { default: Area } = await import("../mods/backlog-area/main.js");
const { usage } = await import("../mods/backlog-area/window-usage.js");
const { OpenedTabs } = await import("../mods/backlog-area/usage-counting.js");

const LAYOUT = JSON.parse(fs.readFileSync(new URL("../layouts/backlog.json", import.meta.url), "utf8"));
const SWITCH = "C:/herdr/herdr-ide/usage-counting.json";
const find = (node, id) => (node.id === id ? node : (node.children ?? []).reduce((hit, child) => hit ?? find(child, id), null));
const areasIn = (node) => [...(node.content?.mod === "backlog-area" ? [node.content.props] : []), ...(node.children ?? []).flatMap(areasIn)];

// A window with every backlog-area copy of the layout started, following the agent t1, for which the tabs
// in `content` have something to show. Its day is later than any start of the module, whose reports count. `pass` lets seconds go by, a tick of every timer each.
async function start(t, { files = { [SWITCH]: '{"mode":"on"}' }, content = ["changes", "devbook"], all = false } = {}) {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2099-06-01T12:00:00Z") });
  Object.assign(usage, { tabs: new OpenedTabs(), now: () => Date.now() });
  const tree = structuredClone(LAYOUT);
  const stack = find(tree, "tool-tabs");
  const state = { active: true, visible: true };
  let props = {};
  const w = windowWith({ ...files }, {
    layout: () => tree, props: () => props, focused: () => ({ agent: "t1" }), window: () => ({ ...state, platform: "windows" }),
  });
  const share = (has) => {
    w.shared["backlog.toolContent"] = Object.fromEntries(stack.children.filter((c) => all || content.includes(c.id)).map((c) => [c.id, { key: "t1", has: has.includes(c.id), at: Date.now() + 1 }]));
  };
  for (props of areasIn(tree)) new Area().init(props, w.cx);
  props = {};
  await w.settle();
  share(content);
  // The layout follows each command at once, as herdr's does.
  const selected = [];
  w.ran = { push: ([command, args]) => {
    if (command === "layout.select") { find(tree, args.stack).active = args.child; selected.push(args.child); }
    if (command === "layout.hide" || command === "layout.show") find(tree, args.id).hidden = command === "layout.hide";
    if (command === "layout.toggle") { const node = find(tree, args.id); node.hidden = !node.hidden; }
  } };
  const pass = async (seconds) => {
    for (let i = 0; i < seconds; i += 1) {
      await w.tick();
      t.mock.timers.tick(1_000);
    }
  };
  const counts = () => JSON.parse(w.files["C:/herdr/herdr-ide/usage/2099-06-01.json"] ?? "null");
  return { stack, state, selected, share, pass, counts };
}

test("of the copies in the window only one counts", async (t) => {
  assert.ok(areasIn(LAYOUT).length > 5);
  const a = await start(t);
  await a.pass(8);
  assert.deepEqual(a.counts(), { version: 1, toolTabs: { changes: 1 } });
  a.stack.active = "devbook";
  await a.pass(8);
  assert.deepEqual(a.counts(), { version: 1, toolTabs: { changes: 1, devbook: 1 } });
});

test("a tab the header takes for one without content does not count", async (t) => {
  const a = await start(t, { all: true });
  await a.pass(8);
  a.share(["devbook"]);
  await a.pass(10);
  assert.equal(a.stack.active, "devbook");
  assert.deepEqual(a.counts().toolTabs, { changes: 1 });
});

test("the tabs the header warms do not count, nor does the person's tab again", async (t) => {
  const a = await start(t);
  await a.pass(20);
  assert.deepEqual(a.selected.filter((tab) => tab !== "changes"), ["artifacts", "plan", "delivery", "evidence", "factory", "scout"]);
  assert.deepEqual(a.counts().toolTabs, { changes: 1 });
});

test("with herdr behind another app nothing counts", async (t) => {
  const a = await start(t);
  a.state.active = false;
  await a.pass(10);
  assert.equal(a.counts(), null);
});

// --- The switch in the Sources tab ------------------------------------------------------------------

async function dialog(files, over = {}) {
  const w = windowWith(files, { props: () => ({ overlay: "dialog" }), ...over });
  w.shared["backlog.settingsTab"] = { tab: "sources", at: Date.now() };
  const area = new Area();
  area.init({}, w.cx);
  await w.settle();
  const draw = () => area.render().node;
  return { w, draw, click: async () => { nodeOf(draw(), "count-tool-panes").click(null, w.cx); await w.settle(); } };
}

test("the Sources tab turns counting on and off, off at first, and says what is kept and where", async () => {
  const d = await dialog({});
  const texts = textsOf(d.draw());
  assert.ok(texts.includes("Count opened tool panes"));
  assert.ok(texts.includes("Keeps how often each tool pane is opened per day, for 90 days, on this computer only, in C:/herdr/herdr-ide/usage."));
  assert.equal(SWITCH in d.w.files, false);
  await d.click();
  assert.deepEqual(JSON.parse(d.w.files[SWITCH]), { mode: "on" });
  await d.click();
  assert.deepEqual(JSON.parse(d.w.files[SWITCH]), { mode: "off" });
});

test("a switch that cannot be kept says so and stays as it was", async () => {
  const d = await dialog({}, { writeTextFile: async () => { throw new Error("disk full"); } });
  await d.click();
  assert.ok(textsOf(d.draw()).includes("Not kept: disk full. Try once more."));
  assert.equal(SWITCH in d.w.files, false);
});
