// The Menu's modes: the switcher in the Menu header (layouts/backlog.json `sidebar-head`, props.modes)
// and the stack under it (`menu-modes`), one child per mode. Pure, so the tests load it without herdr.
//
// Switching a mode selects that child of the stack (`layout.select`), as the Session header switches
// its `views`; it never hides or shows a part, so Layout settings keeps every switch it had. Work
// holds Shaping, Agents and Projects; Reviews the team members' open pull requests (backlog-reviews),
// counting those waiting on the person from `backlog.reviews`; the bell holds the questions Backlog
// waits on (backlog-notify, role "menu"). The bell draws no word, only its icon and the count
// `backlog.needsYou` publishes. Every count shows in every mode. The window starts in Work (startReset) and keeps the chosen mode until it closes;
// whatever opens the Notifications page also switches the menu to the bell (./buttons.js notificationsCommands).

export const MENU_STACK = "menu-modes";
export const START_MODE = "work";

export const MENU_MODES = Object.freeze([
  { id: "work", child: "menu-work", label: "Work", icon: "work", word: "Work" },
  { id: "reviews", child: "backlog-reviews", label: "Reviews", icon: "reviews", word: "Reviews", waiting: "for you" },
  { id: "notifications", child: "backlog-notifications", label: "Notifications", icon: "bell", word: null, waiting: "waiting" },
].map((m) => Object.freeze(m)));

const BY_ID = new Map(MENU_MODES.map((m) => [m.id, m]));

const findNode = (node, id) => {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const hit = findNode(child, id);
    if (hit) return hit;
  }
  return null;
};

// The mode the menu shows: the stack's active child, Work while the layout has no stack or names a
// child no mode owns.
export function activeMode(tree) {
  const active = findNode(tree, MENU_STACK)?.active;
  return MENU_MODES.find((m) => m.child === active)?.id ?? START_MODE;
}

const countOf = (published) => {
  const count = Number(published?.count);
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
};

// What waits in a mode: the bell's count from backlog.needsYou, Reviews' from backlog.reviews (the
// pull requests asking for the person's review or changed since it); Work counts nothing.
export function modeCount(id, needsYou, reviews = null) {
  if (id === "notifications") return countOf(needsYou);
  if (id === "reviews") return countOf(reviews);
  return 0;
}

// A mode's tooltip, which herdr reads as its accessible name: "Notifications, 4 waiting",
// "Reviews, 3 for you".
export function modeLabel(id, count) {
  const mode = BY_ID.get(id);
  if (!mode) return "";
  return count > 0 && mode.waiting ? `${mode.label}, ${count} ${mode.waiting}` : mode.label;
}

// The modes the menu offers: the bell only while Backlog's questions are on (./sources-settings.js).
const offered = (questions) => MENU_MODES.filter((m) => questions || m.id !== "notifications");

// The command that takes the menu to Work when its mode is no longer offered; null while it is.
export function leftOutCommand(tree, questions) {
  return offered(questions).some((m) => m.id === activeMode(tree)) ? null : selectMode(START_MODE);
}

// The switcher's buttons, in order: { id, word (null: icon only), icon, count, on, label }.
export function switcherButtons(tree, needsYou, reviews = null, questions = true) {
  const active = leftOutCommand(tree, questions) ? START_MODE : activeMode(tree);
  return offered(questions).map((m) => {
    const count = modeCount(m.id, needsYou, reviews);
    return { id: m.id, word: m.word, icon: m.icon, count, on: m.id === active, label: modeLabel(m.id, count) };
  });
}

// The collapsed rail's icons, one per mode with its count; a click opens the menu in that mode.
export function railButtons(tree, needsYou, reviews = null, questions = true) {
  return switcherButtons(tree, needsYou, reviews, questions).map((b) => ({ ...b, label: `Open ${b.label}` }));
}

// The command that shows a mode; null for a mode the menu does not have.
export function selectMode(id) {
  const mode = BY_ID.get(id);
  return mode ? { command: "layout.select", args: { stack: MENU_STACK, child: mode.child } } : null;
}

// On a window's start: back to Work, since herdr keeps a stack's child across restarts. Null when
// the menu already shows Work or the layout has no menu stack.
export function startCommand(tree) {
  const stack = findNode(tree, MENU_STACK);
  if (!stack || stack.active === BY_ID.get(START_MODE).child) return null;
  return selectMode(START_MODE);
}

// The shared flag naming the app start whose menu was reset. herdr persists shared state, so it
// holds a token of that start rather than `true`: a restart resets again.
export const MENU_STARTED = "backlog.menuStarted";

// The reset every backlog-area copy asks for as it starts, so it runs whichever copy herdr starts
// first: a hidden block starts no copy, and the Session header's is hidden while its area is
// collapsed. `started` is the flag as read, `start` this start's token. Answers { started, command }:
// the flag to keep and the command to run, null for a later copy of the same start or a menu already
// in Work. A layout without the menu stack leaves the flag as it is, for the copy that sees the stack.
export function startReset(tree, started, start) {
  if (started === start || !findNode(tree, MENU_STACK)) return { started, command: null };
  return { started: start, command: startCommand(tree) };
}

// Whether the Terminal side of the Session area's `views` stack is the chat's own doing
// (backlog-chat's auto-view.js FLIPPED).
export const CHAT_FLIPPED = "chat.flipped";

// Brings the chat back as a window starts on a Terminal the chat itself had switched to: herdr
// keeps the stack's child across restarts and starts no copy of a block that does not show, so no
// chat runs to do it. Null for a Terminal the person picked, and for any other view.
export function chatAtStart(tree, flipped) {
  return flipped && findNode(tree, "views")?.active === "main" ? { command: "layout.select", args: { stack: "views", child: "chat" } } : null;
}
