// What the person lets a repository's project manager do. See ADR 0008, Consequences.
// Free of herdr and Node, so tests/manager-settings.test.mjs runs it.
//
// Stored in <herdr app home>/backlog/project-managers.json, which no project manager writes:
//   { version: 1, repositories: { "<owner/name>": { validation, validationSince, questions, nudge,
//     cleanup, paceMinutes, stuckMinutes, protectedPaths, judgeModel } } }
// Only what the person chose is there. What cannot be read never widens what a project manager may do:
// Personal Validation and every question then go to the person.
//
// The canonical copy lives in backlog-factory; the project manager's skill holds a byte for byte copy,
// held by tests/shared-copies.test.mjs.

export const VERSION = 1;

// Under herdr's app home (`appHome()` in a mod).
export const MANAGERS_FILE = "backlog/project-managers.json";
const NAME = "project-managers.json";

const slashed = (folder) => String(folder ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
export const managersPath = (appHome) => `${slashed(appHome)}/${MANAGERS_FILE}`;

// What each setting is while the person chose nothing. `judgeModel` null is the project manager's own
// model. The Personal Validation gate of factory.json is the person's by default.
export const DEFAULTS = Object.freeze({
  validation: "person",
  questions: "on",
  nudge: "on",
  cleanup: "on",
  paceMinutes: 30,
  stuckMinutes: 30,
  protectedPaths: Object.freeze([]),
  judgeModel: null,
});

// The settings the person chooses, in the file's order. `validationSince` follows `validation`.
export const FIELDS = Object.freeze(Object.keys(DEFAULTS));
const SINCE = "validationSince";

export const LABELS = Object.freeze({
  validation: "Personal Validation",
  questions: "Answer questions",
  nudge: "Nudge",
  cleanup: "Clean up",
  paceMinutes: "Pace",
  stuckMinutes: "Stuck after",
  protectedPaths: "Protected paths",
  judgeModel: "Judge model",
});

const isObject = (x) => Boolean(x) && typeof x === "object" && !Array.isArray(x);
const isOneOf = (...values) => ({ holds: (v) => values.includes(v), is: values.join(" or ") });
const SWITCH = isOneOf("on", "off");
const RULES = Object.freeze({
  validation: isOneOf("person", "manager"),
  questions: SWITCH,
  nudge: SWITCH,
  cleanup: SWITCH,
  paceMinutes: { holds: (v) => Number.isInteger(v) && v >= 1 && v <= 1440, is: "a whole number from 1 to 1440" },
  stuckMinutes: { holds: (v) => Number.isSafeInteger(v) && v >= 1, is: "a whole number of at least 1" },
  protectedPaths: { holds: (v) => Array.isArray(v) && v.every((glob) => typeof glob === "string" && glob.trim() !== ""), is: "a list of globs" },
  // Starts with a letter or digit, so a model name can never be read as a command line option.
  judgeModel: { holds: (v) => typeof v === "string" && /^[A-Za-z0-9][A-Za-z0-9._:/@[\]-]*$/.test(v), is: "a model name" },
});

const REPOSITORY = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const keyOf = (repository) => String(repository ?? "").trim().toLowerCase();
const keysOf = (repositories, repository) => Object.keys(repositories).filter((key) => keyOf(key) === keyOf(repository));
const isChosen = (value) => value !== undefined && value !== null;

// Whether a value is an ISO 8601 time with its offset (Z or ±hh:mm) that exists on the calendar.
export function isTime(value) {
  const m = typeof value === "string" && /^(\d{4})-(\d\d)-(\d\d)T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.exec(value);
  if (!m || Number.isNaN(Date.parse(value))) return false;
  // Date.parse may roll 30 February over into March.
  const day = new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00Z`);
  return day.getUTCMonth() + 1 === Number(m[2]) && day.getUTCDate() === Number(m[3]);
}

// What is wrong with one repository's entry. `unsafe`: a value could not be read, so what the person
// meant by it is unknown.
function faultsOf(repository, entry) {
  if (!isObject(entry)) return { problems: [`${repository} is not an object`], unsafe: true };
  const problems = [];
  for (const [field, value] of Object.entries(entry)) {
    if (field === SINCE || !isChosen(value)) continue;
    if (!FIELDS.includes(field)) problems.push(`${repository}: ${field} is not a setting`);
    else if (!RULES[field].holds(value)) problems.push(`${repository}: ${field} is not ${RULES[field].is}`);
  }
  const unsafe = problems.length > 0;
  if (entry.validation === "manager" && !isTime(entry[SINCE])) problems.push(`${repository}: ${SINCE} is not a time with an offset, so Personal Validation stays with the person`);
  return { problems, unsafe };
}

const twice = (repository) => `${repository} is listed more than once`;

// The stored settings, read from their text: { state, repositories, problems, newer }.
// - state "missing": no file (text null); nothing is chosen.
// - state "unreadable": not JSON, no list of repositories, or a `version` other than 1. A higher
//   version is a newer IDE's file (`newer` true). withSetting and managersText refuse both.
// - state "ok": `repositories` is the file's own, faulty values included, so that a write keeps them;
//   `problems` names each. Read one repository with settingsOf.
export function managersFrom(text) {
  if (text === null || text === undefined) return { state: "missing", repositories: {}, problems: [], newer: false };
  const unreadable = (problem, newer = false) => ({ state: "unreadable", repositories: {}, problems: [problem], newer });
  let given;
  try {
    given = JSON.parse(String(text).replace(/^\uFEFF/, ""));
  } catch {
    return unreadable(`${NAME} is not JSON`);
  }
  if (!isObject(given)) return unreadable(`${NAME} is not an object`);
  if (given.version !== VERSION) {
    return unreadable(`${NAME} has version ${JSON.stringify(given.version ?? null)}, not ${VERSION}`, Number.isInteger(given.version) && given.version > VERSION);
  }
  if (!isObject(given.repositories)) return unreadable(`${NAME} holds no list of repositories`);
  const problems = [];
  for (const [repository, entry] of Object.entries(given.repositories)) {
    if (!REPOSITORY.test(repository.trim())) problems.push(`"${repository}" is no owner/name repository`);
    else if (keysOf(given.repositories, repository).length > 1) problems.push(twice(repository));
    problems.push(...faultsOf(repository, entry).problems);
  }
  return { state: "ok", repositories: given.repositories, problems, newer: false };
}

// The settings read through `read(path)` (text, or null when absent). A file that is there and cannot
// be read is unreadable, not missing.
export async function readManagers({ read, appHome }) {
  try {
    return managersFrom(await read(managersPath(appHome)));
  } catch (e) {
    return { state: "unreadable", repositories: {}, problems: [`${NAME} could not be read: ${String(e?.message ?? e)}`], newer: false };
  }
}

// What the person chose for a repository, valid values only: {} while nothing is chosen.
export function chosenOf(managers, repository) {
  const keys = keysOf(managers.repositories, repository);
  const entry = keys.length === 1 ? managers.repositories[keys[0]] : null;
  if (!isObject(entry)) return {};
  return Object.fromEntries(FIELDS.filter((f) => isChosen(entry[f]) && RULES[f].holds(entry[f])).map((f) => [f, entry[f]]));
}

// The settings that hold for a repository: every field, `validationSince` (null unless the project
// manager validates), and `problems`, what is wrong for this repository. An unreadable file, and an
// entry with a value that cannot be read, leave Personal Validation and every question to the person.
export function settingsOf(managers, repository) {
  const settings = { ...DEFAULTS, protectedPaths: [], [SINCE]: null, ...chosenOf(managers, repository) };
  const toPerson = (problems) => ({ ...settings, validation: "person", [SINCE]: null, questions: "off", problems });
  if (managers.state === "unreadable") return toPerson([...managers.problems]);
  const keys = keysOf(managers.repositories, repository);
  if (keys.length === 0) return { ...settings, problems: [] };
  if (keys.length > 1) return toPerson([twice(keys[0])]);
  const entry = managers.repositories[keys[0]];
  const { problems, unsafe } = faultsOf(keys[0], entry);
  if (unsafe) return toPerson(problems);
  if (settings.validation !== "manager") return { ...settings, problems };
  if (!isTime(entry[SINCE])) return { ...settings, validation: "person", problems };
  return { ...settings, [SINCE]: entry[SINCE], problems };
}

const refuseUnreadable = (managers) => {
  if (managers.state === "unreadable") throw new Error(`${managers.problems.join("; ")}. It is not written over.`);
};

// The file's text. Throws for an unreadable file, which is never written over.
export function managersText(managers) {
  refuseUnreadable(managers);
  return `${JSON.stringify({ version: VERSION, repositories: managers.repositories }, null, 2)}\n`;
}

// The settings with one field of one repository chosen; null, an empty list or an empty name clears
// it, and a repository with nothing left is removed. `now` becomes `validationSince` when the project
// manager starts to validate. Throws why a value is refused, and for an unreadable file.
export function withSetting(managers, repository, field, value, now = new Date()) {
  refuseUnreadable(managers);
  if (!REPOSITORY.test(String(repository ?? "").trim())) throw new Error(`"${repository ?? ""}" is no owner/name repository.`);
  if (!FIELDS.includes(field)) throw new Error(`${field} is not a project manager setting.`);
  const given = typeof value === "string" ? value.trim() : value;
  const cleared = !isChosen(given) || (field === "judgeModel" && given === "") || (field === "protectedPaths" && Array.isArray(given) && given.length === 0);
  if (!cleared && !RULES[field].holds(given)) throw new Error(`${LABELS[field]} is ${RULES[field].is}, or empty for the default.`);

  const keys = keysOf(managers.repositories, repository);
  if (keys.length > 1) throw new Error(`${twice(keys[0])} in ${NAME}. Remove one first.`);
  const key = keys[0] ?? repository.trim();
  const before = managers.repositories[key];
  if (before !== undefined && !isObject(before)) throw new Error(`${key} is not an object in ${NAME}. Fix it first.`);

  const entry = { ...before };
  if (cleared) delete entry[field];
  else entry[field] = field === "protectedPaths" ? given.map((glob) => glob.trim()) : given;
  if (entry.validation !== "manager") delete entry[SINCE];
  else if (field === "validation" && !(before?.validation === "manager" && isTime(before[SINCE]))) entry[SINCE] = new Date(now).toISOString();

  const repositories = { ...managers.repositories };
  if (Object.entries(entry).some(([, v]) => isChosen(v))) repositories[key] = entry;
  else delete repositories[key];
  return managersFrom(JSON.stringify({ version: VERSION, repositories }));
}
