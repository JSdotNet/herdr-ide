// Notifications without herdr: the menu's bell mode lists the open questions, and the
// Notifications page (the Session area's view "question") shows the picked one. These are the
// sections and rows the mode draws, the pick a filter change leaves, whether the page shows, the
// order it pages in, the question it shows and the one Previous and Next move to, its answer field,
// the session a question is linked to, the question it moves to after an answer, and the tool tabs
// a question's own evidence supports. Opening the page is backlog-area's command (buttons.js
// NOTIFICATIONS_COMMAND); the pick is needs-you.js PICKED. main.js draws and runs these;
// notifications.test.mjs holds them.

import { ALL, KINDS, LABELS, ageOf, firstListed, kindOf, listOrder, passes, projectKey, projectOf } from "./needs-you.js";
import { findNode, runOf, tabsFor } from "./review.js";

// backlog.selectedSession's `from` for a pick made here (review.js selection()).
export const FROM = "notifications";

// The bell mode's node: a child of the Menu's menu-modes stack (layouts/backlog.json).
export const PART = "backlog-notifications";

// The page: a child of the Session area's views stack (layouts/backlog.json).
const PAGE = Object.freeze({ stack: "views", child: "question" });

export const EMPTY = "Nothing waiting on you.";
export const NOT_READ = "Backlog could not be read. The bell in the top bar says why.";
export const NOTHING_MATCHES = "Nothing matches these filters.";
const READING = "Reading Backlog…";
// The size, in px, the bell mode and the page draw their empty text at: the body's.
const EMPTY_SIZE = 13;
// The label above the page's answer field.
export const ANSWER_LABEL = "Or answer in your words";
// What the empty answer field reads.
export const ANSWER_PLACEHOLDER = "Type your answer";
export const NO_PROJECT = "No project";
export const ALL_PROJECTS = "All projects";
const UNTITLED = "Backlog needs you";
const PLURAL = Object.freeze({ all: "All", approval: "Approvals", question: "Questions" });

const grouped = listOrder;

// Which part a copy of the mod draws, "menu" or "page", from its props; null for nothing: any other
// props, and every copy while `questions` is off (`asks` false).
export function partOf(props, asks) {
  if (!asks) return null;
  return props?.role === "menu" ? "menu" : props?.view === "question" ? "page" : null;
}

// What the page holds before its first read, and while `questions` is off: every question
// list_needs_you answered, whether a read has answered, why the last one failed, and the times of
// the last read and of the next one allowed.
export const unread = () => ({ all: [], loaded: false, problem: null, readAt: 0, nextAt: 0 });

// The open questions for the page, or null while `questions` is off, also when it went off during
// the read. `client` is ./sources.js BacklogClient.
export async function readQuestions(client) {
  if (!(await client.follows("questions"))) return null;
  const listed = await client.read("list_needs_you");
  return listed && (listed.questions ?? []);
}

// The list the bell mode draws from backlog.needsYou and the filters (needs-you.js FILTER's):
// - `groups`: the questions the filters let through, grouped and ordered (grouped), each group
//   { key, name, count, rows }, a row { id, title, kind, source, age, selected };
// - `projects`: the project dropdown — "All projects", then every project with a question open, in
//   the list's order — each { key, label, on };
// - `kinds`: All, Approvals, Questions, each { id, label, count, on }, counted in the chosen project;
// - `filters`: whether they show, only while something waits;
// - `empty`: "Nothing waiting on you." with nothing open, NOT_READ when that is only because Backlog
//   cannot be read, "Nothing matches these filters." with
//   nothing let through, else null.
// An unreachable Backlog keeps what it last published.
export function listOf(published, filter, pick, now = Date.now()) {
  const f = filter ?? ALL;
  const all = (published?.questions ?? []).map((q) => ({ ...q, kind: q.kind ?? "question" }));
  const named = new Map(all.map((q) => [projectKey(q.repository), q.project ?? projectOf(q.repository)]));
  const nameOf = (key) => (key === "" ? NO_PROJECT : named.get(key) ?? key);
  const keys = grouped(all).map((g) => g.key);
  if (f.project != null && !keys.includes(f.project)) keys.push(f.project);
  const projects = [{ key: null, label: ALL_PROJECTS, on: f.project == null }]
    .concat(keys.map((key) => ({ key, label: nameOf(key), on: f.project === key })));
  const inProject = all.filter((q) => passes({ project: f.project, kind: "all" }, q));
  const kinds = ["all", ...KINDS].map((id) => ({
    id, label: PLURAL[id], count: id === "all" ? inProject.length : inProject.filter((q) => q.kind === id).length, on: (f.kind ?? "all") === id,
  }));
  const groups = grouped(all, (q) => passes(f, q)).map((g) => ({
    key: g.key,
    name: nameOf(g.key),
    count: g.items.length,
    rows: g.items.map((q) => ({
      id: q.id,
      title: q.title || UNTITLED,
      kind: LABELS[q.kind] ?? LABELS.question,
      source: q.source ?? null,
      age: ageOf(q.askedAt, now),
      selected: pick?.id != null && q.id === pick.id,
    })),
  }));
  const empty = all.length === 0 ? (published?.error ? NOT_READ : EMPTY) : groups.length === 0 ? NOTHING_MATCHES : null;
  return { count: all.length, groups, projects, kinds, filters: all.length > 0, empty };
}

// What the bell mode draws under the menu's mode switcher, top to bottom, from listOf's `list`:
// { part: "filters" } while something waits, then { part: "empty", text, size } or
// { part: "groups", groups }. The mode has no header row of its own: the switcher's bell names it.
export function sectionsOf(list) {
  const sections = list.filters ? [{ part: "filters" }] : [];
  if (list.empty) sections.push({ part: "empty", text: list.empty, size: EMPTY_SIZE });
  else sections.push({ part: "groups", groups: list.groups });
  return sections;
}

// The filters and the pick after `change` ({ project } or { kind }) to `filter` (FILTER's, or none
// yet): { filter, pick }. `pick` is the list's first row when the new filters hide the picked
// question and show another, so the highlighted row stays the question the page shows; else null,
// to leave the pick as it is. `published` is backlog.needsYou, `picked` PICKED's.
export function refiltered(filter, change, published, picked, now = Date.now()) {
  const next = { ...ALL, ...(filter ?? {}), ...change };
  const shown = (published?.questions ?? []).find((q) => q.id === picked?.id);
  if (!shown || passes(next, shown)) return { filter: next, pick: null };
  const first = firstListed(published, next);
  return { filter: next, pick: first && passes(next, first) ? { id: first.id, at: now } : null };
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

// list_needs_you's questions the filters let through, in the list's order (listOf), so Previous,
// Next and the move after an answer page as the list reads.
export function pageOrder(questions, filter = ALL) {
  const items = (questions ?? []).map((q) => ({ question: q, id: q.id, repository: q.repository, kind: kindOf(q), askedAt: q.createdAt }));
  return grouped(items, (item) => passes(filter, item)).flatMap((g) => g.items.map((item) => item.question));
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

// The pick Previous (`step` -1) and Next (1) write among `open` (pageOrder's), wrapping at either
// end; null with fewer than two questions open, where there is nowhere to move.
export function moved(open, pick, step, now = Date.now()) {
  const list = open ?? [];
  const { index } = currentOf(list, pick);
  if (list.length < 2 || index < 0) return null;
  return { id: list[(index + step + list.length) % list.length].id, at: now };
}

// What the page says in place of a question: that it is reading until its first read answers, then
// that the filters hide every one of the `total` open, else the list's own empty text.
export function pageEmpty({ loaded, total }) {
  return { text: !loaded ? READING : total ? NOTHING_MATCHES : EMPTY, size: EMPTY_SIZE };
}

// The page's free-text field for `question`: { label } where words can be sent — its spec takes
// text, or one of its choices does; null for any other question, one that offers only choices
// included, whose words answer_question refuses (needs-you.js answerArgs).
export function answerField(question) {
  const spec = question?.answer;
  const worded = Boolean(spec?.takesText) || (spec?.choices ?? []).some((c) => c.takesText);
  return worded ? { label: ANSWER_LABEL } : null;
}

// The choices picked after a press on choice `id`, and whether that press answers the question: a
// single pick with no words to add does. `picked` is the choices before it, `typed` the free text.
export function picking(spec, picked, id, typed) {
  const had = picked.includes(id);
  if (spec?.allowMultiple) return { picked: had ? picked.filter((c) => c !== id) : [...picked, id], answers: false };
  const takesText = Boolean(spec?.choices.find((c) => c.id === id)?.takesText);
  return { picked: had ? [] : [id], answers: !had && !takesText && !typed.trim() };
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
// - a run question (sessions/run/<runId>): { run }, for the run files and terminalOf to find its terminal;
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
