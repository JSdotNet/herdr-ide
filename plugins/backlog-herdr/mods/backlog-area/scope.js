// Which session an area header names (props.scope, layouts/backlog.json). Pure, so the tests
// load it without herdr.
//
// "session": the area shows one session — the one the menu picked (`backlog.selectedSession`)
// while its terminal is live and focus stays on its tab, else the focused tab's agent. Its Activity
// pane (backlog-session, session.js followedSessionAddress) follows the same rule.
export const SELECTED = "backlog.selectedSession";

// The tab name of the session a "session" area shows: the followed agent's, else the focused
// tab's (a tab with no agent running still fills the Session area). Null when there is neither.
// The pick holds only while focus is on its tab (`focusedTab`, when known): once the person moves to
// another tab — a session just started included — focus leads, as backlog-chat's followed() does.
export function followedSessionName(selected, focusedAgent, agentList, focusedTabName = null, focusedTab = null) {
  // A question picked in Notifications with no live terminal (backlog-notify's review.js
  // selection()): no session to name, never the focused agent's.
  if (selected?.from === "notifications" && !selected.terminal) return null;
  const list = agentList ?? [];
  const picked = selected?.terminal ? list.find((a) => a.address === selected.terminal) ?? null : null;
  const left = picked && focusedTab != null && picked.tab != null && focusedTab !== picked.tab;
  const address = picked && !left ? picked.address : focusedAgent ?? null;
  const agent = address ? list.find((a) => a.address === address) : null;
  const name = agent?.tab_name || agent?.pane_name || agent?.title || focusedTabName || null;
  return name ? String(name) : null;
}

// While the Session area's stack shows the New session view, its header says so instead of
// naming a session (the view is about one that does not run yet).
export const NEW_SESSION = "New session";
export const NEW_SESSION_CHILD = "new";

// So does the Notifications page (backlog-notify's view "question"): it is about what Backlog waits
// on, not one session.
export const NOTIFICATIONS = "Notifications";
export const NOTIFICATIONS_CHILD = "question";

export function sessionHeaderName(activeView, followedName) {
  if (activeView === NEW_SESSION_CHILD) return NEW_SESSION;
  if (activeView === NOTIFICATIONS_CHILD) return NOTIFICATIONS;
  return followedName ?? null;
}

// The tip on the Session header's name.
export function sessionHeaderTip(activeView, name) {
  if (activeView === NEW_SESSION_CHILD) return "Starting a new session";
  if (activeView === NOTIFICATIONS_CHILD) return "Answering what Backlog is waiting on";
  return name ? `Shows the session ${name}` : null;
}
