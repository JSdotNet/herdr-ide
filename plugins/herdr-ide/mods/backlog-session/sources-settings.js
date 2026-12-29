// Which kinds of data the mods read from Backlog: the four kinds, the kind of each Backlog tool, and
// the person's choice per kind. And the skill herdr starts for each of five jobs. Free of herdr and
// Node, so tests/sources.test.mjs and tests/skills-setting.test.mjs run it as it is.
//
// Stored in <herdr app home>/backlog/sources.json:
//   { "sources": { "<kind>": "backlog" | "off" }, "skills": { "<job>": "<skill>" | "off" } }
// It holds only what the person chose; every other kind takes startingValue, every other job its
// starting skill (JOBS).

export const KINDS = Object.freeze([
  { id: "questions", label: "Questions", note: "The bell and its notifications, the Notifications page and the question card in the chat." },
  { id: "entries", label: "Entries", note: "The titles of entries and the progress of plans in the Queue." },
  { id: "queue", label: "Queue", note: "The Queue: session requests, answers to deliver and the Dispatch switch." },
  { id: "sessions", label: "Sessions", note: "Backlog's session titles in the chat header and the Queue." },
].map((k) => Object.freeze(k)));

// The kind of each Backlog tool a mod calls. A tool missing here cannot be called.
export const KIND_OF = Object.freeze({
  list_needs_you: "questions",
  answer_question: "questions",
  read_item: "entries",
  get_plan_items: "entries",
  list_session_requests: "queue",
  list_deliveries: "queue",
  set_dispatch_paused: "queue",
  resume_repository: "queue",
  list_sessions: "sessions",
});

const CHOICES = ["backlog", "off"];

export const OFF = "off";

// The jobs herdr starts a skill for, each with the skill it starts as where Backlog is set up and
// where it is not.
export const JOBS = Object.freeze([
  { id: "manager", label: "Project manager", withBacklog: "backlog-herdr:project-manager", without: "herdr-ide:project-manager" },
  { id: "orchestrator", label: "Orchestrator", withBacklog: "backlog-herdr:orchestrator", without: OFF },
  { id: "inbox", label: "Tidy the inbox", withBacklog: "backlog-tools:tend-brain", without: OFF },
  { id: "goals", label: "Track goals", withBacklog: "backlog-tools:track-goals", without: OFF },
  { id: "scout", label: "Scout", withBacklog: "herdr-ide:scout", without: "herdr-ide:scout" },
].map((j) => Object.freeze(j)));

// A skill's name: <plugin>:<skill>, or a personal skill's bare name. It ends up on a command line and
// in a path, so nothing else passes, a part of dots alone included.
const PART = "(?!\\.+(?::|$))[A-Za-z0-9._-]+";
const SKILL = new RegExp(`^${PART}(?::${PART})?$`);
export const isSkill = (name) => typeof name === "string" && name !== OFF && SKILL.test(name);

// The shared value that says the file changed or Backlog was found: { at }, never the settings.
export const SOURCES_CHANGED = "backlog.sources";

// How soon the file is read again after a read of it failed. A file that is not there reads as null,
// which is no failure: nothing is chosen.
export const RETRY_MS = 2_000;

// Under herdr's app home (`appHome()` in a mod).
export const SOURCES_FILE = "backlog/sources.json";

const slashed = (folder) => String(folder ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
export const sourcesPath = (appHome) => `${slashed(appHome)}/${SOURCES_FILE}`;

// What a kind is while the person has not chosen.
export const startingValue = (setUp) => (setUp ? "backlog" : "off");

const onlyChoices = (given) => Object.fromEntries(KINDS
  .filter(({ id }) => CHOICES.includes(given?.[id]))
  .map(({ id }) => [id, given[id]]));

// The kinds the person chose, { <kind>: "backlog" | "off" }, from the file's text; null is no file.
export function choicesFrom(text) {
  try {
    return onlyChoices(JSON.parse(text ?? "null")?.sources);
  } catch {
    // A file that does not parse chooses nothing.
    return {};
  }
}

// The jobs the person chose, { <job>: "<skill>" | "off" }; a value of another shape is no choice.
const onlySkills = (given) => Object.fromEntries(JOBS
  .filter(({ id }) => given?.[id] === OFF || isSkill(given?.[id]))
  .map(({ id }) => [id, given[id]]));

// onlySkills from the file's text, as choicesFrom reads the kinds.
export function skillChoicesFrom(text) {
  try {
    return onlySkills(JSON.parse(text ?? "null")?.skills);
  } catch {
    return {};
  }
}

// Every job as { value: "<skill>" | "off", chosen }; `chosen` false is a starting value.
export const skillsFrom = (choices, setUp) => Object.fromEntries(JOBS.map(({ id, withBacklog, without }) => {
  const chosen = Object.hasOwn(choices, id);
  return [id, { value: chosen ? choices[id] : setUp ? withBacklog : without, chosen }];
}));

export const choosesAll = (choices) => KINDS.every(({ id }) => id in choices);

// Every kind as { value: "backlog" | "off", chosen }; `chosen` false is a starting value.
export const sourcesFrom = (choices, setUp) => Object.fromEntries(KINDS.map(({ id }) => {
  const chosen = id in choices;
  return [id, { value: chosen ? choices[id] : startingValue(setUp), chosen }];
}));

// The file's text for what the person chose, in KINDS and JOBS order, so the text is stable.
export function sourcesText(choices, skills = {}) {
  const jobs = onlySkills(skills);
  return `${JSON.stringify({ sources: onlyChoices(choices), ...(Object.keys(jobs).length > 0 ? { skills: jobs } : {}) }, null, 2)}\n`;
}
