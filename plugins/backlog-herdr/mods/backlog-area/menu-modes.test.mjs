// node --test plugins/backlog-herdr/mods/backlog-area/menu-modes.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MENU_MODES, MENU_STACK, MENU_STRIP, START_MODE, activeMode, modeCount, modeLabel, railButtons, selectMode, startCommand, switcherButtons,
} from "./menu-modes.js";

const tree = (active) => ({ id: "root", children: [{ id: "sidebar", children: [{ id: MENU_STACK, type: "stack", active, children: [{ id: "menu-work" }, { id: "backlog-notifications" }] }] }] });

test("the menu has Work, then the bell, and starts in Work", () => {
  assert.deepEqual(MENU_MODES.map((m) => m.id), ["work", "notifications"]);
  assert.equal(START_MODE, "work");
  assert.equal(MENU_STACK, "menu-modes");
  assert.equal(MENU_STRIP, "sidebar-modes");
});

test("the active mode is the stack's active child, Work when it names none", () => {
  assert.equal(activeMode(tree("menu-work")), "work");
  assert.equal(activeMode(tree("backlog-notifications")), "notifications");
  assert.equal(activeMode(tree("gone")), "work");
  assert.equal(activeMode(null), "work");
});

test("switching selects a child of the stack, never hides or shows", () => {
  assert.deepEqual(selectMode("notifications"), { command: "layout.select", args: { stack: "menu-modes", child: "backlog-notifications" } });
  assert.deepEqual(selectMode("work"), { command: "layout.select", args: { stack: "menu-modes", child: "menu-work" } });
  assert.equal(selectMode("reviews"), null, "Reviews comes with its own entry");
});

test("the bell's count comes from backlog.needsYou, Work counts nothing", () => {
  assert.equal(modeCount("notifications", { count: 4 }), 4);
  assert.equal(modeCount("notifications", { count: 0 }), 0);
  assert.equal(modeCount("notifications", null), 0);
  assert.equal(modeCount("notifications", { count: "x" }), 0);
  assert.equal(modeCount("work", { count: 4 }), 0);
});

test("the bell's accessible name says how many wait", () => {
  assert.equal(modeLabel("notifications", 4), "Notifications, 4 waiting");
  assert.equal(modeLabel("notifications", 0), "Notifications");
  assert.equal(modeLabel("work", 0), "Work");
  assert.equal(modeLabel("nope", 1), "");
});

test("the bell draws no word, and its count shows in every mode", () => {
  for (const active of ["menu-work", "backlog-notifications"]) {
    const [work, bell] = switcherButtons(tree(active), { count: 4 });
    assert.equal(work.word, "Work");
    assert.equal(bell.word, null);
    assert.equal(bell.icon, "bell");
    assert.equal(bell.count, 4, `in ${active}`);
    assert.equal(bell.label, "Notifications, 4 waiting");
    assert.equal(work.on, active === "menu-work");
    assert.equal(bell.on, active === "backlog-notifications");
  }
});

test("the collapsed rail has one icon per mode with its count, each opening that mode", () => {
  const rail = railButtons(tree("menu-work"), { count: 2 });
  assert.deepEqual(rail.map((b) => b.id), ["work", "notifications"]);
  assert.deepEqual(rail.map((b) => b.label), ["Open Work", "Open Notifications, 2 waiting"]);
  assert.deepEqual(rail.map((b) => b.count), [0, 2]);
});

test("a start goes back to Work, and does nothing once there", () => {
  assert.deepEqual(startCommand(tree("backlog-notifications")), selectMode("work"));
  assert.deepEqual(startCommand(tree("gone")), selectMode("work"));
  assert.equal(startCommand(tree("menu-work")), null);
  assert.equal(startCommand({ id: "root" }), null, "no menu stack, nothing to do");
});
