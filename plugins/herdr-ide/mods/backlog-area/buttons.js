// The buttons an area header draws, left to right, from its props (layouts/backlog.json). Pure, so
// the tests load it without herdr.
import { leftOutCommand, selectMode } from "./menu-modes.js";

// "new": New session (props.newSession), which shows backlog-sessions' New session view.
// "activity": shows or hides the Activity pane (props.activity, the Session header only, and not
// `onPage`, the Notifications page or a pull request's page), which stays while the area is full screen. "full": full screen, or its way out while the area is full screen;
// props.full false leaves it off (the Menu, whose column is the way to every session and is never
// wanted alone). "collapse": to the rail, while the area is not full screen.
export function headerButtons({ full = true, newSession = false, activity = false, isFull = false, onPage = false } = {}) {
  const pop = activity === true && !onPage ? ["activity"] : [];
  if (isFull) return [...pop, "full"];
  return [
    ...(newSession ? ["new"] : []),
    ...pop,
    ...(full === false ? [] : ["full"]),
    "collapse",
  ];
}

// The Activity pane: backlog-session's block on the right of the Session column's views
// (layouts/backlog.json), a node of that column, so the Session area's full screen keeps it. Its
// header button toggles the node as Collapse toggles an area (`layout.toggle`), so herdr keeps it
// shown or hidden, and its width, across restarts as it does every click on the layout.
export const ACTIVITY_PANE = "activity";

// The Activity button for the layout as it is (herdr's layout()): active while the pane shows, and
// the command its click runs, the same toggle either way.
export function activityButton(tree) {
  const active = shownIn(tree, ACTIVITY_PANE) === true;
  return {
    active,
    tip: active ? "Hide Activity" : "Show Activity",
    command: { command: "layout.toggle", args: { id: ACTIVITY_PANE } },
  };
}

// The view New session selects: backlog-sessions' screen, a child of the Session area's stack
// (layouts/backlog.json). The palette's "New session" (this mod's mod.json) shows it too.
export const NEW_SESSION_VIEW = Object.freeze({ stack: "views", child: "new" });

// The Notifications page: backlog-notify's view, a child of the Session area's stack. The top bar's
// bell, a toast's click, the palette and a row of the Menu's bell mode write the picked
// question (backlog.selectedQuestion) and then run backlog-area's own command
// (`backlog-area.notifications`), which expands a collapsed Session area — leaving full screen —
// shows the page and switches the Menu to its bell mode (./menu-modes.js), as New session does:
// some backlog-area copy always shows to run it.
export const NOTIFICATIONS_VIEW = Object.freeze({ stack: "views", child: "question" });
export const NOTIFICATIONS_COMMAND = "notifications";

// What opening the Notifications page selects once the Session area is expanded: the page, then the
// Menu's bell mode.
export function notificationsCommands() {
  return [{ command: "layout.select", args: { ...NOTIFICATIONS_VIEW } }, selectMode("notifications")];
}

// What leaves the questions once their source is off: the menu's bell mode for Work, and the
// Notifications page for the chat.
export function questionsOffCommands(tree, questions) {
  if (questions) return [];
  const page = onNotifications(tree) ? { command: "layout.select", args: { stack: NOTIFICATIONS_VIEW.stack, child: "chat" } } : null;
  return [leftOutCommand(tree, questions), page].filter(Boolean);
}

// A pull request's page: backlog-reviews' view, a child of the Session area's stack. A row of the
// Menu's Reviews mode writes the pull request (backlog.selectedReview) and then runs backlog-area's
// own command (`backlog-area.review`), which expands a collapsed Session area — leaving full screen —
// and shows the page; the Menu stays in its Reviews mode.
export const REVIEW_VIEW = Object.freeze({ stack: "views", child: "review" });
export const REVIEW_COMMAND = "review";

// The Session area's pages: views about something other than one running session — a question
// (the Notifications page) or a pull request — on which the Session header draws no Chat, Terminal
// or Activity, and the Activity pane is hidden (activityOnPage).
export const PAGES = Object.freeze([NOTIFICATIONS_VIEW.child, REVIEW_VIEW.child]);

// Whether the Session area's stack is on the Notifications page.
export const onNotifications = (tree) => findNode(tree, NOTIFICATIONS_VIEW.stack)?.active === NOTIFICATIONS_VIEW.child;

// Whether the Session area's stack is on one of its pages (PAGES).
export const onPage = (tree) => PAGES.includes(findNode(tree, NOTIFICATIONS_VIEW.stack)?.active);

// The views the Session header draws as tabs: Chat and Terminal, none on a page or in a layout
// without the stack.
export function sessionTabs(tree) {
  if (!findNode(tree, NOTIFICATIONS_VIEW.stack) || onPage(tree)) return [];
  return [{ child: "chat", text: "Chat" }, { child: "main", text: "Terminal" }];
}

// The shared flag that the page hid the Activity pane. herdr persists it as it does the pane's own
// hidden state, so a restart on the page still brings the pane back once it is left.
export const ACTIVITY_HELD = "backlog.activityHeld";

// What keeps the Activity pane off the Session area's pages (PAGES): hidden there, and shown again
// once the pages are left, only when a page hid it (`held`), so a pane the person hid stays hidden —
// also while moving from one page to the other. The pane's own state counts, not its column's.
// Answers { held, command }, command null when the layout already agrees.
export function activityOnPage(tree, held) {
  const pane = findNode(tree, ACTIVITY_PANE);
  if (!pane) return { held: false, command: null };
  const hidden = pane.hidden === true;
  const set = (name) => ({ command: name, args: { id: ACTIVITY_PANE } });
  if (onPage(tree)) {
    return hidden ? { held: held === true, command: null } : { held: true, command: set("layout.hide") };
  }
  return { held: false, command: held === true && hidden ? set("layout.show") : null };
}

// The palette's "Answer what Backlog is waiting on" (this mod's mod.json): backlog-area's own
// command, so it works with the top bar off. It writes a pick naming no question, which the page
// shows as the first open one (backlog-notify's notifications.js currentOf) and settles on, and
// clears the bell mode's filters first: the page takes the first question the filters let through,
// so a filter left on would open it on another question, or on none.
export const ANSWER_COMMAND = "answer-notifications";

// Whether a backlog-area command opens the Notifications page: the openers' own command and the
// palette's Answer, which writes its pick first.
export const opensNotifications = (command) => command === NOTIFICATIONS_COMMAND || command === ANSWER_COMMAND;
export const PICKED_QUESTION = "backlog.selectedQuestion";
export const answerPick = (now = Date.now()) => ({ id: null, at: now });

// The bell mode's filters and their every-project, every-kind value: backlog-notify's needs-you.js
// FILTER and ALL, repeated because a mod imports only its own folder (tests/layout.test.mjs holds
// them equal).
export const NOTIFICATION_FILTER = "backlog.notificationFilter";
export const EVERY_QUESTION = Object.freeze({ project: null, kind: "all" });

// What the palette's Answer writes to shared state before the page opens, as [key, value] in the
// order written: the filters cleared, then the pick.
export function answerWrites(now = Date.now()) {
  return [[NOTIFICATION_FILTER, { ...EVERY_QUESTION }], [PICKED_QUESTION, answerPick(now)]];
}

// The palette's New session: backlog-area's own command (`backlog-area.new-session`), so it
// expands a collapsed Session area as the Menu header's + does.
export const NEW_SESSION_COMMAND = "new-session";

// The Backlog settings dialog (this mod's overlay) has five tabs; it opens on Layout unless an
// opener asked for another just before: the palette's "Backlog agents settings" (backlog-area's
// own command, `backlog-area.agent-settings`) and the Agents header's gear (backlog-agents) ask for
// Agents, Reviews and New session for Repositories, and the palette's "Backlog sources" for Sources,
// by writing { tab, at } to the shared SETTINGS_TAB before `mod.open`.
export const SETTINGS_TABS = Object.freeze(["layout", "agents", "repositories", "sources", "mods"]);
export const SETTINGS_TAB = "backlog.settingsTab";
export const AGENT_SETTINGS_COMMAND = "agent-settings";
export const SOURCES_TAB = "sources";
export const SOURCES_COMMAND = "sources";

// The Devbook tab's Open full size (`backlog-area.tools-full`, backlog-devbook's diagram-view.js):
// the Tool panes full screen, or back out of it, exactly as that area strip's own button does. Only
// the tools-head copy runs it, not commandCopy's: going full screen changes which copy is first.
export const TOOLS_FULL_COMMAND = "tools-full";
const ASK_MS = 10_000;

// The tab the dialog opens on: the one asked for within the last ASK_MS, else Layout.
export function settingsTabFrom(asked, now = Date.now()) {
  const fresh = asked && SETTINGS_TABS.includes(asked.tab) && Number.isFinite(asked.at) && now - asked.at >= 0 && now - asked.at < ASK_MS;
  return fresh ? asked.tab : "layout";
}

const findNode = (node, id) => {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const hit = findNode(child, id);
    if (hit) return hit;
  }
  return null;
};

// Whether a node shows: neither it nor any node above it hidden.
function shownIn(tree, id, path = []) {
  if (!tree || typeof tree !== "object") return null;
  const here = [...path, tree];
  if (tree.id === id) return here.every((n) => n.hidden !== true);
  for (const child of tree.children ?? []) {
    const hit = shownIn(child, id, here);
    if (hit !== null) return hit;
  }
  return null;
}

const COPIES = ["sidebar", "session", "tools", "queue"].flatMap((a) => [`${a}-head`, `${a}-rail`]);

// The one backlog-area copy that runs a mod command: the first header or rail shown, in the
// areas' order. Every shown copy hears the command; the others leave it, so it runs once.
export function commandCopy(tree) {
  return COPIES.find((id) => shownIn(tree, id) === true) ?? null;
}

// The views a session picked in the menu leaves for the chat: New session and the pages (the
// Notifications page, backlog-notify's view "question"; a pull request's, backlog-reviews' "review"),
// none of which shows the picked session.
export const LEFT_ON_PICK = Object.freeze([NEW_SESSION_VIEW.child, ...PAGES]);

// A session picked in the menu while the Session area shows New session or a page:
// the chat, where the picked session is. Null when another view shows (a Terminal picked by hand
// stays).
export function viewAfterPick(tree) {
  const stack = findNode(tree, NEW_SESSION_VIEW.stack);
  return LEFT_ON_PICK.includes(stack?.active) ? { stack: NEW_SESSION_VIEW.stack, child: "chat" } : null;
}
