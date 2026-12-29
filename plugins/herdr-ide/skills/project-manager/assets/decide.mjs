// What look.mjs and steer.mjs conclude from what they read, free of files and processes so the tests
// can hold it: which terminals are a repository's sessions, which of them wait on the person or may be
// stuck, how a pull request stands, a merge order, and which question may be answered and with what
// words a session may be nudged.
import { createHash } from "node:crypto";
import { tickName, ticksFolder } from "./held-gates.mjs";
import { argvWords, loopsOneOf } from "./loop-skill.mjs";
import { JOBS, OFF } from "./sources-settings.mjs";

// `gh pr view` names at most this many of a pull request's changed files.
export const FILES_MAX = 100;

const slashed = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
const lower = (v) => String(v ?? "").toLowerCase();
const labelsOf = (t) => (t && typeof t.labels === "object" && t.labels) || {};

// The repository name of a folder, by the rules of repositoryOf in mods/backlog-projects/projects.js;
// the tests hold the two equal. `common` is git's common dir, null when git did not answer.
export function repositoryNameOf(cwd, common = null) {
  const git = slashed(common).split("/").filter(Boolean);
  if (git.at(-1) === ".git" && git.length > 1) return git.at(-2);
  if (git.at(-1)?.endsWith(".git")) return git.at(-1).slice(0, -4) || null;
  const parts = slashed(cwd).split("/").filter(Boolean);
  const claude = parts.lastIndexOf(".claude");
  if (claude > 0 && parts[claude + 1] === "worktrees") return parts[claude - 1];
  const worktrees = parts.lastIndexOf("worktrees");
  if (worktrees >= 0 && parts.length >= worktrees + 4) return parts[worktrees + 2];
  return parts.at(-1) ?? null;
}

// Whether a folder belongs to `repository` (owner/name): by its origin on GitHub when it has one,
// else by its folder's name alone.
export function inRepository(repository, { cwd, common = null, origin = null }) {
  if (origin) return lower(origin) === lower(repository);
  return lower(repositoryNameOf(cwd, common)) === lower(String(repository).split("/").pop());
}

// The skills a long-running agent runs under /loop, for one whose label is missing: what each job
// starts as, and with agentSkillsOf also what the person set it to (`choices`, ./sources-settings.mjs
// skillChoicesFrom).
const commandsOf = (skills) => [...new Set(skills.filter((s) => s !== OFF).map((s) => `/${s}`))];
const STARTING = JOBS.flatMap((j) => [j.withBacklog, j.without]);
export const AGENT_SKILLS = Object.freeze(commandsOf(STARTING));
export const agentSkillsOf = (choices) => commandsOf([...STARTING, ...Object.values(choices)]);

// Whether a terminal ran or runs a session: an agent, and no long-running agent, no pull request's
// review session, and not `own`, the terminal this project manager runs in. `agentSkills`
// (agentSkillsOf) tells a long-running agent without its label.
export function heldSession(terminal, own = null, agentSkills = AGENT_SKILLS) {
  if (!terminal || (own && terminal.address === own)) return false;
  const labels = labelsOf(terminal);
  if (labels["backlog.agent"] || labels["backlog.review"]) return false;
  if (loopsOneOf(terminal, agentSkills)) return false;
  return Boolean(terminal.status?.state) || Boolean(labels["claude.session"]);
}

// Whether a terminal is a session to report: one that is live.
export const isSession = (terminal, own = null, agentSkills = AGENT_SKILLS) => terminal?.state === "live" && heldSession(terminal, own, agentSkills);

// The id of the session's transcript: its label, else what its command line names; null for none.
export function transcriptIdOf(terminal) {
  const label = labelsOf(terminal)["claude.session"];
  if (label) return label;
  for (const argv of [terminal?.argv, terminal?.foreground?.argv]) {
    const w = argvWords(argv);
    const at = w.findIndex((word) => word === "--session-id" || word === "--resume");
    if (at >= 0 && w[at + 1]) return w[at + 1];
    const joined = w.find((word) => word.startsWith("--session-id="));
    if (joined) return joined.slice("--session-id=".length);
  }
  return null;
}

// The tab's name: herdr's `where` label is "<space> / <tab>".
export const tabOf = (t) => {
  const where = String(labelsOf(t).where ?? "");
  const cut = where.indexOf(" / ");
  return (cut < 0 ? where : where.slice(cut + 3)).trim() || t.name || t.title || t.address;
};
const short = (text) => {
  const s = String(text ?? "").replace(/\s+/g, " ").trim();
  return s.length > 200 ? `${s.slice(0, 199)}…` : s;
};

// The conversations whose transcripts tell a terminal's activity. The label keeps the id the terminal
// started with, so after /clear it names a silent one: when the Claudes running in its folder
// (`running`, [{ sessionId, cwd }]) are all others, theirs are read instead.
export function conversationsOf(terminal, running) {
  const id = transcriptIdOf(terminal);
  const here = running.filter((r) => r.sessionId && slashed(r.cwd) && lower(slashed(r.cwd)) === lower(slashed(terminal.cwd))).map((r) => r.sessionId);
  return here.length === 0 || here.includes(id) ? [id].filter(Boolean) : here;
}

// When a session last did something, in ms, from its transcript's last write: a turn younger than the
// transcript's silence has not been quiet for that long. Null when no transcript was found.
export const lastActivity = (terminal, activity) => (activity === null ? null : Math.max(activity, Number(terminal.status_ms) || 0));

// One session's row. `activity` is its transcript's last write in ms, null when no transcript was
// found, and `stuckMs` how long a turn may be quiet. state: waiting (blocked, or stopped on an error), stuck, working, unknown (working, but its activity cannot be read), idle, or
// starting (its agent has not reported).
export function sessionRow(terminal, activity, now, stuckMs) {
  const status = terminal.status ?? {};
  const row = { address: terminal.address, tab: tabOf(terminal), state: "idle", waitsOn: null, quietMinutes: null };
  if (status.state === "blocked" || status.state === "error") {
    row.state = "waiting";
    row.waitsOn = [status.state === "error" ? "error" : status.kind, short(status.msg)].filter(Boolean).join(": ") || null;
  } else if (status.state === "working") {
    if (activity === null) row.state = "unknown";
    else {
      const quiet = now - lastActivity(terminal, activity);
      row.quietMinutes = Math.max(0, Math.floor(quiet / 60_000));
      row.state = quiet >= stuckMs ? "stuck" : "working";
    }
  } else if (!status.state) row.state = "starting";
  return row;
}

const PASSED = new Set(["SUCCESS", "NEUTRAL", "SKIPPED"]);

// Whether a check has not ended; a commit status has no `status`, only a `state`.
const waits = (check) => (check.status ? check.status !== "COMPLETED" : ["PENDING", "EXPECTED"].includes(check.state));

// A pull request's checks from gh's statusCheckRollup:
// { state: "failing" | "pending" | "green" | "none", failing, pending }, the last two by name.
// A job rerun inside one workflow run counts by its latest try. Two runs of a workflow both count,
// since a push and a pull request each start their own, but not one cancelled beside another.
export function checksOf(rollup) {
  const latest = new Map();
  for (const check of Array.isArray(rollup) ? rollup : []) {
    const name = [check.workflowName, check.name ?? check.context].filter(Boolean).join(" / ");
    const run = /\/runs\/(\d+)/.exec(check.detailsUrl ?? "")?.[1] ?? "";
    const held = latest.get(`${run} ${name}`);
    const later = !held || waits(check) || (!waits(held.check) && String(check.startedAt ?? "") >= String(held.check.startedAt ?? ""));
    if (later) latest.set(`${run} ${name}`, { name, check });
  }
  const all = [...latest.values()];
  const counted = all.filter(({ name, check }) => check.conclusion !== "CANCELLED" || !all.some((o) => o.name === name && o.check.conclusion !== "CANCELLED"));
  const names = (some) => [...new Set(some.map(({ name }) => name))];
  const pending = names(counted.filter(({ check }) => waits(check)));
  const failing = names(counted.filter(({ check }) => !waits(check) && !PASSED.has(check.conclusion || check.state)));
  return { state: failing.length ? "failing" : pending.length ? "pending" : counted.length ? "green" : "none", failing, pending };
}

// One pull request's row from its `gh pr list` row and its `gh pr view` answer (null when that
// failed: then nothing but its number, title and draft state is known). conflict: true, false, or null
// while GitHub has not worked it out. Ready: no draft, no conflict, no check failing or pending.
export function pullRequestRow(listed, view) {
  const pr = { ...listed, ...view };
  const checks = view ? checksOf(view.statusCheckRollup) : { state: "unknown", failing: [], pending: [] };
  const conflict = { CONFLICTING: true, MERGEABLE: false }[pr.mergeable] ?? null;
  const draft = pr.isDraft === true;
  const files = view ? (view.files ?? []).map((f) => f.path) : [];
  return {
    number: pr.number, title: short(pr.title), url: pr.url ?? null, base: pr.baseRefName ?? null,
    draft, conflict, checks: checks.state, failing: checks.failing, pending: checks.pending,
    ready: Boolean(view) && !draft && conflict === false && ["green", "none"].includes(checks.state),
    files, filesComplete: Boolean(view) && !(files.length >= FILES_MAX && (pr.changedFiles ?? FILES_MAX + 1) > files.length),
  };
}

// The ready pull requests in the order to merge them, as [{ number, sharesWith }]: those sharing no
// file with another ready one first, each part oldest first. One whose files were not all read counts
// as sharing, with null for what it shares with.
export function mergeOrder(rows) {
  const ready = rows.filter((r) => r.ready).sort((a, b) => a.number - b.number);
  const order = ready.map((r) => {
    const sharesWith = ready.filter((o) => o !== r && o.files.some((f) => r.files.includes(f))).map((o) => o.number);
    return { number: r.number, sharesWith: sharesWith.length || r.filesComplete ? sharesWith : null };
  });
  const shares = (o) => o.sharesWith === null || o.sharesWith.length > 0;
  return [...order.filter((o) => !shares(o)), ...order.filter(shares)];
}

// A short text that differs when something worth reporting does, and not as minutes pass or one of
// several pending checks ends.
export function stateKey({ sessions, pullRequests, order, problems }) {
  const held = {
    sessions: sessions?.filter((s) => s.state !== "idle" && s.state !== "working" && s.state !== "starting")
      .map((s) => [s.address, s.tab, s.state, s.waitsOn]) ?? null,
    pullRequests: pullRequests?.map(({ number, draft, conflict, checks, failing }) => [number, draft, conflict, checks, failing]) ?? null,
    order: order.map((o) => [o.number, o.sharesWith]),
    problems,
  };
  return createHash("sha256").update(JSON.stringify(held)).digest("hex").slice(0, 12);
}

// --- A waiting session's question -----------------------------------------------------------------

const wordsOf = (content) => (typeof content === "string" ? content
  : (Array.isArray(content) ? content : []).filter((part) => part?.type === "text").map((part) => part.text).join("\n")).trim();
const mainThread = (entries) => entries.filter((e) => e && !e.isSidechain && Array.isArray(e.message?.content));

// The AskUserQuestion a transcript's entries leave open, as { id, questions }, or null.
export function openQuestion(entries) {
  let open = null;
  for (const { message } of mainThread(entries)) {
    for (const part of message.content) {
      if (part?.type === "tool_use" && part.name === "AskUserQuestion") open = { id: part.id, questions: part.input?.questions ?? [] };
      if (part?.type === "tool_result" && part.tool_use_id === open?.id) open = null;
    }
  }
  return open;
}

// The session's own task: the first message it was given, or null.
export function taskOf(entries) {
  const first = entries.find((e) => e?.type === "user" && !e.isSidechain && !e.isMeta && wordsOf(e.message?.content));
  return first ? wordsOf(first.message.content) : null;
}

// Text as the word rules read it: names in code become words, a dot inside a name ends no sentence,
// and nothing invisible hides a word.
const plain = (text) => String(text ?? "").normalize("NFKC").replace(/\p{Cf}/gu, "")
  .replace(/([a-z])([A-Z])/g, "$1 $2").replace(/(\w)\.(?=\w)/g, "$1 ").replace(/[_\s]+/g, " ").toLowerCase();
const oneLine = (text) => String(text ?? "").replace(/\s+/g, " ").trim();
const anyOf = (rules, words) => rules.some((rule) => rule.test(words));

// What only the person answers: a gate, an approval, a merge, a permission, a secret.
const PERSONS = [
  /\bgates?\b/, /\b(dis|un|pre)?-?approv/, /\blgtm\b/, /\bsign(ed|ing|s)?\b[^.?!]{0,20}\boffs?\b/, /\bsign-?offs?\b/, /\bpersonal validation\b/, /\b(auto|un)?-?merg(e|es|ed|er|ing|eable)\b/,
  /\baccept(s|ed|ing|able)?\b/, /\b(dis)?agree(d|s|ment)?\b/, /\bconfirm/, /\b(looks?|sounds?|seems?) (good|fine|ok|okay|right)\b/, /\b(happy|satisfied) with\b/, /\b(in|out of|from|to|as) draft\b/,
  /\bpermi(t|ts|tted|tting|ssion|ssions)\b/, /\b(dis)?allow(s|ed|ing)?\b/, /\bauthori[sz]/, /\bconsent/, /\bgo[ -]?ahead\b/, /\bready[ -](for|to)\b/, /\bmark\b[^.?!]*\bready\b/,
  /\b(password|passphrase|credential|secret|token|api[ -]?key)s?\b/,
];
// What cannot be taken back, or reaches others: asked in any form, it asks for leave.
const RISKY = [
  /\b(push|publish|ship|land)(es|s|ed|ing)?\b/, /\b(deploy|discard|revert|bypass|force|disable)(s|es|d|ed|ing|ment)?\b/, /\b(releas|delet|remov|overwrit|disabl|forc|rebas|purg|eras|wip)(e|es|ed|ing|al)\b/, /\boverwrote|overwritten\b/, /\bforce-/,
];
const ACTS = "continue|go on|carry on|proceed|start|run|execute|update|install|commit|open|close|reset|drop|skip|turn off|rewrite|migrate|send|post|stop|kill|cancel|finish";
// Leave to do something, which is a permission by another name.
const ASKS_LEAVE = [
  /\bmay (i|we)\b/, /\b(ok|okay|fine|safe|happy|free) (to|if (i|we)|for me)\b/, /\b(proceed|carry on)\b/,
  new RegExp(String.raw`\b(shall|should|can|could|must|do|would)\b[^.?!]*\b(i|we|me|us)\b[^.?!]*\b(${ACTS})\b`),
  new RegExp(String.raw`\bdo you want (to|me|us)\b[^.?!]*\b(${ACTS})\b`), new RegExp(String.raw`^\W*(${ACTS})\b`),
];
const TAG = /<\/?\s*[a-z][\w-]*/i;

// Why a question goes to the person, or null when a line of the repository or the task may settle it.
export function questionRefusal({ questions }) {
  if (questions.length !== 1) return `It asks ${questions.length} questions at once.`;
  const [q] = questions;
  if (q.multiSelect) return "It asks for more than one choice.";
  if (!Array.isArray(q.options) || q.options.length === 0 || !String(q.question ?? "").trim()) return "Its question could not be read.";
  const parts = [q.header, q.question, ...q.options.flatMap((o) => [o.label, o.description])].map(plain);
  if (parts.some((part) => anyOf(PERSONS, part))) return "It is about a gate, an approval, a merge, a permission or a secret.";
  if (parts.some((part) => anyOf(RISKY, part)) || [q.question, ...q.options.map((o) => o.label)].some((part) => anyOf(ASKS_LEAVE, plain(part)))) return "It asks for leave to do something.";
  if (TAG.test(q.question)) return "Its question holds a tag, which is not typed back.";
  return null;
}

// As the box shows it: its width breaks lines anywhere, and markdown is drawn, not printed.
const drawn = (text) => String(text ?? "").replace(/[\s*_`]+/g, "");

// Why Claude's question box cannot be answered reliably, or null: the screen must show this question
// and its options, all of them, with nothing chosen or typed in it yet.
export function boxRefusal(screen, { questions: [q] }) {
  const lines = String(screen ?? "").trimEnd().split(/\r?\n/);
  const box = lines.slice(lines.findLastIndex((l) => /^\s*─{20,}\s*$/.test(l)) + 1);
  const unread = "Its box could not be read on the screen.";
  if (box.length === lines.length || !/\besc to cancel\s*$/.test(box.at(-1) ?? "")) return unread;
  const rows = box.map((l) => /^\s*(❯)?\s*(\d+)\.\s+(.*)$/.exec(l)).filter(Boolean).map(([, cursor, at, text]) => ({ cursor: Boolean(cursor), at: Number(at), text }));
  const first = box.findIndex((l) => /^\s*(❯\s*)?1\./.test(l));
  if (!drawn(box.slice(0, first).join("")).endsWith(drawn(q.question))) return unread;
  const own = rows.at(-1);
  if (rows.length !== q.options.length + 1 || rows.some((r, i) => r.at !== i + 1)) return unread;
  if (!q.options.every((o, i) => rows[i].text.trim() && drawn(o.label).startsWith(drawn(rows[i].text)))) return unread;
  if (!/^Type something( else)?\.?\s*$/.test(own.text) || !rows[0].cursor || rows.slice(1).some((r) => r.cursor)) return "Someone is already answering it.";
  return null;
}

const STOPS = [
  /\b(stop|abort|cancel|quit|exit|halt)[.!?]*$/, /^(please )?(stop|abort|cancel|quit|exit|halt|pause)\b/, /\b(end|close|finish)\b[^.?!]{0,20}\b(sessions?|runs?|work|flow|turn)\b/,
  /\b(hold off|give up|wrap (it )?up|stand down|do not (continue|go on)|don't (continue|go on))\b/,
  /\b(stop|abort|cancel|quit|exit|halt|kill|terminate|interrupt|pause)\b[^.?!]{0,30}\b(sessions?|runs?|work|working|flow|turn|task|here|now|it|this|that|what|everything)\b/,
];
const REBRIEFS = [
  /\b(ignore|disregard|replace|drop|forget|change|rewrite|override|skip|leave out|no need|instead of|rather than)\b[^.?!]{0,30}\b(briefs?|instructions?|prompt|tasks?|plan|scope|steps?|rules?|criteri(a|on)|tests?|checks?|review)\b/,
  /\b(new|different|another)\b[^.?!]{0,15}\b(briefs?|instructions?|prompt|tasks?)\b/, /\b(focus|work) (only )?on\b/,
];
// "run" as an order, not as in "your test run".
const RUNS = /(?<!\b(your|the|this|that|a|test|delivery) )\b(run|execute|start)\b/;

// Why words may not be typed into a session, or null: they never answer a gate, stop the session,
// change its brief, run a command or pass for another session's message.
export function wordsRefusal(given) {
  const text = String(given ?? "").trim();
  if (!text) return "There are no words to send.";
  if (/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(text)) return "It is not one plain line.";
  if (/^[/!#@-]/.test(text)) return "It would run a command or an option.";
  if (TAG.test(text)) return "It holds a tag.";
  const words = plain(text);
  if (anyOf(PERSONS, words) || /\b(proceed|carry on|declined?|reject(ed)?|revis(e|ed|ion)|is fine)\b/.test(words)) return "It could answer a gate, an approval, a merge or a permission.";
  if (anyOf(RISKY, words)) return "It could order what only the person decides.";
  if (anyOf(STOPS, words)) return "It could stop the session.";
  if (anyOf(REBRIEFS, words)) return "It could change the session's brief.";
  return null;
}

export const ANSWER_MAX = 500;
export const NUDGE_MAX = 300;
// Fewer characters are found in any file.
const LINE_MIN = 8;

// Whether `line` stands in one line of `text`, whatever its spacing.
export function holdsLine(text, line) {
  const wanted = oneLine(line);
  return wanted.length >= LINE_MIN && String(text ?? "").split(/\r?\n/).some((l) => oneLine(l).includes(wanted));
}

// What is typed for an answer: { text } or { why } it goes to the person. `settled` is { from, line }:
// the file's path or "the task", and the line of it that settled the question.
export function answerText({ questions: [q] }, answer, settled) {
  const own = wordsRefusal(answer);
  if (own) return { why: own };
  if (oneLine(answer).length > ANSWER_MAX) return { why: `The answer is longer than ${ANSWER_MAX} characters.` };
  // A line of the repository orders nothing by being quoted, but it may still read as an approval.
  const line = oneLine(settled.line);
  if (anyOf(PERSONS, plain(`${settled.from} ${line}`)) || TAG.test(line) || /[\p{Cc}\p{Cf}]/u.test(line)) return { why: "The line that settles it could answer more than the question." };
  return { text: `You asked: "${oneLine(q.question)}" The answer: ${oneLine(answer)} (settled by ${settled.from}: "${line}")` };
}

// What the transcript says of a question once its box is closed: "declined" when Esc closed it,
// "answered" when someone's answer came first, or null while neither is written yet.
export function outcomeOf(entries, id) {
  const result = mainThread(entries).flatMap((e) => e.message.content).find((part) => part?.type === "tool_result" && part.tool_use_id === id);
  return result ? (result.is_error === true ? "declined" : "answered") : null;
}

// --- A stuck session's nudge ----------------------------------------------------------------------

// What was sent to a repository's sessions, in a folder beside the ticks: { nudges, answers }, by
// nudgeKey and by the question's id.
export const sentPath = (appHome, repository) => `${ticksFolder(appHome).replace(/ticks$/, "sent")}/${tickName(repository).toLowerCase()}`;

// A nudge that reaches a busy session is written to its transcript, which is no work of its own.
const NUDGE_ECHO_MS = 2 * 60_000;

// What a session's nudge is kept under: its conversation, else its terminal's one life.
export const nudgeKey = (terminal) => transcriptIdOf(terminal) ?? `${terminal.address}@${terminal.created_ms ?? ""}`;

// When a transcript last held words or a call of the session itself, in ms, or null.
export function lastReply(entries) {
  const times = entries.filter((e) => e?.type === "assistant" && !e.isSidechain).map((e) => Date.parse(e.timestamp)).filter(Number.isFinite);
  return times.length ? Math.max(...times) : null;
}

// When a stuck session was nudged in this spell, or null. `sent` is the file of what was sent, `since`
// when the session last did something and `replied` its lastReply: a spell ends once it works again.
export function nudgedAt(sent, { terminal, since, replied = null }) {
  const at = sent?.nudges?.[nudgeKey(terminal)]?.at ?? null;
  if (at === null || (replied !== null && replied > Date.parse(at))) return null;
  return Date.parse(at) + NUDGE_ECHO_MS >= since ? at : null;
}

// Whether the settings let it nudge, or clean up. Settings that cannot be read (settingsOf then leaves
// every question to the person) may hold a choice to switch either off.
const wereRead = (settings) => !(settings.problems.length > 0 && settings.questions === "off");
export const mayNudge = (settings) => settings.nudge === "on" && wereRead(settings);
export const mayCleanUp = (settings) => settings.cleanup === "on" && wereRead(settings);

// Whether a session's turn is a run waiting at a gate, and so silent on purpose: the call it leaves
// open is delivery's wait_gate, or the script that answers it here.
export function waitsAtGate(entries) {
  const open = new Map();
  for (const { message } of mainThread(entries)) {
    for (const part of message.content) {
      if (part?.type === "tool_use") open.set(part.id, part);
      if (part?.type === "tool_result") open.delete(part.tool_use_id);
    }
  }
  return [...open.values()].some((call) => /(^|_)wait_gate$/.test(call.name) || /\bwait_gate\b/.test(String(call.input?.command ?? "")));
}

// Why a nudge may not be sent, or null. It asks, and orders nothing: at most what was seen, in
// sentences about the session ("You …", "Your …"), and then a question.
export function nudgeRefusal(text) {
  const refused = wordsRefusal(text);
  if (refused) return refused;
  if (oneLine(text).length > NUDGE_MAX) return `The nudge is longer than ${NUDGE_MAX} characters.`;
  const sentences = plain(text).trim().split(/(?<=[.?!])\s+/);
  if (!sentences.at(-1).endsWith("?") || !sentences.every((s) => s.endsWith("?") || /^your?\b/.test(s))) return "A nudge says what you saw of the session and then asks a question.";
  if (/\b(please|should|must|may|can|could|would|need to|have to|let's)\b/.test(plain(text)) || RUNS.test(plain(text))) return "A nudge tells the session to do nothing.";
  return null;
}
