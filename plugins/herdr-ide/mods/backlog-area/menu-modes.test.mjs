// node --test plugins/herdr-ide/mods/backlog-area/menu-modes.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHAT_FLIPPED, MENU_MODES, MENU_STACK, MENU_STARTED, START_MODE, activeMode, chatAtStart, leftOutCommand, modeCount, modeLabel, railButtons, selectMode, startCommand, startReset, switcherButtons,
} from "./menu-modes.js";
import { FLIPPED } from "../backlog-chat/auto-view.js";

const tree = (active) => ({ id: "root", children: [{ id: "sidebar", children: [{ id: MENU_STACK, type: "stack", active, children: [{ id: "menu-work" }, { id: "backlog-reviews" }, { id: "backlog-notifications" }] }] }] });

test("the menu has Work, Reviews, then the bell, and starts in Work", () => {
  assert.deepEqual(MENU_MODES.map((m) => m.id), ["work", "reviews", "notifications"]);
  assert.equal(START_MODE, "work");
  assert.equal(MENU_STACK, "menu-modes");
});

test("the active mode is the stack's active child, Work when it names none", () => {
  assert.equal(activeMode(tree("menu-work")), "work");
  assert.equal(activeMode(tree("backlog-notifications")), "notifications");
  assert.equal(activeMode(tree("backlog-reviews")), "reviews");
  assert.equal(activeMode(tree("gone")), "work");
  assert.equal(activeMode(null), "work");
});

test("switching selects a child of the stack, never hides or shows", () => {
  assert.deepEqual(selectMode("notifications"), { command: "layout.select", args: { stack: "menu-modes", child: "backlog-notifications" } });
  assert.deepEqual(selectMode("work"), { command: "layout.select", args: { stack: "menu-modes", child: "menu-work" } });
  assert.deepEqual(selectMode("reviews"), { command: "layout.select", args: { stack: "menu-modes", child: "backlog-reviews" } });
  assert.equal(selectMode("nope"), null);
});

test("the bell's count comes from backlog.needsYou, Work counts nothing", () => {
  assert.equal(modeCount("notifications", { count: 4 }), 4);
  assert.equal(modeCount("notifications", { count: 0 }), 0);
  assert.equal(modeCount("notifications", null), 0);
  assert.equal(modeCount("notifications", { count: "x" }), 0);
  assert.equal(modeCount("work", { count: 4 }), 0);
});

test("Reviews counts what backlog.reviews says waits on the person", () => {
  assert.equal(modeCount("reviews", { count: 4 }, { count: 3 }), 3);
  assert.equal(modeCount("reviews", { count: 4 }, null), 0);
  assert.equal(modeCount("reviews", null, { count: -1 }), 0);
  assert.equal(modeCount("notifications", { count: 4 }, { count: 3 }), 4);
  assert.equal(modeLabel("reviews", 3), "Reviews, 3 for you");
  assert.equal(modeLabel("reviews", 0), "Reviews");
});

test("the bell's accessible name says how many wait", () => {
  assert.equal(modeLabel("notifications", 4), "Notifications, 4 waiting");
  assert.equal(modeLabel("notifications", 0), "Notifications");
  assert.equal(modeLabel("work", 0), "Work");
  assert.equal(modeLabel("nope", 1), "");
});

test("the bell draws no word, and its count shows in every mode", () => {
  for (const active of ["menu-work", "backlog-reviews", "backlog-notifications"]) {
    const [work, reviews, bell] = switcherButtons(tree(active), { count: 4 }, { count: 3 });
    assert.equal(reviews.word, "Reviews");
    assert.equal(reviews.count, 3, `in ${active}`);
    assert.equal(reviews.label, "Reviews, 3 for you");
    assert.equal(reviews.on, active === "backlog-reviews");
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
  const rail = railButtons(tree("menu-work"), { count: 2 }, { count: 3 });
  assert.deepEqual(rail.map((b) => b.id), ["work", "reviews", "notifications"]);
  assert.deepEqual(rail.map((b) => b.label), ["Open Work", "Open Reviews, 3 for you", "Open Notifications, 2 waiting"]);
  assert.deepEqual(rail.map((b) => b.count), [0, 3, 2]);
});

test("while questions are off the bell is left out, and a menu standing on it goes to Work", () => {
  const onBell = tree("backlog-notifications");
  for (const buttons of [switcherButtons, railButtons]) {
    const off = buttons(onBell, { count: 4 }, { count: 3 }, false);
    assert.deepEqual(off.map((b) => b.id), ["work", "reviews"]);
    assert.deepEqual(off.map((b) => b.on), [true, false]);
    assert.deepEqual(buttons(onBell, { count: 4 }, { count: 3 }, true).map((b) => b.id), ["work", "reviews", "notifications"]);
  }
  assert.deepEqual(leftOutCommand(onBell, false), selectMode("work"));
  assert.equal(leftOutCommand(onBell, true), null);
  assert.equal(leftOutCommand(tree("backlog-reviews"), false), null, "a mode still offered stays");
});

test("a start goes back to Work, and does nothing once there", () => {
  assert.deepEqual(startCommand(tree("backlog-notifications")), selectMode("work"));
  assert.deepEqual(startCommand(tree("gone")), selectMode("work"));
  assert.equal(startCommand(tree("menu-work")), null);
  assert.equal(startCommand({ id: "root" }), null, "no menu stack, nothing to do");
});

test("the first copy to start resets the menu to Work, whichever copy it is", () => {
  // No copy is named: the Menu's rail or footer runs the same reset as the Session header, so a
  // collapsed Session area, whose header never starts, changes nothing.
  assert.deepEqual(startReset(tree("backlog-notifications"), "an earlier start", "this start"), { started: "this start", command: selectMode("work") });
  assert.deepEqual(startReset(tree("backlog-reviews"), undefined, "this start"), { started: "this start", command: selectMode("work") });
  assert.equal(MENU_STARTED, "backlog.menuStarted");
});

test("a copy that starts later in the same start leaves the chosen mode", () => {
  assert.deepEqual(startReset(tree("backlog-notifications"), "this start", "this start"), { started: "this start", command: null });
});

test("a start already in Work is marked and selects nothing", () => {
  assert.deepEqual(startReset(tree("menu-work"), "an earlier start", "this start"), { started: "this start", command: null });
});

test("a layout without the menu stack leaves the start unmarked, for the copy that sees the stack", () => {
  assert.deepEqual(startReset({ id: "root" }, "an earlier start", "this start"), { started: "an earlier start", command: null });
});

test("a window that starts on the Terminal the chat had switched to shows the chat again", () => {
  const views = (active) => ({ id: "root", children: [{ id: "views", active, children: [{ id: "chat" }, { id: "main" }, { id: "new" }] }] });
  assert.deepEqual(chatAtStart(views("main"), true), { command: "layout.select", args: { stack: "views", child: "chat" } });
  // The person's own pick of the Terminal, a chat already there, and another view stay.
  assert.equal(chatAtStart(views("main"), false), null);
  assert.equal(chatAtStart(views("main"), undefined), null);
  assert.equal(chatAtStart(views("chat"), true), null);
  assert.equal(chatAtStart(views("new"), true), null);
  assert.equal(chatAtStart({ id: "root" }, true), null);
});

test("the chat and the start read the same flag", () => {
  assert.equal(CHAT_FLIPPED, FLIPPED);
});
