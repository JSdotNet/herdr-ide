// The file of what the scout remembers about one repository, as the scout writes it (./memory.mjs) and the
// Scout tab reads it: mods/backlog-scout carries a copy, so this file is free of Node and herdr.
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

export const VERSION = 1;
const STATUSES = ["open", "later", "dropped", "shaping", "answered"];

export const isTime = (value) => typeof value === "string" && !Number.isNaN(Date.parse(value));
export const isCount = (value) => Number.isInteger(value) && value > 0;

const isSuggestion = (s) => isCount(s?.n) && typeof s.key === "string" && typeof s.title === "string" && typeof s.evidence === "string"
  && isCount(s.occurrences) && isTime(s.latest) && STATUSES.includes(s.status) && (s.status !== "shaping" || typeof s.session === "string");

// The repository's file among `there`, the names in the folder. GitHub reads owner/name without regard to
// case, so one that is there under another spelling is the same.
export function memoryName(repository, there) {
  const name = `${repository.replace("/", "__")}.json`;
  return there.find((f) => f.toLowerCase() === name.toLowerCase()) ?? name;
}

// What the file's text holds: { suggestions, problem }, one of them null. `problem` follows the file's name.
export function suggestionsFrom(text) {
  const refused = (problem) => ({ suggestions: null, problem });
  let held = null;
  try {
    held = JSON.parse(text);
  } catch {
    return refused("is no JSON.");
  }
  if (held?.version > VERSION) return refused(`is of version ${held.version}, newer than this plugin's ${VERSION}: update herdr-ide.`);
  const suggestions = held?.version === VERSION && Array.isArray(held.suggestions) ? held.suggestions : null;
  const distinct = (field) => new Set(suggestions.map((s) => s[field])).size === suggestions.length;
  if (!suggestions?.every(isSuggestion) || !distinct("n") || !distinct("key")) return refused("does not hold what it should.");
  return { suggestions, problem: null };
}
