// layouts/backlog.json against the layout shape herdr-app 0.1.20 accepts.
//   node --test plugins/herdr-ide/tests/layout.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NEW_SESSION, PICKED_REVIEW, followedSessionName, sessionHeaderKind, sessionHeaderName, sessionHeaderTip } from "../mods/backlog-area/scope.js";
import {
  ACTIVITY_HELD, ACTIVITY_PANE, ANSWER_COMMAND, EVERY_QUESTION, NEW_SESSION_COMMAND, NOTIFICATION_FILTER, NEW_SESSION_VIEW, NOTIFICATIONS_COMMAND, NOTIFICATIONS_VIEW, PICKED_QUESTION, TOOLS_FULL_COMMAND,
  LEFT_ON_PICK, PAGES, REVIEW_COMMAND, REVIEW_VIEW,
  activityButton, activityOnPage, answerPick, answerWrites, notificationsCommands, onNotifications, onPage, opensNotifications, sessionTabs, commandCopy, headerButtons, questionsOffCommands, viewAfterPick,
} from "../mods/backlog-area/buttons.js";
import { FULL as DIAGRAM_FULL, TOOLS_FULL } from "../mods/backlog-devbook/diagram.js";
import { MENU_MODES, MENU_STACK, activeMode, selectMode, startCommand, startReset } from "../mods/backlog-area/menu-modes.js";
import { applyTo, effectiveSettings, settingsFrom, shownAfterFull } from "../mods/backlog-area/layout-settings.js";
import { ALL as EVERY_NOTIFICATION, FILTER as NOTIFY_FILTER, PICKED as NOTIFY_PICKED } from "../mods/backlog-notify/needs-you.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const layout = JSON.parse(fs.readFileSync(path.join(ROOT, "layouts", "backlog.json"), "utf8"));

// herdr-app 0.1.20 reads a node's or a pane's `header` into `struct Header` with these five fields and
// refuses the whole layout ("expected struct Header") on anything else, the string "tabs" included,
// although its AGENTS.md mentions that shorthand for a stack.
const HEADER_FIELDS = new Set(["content", "reveal", "height", "position", "program_background"]);

function* headers(node, where = "root") {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const [i, item] of node.entries()) yield* headers(item, `${where}[${i}]`);
    return;
  }
  for (const [key, value] of Object.entries(node)) {
    const at = node.id ? `${node.id}.${key}` : `${where}.${key}`;
    if (key === "header") yield [at, value];
    yield* headers(value, at);
  }
}

function find(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const hit = find(child, id);
    if (hit) return hit;
  }
  return null;
}

test("every header is an object herdr-app 0.1.20 accepts", () => {
  const all = [...headers(layout)];
  assert.ok(all.length > 0, "the layout has at least the session pane's header");
  for (const [at, value] of all) {
    assert.equal(typeof value, "object", `${at} must be an object, not ${JSON.stringify(value)}`);
    assert.ok(value !== null && !Array.isArray(value), `${at} must be an object`);
    for (const key of Object.keys(value)) assert.ok(HEADER_FIELDS.has(key), `${at} has unknown field ${key}`);
  }
});

test("the Session header is scoped to its session, and no other header is", () => {
  const scopeOf = (id) => find(layout, id)?.content?.props?.scope;
  assert.equal(scopeOf("session-head"), "session");
  assert.equal(find(layout, "queue-head").content.props.full, false, "the Queue has no full screen");
  for (const id of ["sidebar-head", "tools-head", "queue-head"]) assert.equal(scopeOf(id), undefined, `${id} has no scope`);
});

test("Activity is a pane pinned right of the session's views, inside the Session column", () => {
  for (const id of ["session-sidebar", "session-sidebar-head", "session-details", "session-sidebar-rail"]) {
    assert.equal(find(layout, id), null, `${id} is gone`);
  }
  const session = find(layout, "session");
  assert.deepEqual(session.children.map((c) => c.id), ["session-head", "session-body"], "the header over one row");
  const row = find(layout, "session-body");
  assert.equal(row.type, "row");
  assert.deepEqual(row.children.map((c) => c.id), ["views", ACTIVITY_PANE], "the views, then Activity on the right");
  assert.notEqual(row.resizable, false, "the boundary between them drags");
  assert.deepEqual(row.divider, { width: 1, color: "border" }, "a 1 px rule is the separation and the drag handle");
  assert.equal(find(layout, "views").size?.px, undefined, "the views take what Activity leaves");
  const pane = find(layout, ACTIVITY_PANE);
  assert.equal(ACTIVITY_PANE, "activity");
  assert.equal(pane.type, "block");
  assert.equal(pane.content?.mod, "backlog-session");
  assert.deepEqual(pane.size, { px: 232 });
  assert.equal(pane.min, 200);
  assert.equal(pane.max, 420);
  assert.notEqual(pane.hidden, true, "it starts shown");
  for (const key of ["radius", "border", "shadow", "padding", "header"]) assert.equal(pane[key], undefined, `no ${key}: it sits flat on the session's canvas`);
  assert.ok(pane.background === undefined || pane.background === "canvas", "no gray behind it");
  const mods = [];
  const walk = (n) => { if (!n || typeof n !== "object") return; if (n.content?.mod) mods.push(n.content.mod); (n.children ?? []).forEach(walk); };
  walk(layout);
  assert.equal(mods.filter((m) => m === "backlog-session").length, 1, "one Activity copy");
  const head = find(layout, "session-head").content.props;
  assert.equal(head.activity, true, "the Session header asks for the Activity button");
  assert.equal(head.scope, "session");
  for (const id of ["sidebar-head", "tools-head", "queue-head"]) {
    assert.equal(find(layout, id).content.props.activity, undefined, `${id} has no Activity button`);
  }
});

test("the Activity button shows the pane's state and toggles its node", () => {
  const on = activityButton(layout);
  assert.equal(on.active, true, "shown: the button is active");
  assert.deepEqual(on.command, { command: "layout.toggle", args: { id: "activity" } });
  assert.equal(on.tip, "Hide Activity");
  const hidden = structuredClone(layout);
  find(hidden, ACTIVITY_PANE).hidden = true;
  const off = activityButton(hidden);
  assert.equal(off.active, false, "hidden: the button is not active");
  assert.deepEqual(off.command, { command: "layout.toggle", args: { id: "activity" } }, "the same toggle shows it again");
  assert.equal(off.tip, "Show Activity");
  const gone = structuredClone(layout);
  find(gone, "session-body").children.pop();
  assert.equal(activityButton(gone).active, false, "a layout without the pane: inactive");
  assert.equal(activityButton(null).active, false);
});

test("the Session area's full screen keeps Activity: it is inside the session column", () => {
  // Full screen hides every other area and rail (body children); the pane is no body child.
  const body = find(layout, "body");
  assert.ok(!body.children.some((c) => c.id === ACTIVITY_PANE), "not an area of the body row");
  assert.ok(find(find(layout, "session"), ACTIVITY_PANE), "a node of the session column");
  const full = structuredClone(layout);
  for (const c of find(full, "body").children) if (c.id !== "session") c.hidden = true;
  assert.equal(activityButton(full).active, true, "still shown, and the button still toggles it");
  const toolsFull = structuredClone(layout);
  for (const c of find(toolsFull, "body").children) if (c.id !== "tools") c.hidden = true;
  assert.equal(activityButton(toolsFull).active, false, "another area full screen hides it with its column");
  assert.equal(find(toolsFull, ACTIVITY_PANE).hidden, undefined, "its own state stays for the way back");
});

test("a session-scoped header names the menu's live pick, else the focused agent's tab", () => {
  const list = [
    { address: "a", tab_name: "PLAN herdr-ide", pane_name: null, title: "claude" },
    { address: "b", tab_name: "", pane_name: "fix", title: "claude" },
  ];
  assert.equal(followedSessionName({ terminal: "a" }, "b", list), "PLAN herdr-ide");
  assert.equal(followedSessionName({ terminal: "gone" }, "b", list), "fix");
  assert.equal(followedSessionName(null, null, list), null);
  assert.equal(followedSessionName(null, "a", []), null);
  assert.equal(followedSessionName(null, null, list, "Claude Code"), "Claude Code", "no agent: the focused tab");
  assert.equal(followedSessionName({ terminal: "a" }, null, list, "other"), "PLAN herdr-ide", "an agent wins over the tab");
});

test("a session-scoped header follows focus once it leaves the picked session's tab, as the chat does", () => {
  const list = [
    { address: "a", tab: "t1", tab_name: "Orchestrator" },
    { address: "b", tab: "t2", tab_name: "fix the header" },
  ];
  assert.equal(followedSessionName({ terminal: "a", tab: "t1" }, "b", list, "fix the header", "t2"), "fix the header", "a new session's tab, focused");
  assert.equal(followedSessionName({ terminal: "a", tab: "t1" }, null, list, "Claude Code", "t3"), "Claude Code", "a focused tab with no agent yet");
  assert.equal(followedSessionName({ terminal: "a", tab: "t1" }, "a", list, "Orchestrator", "t1"), "Orchestrator", "still on the pick's tab");
  assert.equal(followedSessionName({ terminal: "a" }, "b", list, "fix the header"), "Orchestrator", "no focused tab known: the pick holds");
});

test("the Menu's footer is backlog-area's one row, not workspace-chrome's two", () => {
  const footer = find(layout, "sidebar-footer");
  assert.equal(footer?.content?.mod, "backlog-area");
  assert.equal(footer.content.props?.footer, true);
  assert.ok(footer.size.px < 69, "one row is shorter than the two it replaces");
});

// The body row is resizable, and herdr's `resizable` covers a whole row, never one boundary, so a
// rail's width is pinned by its own `min` and `max`: without them a collapsed area's rail drags wide.
test("every area's collapsed rail is pinned at its width, so it cannot be dragged wider", () => {
  const body = find(layout, "body");
  const rails = body.children.filter((c) => c.id.endsWith("-rail"));
  assert.deepEqual(
    rails.map((r) => r.id),
    ["sidebar-rail", "session-rail", "tools-rail", "queue-rail"],
    "one rail per area column",
  );
  for (const r of rails) {
    assert.equal(typeof r.size?.px, "number", `${r.id} has a fixed width`);
    assert.equal(r.min, r.size.px, `${r.id} cannot be dragged narrower`);
    assert.equal(r.max, r.size.px, `${r.id} cannot be dragged wider`);
  }
});

test("the tool panes header switches the tool-tabs stack", () => {
  const stack = find(layout, "tool-tabs");
  assert.equal(stack?.type, "stack");
  assert.ok(stack.children.every((c) => typeof c.title === "string" && c.title.length > 0), "every tool tab has a title");
  assert.ok(stack.children.some((c) => c.id === stack.active), "the active tab is one of the children");
  const head = find(layout, "tools-head");
  assert.equal(head?.content?.mod, "backlog-area");
  assert.equal(head.content.props?.stack, "tool-tabs");
});

test("the Menu header has no full screen and starts a new session; the Queue has no full screen; the Session header toggles Activity", () => {
  const propsOf = (id) => find(layout, id)?.content?.props ?? {};
  const sidebar = propsOf("sidebar-head");
  assert.equal(sidebar.full, false, "sidebar-head turns full screen off");
  assert.equal(sidebar.newSession, true, "sidebar-head draws New session");
  assert.deepEqual(headerButtons(sidebar), ["new", "collapse"]);
  // The Queue: no full screen, and no New session.
  const queue = propsOf("queue-head");
  assert.equal(queue.full, false, "queue-head turns full screen off");
  assert.equal(queue.newSession, undefined, "queue-head starts no session");
  assert.deepEqual(headerButtons(queue), ["collapse"]);
  for (const id of ["session-head", "tools-head"]) {
    const p = propsOf(id);
    assert.equal(p.full, undefined, `${id} keeps full screen`);
    assert.equal(p.newSession, undefined, `${id} starts no session`);
  }
  assert.deepEqual(headerButtons(propsOf("session-head")), ["activity", "full", "collapse"]);
  assert.deepEqual(headerButtons(propsOf("tools-head")), ["full", "collapse"]);
});

test("header buttons: full screen unless turned off, collapse unless full, New session first when asked", () => {
  assert.deepEqual(headerButtons({ area: "queue" }), ["full", "collapse"]);
  assert.deepEqual(headerButtons({ area: "queue", isFull: true }), ["full"], "full screen shows its way out alone");
  assert.deepEqual(headerButtons({ area: "sidebar", full: false }), ["collapse"]);
  assert.deepEqual(headerButtons({ area: "sidebar", full: false, newSession: true }), ["new", "collapse"]);
  assert.deepEqual(headerButtons({ area: "tools", newSession: true }), ["new", "full", "collapse"]);
  assert.deepEqual(headerButtons({ area: "tools", newSession: true, isFull: true }), ["full"]);
  assert.deepEqual(headerButtons(undefined), ["full", "collapse"]);
});

test("header buttons: Activity before full screen when asked", () => {
  assert.deepEqual(headerButtons({ area: "session", activity: true }), ["activity", "full", "collapse"]);
  assert.deepEqual(headerButtons({ area: "session", activity: true, isFull: true }), ["activity", "full"], "Activity stays reachable full screen");
  assert.deepEqual(headerButtons({ area: "session", activity: true, newSession: true }), ["new", "activity", "full", "collapse"]);
  assert.deepEqual(headerButtons({ area: "session", activity: false }), ["full", "collapse"]);
  assert.deepEqual(headerButtons({ area: "tools", activity: "yes" }), ["full", "collapse"], "only true asks for it");
});

test("leaving full screen shows again only the ids the layout still has", () => {
  assert.equal(find(layout, "session-sidebar"), null, "the Activity column is gone");
  assert.deepEqual(shownAfterFull(["sidebar", "session-sidebar", "session-sidebar-rail", "tools"], layout, null), ["sidebar", "tools"], "a state saved while Activity was a column of the body row");
  assert.deepEqual(shownAfterFull(undefined, layout, null), []);
  assert.deepEqual(shownAfterFull(["sidebar"], { id: "root" }, null), []);
});

test("leaving full screen never shows a part a source hides, and shows one whose source went on meanwhile", () => {
  const sources = (value) => effectiveSettings(settingsFrom(null), { queue: { value } });
  const full = applyTo(layout, ["sidebar", "session", "queue"].map((id) => ({ command: "layout.hide", args: { id } })));
  assert.deepEqual(shownAfterFull(["sidebar", "session", "queue"], full, sources("off")), ["sidebar", "session"]);
  assert.deepEqual(shownAfterFull(["sidebar", "session", "queue-rail"], full, sources("off")), ["sidebar", "session"], "nor its rail");
  assert.deepEqual(shownAfterFull(["sidebar", "session"], full, sources("backlog")), ["sidebar", "session", "queue"]);
  assert.deepEqual(shownAfterFull(["sidebar", "session", "queue-rail"], full, sources("backlog")), ["sidebar", "session", "queue-rail"], "a collapsed Queue comes back collapsed");
  const personOff = effectiveSettings(settingsFrom({ parts: { queue: false } }), { queue: { value: "backlog" } });
  assert.deepEqual(shownAfterFull(["sidebar"], full, personOff), ["sidebar"], "a part the person turned off stays off");
});

test("with questions off the bell mode goes to Work and the Notifications page to the chat", () => {
  const opened = applyTo(layout, notificationsCommands());
  const after = applyTo(opened, questionsOffCommands(opened, false));
  assert.equal(activeMode(after), "work");
  assert.equal(find(after, "views").active, "chat");
  assert.deepEqual(questionsOffCommands(after, false), [], "nothing left to do");
  assert.deepEqual(questionsOffCommands(opened, true), []);
  const terminal = applyTo(layout, [{ command: "layout.select", args: { stack: "views", child: "main" } }]);
  assert.deepEqual(questionsOffCommands(terminal, false), [], "another view stays");
});

test("New session is a view of the Session area's stack, which the Menu header's + and the palette select", () => {
  assert.deepEqual(NEW_SESSION_VIEW, { stack: "views", child: "new" });
  const stack = find(layout, NEW_SESSION_VIEW.stack);
  assert.equal(stack?.type, "stack");
  const view = stack.children.find((c) => c.id === NEW_SESSION_VIEW.child);
  assert.equal(view?.type, "block");
  assert.equal(view.content?.mod, "backlog-sessions");
  assert.equal(view.content.props?.view, "new");
  assert.equal(stack.active, "chat", "the Session area opens on the chat");
  const mod = JSON.parse(fs.readFileSync(path.join(ROOT, "mods", "backlog-sessions", "mod.json"), "utf8"));
  assert.equal(mod.overlay, undefined, "no dialog: the view is the New session screen");
  assert.equal(mod.palette, undefined, "backlog-sessions offers no palette entry of its own");
  // The palette's New session is backlog-area's own command, so it expands a collapsed Session
  // area as the Menu header's + does: a bare layout.select would leave it collapsed.
  assert.equal(NEW_SESSION_COMMAND, "new-session");
  const area = JSON.parse(fs.readFileSync(path.join(ROOT, "mods", "backlog-area", "mod.json"), "utf8"));
  const entry = area.palette?.find((e) => e.title === "New session");
  assert.equal(entry?.command, `backlog-area.${NEW_SESSION_COMMAND}`);
  assert.equal(entry.args, undefined, "a mod command takes no arguments");
  assert.equal(entry.group, "Backlog");
});

test("one shown backlog-area copy takes the palette's command: the first header or rail shown", () => {
  assert.equal(commandCopy(layout), "sidebar-head", "every area open: the Menu's header");
  // The Menu collapsed: its rail shows instead.
  const collapsed = structuredClone(layout);
  find(collapsed, "sidebar").hidden = true;
  find(collapsed, "sidebar-rail").hidden = false;
  assert.equal(commandCopy(collapsed), "sidebar-rail");
  // Another area full screen: everything else hidden, its header alone shown.
  const full = structuredClone(layout);
  for (const id of ["sidebar", "session", "queue", "sidebar-rail", "session-rail", "tools-rail", "queue-rail"]) find(full, id).hidden = true;
  assert.equal(commandCopy(full), "tools-head");
  assert.equal(commandCopy(null), null);
});

test("picking a session while New session shows turns the Session area to its chat", () => {
  const shown = structuredClone(layout);
  find(shown, "views").active = "new";
  assert.deepEqual(viewAfterPick(shown), { stack: "views", child: "chat" });
  assert.equal(viewAfterPick(layout), null, "the chat already shows");
  const terminal = structuredClone(layout);
  find(terminal, "views").active = "main";
  assert.equal(viewAfterPick(terminal), null, "the Terminal picked by hand stays");
  assert.equal(viewAfterPick(null), null);
});

test("the Menu is its header with the mode switcher, one stack child per mode, and its footer", () => {
  const sidebar = find(layout, "sidebar");
  assert.deepEqual(sidebar.children.map((c) => c.id), ["sidebar-head", MENU_STACK, "sidebar-footer"]);
  const head = find(layout, "sidebar-head");
  assert.equal(head.content.props.modes, true, "the header draws the switcher beside its buttons");
  assert.deepEqual(head.size, find(layout, "tools-head").size, "one row, as high as every other header");
  assert.ok(sidebar.min >= 240, "both counts and the two buttons fit beside the words at the minimum width");
  for (const id of ["session-head", "tools-head", "queue-head"]) assert.equal(find(layout, id).content.props.modes, undefined, `${id} has no switcher`);
  const stack = find(layout, MENU_STACK);
  assert.equal(stack.type, "stack");
  assert.deepEqual(stack.children.map((c) => c.id), MENU_MODES.map((m) => m.child), "one child per mode, in the switcher's order");
  assert.equal(stack.active, find(layout, "menu-work").id, "the Menu opens on Work");
  assert.equal(stack.header, undefined, "the switcher draws the modes, not a stack header");
  for (const c of stack.children) assert.ok(typeof c.title === "string" && c.title.length > 0, `${c.id} has a title`);
});

test("Work holds Shaping, Agents and Projects as before", () => {
  const work = find(layout, "menu-work");
  assert.equal(work.type, "column");
  assert.deepEqual(work.children.map((c) => [c.id, c.content?.mod, c.size, c.min]), [
    ["backlog-shaping", "backlog-shaping", { weight: 1 }, 34],
    ["backlog-agents", "backlog-agents", { px: 166 }, undefined],
    ["backlog-projects", "backlog-projects", { weight: 2 }, 120],
  ]);
});

test("the Reviews mode sits between Work and the bell and lists the team's pull requests", () => {
  const part = find(layout, "backlog-reviews");
  assert.deepEqual(find(layout, MENU_STACK).children.map((c) => c.id), ["menu-work", "backlog-reviews", "backlog-notifications"]);
  assert.equal(part.type, "block");
  assert.equal(part.title, "Reviews");
  assert.equal(part.content?.mod, "backlog-reviews");
});

test("the bell mode lists what Backlog is waiting on", () => {
  const part = find(layout, "backlog-notifications");
  assert.equal(find(layout, MENU_STACK).children.at(-1), part, "the bell is the last mode");
  assert.equal(part.type, "block");
  assert.equal(part.content?.mod, "backlog-notify");
  assert.deepEqual(part.content.props, { role: "menu" });
  assert.equal(find(layout, "sidebar-lists"), null, "the old column of four parts is gone");
});

test("switching a mode, the window's start and opening the page select only the menu stack", () => {
  for (const m of MENU_MODES) {
    const c = selectMode(m.id);
    assert.equal(c.command, "layout.select");
    assert.ok(find(layout, c.args.stack)?.children.some((ch) => ch.id === c.args.child), `${m.id} selects a child of the stack`);
  }
  assert.equal(startCommand(layout), null, "the shipped layout already starts in Work");
  const shown = structuredClone(layout);
  find(shown, MENU_STACK).active = "backlog-notifications";
  assert.deepEqual(startCommand(shown), selectMode("work"));
});

test("a start resets the shipped layout to Work from any backlog-area copy, the Session area collapsed included", () => {
  const kept = structuredClone(layout);
  find(kept, MENU_STACK).active = "backlog-notifications";
  find(kept, "session").hidden = true;
  find(kept, "session-rail").hidden = false;
  const { started, command } = startReset(kept, "an earlier start", "this start");
  assert.equal(activeMode(applyTo(kept, [command])), "work");
  assert.equal(startReset(applyTo(kept, [command]), started, "this start").command, null, "the next copy of this start selects nothing");
});

test("opening the Notifications page selects the page and the Menu's bell mode", () => {
  const work = structuredClone(layout);
  const opened = applyTo(work, notificationsCommands());
  assert.equal(activeMode(work), "work");
  assert.equal(activeMode(opened), "notifications");
  assert.equal(onNotifications(opened), true);
});

test("each opener of the Notifications page runs those commands: the command and the palette's Answer", () => {
  assert.equal(opensNotifications(NOTIFICATIONS_COMMAND), true);
  assert.equal(opensNotifications(ANSWER_COMMAND), true);
  for (const other of [NEW_SESSION_COMMAND, REVIEW_COMMAND, TOOLS_FULL_COMMAND, "nope"]) assert.equal(opensNotifications(other), false, other);
});

test("the Notifications page is a view of the Session area, opened by backlog-area's command", () => {
  assert.deepEqual(NOTIFICATIONS_VIEW, { stack: "views", child: "question" });
  assert.equal(NOTIFICATIONS_COMMAND, "notifications");
  const stack = find(layout, NOTIFICATIONS_VIEW.stack);
  assert.deepEqual(stack.children.map((c) => c.id), ["chat", "main", "new", "question", "review"]);
  const page = stack.children.find((c) => c.id === NOTIFICATIONS_VIEW.child);
  assert.equal(page.type, "block");
  assert.equal(page.title, "Notifications");
  assert.equal(page.content?.mod, "backlog-notify");
  assert.equal(page.content.props?.view, "question");
  assert.equal(stack.active, "chat", "the Session area still opens on the chat");
});

test("the Notifications page hides the Activity pane and gives it back when left", () => {
  const at = (active, hidden = false) => {
    const tree = structuredClone(layout);
    find(tree, "views").active = active;
    if (hidden) find(tree, ACTIVITY_PANE).hidden = true;
    return tree;
  };
  const hide = { command: "layout.hide", args: { id: "activity" } };
  const show = { command: "layout.show", args: { id: "activity" } };
  assert.equal(ACTIVITY_HELD, "backlog.activityHeld");
  assert.equal(onNotifications(at("question")), true);
  for (const view of ["chat", "main", "new"]) assert.equal(onNotifications(at(view)), false, view);
  assert.equal(onNotifications(null), false);

  assert.deepEqual(activityOnPage(at("question"), false), { held: true, command: hide }, "the page opens: hidden, and held");
  assert.deepEqual(activityOnPage(at("question", true), true), { held: true, command: null }, "still on the page");
  for (const view of ["chat", "main", "new"]) {
    assert.deepEqual(activityOnPage(at(view, true), true), { held: false, command: show }, `left for ${view}: shown again`);
  }
  assert.deepEqual(activityOnPage(at("question", true), false), { held: false, command: null }, "hidden by the person: not held");
  assert.deepEqual(activityOnPage(at("chat", true), false), { held: false, command: null }, "and stays hidden after the page");
  assert.deepEqual(activityOnPage(at("chat"), false), { held: false, command: null }, "off the page nothing changes");
  assert.deepEqual(activityOnPage(at("chat"), true), { held: false, command: null }, "already shown: only the flag clears");

  const full = at("question", true);
  find(full, "session").hidden = true;
  assert.deepEqual(activityOnPage(full, true), { held: true, command: null }, "another area full screen changes nothing");
  assert.deepEqual(activityOnPage(null, true), { held: false, command: null }, "a layout without the pane");
});

test("the Session header draws no Chat, Terminal or Activity on the Notifications page", () => {
  const at = (active) => {
    const tree = structuredClone(layout);
    find(tree, "views").active = active;
    return tree;
  };
  const props = find(layout, "session-head").content.props;
  const stack = find(layout, "views");
  for (const view of ["chat", "main", "new"]) {
    const tabs = sessionTabs(at(view));
    assert.deepEqual(tabs.map((v) => v.text), ["Chat", "Terminal"], view);
    for (const v of tabs) assert.ok(stack.children.some((c) => c.id === v.child), `${v.child} is a view`);
  }
  assert.deepEqual(sessionTabs(at("question")), []);
  assert.deepEqual(sessionTabs(null), []);
  assert.deepEqual(headerButtons({ ...props, onPage: true }), ["full", "collapse"], "full screen and Collapse stay");
  assert.deepEqual(headerButtons({ ...props, onPage: true, isFull: true }), ["full"]);
});

test("every node id in the layout is unique", () => {
  const ids = [];
  const walk = (node) => { if (node?.id) ids.push(node.id); for (const c of node?.children ?? []) walk(c); };
  walk(layout);
  assert.equal(new Set(ids).size, ids.length, ids.filter((id, i) => ids.indexOf(id) !== i).join(", "));
});

test("the dialog is retired: backlog-notify opens no overlay and offers no palette entry", () => {
  const notify = JSON.parse(fs.readFileSync(path.join(ROOT, "mods", "backlog-notify", "mod.json"), "utf8"));
  assert.equal(notify.overlay, undefined);
  assert.equal(notify.palette, undefined);
});

test("the palette's Answer what Backlog is waiting on is backlog-area's command, so it works with the top bar off", () => {
  const topbar = JSON.parse(fs.readFileSync(path.join(ROOT, "mods", "backlog-topbar", "mod.json"), "utf8"));
  assert.equal(topbar.palette, undefined);
  assert.equal(topbar.overlay, undefined);
  const area = JSON.parse(fs.readFileSync(path.join(ROOT, "mods", "backlog-area", "mod.json"), "utf8"));
  const entry = area.palette?.find((e) => e.title === "Answer what Backlog is waiting on");
  assert.equal(entry?.command, `backlog-area.${ANSWER_COMMAND}`);
  assert.equal(entry.args, undefined, "a mod command takes no arguments");
  assert.equal(entry.group, "Backlog");
});

test("the palette's pick names no question, so the page opens on the first open one", () => {
  assert.equal(ANSWER_COMMAND, "answer-notifications");
  assert.equal(PICKED_QUESTION, "backlog.selectedQuestion");
  assert.deepEqual(answerPick(7), { id: null, at: 7 });
});

test("the palette's Answer clears the filters before its pick, so no filter hides the first open question", () => {
  assert.deepEqual(answerWrites(7), [
    ["backlog.notificationFilter", { project: null, kind: "all" }],
    ["backlog.selectedQuestion", { id: null, at: 7 }],
  ]);
});

test("the keys and the cleared filter the palette's Answer writes are backlog-notify's own", () => {
  assert.equal(NOTIFICATION_FILTER, NOTIFY_FILTER);
  assert.deepEqual(EVERY_QUESTION, EVERY_NOTIFICATION);
  assert.equal(PICKED_QUESTION, NOTIFY_PICKED);
});

test("backlog-area writes what the palette's Answer clears and picks before it opens the page", () => {
  const source = fs.readFileSync(path.join(ROOT, "mods", "backlog-area", "main.js"), "utf8");
  assert.match(source, /if \(command === ANSWER_COMMAND\) for \(const \[key, value\] of answerWrites\(\)\) setShared\(key, value\);\s+openNotifications\(\);/);
});

test("while questions are off, or the sources were never read, both notification commands open the Sources tab instead", () => {
  const source = fs.readFileSync(path.join(ROOT, "mods", "backlog-area", "main.js"), "utf8");
  assert.match(source, /if \(opensNotifications\(command\)\) \{\s+await sources\(\)\.start\(\);\s+if \(!sources\(\)\.shows\("questions"\)\) openSettings\(SOURCES_TAB\);\s+else \{/);
});

test("the top bar is still the top bar's mod alone", () => {
  assert.equal(find(layout, "topbar")?.content?.mod, "backlog-topbar");
});

test("picking a session while the Notifications page shows turns the Session area to its chat", () => {
  const shown = structuredClone(layout);
  find(shown, "views").active = "question";
  assert.deepEqual(viewAfterPick(shown), { stack: "views", child: "chat" });
});

test("the Session header names Notifications while the page shows", () => {
  assert.equal(sessionHeaderName("question", "PLAN herdr-ide"), "Notifications");
  assert.equal(sessionHeaderTip("question", "Notifications"), "Answering what Backlog is waiting on");
});

test("the Session header's tip says what it shows", () => {
  assert.equal(sessionHeaderTip("new", "New session"), "Starting a new session");
  assert.equal(sessionHeaderTip("chat", "PLAN herdr-ide"), "Shows the session PLAN herdr-ide");
  assert.equal(sessionHeaderTip(undefined, null), null);
});

test("the Session header names New session while that view shows, else the followed session", () => {
  assert.equal(NEW_SESSION, "New session");
  assert.equal(sessionHeaderName("new", "PLAN herdr-ide"), "New session");
  assert.equal(sessionHeaderName("chat", "PLAN herdr-ide"), "PLAN herdr-ide");
  assert.equal(sessionHeaderName("main", null), null);
  assert.equal(sessionHeaderName(undefined, "x"), "x");
});

test("the top bar is the window's title bar: no system bar, dragged by the bar", () => {
  assert.equal(layout.titlebar, "none");
  assert.ok(Array.isArray(layout.traffic_lights) && layout.traffic_lights.length === 2, "traffic_lights is [x, y]");
  for (const n of layout.traffic_lights) assert.equal(typeof n, "number");
  const topbar = find(layout, "topbar");
  assert.equal(topbar.window_drag, true);
  assert.equal(topbar.content?.mod, "backlog-topbar");
  assert.equal(layout.children[0], topbar, "the top bar is the window's first row");
  assert.ok(topbar.size.px >= 44, "tall enough for 44 px window buttons");
  assert.ok(layout.traffic_lights[1] <= topbar.size.px, "the traffic lights sit in the top bar");
});

test("the Devbook tab's Open full size is backlog-area's tools-full command, read against its full-screen state", () => {
  assert.equal(TOOLS_FULL, `backlog-area.${TOOLS_FULL_COMMAND}`);
  assert.equal(DIAGRAM_FULL, "backlog.full");
  assert.match(fs.readFileSync(path.join(ROOT, "mods", "backlog-area", "window-layout.js"), "utf8"), /const FULL = "backlog\.full"/);
});

test("the Activity header names no session for a Notifications question with no live terminal", () => {
  const list = [{ address: "b", tab: "t2", tab_name: "fix" }];
  assert.equal(followedSessionName({ terminal: null, tab: null, from: "notifications", question: "q7" }, "b", list, "fix", "t2"), null);
  assert.equal(followedSessionName({ terminal: null, from: "agents" }, "b", list, "fix", "t2"), "fix", "other null picks follow focus");
});

test("each menu mod leaves the same views for the chat as backlog-area does", () => {
  // Mods import only from their own folder, so each menu mod names the list beside its showPicked.
  for (const view of ["new", "question"]) {
    const shown = structuredClone(layout);
    find(shown, "views").active = view;
    assert.deepEqual(viewAfterPick(shown), { stack: "views", child: "chat" }, view);
  }
  for (const mod of ["backlog-shaping", "backlog-agents", "backlog-projects"]) {
    const source = fs.readFileSync(path.join(ROOT, "mods", mod, "main.js"), "utf8");
    assert.match(source, /const LEFT_ON_PICK = \["new", "question", "review"\];/, mod);
  }
});

test("a pull request's page is a view of the Session area, drawn by backlog-reviews and opened by backlog-area's command", () => {
  assert.deepEqual(REVIEW_VIEW, { stack: "views", child: "review" });
  assert.equal(REVIEW_COMMAND, "review");
  assert.deepEqual(PAGES, ["question", "review"]);
  const page = find(layout, "views").children.find((c) => c.id === REVIEW_VIEW.child);
  assert.equal(page.type, "block");
  assert.equal(page.title, "Review");
  assert.equal(page.content?.mod, "backlog-reviews");
  assert.equal(page.content.props?.view, "review");
  const reviews = fs.readFileSync(path.join(ROOT, "mods", "backlog-reviews", "review-page.js"), "utf8");
  assert.match(reviews, /OPEN_PAGE = "backlog-area\.review"/, "a row runs backlog-area's review command");
});

const atView = (active, hidden = false) => {
  const tree = structuredClone(layout);
  find(tree, "views").active = active;
  if (hidden) find(tree, ACTIVITY_PANE).hidden = true;
  return tree;
};

test("on a pull request's page the Session header reads alias #number with Review beside it, and no Chat, Terminal or Activity", () => {
  assert.equal(PICKED_REVIEW, "backlog.selectedReview");
  const pick = { repository: "acme/webshop", alias: "webshop", number: 412, at: 1 };
  assert.equal(sessionHeaderName("review", "PLAN herdr-ide", pick), "webshop #412");
  assert.equal(sessionHeaderName("review", null, { repository: "acme/webshop", number: 9 }), "webshop #9", "no alias: the repository's name");
  assert.equal(sessionHeaderName("review", null, null), "Review");
  assert.equal(sessionHeaderKind("review"), "Review");
  for (const view of ["chat", "main", "new", "question"]) assert.equal(sessionHeaderKind(view), null, view);
  assert.equal(sessionHeaderTip("review", "webshop #412"), "Reviewing the pull request webshop #412");
  assert.deepEqual(sessionTabs(atView("review")), []);
  assert.equal(onPage(atView("review")), true);
  assert.equal(onPage(atView("question")), true);
  for (const view of ["chat", "main", "new"]) assert.equal(onPage(atView(view)), false, view);
  assert.equal(onNotifications(atView("review")), false, "the Notifications page is still told apart");
  const props = find(layout, "session-head").content.props;
  assert.deepEqual(headerButtons({ ...props, onPage: onPage(atView("review")) }), ["full", "collapse"]);
});

test("the Activity pane is hidden on a pull request's page, kept hidden between the two pages, and back after", () => {
  const hide = { command: "layout.hide", args: { id: "activity" } };
  const show = { command: "layout.show", args: { id: "activity" } };
  assert.deepEqual(activityOnPage(atView("review"), false), { held: true, command: hide }, "the page opens: hidden, and held");
  assert.deepEqual(activityOnPage(atView("question", true), true), { held: true, command: null }, "to Notifications: still held");
  assert.deepEqual(activityOnPage(atView("review", true), true), { held: true, command: null }, "and back: still held");
  assert.deepEqual(activityOnPage(atView("chat", true), true), { held: false, command: show }, "left: shown again");
  assert.deepEqual(activityOnPage(atView("question", true), false), { held: false, command: null }, "hidden by the person on one page");
  assert.deepEqual(activityOnPage(atView("review", true), false), { held: false, command: null }, "stays the person's on the other");
  assert.deepEqual(activityOnPage(atView("chat", true), false), { held: false, command: null }, "and after both");
});

test("picking a session, a question or New session leaves a pull request's page", () => {
  assert.deepEqual(LEFT_ON_PICK, ["new", "question", "review"]);
  assert.deepEqual(viewAfterPick(atView("review")), { stack: "views", child: "chat" }, "a session");
  assert.deepEqual(NOTIFICATIONS_VIEW.child, "question", "a question selects its own page");
  assert.deepEqual(NEW_SESSION_VIEW.child, "new", "New session selects its own view");
});

test("the Activity header and the panes follow nothing on a pull request's page", () => {
  const list = [{ address: "b", tab: "t2", tab_name: "fix" }];
  assert.equal(followedSessionName({ terminal: null, tab: null, from: "review", review: "acme/webshop#412" }, "b", list, "fix", "t2"), null);
  for (const [mod, file] of [["backlog-artifacts", "artifacts.js"], ["backlog-changes", "changes.js"], ["backlog-delivery", "delivery.js"],
    ["backlog-devbook", "devbook.js"], ["backlog-evidence", "evidence.js"], ["backlog-factory", "factory.js"], ["backlog-scout", "scout.js"], ["backlog-session", "session.js"]]) {
    const source = fs.readFileSync(path.join(ROOT, "mods", mod, file), "utf8");
    assert.match(source, /selected\?\.from === "notifications" \|\| selected\?\.from === "review"\) && !selected\.terminal\) return null;/, mod);
  }
});

test("the Terminal view's panes sit flat, edge to edge, with a 1 px rule between splits", () => {
  const block = find(layout, "main");
  assert.equal(block.padding, undefined, "no inset around the panes");
  assert.equal(block.background, "border", "the gap between split panes shows as a border-coloured rule");
  const pane = block.content.pane;
  assert.equal(pane.radius, undefined, "square corners");
  assert.equal(pane.corners, undefined, "no rounded cut");
  assert.equal(pane.gap, 1);
  assert.equal(pane.border.color, pane.background, "the resting outline is invisible");
  assert.equal(pane.focus_lone, false, "a lone or zoomed pane shows no focus outline");
  assert.equal(pane.lone, true, "a lone pane keeps its header");
  assert.ok(pane.header, "the pane header stays");
});
