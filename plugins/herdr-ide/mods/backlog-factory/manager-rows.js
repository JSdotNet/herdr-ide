// What the Factory tab's Project manager section shows and keeps, without herdr: a row per setting of
// ./manager-settings.js, who may be picked for Personal Validation, and whether the project manager
// has read the last change. manager-section.js draws it; manager-rows.test.mjs holds it.

import { DEFAULTS, chosenOf, isTime, settingsOf } from "./manager-settings.js";

export const BIND_FIRST = "Bind this repository to herdr-ide:sequencer first";
export const NEXT_ROUND = "Read at the next round";

// When the person last changed a repository's settings, until its project manager has read them:
// { "<owner/name, lower case>": ISO time }. herdr keeps it, so a restart does not lose it.
export const CHANGED = "backlog.managerChanged";

// A choice's options are [value, label]; null is the default.
const SWITCHES = [
  ["questions", "Answer questions", "Only when the entry, its plan or the chapters settle it."],
  ["nudge", "Nudge stuck sessions", "One message per stuck spell. It never answers a gate."],
  ["cleanup", "Clean up after a merge", "Moves the entry to Done; removes the worktree, tab and containers."],
];
const BOXES = [
  ["paceMinutes", "Pace", "How often it looks, in minutes.", String(DEFAULTS.paceMinutes)],
  ["stuckMinutes", "Stuck after", "How long a session may be silent, in minutes.", String(DEFAULTS.stuckMinutes)],
  ["protectedPaths", "Extra protected paths", "A change touching one always comes to you. Separate with commas.", "None"],
  ["judgeModel", "Judge model", "Empty: the project manager's own model.", "Its own model"],
];

// Why nobody can be picked for Personal Validation, or null. `read` is ./factory.js's readFactory.
function blockedBy(read) {
  if (read.source === "unreadable") return "The repository's committed files could not be read.";
  if (read.sequencer === "unreadable") return "The committed .devbook/config.json is not JSON.";
  const missing = [
    read.source === "built-in" ? "no .devbook/factory.json" : null,
    read.sequencer === "none" ? "no delivery.sequencer binding in .devbook/config.json" : null,
  ].filter(Boolean);
  if (missing.length) return `The clone's HEAD has ${missing.join(" and ")}.`;
  // Another sequencer reads no choice made here.
  return read.sequencer === "other" ? BIND_FIRST : null;
}

// Why the project manager cannot be picked although the person can, or null.
function managerBlockedBy(read) {
  if (read.sequencer === "backlog") return BIND_FIRST;
  return read.personOnly ? "autonomy.ceiling is manual in .devbook/config.json, so only you answer" : null;
}

// Whether the project manager answers Personal Validation: the person chose it, and the repository lets it.
export const isOverridden = (managers, repository, read) => settingsOf(managers, repository).validation === "manager"
  && blockedBy(read) === null && managerBlockedBy(read) === null;

// The section's choices: [{ field, label, text, options, value, off, reason }]. `off` lists the values that
// cannot be picked and `reason` says why.
export function choiceRows(managers, repository, read) {
  const chosen = chosenOf(managers, repository);
  const locked = managers.state === "unreadable";
  const choice = (field, label, text, options, off, reason) => ({
    field, label, text, options, value: chosen[field] ?? null, off: locked ? options.map(([value]) => value) : off, reason,
  });
  const options = [[null, read.sequencer === "backlog" ? "Default (Backlog's rules)" : "Default (you)"], ["person", "You"], ["manager", "Project manager"]];
  const blocked = blockedBy(read);
  const reason = blocked ?? managerBlockedBy(read);
  return [
    choice("validation", "Personal Validation", "Covers every session of this project. An approved pull request may then merge.",
      options, blocked ? options.map(([value]) => value) : reason ? ["manager"] : [], reason),
    ...SWITCHES.map(([field, label, text]) => choice(field, label, text, [[null, `Default (${DEFAULTS[field]})`], ["off", "Off"], ["on", "On"]], [], null)),
  ];
}

// The section's boxes: [{ field, label, text, placeholder, value }], `value` the text kept.
export function boxRows(managers, repository) {
  const chosen = chosenOf(managers, repository);
  return BOXES.map(([field, label, text, placeholder]) => ({
    field, label, text, placeholder, value: Array.isArray(chosen[field]) ? chosen[field].join(", ") : String(chosen[field] ?? ""),
  }));
}

// What a box's text means as a setting, null when empty. Text that is no number stays text, so
// withSetting refuses it with its reason.
export function valueOf(field, text) {
  const typed = text.trim();
  if (typed === "") return null;
  if (field === "protectedPaths") return typed.split(",").map((path) => path.trim()).filter(Boolean);
  return /^(pace|stuck)Minutes$/.test(field) && /^\d+$/.test(typed) ? Number(typed) : typed;
}

// --- the next round

const keyOf = (repository) => repository.toLowerCase();

// What the project manager writes at each round, under herdr's app home: { at }.
export const tickPath = (appHome, repository) => `${appHome.replace(/\\/g, "/").replace(/\/+$/, "")}/backlog/project-manager/ticks/${repository.replace("/", "__")}.json`;

export const changedAt = (kept, repository) => kept?.[keyOf(repository)] ?? null;

// CHANGED with a repository's change noted at `at`, or with null forgotten.
export function withChange(kept, repository, at) {
  const { [keyOf(repository)]: _before, ...rest } = kept ?? {};
  return at === null ? rest : { ...rest, [keyOf(repository)]: at };
}

// Whether a round started after the change, from the text of the tick file (null when absent).
export function isRead(changed, tick) {
  let at;
  try { at = JSON.parse(tick ?? "null")?.at; } catch { return false; }
  return isTime(at) && Date.parse(at) > Date.parse(changed);
}
