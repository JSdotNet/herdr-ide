// What backlog-chat adds to Herdr Zoo's chat, without herdr: which session it follows, how its
// header names it, and which of Backlog's open questions are that session's. main.js draws it;
// session.test.mjs holds it.

import { sessionOf } from "./needs-you.js";

// The menu's selected session (plugins/herdr-ide/README.md, "The Agents menu"):
// { terminal, tab, from }, written by backlog-agents and its sibling menu mods.
export const SELECTED = "backlog.selected";

// Which Claude agent the chat shows. A pick in the menu wins until the person moves focus to
// another tab; after that the focused tab's Claude does, as in the upstream chat.
// `follow` is the chat's own memory: { key, tab, left } — the selection last seen, the tab focused
// when the chat first saw it (on its next tick, so usually the picked agent's own tab, the menu
// having focused it), and whether focus has left since. Re-picking the same row after leaving
// changes nothing in backlog.selected, so it is the focus the menu gives that shows it then.
// Answers the agent's address, or null to fall back to focus.
export function followed(selected, focusedTab, claudeAgents, follow) {
  const key = selected?.terminal ? JSON.stringify(selected) : null;
  if (key !== follow.key) {
    follow.key = key;
    follow.tab = focusedTab ?? null;
    follow.left = false;
  }
  if (!key || follow.left) return null;
  const agent = claudeAgents.find((a) => a.address === selected.terminal);
  if (!agent) return null;
  // The person went to another tab since picking: focus leads again, until the next pick.
  if (focusedTab != null && focusedTab !== agent.tab && focusedTab !== follow.tab) {
    follow.left = true;
    return null;
  }
  return agent.address;
}

// A session title's prefix (ARTIFACT, PLAN, +PLAN, RESEARCH, HOLD, …): a leading capitalised word,
// split off so the header can colour it as the design's Chat artboard does. A plan's `+tag` is one
// too, in any case and alone: the orchestrator names a plan's tab with the tag and nothing after
// it, so its rest is empty. A lone capitalised word with no plus stays the title.
const PREFIX = /^(\+?[A-Z][A-Z0-9-]+)\s+(\S.*)$/;
const TAG = /^(\+[A-Za-z0-9][A-Za-z0-9-]*)(?:\s+(\S.*))?$/;
export function titleParts(title) {
  const text = String(title ?? "").trim();
  const m = PREFIX.exec(text) ?? TAG.exec(text);
  return m ? { prefix: m[1], rest: m[2] ?? "" } : { prefix: null, rest: text };
}

// The header's state word. herdr's status for the terminal; a question Backlog holds for the
// session reads "needs you" whatever herdr says, since its hook keeps Claude waiting on it.
const WORDS = { working: "working", blocked: "needs you", idle: "idle", done: "done" };
export function stateWord(status, asking) {
  if (asking) return "needs you";
  return WORDS[status] ?? "starting";
}

// The header's second line, as the artboard draws it: "Claude Code · <place> · <state>". The
// caller passes the session's repository (`repositoryFor`), else herdr's space.
export function subtitle(place, status, asking) {
  return ["Claude Code", place, stateWord(status, asking)].filter(Boolean).join(" · ");
}

const labelsOf = (t) => (t && typeof t.labels === "object" && t.labels) || {};
const rowOf = (sessions, sessionId) => (sessionId ? (sessions ?? []).find((s) => s.id === sessionId) : null);

// Whether a dispatcher started the terminal's session: the orchestrator labels it
// `backlog.request`, execute-plan `backlog.entry`. Either names its tab after the entry (or the
// plan's `+tag`), while Claude's own title comes from the fixed run-plan-item brief.
export function dispatched(terminal) {
  const labels = labelsOf(terminal);
  return Boolean(labels["backlog.request"] || labels["backlog.entry"]);
}

// The header's title. A dispatched session's is herdr's tab name, else its terminal's name, else
// its pane's; any other's is Backlog's title from list_sessions, else herdr's terminal title
// (`fallback`). `agent` is herdr's AgentInfo, `terminal` its terminals() row.
export function sessionTitle(sessions, sessionId, fallback, { agent, terminal } = {}) {
  if (dispatched(terminal)) {
    const named = [agent?.tab_name, terminal?.name, agent?.pane_name].map((n) => String(n ?? "").trim()).find(Boolean);
    if (named) return named;
  }
  return rowOf(sessions, sessionId)?.title?.trim() || fallback || "Claude";
}

// Backlog's sessions as the header reads them, or null while `sessions` is off, also when it went off
// during the read: the header then keeps herdr's own title and space. `client` is ./sources.js
// BacklogClient.
export async function readSessions(client) {
  if (!(await client.follows("sessions"))) return null;
  const listed = await client.read("list_sessions");
  return listed && (listed.sessions ?? []).map((s) => ({ id: s.id, title: s.title, state: s.state, repository: s.repository, resolvedRepository: s.resolvedRepository }));
}

// The session's repository as Backlog knows it — resolved from a registered clone, else recorded —
// or null. Never guessed from the folder: a guess would read exactly like a recorded one.
export function repositoryFor(sessions, sessionId) {
  const row = rowOf(sessions, sessionId);
  return row?.resolvedRepository?.trim() || row?.repository?.trim() || null;
}

// The open questions Backlog holds for this session, oldest first: list_needs_you's, by the
// subject the question relay registers (sessions/session/<transcript id>, local ADR 0094 §8).
export function questionsFor(questions, sessionId) {
  if (!sessionId) return [];
  return (questions ?? [])
    .filter((q) => sessionOf(q) === sessionId)
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
}

// Those questions read from Backlog, or null while `questions` is off, also when it went off during
// the read: the chat then has no question card.
export async function readQuestions(client, sessionId) {
  if (!(await client.follows("questions"))) return null;
  const listed = await client.read("list_needs_you");
  return listed && questionsFor(listed.questions, sessionId);
}

// What the chat says over its box while those questions cannot be read, or null.
export const unreadNote = (error) => (error ? `Backlog's questions could not be read: ${error}` : null);

// Whether the bell's published state (backlog.needsYou) says this session has nothing open, so
// the chat need not ask Backlog. Null when it cannot tell: no bell, or Backlog unreadable.
export function bellSaysNone(published, sessionId) {
  if (!published || published.error || !Array.isArray(published.sessions)) return null;
  return !published.sessions.includes(sessionId);
}

// Why a model, effort or mode pick can't send its keys to the terminal now, or null when it can.
// `located`: whether a Claude process was found in the tab (`locate`) — true, false once a look
// found none, null while still looking. Without one the tab's shell gets the keys: a Claude that
// exited (a crash, an updater killing claude.exe) leaves its shell and herdr's last status behind,
// and "More models" typed /model into PowerShell (2026-12-09). `busy`: a pick or a read of
// Claude's list is under way. `box`: Claude shows a box of its own, which blocks the picks whose
// presses would land in it (`needsPrompt`).
export const NO_CLAUDE = "No Claude found in this tab";
export function pickBlocker({ status, located, busy = false, box = false }, { needsPrompt = false } = {}) {
  if (located === false) return NO_CLAUDE;
  if (!located) return "Looking for Claude in this tab…";
  if (status === "working" || status === "blocked") return "Can change once Claude stops";
  if (needsPrompt && box) return "Close the box in Claude's terminal first";
  if (busy) return "Can change once Claude stops";
  return null;
}

// Claude's own commands that run the session or the app and give Claude no work: never what a
// session is about. session.test.mjs holds that every built-in (./commands.js) is here or is work.
export const SETTINGS = new Set([
  "add-dir", "advisor", "agents", "artifacts", "auto-mode-setup", "autocompact", "background", "branch", "btw", "bug", "cd",
  "chrome", "clear", "color", "compact", "config", "context", "copy", "cost", "design-login", "desktop", "diff",
  "doctor", "effort", "exit", "export", "fast", "feedback", "fewer-permission-prompts", "focus", "fork", "help", "hooks", "ide",
  "import", "insights", "install-github-app", "install-slack-app", "keybindings", "list-agents", "login", "logout", "mcp",
  "memory", "mobile", "model", "output-style", "permissions", "plugin", "powerup", "quit", "radio", "rate-limit-options",
  "recap", "release-notes", "reload-plugins", "reload-skills", "remote-control", "remote-env", "rename", "resume", "rewind",
  "skill-doctor", "skills", "status", "statusline", "stickers", "tasks", "teleport", "terminal-setup",
  "theme", "tui", "upgrade", "usage", "usage-credits", "vim", "voice", "workflows"]);
// A message of attachments alone: the chat's own lines (./attachments.js) and Claude's pasted images.
// Read a line at a time, as the chat writes them; words after a marker make the line a prompt's.
const MARKER_LINE = /^(?:🖼 image|\[(?:Image|File): .+\]|(?:\[Image #\d+\]\s*)+)$/u;
const onlyAttachments = (text) => text.split("\n").map((line) => line.trim())
  .every((line) => !line || (MARKER_LINE.test(line) && !/\]\s+[^\s[]/.test(line)));
const isPrompt = (item) => {
  if (item.kind !== "user" || !item.text || onlyAttachments(item.text) || item.text.startsWith("! ")) return false;
  const command = /^\/(\S+)/.exec(item.text);
  return !command || !SETTINGS.has(command[1]);
};

// The prompts pinned under the header: the session's first, and its latest when that says
// something else. `items` is the chat's own list, a prompt being { kind: "user", text }.
export function pinnedPrompts(items) {
  const first = items.find(isPrompt) ?? null;
  const last = items.findLast(isPrompt) ?? null;
  return { first, last: last && last.text !== first.text ? last : null };
}

// A prompt on one line. A plan entry's is its title: the line under the marker the Backlog app
// puts on an entry it copies, else the title the entry gives its session. A step that devbook-plan
// runs has its number and title in the brief's first line.
const ENTRY_TITLE = /run-plan-item entry `[0-9a-f-]{36}`:[ \t]*\r?\n\s*(?:#+[ \t]+)?(\S.*)/i;
const SESSION_TITLE = /^Title this session `([^`\n]+)`/m;
const STEP_TITLE = /^\s*You run one step of the plan `[^`\n]+`: `([^`\n]+)` \(id `/;
export function promptLine(text) {
  const title = STEP_TITLE.exec(text)?.[1] ?? ENTRY_TITLE.exec(text)?.[1] ?? SESSION_TITLE.exec(text)?.[1] ?? text;
  return title.replace(/\s+/g, " ").trim().slice(0, 400);
}
