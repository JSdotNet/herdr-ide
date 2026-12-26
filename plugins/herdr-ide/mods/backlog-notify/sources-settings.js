// Which kinds of data the mods read from Backlog: the four kinds, the kind of each Backlog tool, and
// the person's choice per kind. Free of herdr and Node, so tests/sources.test.mjs runs it as it is.
//
// Stored in <herdr app home>/backlog/sources.json: { "sources": { "<kind>": "backlog" | "off" } }. It
// holds only what the person chose; every other kind takes startingValue.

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

// The shared value that says the file changed or Backlog was found: { at }, never the settings.
export const SOURCES_CHANGED = "backlog.sources";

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

export const choosesAll = (choices) => KINDS.every(({ id }) => id in choices);

// Every kind as { value: "backlog" | "off", chosen }; `chosen` false is a starting value.
export const sourcesFrom = (choices, setUp) => Object.fromEntries(KINDS.map(({ id }) => {
  const chosen = id in choices;
  return [id, { value: chosen ? choices[id] : startingValue(setUp), chosen }];
}));

// The file's text for the kinds the person chose, in KINDS order, so the text is stable.
export const sourcesText = (choices) => `${JSON.stringify({ sources: onlyChoices(choices) }, null, 2)}\n`;
