// What the Scout tab draws, without herdr: which session it follows, whether that is a repository's scout,
// what the scout remembers there (./memory-file.js) as lists of rows, whether the scout can take an answer
// now, and the line an answer is. main.js draws it; scout.test.mjs holds it.

import { memoryName, suggestionsFrom } from "./memory-file.js";
import { isInsightRequest, questionOf } from "./scout-questions.js";

// The menu's selected session: { terminal, tab, from }.
export const SELECTED = "backlog.selectedSession";

const labelsOf = (t) => (t && typeof t.labels === "object" && t.labels) || {};

// Which terminal the tab follows. A copy of backlog-delivery's (delivery.js).
export function followedAddress(selected, focusedAgent, liveAddresses) {
  // A question or a pull request's page with no live terminal: nothing to follow, never the focused agent.
  if ((selected?.from === "notifications" || selected?.from === "review") && !selected.terminal) return null;
  const picked = selected?.terminal ?? null;
  if (picked && liveAddresses.has(picked)) return picked;
  return focusedAgent ?? null;
}

// Whether a terminal is a repository's scout. A copy of backlog-delivery's (gate.js).
export const isScout = (t) => labelsOf(t)["backlog.agent"] === "scout";

// The repository a scout's terminal is labelled with, owner/name, or null.
export const repositoryOf = (t) => labelsOf(t)["backlog.repository"] || null;

// --- reading what it remembers

// { suggestions, problem }: the repository's suggestions, null while the scout has no memory of it yet
// or, with `problem`, when its file cannot be understood. `reads` is { list(folder), read(file) }, read
// answering null for a file that is not there.
export async function readMemory(reads, appHome, repository) {
  const folder = `${appHome}/backlog/scout`;
  const file = `${folder}/${memoryName(repository, await reads.list(folder).catch(() => []))}`;
  try {
    const text = await reads.read(file);
    if (text === null) return { suggestions: null, problem: null };
    const { suggestions, problem } = suggestionsFrom(text);
    return { suggestions, problem: problem && `The scout's memory ${file} ${problem}` };
  } catch (e) {
    return { suggestions: null, problem: `The scout's memory ${file} could not be read: ${String(e?.message ?? e)}`, error: e };
  }
}

// What the tab says in place of open suggestions, or null when it has some.
export function emptyText({ suggestions }, repository) {
  if (!suggestions) return `The scout has no memory of ${repository} yet. It starts one with its first suggestion.`;
  if (suggestions.length === 0) return "The scout has nothing to suggest yet.";
  return suggestions.some((s) => s.status === "open") ? null : "Nothing waits on your answer.";
}

// --- the lists

// In the order drawn. `folded`: shown as its heading alone until the person opens it.
export const GROUPS = Object.freeze([
  { id: "open", title: "Open", folded: false },
  { id: "shaping", title: "Being shaped", folded: false },
  { id: "later", title: "Put off", folded: true },
  { id: "dropped", title: "Dropped", folded: true },
  { id: "answered", title: "Answered by data", folded: true },
]);

const CAME_BACK = { later: "Open again: put off before", dropped: "Open again: dropped before", answered: "Open again: its data is gone" };

// What a stored suggestion's state is, in words.
function stateOf({ status, returned, reason }) {
  const said = (text, why) => (typeof why === "string" && why ? `${text}, “${why}”` : text);
  if (status === "open") return returned ? said(CAME_BACK[returned.from] ?? "Open again", returned.reason) : "Open";
  if (status === "dropped") return said("Dropped", reason);
  return GROUPS.find((g) => g.id === status).title;
}

// A page on GitHub as a short name: #12, run 345, or the end of its address.
export function linkLabel(url) {
  const [, , kind, ...rest] = url.replace(/^https:\/\/github\.com\//, "").split(/[?#]/)[0].split("/").filter(Boolean);
  if (kind === "pull" || kind === "issues") return `#${rest[0]}`;
  if (kind === "actions" && rest[0] === "runs") return `run ${rest[1]}`;
  return rest.at(-1) ?? kind ?? url;
}

const linksOf = (links) => (Array.isArray(links) ? links : [])
  .filter((url) => typeof url === "string" && /^https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/\S+$/.test(url))
  .map((url) => ({ url, label: linkLabel(url) }));

// One suggestion as drawn. `insight` marks a request for data, `decision` what waits on it.
export function rowOf(s) {
  const insight = isInsightRequest(s);
  return {
    n: s.n, title: s.title, evidence: s.evidence, links: linksOf(s.links), status: s.status, state: stateOf(s),
    insight, decision: insight ? questionOf(s.key)?.decision ?? null : null, session: s.status === "shaping" ? s.session : null,
  };
}

// The lists that hold something, each with its rows: the open ones by when they were suggested, the
// others by when they changed, the newest first.
export function groupsOf(suggestions) {
  const when = (s) => Date.parse(s.status === "open" ? s.made ?? s.at : s.at) || 0;
  return GROUPS.map((group) => ({
    ...group, rows: (suggestions ?? []).filter((s) => s.status === group.id).sort((a, b) => when(b) - when(a) || b.n - a.n).map(rowOf),
  })).filter((group) => group.rows.length > 0);
}

// --- answering

// Why the scout can take no answer now, or null when it can. `status` is its agent's in herdr, undefined
// when none reports there.
export function notNow(status) {
  if (!status) return "The scout does not run. Start it in Projects to answer.";
  if (status === "working") return "The scout is at work. You can answer when its turn is over.";
  if (status === "blocked") return "The scout waits on you in its own session. Answer it there first.";
  return null;
}

// The line the person would type for an answer: `shape 4`, `later 4`, `drop 4 <reason>`.
export function answerLine(answer, n, reason = "") {
  const why = answer === "drop" ? String(reason).replace(/\s+/g, " ").trim() : "";
  return [answer, n, ...(why ? [why] : [])].join(" ");
}

// How long a scout that shows no turn may take to begin the one an answer starts.
export const BEGIN_MS = 15_000;

const heldOf = (suggestions, n) => JSON.stringify((suggestions ?? []).find((s) => s.n === n) ?? null);

// An answer on its way: { n, line, before, at }, `at` null until herdr typed it.
export const sentAnswer = (suggestions, n, line) => ({ n, line, before: heldOf(suggestions, n), at: null });

// What became of an answer: "waiting", "stored" once the scout's memory holds something new for it, or
// "ignored" when its turn ended without that. Typed but with no turn seen, BEGIN_MS decides.
export function outcomeOf(sent, suggestions, status, now) {
  if (suggestions && heldOf(suggestions, sent.n) !== sent.before) return "stored";
  if (sent.at === null || now - sent.at < BEGIN_MS || status === "working" || status === "blocked") return "waiting";
  return "ignored";
}

// The terminal whose Claude session shapes a suggestion, or null when no open tab carries it.
export const shapingTerminal = (terminals, session) => terminals.find((t) => t.state === "live" && labelsOf(t)["claude.session"] === session) ?? null;
