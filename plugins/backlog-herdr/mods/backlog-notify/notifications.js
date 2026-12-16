// Notifications without herdr: the Menu's Notifications part lists the open questions, and the
// Notifications page (the Session area's view "question") shows the picked one. These are the rows
// the part draws, whether the page shows, the order it pages in and the question it shows, the
// session a question is linked to, the question it moves to after an answer, and the tool tabs a
// question's own evidence supports. Opening the page is backlog-area's command (buttons.js
// NOTIFICATIONS_COMMAND); the pick is needs-you.js PICKED. main.js draws and runs these;
// notifications.test.mjs holds them.

import { ageOf } from "./needs-you.js";
import { findNode, runOf, tabsFor } from "./review.js";

// backlog.selectedSession's `from` for a pick made here (review.js selection()).
export const FROM = "notifications";

// The bell mode's node: a child of the Menu's menu-modes stack (layouts/backlog.json).
export const PART = "backlog-notifications";

// The page: a child of the Session area's views stack (layouts/backlog.json).
const PAGE = Object.freeze({ stack: "views", child: "question" });

const EMPTY = "Nothing waiting on you.";
const UNTITLED = "Backlog needs you";

const byAsked = (at) => (a, b) => String(at(a) ?? "").localeCompare(String(at(b) ?? ""));

// The rows the part draws from backlog.needsYou: every open question, oldest first (the page's
// order), each with its age and whether it is the picked one. An unreachable Backlog keeps the rows
// it last published, flagged by `error`.
export function rowsFrom(published, pick, now = Date.now()) {
  const questions = [...(published?.questions ?? [])].sort(byAsked((q) => q.askedAt));
  const rows = questions.map((q) => ({
    id: q.id,
    title: q.title || UNTITLED,
    age: ageOf(q.askedAt, now),
    selected: pick?.id != null && q.id === pick.id,
  }));
  return { count: rows.length, rows, empty: rows.length ? null : EMPTY, error: Boolean(published?.error) };
}

// Whether a node shows: neither it nor any node above it hidden, and on every stack's active child.
function shownIn(node, id, path = []) {
  if (!node || typeof node !== "object") return null;
  const here = [...path, node];
  if (node.id === id) {
    return here.every((n, i) => {
      if (n.hidden === true) return false;
      const parent = here[i - 1];
      if (parent?.type !== "stack") return true;
      const active = parent.active ?? parent.children?.[0]?.id;
      return active === n.id;
    });
  }
  for (const child of node.children ?? []) {
    const hit = shownIn(child, id, here);
    if (hit !== null) return hit;
  }
  return null;
}

// Whether the page shows in herdr's layout() tree: the page reads Backlog only then.
export function pageShown(tree) {
  const stack = findNode(tree, PAGE.stack);
  if (!(stack?.children ?? []).some((c) => c.id === PAGE.child)) return false;
  return shownIn(tree, PAGE.child) === true;
}

// list_needs_you's questions in the page's order: oldest first, as the part lists them.
export function pageOrder(questions) {
  return [...(questions ?? [])].sort(byAsked((q) => q.createdAt));
}

// The question the page shows among `open` (pageOrder's): the picked one while it is open, else
// the first; index -1 and no question when nothing is open.
export function currentOf(open, pick) {
  const list = open ?? [];
  if (!list.length) return { question: null, index: -1 };
  const at = pick?.id != null ? list.findIndex((q) => q.id === pick.id) : -1;
  const index = at >= 0 ? at : 0;
  return { question: list[index], index };
}

// What the page writes to the pick after a read, so the Menu's highlighted row is the question shown
// and a pick answered elsewhere is not read for again: the shown question's id when the pick names
// none open (or none at all), { id: null } when nothing is open; null when the pick already holds.
// `startedAt` is the pick's `at` when the read started: a pick made since (a toast, a row) may
// name a question the read predates, and is the person's, so it is left alone.
export function settledPick(open, pick, now, startedAt) {
  if ((pick?.at ?? null) !== (startedAt ?? null)) return null;
  const shown = currentOf(open, pick).question?.id ?? null;
  const picked = pick?.id ?? null;
  return shown === picked ? null : { id: shown, at: now };
}

// Whether the page, no longer shown, releases the selection it made for a question with no live
// terminal: every pane follows nothing while it holds, so once the page is left focus leads again.
// A linked question's selection is a session to follow, and stays.
export function leftPick(selected, shown) {
  return !shown && selected?.from === FROM && !selected.terminal;
}

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// What a question is linked to among the live terminals (review.js candidates()):
// - a session question (sessions/session/<transcript id>): { terminal } labelled with that session;
// - a run question (sessions/run/<runId>): { run }, for get_run and terminalOf to find its terminal;
// - anything else, or a session not running here: null, which selects nothing to follow.
export function linkTarget(question, groups) {
  const run = runOf(question);
  if (run) return { run };
  const s = question?.subject;
  const id = s?.context === "sessions" && s?.type === "session" && typeof s.id === "string" && GUID.test(s.id) ? s.id.toLowerCase() : null;
  if (!id) return null;
  for (const group of groups ?? []) {
    const terminal = (group.terminals ?? []).find((t) => t.session === id);
    if (terminal) return { terminal };
  }
  return null;
}

// The question the page shows once `id`, at `index` in the list it was answered from, is answered:
// the one that took its place, wrapping to the first; null when nothing else is open. `open` is the
// open questions' ids, which may still list `id` until the next read confirms the answer.
export function nextAfterAnswer(open, id, index) {
  const left = (open ?? []).filter((q) => q !== id);
  if (!left.length) return null;
  const at = Number.isInteger(index) && index >= 0 ? index : 0;
  return left[at % left.length];
}

// The tool tabs a question's own evidence supports, whether or not a pane follows a session for
// it: Delivery for a run question, Devbook when its evidence names the devbook (review.js tabsFor).
export function evidenceOf(question) {
  if (!question) return [];
  const tabs = [];
  if (runOf(question)) tabs.push("delivery");
  if (tabsFor(question).some((t) => t.child === "devbook")) tabs.push("devbook");
  return tabs;
}

// The review buttons the page offers for a run question: its tool tabs (review.js tabsFor), only
// those the Tool panes header draws (`shown`, tool-tabs.js shownTabs' tabs). None for any other
// question.
export function reviewTabs(question, shown) {
  if (!runOf(question)) return [];
  const drawn = new Set(shown ?? []);
  return tabsFor(question).filter((t) => drawn.has(t.child));
}
