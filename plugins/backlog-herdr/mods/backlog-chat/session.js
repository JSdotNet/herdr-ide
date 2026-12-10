// What backlog-chat adds to Herdr Zoo's chat, without herdr: which session it follows, how its
// header names it, and which of Backlog's open questions are that session's. main.js draws it;
// session.test.mjs holds it.

import { sessionOf } from "./needs-you.js";

// The menu's selected session (plugins/backlog-herdr/README.md, "The Agents menu"):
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
// split off so the header can colour it as the design's Chat artboard does.
const PREFIX = /^(\+?[A-Z][A-Z0-9-]+)\s+(\S.*)$/;
export function titleParts(title) {
  const text = String(title ?? "").trim();
  const m = PREFIX.exec(text);
  return m ? { prefix: m[1], rest: m[2] } : { prefix: null, rest: text };
}

// The header's state word. herdr's status for the terminal; a question Backlog holds for the
// session reads "needs you" whatever herdr says, since its hook keeps Claude waiting on it.
const WORDS = { working: "working", blocked: "needs you", idle: "idle", done: "done" };
export function stateWord(status, asking) {
  if (asking) return "needs you";
  return WORDS[status] ?? "starting";
}

// The header's second line, as the artboard draws it: "Claude Code · <space> · <state>".
export function subtitle(space, status, asking) {
  return ["Claude Code", space, stateWord(status, asking)].filter(Boolean).join(" · ");
}

// Backlog's title for the session, from list_sessions, else herdr's.
export function sessionTitle(sessions, sessionId, fallback) {
  const found = sessionId ? (sessions ?? []).find((s) => s.id === sessionId) : null;
  return found?.title?.trim() || fallback || "Claude";
}

// The open questions Backlog holds for this session, oldest first: list_needs_you's, by the
// subject the question relay registers (sessions/session/<transcript id>, local ADR 0041 §1).
export function questionsFor(questions, sessionId) {
  if (!sessionId) return [];
  return (questions ?? [])
    .filter((q) => sessionOf(q) === sessionId)
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
}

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
