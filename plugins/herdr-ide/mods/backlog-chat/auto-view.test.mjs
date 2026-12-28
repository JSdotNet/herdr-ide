// node --test plugins/herdr-ide/mods/backlog-chat/auto-view.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { FLIPPED, activeView, autoView } from "./auto-view.js";

const PLACE = { stack: "views", self: "chat", other: "main" };
const CLAUDE = { address: "t1", tab: "a", app: "claude-code" };

// A herdr whose layout() shows a select only once `draw` ran, as the real one does.
function herdrWith({ active = "chat", flipped, panes = [{ tab: "a", terminal: "t1", program: { key: "pwsh" } }], terminals = [] } = {}) {
  const w = { active, flipped, panes, terminals, asked: [] };
  const herdr = {
    layout: () => ({ id: "root", children: [{ id: "views", active: w.active, children: [{ id: "chat" }, { id: "main" }, { id: "new" }] }] }),
    panes: () => w.panes,
    terminals: () => w.terminals,
    shared: (key) => (key === FLIPPED ? w.flipped : undefined),
    setShared: (key, value) => { assert.equal(key, FLIPPED); w.flipped = value; },
    run: (command, { stack, child }) => { assert.deepEqual([command, stack], ["layout.select", "views"]); w.asked.push(child); },
  };
  w.draw = () => { w.active = w.asked.at(-1) ?? w.active; w.asked = []; };
  w.look = (agent = null, tab = "a") => autoView(herdr, PLACE, tab, agent);
  w.select = (child) => { w.active = child; };
  return w;
}

test("a restart that lists its terminals late stays on the chat", () => {
  const w = herdrWith();
  w.look(null, null);
  for (let i = 0; i < 4; i += 1) { w.look(); w.draw(); assert.equal(w.active, "chat"); }
  w.terminals = [{ address: "t1" }];
  w.look(CLAUDE);
  w.draw();
  assert.equal(w.active, "chat");
});

test("a Claude listed before the flip to the Terminal shows brings the chat back", () => {
  const w = herdrWith({ terminals: [{ address: "t1" }] });
  w.look();
  w.look(CLAUDE);
  w.draw();
  w.look(CLAUDE);
  w.draw();
  assert.equal(w.active, "chat");
  assert.equal(w.flipped, false);
});

test("a tab with no Claude shows the Terminal, and the chat once a Claude runs there", () => {
  const w = herdrWith({ terminals: [{ address: "t1" }] });
  w.look();
  w.draw();
  assert.equal(w.active, "main");
  w.look();
  w.panes = [{ tab: "a", terminal: "t1", program: { key: "claude" } }];
  w.look();
  w.draw();
  assert.equal(w.active, "chat");
});

test("a tab with no terminal at all shows the Terminal side", () => {
  const w = herdrWith({ panes: [{ tab: "a", terminal: null }] });
  w.look();
  w.draw();
  assert.equal(w.active, "main");
});

test("a Terminal the person picked stays, over a restart that lists its terminals late too", () => {
  const w = herdrWith({ terminals: [{ address: "t1" }] });
  w.look(CLAUDE);
  w.select("main");
  w.look(CLAUDE);
  w.terminals = [];
  w.look();
  w.terminals = [{ address: "t1" }];
  w.look(CLAUDE);
  w.draw();
  assert.equal(w.active, "main");
});

test("a Terminal picked after the chat's own flip went back stays", () => {
  const w = herdrWith({ terminals: [{ address: "t1" }] });
  w.look();
  w.draw();
  w.look(CLAUDE);
  w.draw();
  w.select("main");
  w.look(CLAUDE);
  w.draw();
  assert.equal(w.active, "main");
});

test("another view of the stack is left alone", () => {
  const w = herdrWith({ active: "new", flipped: true, terminals: [{ address: "t1" }] });
  w.look();
  w.look(CLAUDE);
  assert.deepEqual([w.asked, w.flipped], [[], true]);
});

test("a stack that names no active child shows its first", () => {
  assert.equal(activeView({ id: "views", children: [{ id: "chat" }, { id: "main" }] }, "views"), "chat");
  assert.equal(activeView({ id: "root" }, "views"), undefined);
});
