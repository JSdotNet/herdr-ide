// What the scout remembers about one repository: each suggestion it made, under a number that stays
// that suggestion's, and what the person answered. scout.mjs is the only one that calls this.
//
//   <herdr app home>/backlog/scout/<owner>__<name>.json
//   { version: 1, repository, suggestions: [{ n, key, title, evidence, occurrences, latest,
//       status: "open" | "later" | "dropped" | "shaping" | "answered", at, made, links?, reason?, session?,
//       returned?: { from, occurrences, reason? } }] }
//
// `occurrences` and `latest` are the evidence as it was last reported, which is what the person
// answered to. `links` are pages on GitHub that show it. `session` is the Claude session that shapes it
// (./shape.mjs), kept whatever becomes of the suggestion, so that no second one starts beside its tab.
// `returned` tells what a suggestion that came back had been, and on how much evidence. `made` is when it
// was last suggested, `at` when it last changed. `answered` is a request for insight whose data arrived.
// No suggestion is ever removed: that is what keeps its number and its key taken.
import fs from "node:fs";
import path from "node:path";
import { ENOUGH, NAMED, insightKey, isInsightRequest, openInsightRequest, questionOf, short } from "./decide.mjs";

export const VERSION = 1;
// The most suggestions one round may make.
export const SUGGESTIONS_MAX = 3;
const KEY = /^(issue|folder|workflow|tool|error|request|insight|data):\S/;
const REQUEST = /^request:[a-z0-9]+(-[a-z0-9]+)*$/;
const STATUSES = ["open", "later", "dropped", "shaping", "answered"];
const LINK = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/[\w./?=&%:#-]+$/;
const WAIT_MS = 10_000;
// A change takes milliseconds, so a lock this old was left by a run that was cut off.
const STALE_MS = 60_000;

// What the person can act on, told without a stack.
export class Refusal extends Error {}

// --- the rules, free of files --------------------------------------------------------------------

const isTime = (value) => typeof value === "string" && !Number.isNaN(Date.parse(value));
const isCount = (value) => Number.isInteger(value) && value > 0;

// Whether a stored suggestion comes back with a candidate's evidence. An open one and one being shaped
// never do: they wait on the person. A request that was answered does when the data is gone again.
export function returns(stored, { occurrences, latest }) {
  if (stored.status === "answered") return true;
  if (stored.status === "later") return Date.parse(latest) > Date.parse(stored.latest);
  return stored.status === "dropped" && occurrences >= 2 * stored.occurrences;
}

// The candidates that may become a suggestion now: the ones never stored, and those that return, with
// what they were as `remembered`.
export function unanswered(candidates, suggestions) {
  return candidates.flatMap((candidate) => {
    const stored = suggestions.find((s) => s.key === candidate.key);
    if (!stored) return [candidate];
    if (!returns(stored, candidate)) return [];
    const { n, title, status, occurrences, reason } = stored;
    return [{ ...candidate, remembered: { n, title, status, occurrences, ...(reason && { reason }) } }];
  });
}

// Of a round's requests for insight the one it may make: the first that the person did not put off or drop.
export const requestNow = (requests, suggestions) => unanswered(requests, suggestions).slice(0, 1);

function suggestionFrom(given) {
  const { key, occurrences, latest, links } = given ?? {};
  const title = short(given?.title);
  const evidence = short(given?.evidence);
  if (typeof key !== "string" || !KEY.test(key)) throw new Refusal(`"${key}" is no candidate's key.`);
  if (/^(insight|data):/.test(key) && !questionOf(key)) throw new Refusal(`"${key}" is no question of the scout's.`);
  if (key.startsWith("request:") && !REQUEST.test(key)) throw new Refusal(`"${key}": a repeated request's key is request:<a-few-words>, in lower case.`);
  if (!title || !evidence) throw new Refusal(`${key} needs a title and its evidence.`);
  if (!isCount(occurrences) || !isTime(latest)) throw new Refusal(`${key} needs the candidate's occurrences and latest.`);
  if (key.startsWith("request:") && occurrences < ENOUGH) throw new Refusal(`${key} was asked in ${occurrences} sessions: a repeated request needs ${ENOUGH}.`);
  const areLinks = links === undefined || (Array.isArray(links) && links.length <= NAMED && links.every((link) => LINK.test(link)));
  if (!areLinks) throw new Refusal(`${key}: links holds at most ${NAMED} addresses of pages on GitHub.`);
  return { key, title, evidence, occurrences, latest, ...(links?.length && { links }) };
}

// Stores what a round suggests. Answers the new list, and per suggestion its number and what became of
// it: `new`, `returned`, or `known` for one that is stored already and changes nothing.
export function save(suggestions, given, at) {
  if (!Array.isArray(given) || given.length === 0) throw new Refusal("The file holds no list of suggestions.");
  if (given.length > SUGGESTIONS_MAX) throw new Refusal(`A round makes at most ${SUGGESTIONS_MAX} suggestions, not ${given.length}.`);
  const next = [...suggestions];
  const saved = given.map(suggestionFrom).map((s) => {
    const index = next.findIndex((stored) => stored.key === s.key);
    const open = openInsightRequest(next);
    if (isInsightRequest(s) && open && open.key !== s.key) throw new Refusal(`Request ${open.n} for insight is still open, and a repository has one at a time.`);
    if (index < 0) {
      const n = 1 + Math.max(0, ...next.map((stored) => stored.n));
      next.push({ n, ...s, status: "open", at, made: at });
      return { n, key: s.key, result: "new" };
    }
    const { n, status, occurrences, reason, session } = next[index];
    if (!returns(next[index], s)) return { n, key: s.key, result: "known", status };
    const returned = { from: status, occurrences, ...(reason && { reason }) };
    next[index] = { n, ...s, status: "open", at, made: at, returned, ...(session && { session }) };
    return { n, key: s.key, result: "returned", returned };
  });
  return { suggestions: next, saved };
}

// Stores the person's answer to suggestion `n`. A later answer replaces an earlier one.
export function answer(suggestions, n, status, reason, at) {
  if (!suggestions.some((s) => s.n === n)) throw new Refusal(`There is no suggestion ${n}.`);
  return suggestions.map((s) => {
    if (s.n !== n) return s;
    const { reason: earlier, ...rest } = s;
    return { ...rest, status, at, ...(reason && { reason }) };
  });
}

// Closes the requests for insight whose question is one of `questions`, those that have their data. One
// that was dropped stays so.
export function close(suggestions, questions, at) {
  const keys = questions.map(insightKey);
  const closed = suggestions.filter((s) => keys.includes(s.key) && s.status !== "answered" && s.status !== "dropped");
  return { suggestions: suggestions.map((s) => (closed.includes(s) ? { ...s, status: "answered", at } : s)), closed: closed.map((s) => s.n) };
}

// --- the file ------------------------------------------------------------------------------------

const isSuggestion = (s) => isCount(s?.n) && typeof s.key === "string" && typeof s.title === "string" && typeof s.evidence === "string"
  && isCount(s.occurrences) && isTime(s.latest) && STATUSES.includes(s.status) && (s.status !== "shaping" || typeof s.session === "string");

// The repository's file. GitHub reads owner/name without regard to case, so one that is there under
// another spelling is the same.
export function memoryPath(appHome, repository) {
  const folder = path.join(appHome, "backlog", "scout");
  const name = `${repository.replace("/", "__")}.json`;
  const there = fs.existsSync(folder) ? fs.readdirSync(folder) : [];
  return path.join(folder, there.find((f) => f.toLowerCase() === name.toLowerCase()) ?? name);
}

// The stored suggestions; none while there is no file. A file that cannot be understood is refused, so
// nothing is ever written over it.
export function readMemory(file) {
  let text = null;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (e) {
    if (e.code === "ENOENT") return [];
    throw new Refusal(`The scout's memory ${file} cannot be read (${e.code}).`);
  }
  let held = null;
  try {
    held = JSON.parse(text);
  } catch {
    throw new Refusal(`The scout's memory ${file} is no JSON.`);
  }
  if (held?.version > VERSION) throw new Refusal(`The scout's memory ${file} is of version ${held.version}, newer than this plugin's ${VERSION}: update herdr-ide.`);
  const suggestions = held?.version === VERSION && Array.isArray(held.suggestions) ? held.suggestions : null;
  const distinct = (field) => new Set(suggestions.map((s) => s[field])).size === suggestions.length;
  if (!suggestions?.every(isSuggestion) || !distinct("n") || !distinct("key")) throw new Refusal(`The scout's memory ${file} does not hold what it should.`);
  return suggestions;
}

const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// Tries `work` until it succeeds or WAIT_MS passed: another run holds the lock, or Windows the file.
function retried(work, busy) {
  const until = Date.now() + WAIT_MS;
  for (;;) {
    try {
      return work();
    } catch (e) {
      if (!busy.includes(e.code)) throw e;
      if (Date.now() > until) throw new Refusal(`The scout's memory is in use (${e.code}): ${e.path}`);
      pause(20);
    }
  }
}

function takeLock(lock) {
  const age = Date.now() - (fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Infinity);
  if (age > STALE_MS) fs.rmSync(lock, { force: true });
  fs.writeFileSync(lock, "", { flag: "wx" });
}

// The one way the file changes: `change(suggestions)` answers { suggestions, … } from the file as it
// is now, under a lock, so that two runs never give one number twice.
export function updateMemory(file, repository, change) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const lock = `${file}.lock`;
  const temp = `${file}.${process.pid}.tmp`;
  retried(() => takeLock(lock), ["EEXIST", "EPERM", "EACCES", "EBUSY"]);
  try {
    const changed = change(readMemory(file));
    fs.writeFileSync(temp, `${JSON.stringify({ version: VERSION, repository, suggestions: changed.suggestions }, null, 2)}\n`);
    retried(() => fs.renameSync(temp, file), ["EPERM", "EACCES", "EBUSY"]);
    return changed;
  } finally {
    fs.rmSync(temp, { force: true });
    fs.rmSync(lock, { force: true });
  }
}
