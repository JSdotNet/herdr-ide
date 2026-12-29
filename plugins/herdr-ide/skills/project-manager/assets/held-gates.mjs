// The rules for a gate a delivery run stands at: who answers it, and which answer counts. See ADR 0008.
// Free of Node and herdr. sequencer.mjs reads and writes the files named here.
//
// Under <herdr app home>/backlog/project-manager/:
//   runs/<runId>.json                       a run, written by sequencer.mjs alone. `gate` is the gate it
//                                           stands at: delivery's own fields, `at` the time it got there,
//                                           `visit` this visit's number; null between gates
//   decisions/<runId>.<visit>.manager.json  the project manager's decision, which only it writes:
//                                           { gate, decision, note, provider, model, at }, and in an
//                                           approval `head`, the commit it approves
//   decisions/<runId>.<visit>.answer.json   the answer that stands, written once by sequencer.mjs
//   ticks/<owner>__<name>.json              { repository, at, paceMinutes }, the project manager's last round

import { isTime } from "./manager-settings.mjs";

const FOLDER = "backlog/project-manager";
const RUN_ID = /^[A-Za-z0-9][\w-]{0,99}$/;

export const isRunId = (value) => typeof value === "string" && RUN_ID.test(value);
export const runPath = (appHome, runId) => `${appHome}/${FOLDER}/runs/${runId}.json`;
export const managerDecisionPath = (appHome, run) => `${appHome}/${FOLDER}/decisions/${run.runId}.${run.gate.visit}.manager.json`;
export const answerPath = (appHome, run) => `${appHome}/${FOLDER}/decisions/${run.runId}.${run.gate.visit}.answer.json`;
export const ticksFolder = (appHome) => `${appHome}/${FOLDER}/ticks`;
export const tickName = (repository) => `${repository.replace("/", "__")}.json`;

export const DECISIONS = Object.freeze(["approve", "revise", "decline"]);
// What the project manager writes for a gate it leaves to the person, with its reasons in `note`.
export const LEFT_TO_PERSON = "person";
const FACTS = Object.freeze(["dependencies", "no-impediment", "pr-checks", "in-iteration"]);
const GRACE_MINUTES = 10;
const MINUTE = 60_000;

export const isFactGate = (gate) => FACTS.includes(gate.kind);
export const isInform = (gate) => gate.kind === "notification" && gate.mode === "inform";
export const isDecisionGate = (gate) => !isFactGate(gate) && !isInform(gate);

// Why the project manager cannot be waited on, or null while its last round is recent enough.
export function tickProblem(tick, repository, now) {
  const start = `Start /loop /herdr-ide:project-manager ${repository} in herdr.`;
  if (!tick) return `No project manager looks after ${repository}. ${start}`;
  const { at, paceMinutes } = tick;
  if (!isTime(at) || !Number.isInteger(paceMinutes) || paceMinutes < 1 || paceMinutes > 1440) return `The project manager's last round for ${repository} cannot be read. ${start}`;
  const age = now - Date.parse(at);
  const limit = (paceMinutes + GRACE_MINUTES) * MINUTE;
  // A time ahead of this clock would never grow old.
  if (age <= limit && age >= -GRACE_MINUTES * MINUTE) return null;
  return `The project manager of ${repository} last looked at ${at}, and it looks every ${paceMinutes} minutes. ${start}`;
}

// The time a gate's ISO 8601 `timeout` runs out, in ms; null for a gate without one that can be read.
export function timeoutAt(gate) {
  const m = /^P(?!$)(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?(?:T(?=\d)(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(gate.timeout ?? "");
  if (!m) return null;
  const [years, months, weeks, days, hours, minutes, seconds] = m.slice(1).map((n) => Number(n ?? 0));
  const end = new Date(gate.at);
  end.setUTCFullYear(end.getUTCFullYear() + years, end.getUTCMonth() + months, end.getUTCDate() + weeks * 7 + days);
  return end.getTime() + ((hours * 60 + minutes) * 60 + seconds) * 1000;
}
export const isTimedOut = (gate, now) => {
  const end = timeoutAt(gate);
  return end !== null && now >= end;
};

const CRITERIA = String.raw`(?:\s+(?:acceptance\s+)?criteri(?:on|a))?`;
const SAYS_NONE = [
  new RegExp(String.raw`\b(?:no|zero|0|without)\s+un-?chaptered${CRITERIA}(?=\s*(?:[.;)\n]|$))`, "gi"),
  new RegExp(String.raw`(?:un-?chaptered${CRITERIA}|carried for a person)[\s*]*[:=]?[\s*]*(?:none|zero|0)(?=[\s*]*(?:[.;)\n]|$))`, "gi"),
];
const NAMED = /un-?chaptered|carried for a person/i;
const isNothing = (value) => value === null || value === undefined || value === false || value === 0
  || (typeof value === "string" && /^\s*(?:none|no|0)?\s*\.?\s*$/i.test(value))
  || (typeof value === "object" && Object.keys(value).length === 0);

// A label with a criterion behind it, as in "Unchaptered: it sorts".
const LABELLED = new RegExp(String.raw`(?:un-?chaptered${CRITERIA}|carried for a person)[\s*_]*:(?![-\s*_]*(?:(?:none|nothing|zero|0|n/a)\b|\[\]|${"`"}|$))`, "i");

const wordsMayName = (text) => NAMED.test(SAYS_NONE.reduce((rest, none) => rest.replace(none, ""), text));
const wordsPlainlyName = (text) => LABELLED.test(text);

// Whether a step's output names an unchaptered criterion. `words` reads its prose: unless told otherwise,
// words that do not plainly say there is none count as naming one.
export function namesUnchaptered(output, words = wordsMayName) {
  if (typeof output === "string") {
    if (/^\s*[[{]/.test(output)) {
      try {
        return namesUnchaptered(JSON.parse(output), words);
      } catch {
        // Not JSON: read as words below.
      }
    }
    return words(output);
  }
  if (Array.isArray(output)) return output.some((item) => namesUnchaptered(item, words));
  if (!output || typeof output !== "object") return false;
  return Object.entries(output).some(([key, value]) => {
    if (NAMED.test(key)) return !isNothing(value);
    if (key === "chapter" && isNothing(value)) return true;
    return namesUnchaptered(value, words);
  });
}

// Whether a step recorded an unchaptered criterion. The runner's empty list settles prose that is hard to
// read, but not an output that plainly names one.
const recordsUnchaptered = ({ output, unchaptered }) => (unchaptered ? unchaptered.length > 0 || namesUnchaptered(output, wordsPlainlyName) : namesUnchaptered(output));

// Why no project manager may answer this run's Personal Validation, or null. The ready check may add a
// criterion to what Scope recorded.
export function heldForPerson(run) {
  if (run.level === "manual") return "This run is at autonomy level manual.";
  const scoped = run.outcomes.findLastIndex((o) => o.phase === "phase-scope");
  const scope = run.outcomes[scoped];
  if (isNothing(scope?.output)) return "Scope's output was not recorded, so an unchaptered criterion cannot be ruled out.";
  const later = run.outcomes.slice(scoped + 1).filter((o) => o.phase === "phase-ready");
  if (later.some((o) => isNothing(o.output))) return "The ready check's output was not recorded, so an unchaptered criterion cannot be ruled out.";
  const counting = [scope, ...later];
  if (run.outcomes.some((o) => o.unchaptered) && !counting.every((o) => o.unchaptered)) return "Scope or the ready check came without the list of unchaptered criteria that the run gave before, so one cannot be ruled out.";
  return counting.some(recordsUnchaptered) ? "Scope or the ready check recorded an unchaptered criterion, which only a person accepts." : null;
}

// Who answers the gate the run stands at: { to: "nobody" | "manager" | "person", why }. `settings` is
// settingsOf for the run's repository.
export function routeOf(run, settings) {
  const { gate } = run;
  if (isInform(gate)) return { to: "nobody", why: null };
  if (isFactGate(gate)) return { to: "manager", why: null };
  if (gate.kind !== "personal-validation") return { to: "person", why: "Only the person answers this gate." };
  const held = heldForPerson(run);
  if (held) return { to: "person", why: held };
  if (settings.validation === "manager") return { to: "manager", why: null };
  return { to: "person", why: ["Personal Validation is the person's.", ...settings.problems].join(" ") };
}

const isNamed = (value) => typeof value === "string" && value.trim() !== "";

// What the project manager's decision comes to while the gate is its to answer: { answer } in the shape
// wait_gate answers, { left: why } for a gate it left to the person, or null for one that does not count.
export function managerAnswer(run, settings, given) {
  const { gate } = run;
  if (!given || typeof given !== "object" || given.gate !== gate.id || !isTime(given.at) || Date.parse(given.at) < Date.parse(gate.at)) return null;
  const note = isNamed(given.note) ? given.note : null;
  if (isFactGate(gate)) return given.decision === "cleared" ? { answer: { cleared: true, note } } : null;
  // Decided before the person last handed the gate over.
  if (Date.parse(given.at) < Date.parse(settings.validationSince)) return null;
  if (given.decision === LEFT_TO_PERSON) return { left: `The project manager left this gate to the person${note ? `: ${note}` : "."}` };
  if (!DECISIONS.includes(given.decision) || !isNamed(given.provider) || !isNamed(given.model)) return null;
  return {
    answer: {
      decision: given.decision, note, choice: null, followUpEntryId: null, by: "stand-in", provider: given.provider, model: given.model,
      delegated: { to: "project-manager", queued: `every session of ${run.repository}`, at: settings.validationSince },
    },
  };
}

export const sessionAnswer = (decision, note) => ({ decision, note: isNamed(note) ? note : null, choice: null, followUpEntryId: null, by: "session" });

// The outcome complete_step takes for an answer.
export const outcomeOf = (answer) => answer.decision ?? ["cleared", "parked", "sent"].find((key) => answer[key] === true);
