// What scout.mjs concludes from what it read, free of files and processes so tests/scout.test.mjs can
// hold it: what a transcript holds, which issues, folders, workflows, tool calls and recorded errors are
// candidates for a suggestion, and which of those wait on a question it cannot answer. A candidate is { key, kind, subject, occurrences, latest,
// evidence }: its key stays the same from round to round, and `latest` is when its newest occurrence was.
import { createHash } from "node:crypto";
import { programOf } from "./shell-program.mjs";

// An open issue is a candidate by itself; everything else needs this many separate occurrences.
export const ENOUGH = 3;
// How much higher than the repository's own a folder's share of fixes must be.
export const RATE = 1.5;
// How many failed runs or sessions a candidate names, the newest; `occurrences` counts them all.
export const NAMED = 5;
export const PROMPTS_MAX = 200;
export const PROMPT_LENGTH = 300;

const TITLE_LENGTH = 200;
const FAILED_RUN = new Set(["failure", "timed_out", "startup_failure"]);

const cut = (text, length) => (text.length > length ? `${text.slice(0, length - 1)}…` : text);
// One line, cut at 200 characters.
export const short = (text) => cut(String(text ?? "").replace(/\s+/g, " ").trim(), TITLE_LENGTH);
const newest = (times) => times.filter(Boolean).sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? "";
const newestFirst = (a, b) => Date.parse(b.at) - Date.parse(a.at);
const byCount = (a, b) => b.occurrences - a.occurrences || (a.key < b.key ? -1 : 1);

// --- issues, pull requests and workflow runs -----------------------------------------------------

const labelsOf = (item) => (item.labels ?? []).map((l) => l.name);

export const issueRow = (issue) => ({ number: issue.number, title: short(issue.title), labels: labelsOf(issue), url: issue.url ?? null });

export const issueCandidates = (open) => open.map((issue) => ({
  key: `issue:${issue.number}`, kind: "issue", subject: short(issue.title), occurrences: 1, latest: issue.updatedAt, evidence: issueRow(issue),
}));

export const isFix = (pr) => /^\s*fix(e[sd])?\b/i.test(pr.title ?? "") || labelsOf(pr).some((l) => l.toLowerCase() === "bug");

// Every folder a file is in, the repository's root left out.
function foldersOf(file) {
  const parts = file.split("/").slice(0, -1);
  return parts.map((_, i) => parts.slice(0, i + 1).join("/"));
}

// The folders that needed more repairs than the rest. `pullRequests`: [{ number, title, labels, files }].
export function folderCandidates(pullRequests) {
  const fixes = new Set(pullRequests.filter(isFix));
  const touching = new Map();
  for (const pr of pullRequests) {
    for (const folder of new Set(pr.files.flatMap(foldersOf))) touching.set(folder, [...(touching.get(folder) ?? []), pr]);
  }
  const found = [...touching].map(([folder, touched]) => ({ folder, touched, fixes: touched.filter((pr) => fixes.has(pr)) }))
    .filter((f) => f.fixes.length >= ENOUGH && f.fixes.length * pullRequests.length >= RATE * fixes.size * f.touched.length);
  // A folder that holds every fix of its parent has at least the parent's share, so it is here too.
  const same = (a, b) => a.fixes.length === b.fixes.length && a.fixes.every((pr) => b.fixes.includes(pr));
  const deepest = found.filter((f) => !found.some((d) => d.folder.startsWith(`${f.folder}/`) && same(d, f)));
  return deepest.map((f) => ({
    key: `folder:${f.folder}`, kind: "folder", subject: f.folder, occurrences: f.fixes.length, latest: newest(f.fixes.map((pr) => pr.mergedAt)),
    evidence: {
      fixes: f.fixes.map((pr) => ({ number: pr.number, title: short(pr.title), url: pr.url })), pullRequests: f.touched.length,
      repository: { fixes: fixes.size, pullRequests: pullRequests.length },
    },
  })).sort(byCount);
}

export const hasFailed = (run) => FAILED_RUN.has(run.conclusion);

export function workflowCandidates(runs) {
  const names = [...new Set(runs.map((r) => r.workflowName))];
  return names.map((name) => ({ name, all: runs.filter((r) => r.workflowName === name) }))
    .map(({ name, all }) => ({ name, all, failed: all.filter(hasFailed) }))
    .filter(({ failed }) => failed.length >= ENOUGH)
    .map(({ name, all, failed }) => ({
      key: `workflow:${name}`, kind: "workflow", subject: name, occurrences: failed.length, latest: newest(failed.map((r) => r.updatedAt)),
      evidence: { runs: all.length, failed: failed.map((r) => ({ url: r.url, branch: r.headBranch, at: r.updatedAt })).sort(newestFirst).slice(0, NAMED) },
    })).sort(byCount);
}

// --- transcripts ---------------------------------------------------------------------------------

// An answer that says the call was refused or skipped: the call itself did not fail.
const NOT_RUN = /^\s*(<tool_use_error>)?\s*(The user doesn't want to|\[Tool call skipped|\[Request interrupted|Cancelled: parallel tool call)/;

const textOf = (content) => (typeof content === "string" ? content : (Array.isArray(content) ? content : [])
  .filter((b) => b?.type === "text").map((b) => b.text).join("\n"));

// Whether Claude Code says the person sent this. A line without any of its marks is from a version
// that had none yet.
function sentByPerson(line) {
  if (line.isMeta || line.isSidechain || line.isCompactSummary || line.nestedSession) return false;
  if (line.hostSaysNotTyped || line.textNotTyped || line.mayNotBeTyped) return false;
  if (line.origin) return line.origin.kind === "human";
  return !line.turnOrigin && !line.rowSource && !line.promptSource;
}

// What the person typed of a line's text: without what Claude Code or herdr put around it, and with a
// command as they typed it. Empty for a command's output, a message another session sent with
// `hc send`, and a line herdr itself typed.
export function typedText(text) {
  const own = String(text ?? "")
    .replace(/<(system-reminder|artifact-view-context|hc|local-command-[a-z]+|bash-std(?:out|err)|task-notification|agent-message)(\s[^>]*)?>[\s\S]*?<\/\1>/g, "")
    .replace(/<command-message>[\s\S]*?<\/command-message>/g, "")
    .replace(/<command-name>([\s\S]*?)<\/command-name>/g, "$1 ")
    .replace(/<(command-args|bash-input)>([\s\S]*?)<\/\1>/g, "$2")
    .replace(/\s+/g, " ").trim();
  return /^(\[Request interrupted|Caveat: The messages below|A review note waits on|<[a-z][\w-]*[\s>])/.test(own) ? "" : cut(own, PROMPT_LENGTH);
}

export const newTranscript = (session) => ({ session, calls: [], failed: new Set(), prompts: [] });

// Adds one parsed line to what a transcript holds. `prompts`: whether to take what the person typed.
export function addLine(into, line, { prompts = false } = {}) {
  const content = line?.message?.content;
  const blocks = Array.isArray(content) ? content : [];
  if (line?.type === "assistant") {
    for (const b of blocks) {
      if (b?.type === "tool_use") into.calls.push({ id: b.id, tool: b.name, program: programOf(b.name, b.input), at: line.timestamp });
    }
    return;
  }
  if (line?.type === "user" && blocks.some((b) => b?.type === "tool_result")) {
    for (const b of blocks) if (b?.type === "tool_result" && b.is_error && !NOT_RUN.test(textOf(b.content))) into.failed.add(b.tool_use_id);
    return;
  }
  if (!prompts) return;
  // A message sent while Claude was working is an attachment line.
  const queued = line?.type === "attachment" && line.attachment?.type === "queued_command" ? line.attachment : null;
  if (queued ? queued.origin?.kind !== "human" || !sentByPerson({ ...line, ...queued }) : line?.type !== "user" || !sentByPerson(line)) return;
  const text = typedText(textOf(queued ? queued.prompt : content));
  if (text) into.prompts.push({ session: into.session, at: line.timestamp, text });
}

// The calls of all transcripts since `since`, each once: a session made from another one carries that
// one's lines.
function callsIn(transcripts, since) {
  const calls = new Map();
  for (const t of transcripts) {
    for (const call of t.calls) {
      if (Date.parse(call.at) < since) continue;
      const held = calls.get(call.id) ?? { ...call, session: t.session, failed: false };
      held.failed ||= t.failed.has(call.id);
      calls.set(call.id, held);
    }
  }
  return [...calls.values()];
}

const grouped = (items, keyOf) => {
  const groups = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups];
};

// Calls and failed calls per tool, and the kinds of call that failed in enough sessions. A kind is
// the tool, and for a shell also the program that decided how the command ended; a shell call whose
// program cannot be told counts for the tool alone. No text of a call is kept, since a transcript may
// be another Claude account's.
export function toolsFrom(transcripts, { since = 0 } = {}) {
  const calls = callsIn(transcripts, since);
  const tools = grouped(calls, (c) => c.tool)
    .map(([tool, of]) => ({ tool, calls: of.length, failed: of.filter((c) => c.failed).length }))
    .sort((a, b) => b.failed - a.failed || b.calls - a.calls || (a.tool < b.tool ? -1 : 1));
  const known = calls.filter((c) => c.program !== null);
  const candidates = grouped(known, (c) => (c.program ? `${c.tool}: ${c.program}` : c.tool)).flatMap(([subject, of]) => {
    const failed = of.filter((c) => c.failed);
    const sessions = [...new Set(failed.sort(newestFirst).map((c) => c.session))];
    if (sessions.length < ENOUGH) return [];
    // An occurrence is a session, so one that goes on failing is nothing new: its first failure counts.
    const latest = newest(sessions.map((session) => failed.findLast((c) => c.session === session).at));
    return [{ key: `tool:${subject}`, kind: "tool", subject, occurrences: sessions.length, latest, evidence: { calls: of.length, failed: failed.length, sessions: sessions.slice(0, NAMED) } }];
  }).sort(byCount);
  return { tools, candidates, lastFailure: newest(calls.filter((c) => c.failed).map((c) => c.at)) };
}

// The newest prompts of all transcripts, newest first, each once.
export function promptsFrom(transcripts, { since = 0 } = {}) {
  const all = new Map();
  for (const p of transcripts.flatMap((t) => t.prompts)) {
    const key = `${p.at} ${p.text}`;
    if (Date.parse(p.at) >= since && !all.has(key)) all.set(key, p);
  }
  return [...all.values()].sort(newestFirst).slice(0, PROMPTS_MAX);
}

// --- token use and recorded errors ---------------------------------------------------------------

// Token use per model from the rows of Agent Usage's history, from day `from` (YYYY-MM-DD) on.
export function tokensFrom(rows, from) {
  const sum = (of, field) => of.reduce((n, r) => n + (Number(r[field]) || 0), 0);
  return grouped(rows.filter((r) => r.d >= from), (r) => String(r.model)).map(([model, of]) => ({
    model, replies: sum(of, "n"), input: sum(of, "in"), output: sum(of, "out"), cacheRead: sum(of, "cr"), cacheWrite: sum(of, "cw"),
  })).sort((a, b) => b.output - a.output);
}

// `errors`: the `errors` of the error reporter's index, by fingerprint.
export const errorCandidates = (errors) => Object.entries(errors).filter(([, e]) => e.count >= ENOUGH).map(([fingerprint, e]) => ({
  key: `error:${fingerprint}`, kind: "error", subject: short(`${e.component}: ${e.message}`), occurrences: e.count, latest: e.lastSeen,
  evidence: { component: e.component, operation: e.operation, firstSeen: e.firstSeen, lastSeen: e.lastSeen },
})).sort(byCount);

// --- questions it may not be able to answer --------------------------------------------------------

// How many days must hold counts before they answer a question.
export const ANSWER_DAYS = 7;
// How long data may support no suggestion before the scout suggests to stop collecting it.
export const QUIET_DAYS = 30;
const DAY_MS = 24 * 60 * 60_000;

// The mods that fill the tool panes, each with its tabs' ids in layouts/ (tests/scout-insight.test.mjs
// holds the two equal).
export const TOOL_PANES = {
  "backlog-changes": ["changes"],
  "backlog-devbook": ["devbook"],
  "backlog-artifacts": ["artifacts"],
  "backlog-delivery": ["plan", "delivery"],
  "backlog-evidence": ["evidence"],
  "backlog-factory": ["factory"],
};
const paneTabs = (folder) => TOOL_PANES[/^plugins\/herdr-ide\/mods\/([^/]+)/.exec(folder)?.[1]] ?? null;

// The questions the scout asks of a repository's use, in the order it may ask for their data. A
// candidate of kind `decides` for which `tabsOf` answers waits until the source has data. A source that
// is already built names its `switch`; one that is not has `feature`, the smallest that would supply it.
export const QUESTIONS = [{
  id: "tool-panes",
  repository: "jsdotnet/herdr-ide",
  question: "Which tool panes does the person open?",
  decides: "folder",
  tabsOf: paneTabs,
  decision: "Whether to improve a tool pane, or to simplify or remove it",
  source: {
    name: "the usage counts of the IDE",
    leastData: `How often each tool pane is opened per day, for ${ANSWER_DAYS} days, on this machine only`,
    neverRecorded: "Session names, repositories, text and times of day",
    switch: "Count opened tool panes, in the Sources tab of the Backlog settings",
  },
}];

export const insightKey = (question) => `insight:${question.id}`;
export const stopKey = (question) => `data:${question.id}`;
export const questionOf = (key, questions = QUESTIONS) => questions.find((q) => key === insightKey(q) || key === stopKey(q)) ?? null;
export const questionsFor = (repository, questions = QUESTIONS) => questions.filter((q) => q.repository === repository.toLowerCase());

const isDecidedBy = (question, key) => key.startsWith(`${question.decides}:`) && question.tabsOf(key.slice(question.decides.length + 1)) !== null;

// What the IDE counted since day `from` (yyyy-mm-dd): the days that hold a count, the first and last of
// them, and the openings per tab. `files`: [{ day, text }], the day files of mods/backlog-area/usage-counting.js.
export function countedFrom(files, { from, on }) {
  const opened = Object.fromEntries(Object.values(TOOL_PANES).flat().map((tab) => [tab, 0]));
  const days = [];
  for (const { day, text } of files) {
    let held = null;
    try {
      held = JSON.parse(text);
    } catch {
      continue;
    }
    const counts = held?.version === 1 && day >= from ? Object.entries(held.toolTabs ?? {}).filter(([, n]) => Number.isSafeInteger(n) && n > 0) : [];
    if (counts.length) days.push(day);
    for (const [tab, n] of counts) opened[tab] = (opened[tab] ?? 0) + n;
  }
  days.sort();
  return { on, days: days.length, first: days[0] ?? null, last: days.at(-1) ?? null, opened };
}

export const isAnswered = (counted) => counted !== null && counted.days >= ANSWER_DAYS;

const isOpen = (stored) => stored.status === "open" || stored.status === "shaping";
export const isInsightRequest = (stored) => stored.key.startsWith("insight:");
export const openInsightRequest = (suggestions) => suggestions.find((s) => isInsightRequest(s) && isOpen(s)) ?? null;

function requestFor(question, waiting, counted) {
  const { leastData, neverRecorded, switch: named } = question.source;
  return {
    key: insightKey(question), kind: "insight", subject: question.question, occurrences: waiting.length, latest: newest(waiting.map((c) => c.latest)),
    evidence: {
      question: question.question, decision: question.decision, leastData, neverRecorded, waiting: waiting.map((c) => c.key),
      ...(named ? { switch: { name: named, on: counted?.on ?? false }, days: counted?.days ?? 0, needed: ANSWER_DAYS } : { feature: question.feature }),
    },
  };
}

// Whether data that answers the question was there for QUIET_DAYS without a suggestion that it decided.
function isQuiet(question, counted, suggestions, now) {
  if (!counted?.on || !isAnswered(counted)) return false;
  const made = suggestions.filter((s) => isDecidedBy(question, s.key)).map((s) => Date.parse(s.made ?? s.at));
  return now - Math.max(Date.parse(counted.first), ...made) >= QUIET_DAYS * DAY_MS;
}

const stopFor = (question, counted) => ({
  key: stopKey(question), kind: "data", subject: `Stop collecting ${question.source.name}`, occurrences: QUIET_DAYS, latest: `${counted.last}T00:00:00.000Z`,
  evidence: { question: question.question, switch: question.source.switch, days: counted.days, since: counted.first },
});

// Splits a round's `candidates`, those that may be suggested now, by the questions that decide them.
// `counted`: what each question's source holds, by its id, null when nothing collects it. Answers
//   candidates  the ones to judge, with at most one request for insight and any suggestion to stop
//               collecting; one that a source decides carries `use`, what it says of its tabs
//   waiting     the keys that wait on a question
//   answered    the numbers of the stored requests whose data is there now
export function withInsight(candidates, { questions, counted, suggestions, now }) {
  const answered = (q) => isAnswered(counted[q.id] ?? null);
  const questionFor = (key) => questions.find((q) => isDecidedBy(q, key)) ?? null;
  const judged = candidates.flatMap((candidate) => {
    const q = questionFor(candidate.key);
    if (!q) return [candidate];
    if (!answered(q)) return [];
    const { opened, days } = counted[q.id];
    return [{ ...candidate, use: { days, opened: Object.fromEntries(q.tabsOf(candidate.subject).map((tab) => [tab, opened[tab] ?? 0])) } }];
  });
  const waitingOn = (q) => (answered(q) ? [] : candidates.filter((c) => questionFor(c.key) === q));
  const held = suggestions.filter((s) => isInsightRequest(s) && s.status !== "answered" && s.status !== "dropped" && questions.some((q) => insightKey(q) === s.key && answered(q)));
  const stillOpen = openInsightRequest(suggestions.filter((s) => !held.includes(s)));
  return {
    candidates: judged,
    waiting: questions.flatMap((q) => waitingOn(q).map((c) => c.key)),
    requests: stillOpen ? [] : questions.filter((q) => waitingOn(q).length > 0).map((q) => requestFor(q, waitingOn(q), counted[q.id] ?? null)),
    stops: questions.filter((q) => {
      const kept = suggestions.find((s) => s.key === stopKey(q));
      const again = !kept || now - Date.parse(kept.at) >= QUIET_DAYS * DAY_MS;
      return again && isQuiet(q, counted[q.id] ?? null, suggestions, now) && !candidates.some((c) => questionFor(c.key) === q);
    }).map((q) => stopFor(q, counted[q.id])),
    answered: held.map((s) => s.n),
  };
}

// What a question adds to the state: whether it can be answered, whether its switch is on, and whether
// its data has been quiet too long, and again since the person put off to stop collecting it. Never the
// counts, which grow all day.
export const insightState = ({ questions, counted, suggestions, now }) => questions.map((q) => {
  const has = counted[q.id] ?? null;
  const put = suggestions.find((s) => s.key === stopKey(q) && s.status === "later");
  return [q.id, isAnswered(has), has?.on ?? null, isQuiet(q, has, suggestions, now), put ? Math.floor((now - Date.parse(put.at)) / (QUIET_DAYS * DAY_MS)) : 0];
});

// --- the state -----------------------------------------------------------------------------------

// A short text that differs when a source has something new. It holds each source's newest moment and
// not its rows, so nothing changes when the oldest ones drop out. A successful tool call is not new:
// a project manager in the same repository makes some every round. Token use is left out, because it
// only supports what the others show. A source that could not be read (null) differs too, once, and so does
// the scout's own memory: `remembers` is whether it could be read. `insight` is insightState's, and
// `repositoryData` what ./repository-data.mjs read, of which a file counts as new once a day; `refused`
// is what it named as a problem.
export function stateKey({ issues, pullRequests, runs, lastFailure, prompts, errors, remembers = true, insight = [], repositoryData = [], refused = [] }) {
  const held = [
    issues && newest(issues.map((i) => i.updatedAt)),
    pullRequests && newest(pullRequests.map((p) => p.mergedAt)),
    runs && newest(runs.filter((r) => r.status === "completed").map((r) => r.updatedAt)),
    lastFailure,
    newest(prompts.map((p) => p.at)),
    errors && newest(Object.values(errors).map((e) => e.lastSeen)),
    remembers,
    insight,
    repositoryData && repositoryData.map((s) => [s.id, s.question, s.changed]),
    refused,
  ];
  return createHash("sha256").update(JSON.stringify(held)).digest("hex").slice(0, 12);
}
