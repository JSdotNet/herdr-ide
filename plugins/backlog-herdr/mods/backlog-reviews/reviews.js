// The Reviews mode's model: what the Menu draws from backlog.reviews (reviews.mjs's document). Pure,
// so the tests load it without herdr.
//
// One foldable group per project, named by its alias, with the number waiting on the person (places
// 1 and 2); inside it the rows in the document's order — by place, longest waiting first. Two
// filters, a project and a team member; a filter's pick that no longer exists falls back to all.
// A group whose repository has more than was read says so under its rows (CUT). Until a document
// is published, the list kept on disk is drawn in its place.

export const ALL_PROJECTS = "All projects";
export const EVERYONE = "Everyone";
export const READING = "Reading pull requests from GitHub…";
export const NO_REVIEWS = "No team member is waiting for your review.";
export const NO_MATCH = "Nothing matches these filters.";
export const FAILURE = "Pull requests could not be read from GitHub. Check your GitHub sign-in, then try again.";
export const PROJECT_FAILURE = "Could not be read from GitHub.";
export const CHECKS_FAILING = "checks failing";
export const CUT = "This list is not complete: the repository has more open pull requests than are read.";
// `kept` while the kept list has not been looked for yet.
export const UNREAD = "unread";

// What the mode says of a repository list that names nothing to read, or not all of it, with the way
// to the dialog's Repositories tab; null when the list is in order or not read yet. Until the person
// makes a list, the repositories last read are read again, so their rows stay.
export function listNote(list) {
  if (!list) return null;
  if (list.state === "missing") return "Choose the repositories whose pull requests are listed here. Until then the ones last read are.";
  if (list.problem !== null) return `The list of repositories cannot be read whole: ${list.problem}`;
  if (list.repositories.length === 0) return "No repositories yet: add the ones whose pull requests you want here.";
  return list.repositories.some((r) => r.shown) ? null : "Every repository is hidden, so no pull requests are listed.";
}

// The document without the repositories the list hides or no longer holds, so they leave the mode
// before the next read ends. A list that is missing or not whole leaves the document as it is.
export function listedIn(doc, list) {
  if (!doc || list?.state !== "ok" || list.problem !== null) return doc;
  return { ...doc, projects: (doc.projects ?? []).filter((p) => list.repositories.some((r) => r.shown && r.repository.toLowerCase() === String(p.repository).toLowerCase())) };
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// The Menu's stack of modes and this mode's child in it (layouts/backlog.json). backlog-area's
// menu-modes.js names the same stack: a mod imports only its own folder, so reviews.test.mjs holds
// the two equal.
export const MENU_STACK = "menu-modes";
export const MENU_CHILD = "backlog-reviews";

const findNode = (node, id) => {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const hit = findNode(child, id);
    if (hit) return hit;
  }
  return null;
};

// Whether the Menu shows this mode in the layout `tree`: the stack's active child, the Menu not
// collapsed.
export function shownIn(tree) {
  return findNode(tree, MENU_STACK)?.active === MENU_CHILD && findNode(tree, "sidebar")?.hidden !== true;
}

export const forYou = (row) => row?.place === 1 || row?.place === 2;

// How long since `since`: "5m", "3h", "2d".
export function ageOf(since, now) {
  const span = Math.max(0, now - (Number.isFinite(since) ? since : now));
  if (span >= DAY) return `${Math.floor(span / DAY)}d`;
  if (span >= HOUR) return `${Math.floor(span / HOUR)}h`;
  return `${Math.max(1, Math.floor(span / MINUTE))}m`;
}

// What a row says of its place, and whether it is said in the needs-you colour.
export function stateOf(row, now) {
  const age = ageOf(row.since, now);
  switch (row.place) {
    case 1: return { text: `asked ${age} ago`, forYou: true };
    case 2: return { text: `changed ${age} ago`, forYou: true };
    case 3: return { text: `open ${age}`, forYou: false };
    case 4: return { text: "waiting on author", forYou: false };
    case 5: return { text: "approved", forYou: false };
    default: return { text: "", forYou: false };
  }
}

// The document's projects. Two repositories may share a short name, a fork and its source say: each
// then goes by its owner/name, so a filter or a header never means both.
function projectsOf(doc) {
  const projects = Array.isArray(doc?.projects) ? doc.projects : [];
  return projects.map((p) => (projects.some((o) => o !== p && o.alias === p.alias) ? { ...p, alias: p.repository } : p));
}
const uniq = (list) => [...new Set(list)];

// The filters' choices and picks: { projects, people, project, person, shown }. Hidden while there
// is nothing to filter.
export function filtersOf(doc, picked = {}) {
  const projects = projectsOf(doc);
  const aliases = uniq(projects.map((p) => p.alias));
  const people = uniq(projects.flatMap((p) => p.rows ?? []).map((r) => r.author)).sort((a, b) => a.localeCompare(b));
  return {
    projects: [ALL_PROJECTS, ...aliases],
    people: [EVERYONE, ...people],
    project: aliases.includes(picked.project) ? picked.project : ALL_PROJECTS,
    person: people.includes(picked.person) ? picked.person : EVERYONE,
    shown: projects.some((p) => (p.rows ?? []).length > 0),
  };
}

// The rows, groups and states the mode draws. `picked`: { project, person } as chosen; `folded`:
// { <repository>: true } for a group folded shut; `failed`: a read ended with no document (no node,
// the script not installed or stopped), so with nothing kept the mode says GitHub was not read.
// `kept`: the document kept on disk (reviews-poll.js readKept), drawn while none is published —
// null when there is none, UNREAD while it has not been looked for, when nothing is said yet.
export function viewOf(published, picked = {}, folded = {}, now = Date.now(), failed = false, kept = null) {
  const doc = published ?? (kept && kept !== UNREAD ? kept : null);
  const filters = filtersOf(doc, picked);
  const projects = projectsOf(doc);
  const total = projects.reduce((n, p) => n + (p.rows ?? []).length, 0);
  const base = { filters, groups: [], count: 0, message: null, failure: null };
  if (!doc) return failed ? { ...base, failure: FAILURE } : { ...base, message: kept === UNREAD ? null : READING };
  if (total === 0 && (doc.error || (projects.length > 0 && projects.every((p) => p.error)))) return { ...base, failure: FAILURE };
  const groups = [];
  for (const p of projects) {
    if (filters.project !== ALL_PROJECTS && p.alias !== filters.project) continue;
    const rows = (p.rows ?? []).filter((r) => filters.person === EVERYONE || r.author === filters.person);
    if (rows.length === 0 && !p.error && !p.cut) continue;
    if (rows.length === 0 && filters.person !== EVERYONE) continue;
    const open = folded[p.repository] !== true;
    groups.push({
      repository: p.repository, alias: p.alias, open, error: p.error ? PROJECT_FAILURE : null, why: p.error ?? null, cut: p.cut ? CUT : null,
      count: rows.filter(forYou).length,
      rows: rows.map((r) => {
        const state = stateOf(r, now);
        return { number: r.number, title: r.title, url: r.url, author: r.author, state: state.text, forYou: state.forYou, warn: r.checksFailing ? CHECKS_FAILING : null };
      }),
    });
  }
  const count = projects.reduce((n, p) => n + (p.rows ?? []).filter(forYou).length, 0);
  const message = groups.length > 0 ? null : total === 0 ? NO_REVIEWS : NO_MATCH;
  return { ...base, groups, count, message };
}
