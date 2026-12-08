// Which session an area header names (props.scope, layouts/backlog.json). Pure, so the tests
// load it without herdr.
//
// "session": the area shows one session — the one the menu picked (`backlog.selectedSession`)
// while its terminal is live, else the focused tab's agent, as backlog-session follows it.
// "all": the area spans every session on this machine, in every repository.
export const SELECTED = "backlog.selectedSession";

export const ALL_SESSIONS = "All sessions";
export const ALL_SESSIONS_TIP = "Requests and answers from every session, in every repository";

// The tab name of the session a "session" area shows: the followed agent's, else the focused
// tab's (a tab with no agent running still fills the Session area). Null when there is neither.
export function followedSessionName(selected, focusedAgent, agentList, focusedTabName = null) {
  const list = agentList ?? [];
  const live = new Set(list.map((a) => a.address));
  const picked = selected?.terminal ?? null;
  const address = picked && live.has(picked) ? picked : focusedAgent ?? null;
  const agent = address ? list.find((a) => a.address === address) : null;
  const name = agent?.tab_name || agent?.pane_name || agent?.title || focusedTabName || null;
  return name ? String(name) : null;
}

// While the Session area's stack shows the New session view, its header says so instead of
// naming a session (the view is about one that does not run yet).
export const NEW_SESSION = "New session";
export const NEW_SESSION_CHILD = "new";

export function sessionHeaderName(activeView, followedName) {
  return activeView === NEW_SESSION_CHILD ? NEW_SESSION : followedName ?? null;
}

// The tip on the Session header's name.
export function sessionHeaderTip(activeView, name) {
  if (activeView === NEW_SESSION_CHILD) return "Starting a new session";
  return name ? `Shows the session ${name}` : null;
}
