// Whether the skill of a started agent or project manager can be found in the Claude folder it starts
// under, so its row or its Start shows only then. Free of herdr, so `node --test
// installed-plugins.test.mjs` can hold it; copied into backlog-area for the settings dialog and into
// backlog-projects for a project manager's Start (tests/shared-copies.test.mjs holds the copies equal).
//
// A held answer is { skill, found }: one about another skill than the row's is no answer.

import { accountFor } from "./agent-settings.js";
import { OFF } from "./sources-settings.js";

const slashed = (path) => String(path ?? "").replace(/\\/g, "/").replace(/\/+$/, "");

// What start-claude.ps1 does to these plugins at every start, whatever the account's settings say.
const LAUNCHER = Object.freeze({
  "herdr-ide@jsdotnet-herdr": true,
  "backlog-herdr@jsdotnet-backlog": true,
  "herdr-ide@jsdotnet-backlog": false,
  "backlog-desktop@jsdotnet-backlog": false,
});
// The plugins whose install command is known.
const INSTALLABLE = ["backlog-tools", "backlog-herdr"];

// An object's field in a JSON text: {} for no text or no such field, null for a text that says
// nothing, as one read while Claude Code rewrites it may be.
function fieldOf(text, field) {
  if (text === null || text === undefined) return {};
  try {
    const value = JSON.parse(String(text).replace(/^\uFEFF/, ""))?.[field] ?? {};
    return typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

// (skill, folder) → whether that Claude folder holds the skill: true or false, or null when its files
// say nothing. A plugin's skill needs an install of the plugin that is not turned off and holds
// skills/<skill>/SKILL.md; a bare name the folder's own skills/<skill>/SKILL.md. `readText(file)`
// answers a file's text or null and `exists(file)` a boolean; both may throw. One finder reads each
// file once.
export function skillFinder({ readText, exists }) {
  const texts = new Map();
  const read = (file) => {
    if (!texts.has(file)) texts.set(file, Promise.resolve().then(() => readText(file)).catch(() => null));
    return texts.get(file);
  };
  const has = (file) => Promise.resolve().then(() => exists(file)).then((found) => found === true, () => false);
  return async (skill, folder) => {
    const [plugin, name] = skill.includes(":") ? skill.split(":") : [null, skill];
    if (!plugin) return has(`${folder}/skills/${name}/SKILL.md`);
    const listing = await read(`${folder}/plugins/installed_plugins.json`);
    const plugins = listing ? fieldOf(listing, "plugins") : null;
    if (!plugins) return null;
    const ids = Object.keys(plugins).filter((id) => id.slice(0, id.lastIndexOf("@")) === plugin && Array.isArray(plugins[id])
      && LAUNCHER[id] !== false && (plugin !== "herdr-ide" || LAUNCHER[id]));
    if (ids.length === 0) return false;
    const enabled = ids.every((id) => LAUNCHER[id]) ? {} : fieldOf(await read(`${folder}/settings.json`), "enabledPlugins");
    if (!enabled) return null;
    const installs = ids.filter((id) => LAUNCHER[id] || enabled[id] !== false).flatMap((id) => plugins[id]);
    for (const { installPath } of installs.filter((i) => typeof i?.installPath === "string" && i.installPath)) {
      if (await has(`${slashed(installPath)}/skills/${name}/SKILL.md`)) return true;
    }
    return false;
  };
}

// Why a skill cannot start: its name, and the install command where that is known.
export function skillWarning(skill, where = "the account it runs under") {
  const plugin = skill.includes(":") ? skill.split(":")[0] : null;
  const why = plugin ? `The skill ${skill} was not found under ${where}, or its plugin is turned off there.` : `The skill ${skill} was not found under ${where}.`;
  return INSTALLABLE.includes(plugin) ? `${why} To install it: claude plugin install ${plugin}@jsdotnet-backlog` : why;
}

// An agent with the skill its job is set to (`skills`, ./sources-settings.js skillsFrom): `skill` the
// name, null for none; `off` when the job is off; `chosen` when the person named it.
export function withSkill(agent, skills) {
  const { value, chosen } = skills[agent.job] ?? { value: null, chosen: false };
  return { ...agent, skill: value === OFF ? null : value, off: value === OFF, chosen };
}

const claudeFolder = (configDir, home) => configDir || `${slashed(home)}/.claude`;

// The Claude folder an agent starts under: its account's (./agent-settings.js accountFor), else
// ~/.claude for Default. `repository` is a project manager's.
export const claudeFolderOf = (key, settings, home, repository = null) =>
  claudeFolder(accountFor(key, settings, { repository }).account.configDir, home);

// The held answer about this very skill: true, false, or undefined when there is none.
export function foundOf(installed, key, skill) {
  const held = installed?.get(key);
  return held && held.skill === skill ? held.found : undefined;
}

// key → { skill, found } for each { key, skill, folder } to look for. A look that says nothing keeps
// the `previous` answer about the same skill; with none before, the key stays absent.
export async function lookFor(wanted, { readText, exists, previous = null }) {
  const find = skillFinder({ readText, exists });
  const out = new Map();
  for (const { key, skill, folder } of wanted) {
    const found = (await find(skill, folder)) ?? foundOf(previous, key, skill);
    if (typeof found === "boolean") out.set(key, { skill, found });
  }
  return out;
}

// lookFor over the agents that run a skill, each in the Claude folder it starts under.
export const installedFor = (agents, settings, { home, ...reads }) =>
  lookFor(agents.filter((a) => a.skill).map((a) => ({ key: a.key, skill: a.skill, folder: claudeFolderOf(a.key, settings, home) })), reads);

// key → { skill, found }, found in any of the Claude `folders`, for the settings dialog, where an
// agent's account is chosen: its rows show while some account could run it.
export async function installedAnywhere(agents, folders, reads) {
  const find = skillFinder(reads);
  const out = new Map();
  for (const { key, skill } of agents.filter((a) => a.skill)) {
    let found = false;
    for (const folder of folders) found ||= (await find(skill, folder)) === true;
    out.set(key, { skill, found });
  }
  return out;
}

// Why an agent (withSkill's answer) cannot start, else null: a name the person chose that was not found,
// or whose Claude folder lists no plugin at all.
export const startProblem = (agent, installed) =>
  (agent.skill && agent.chosen && foundOf(installed, agent.key, agent.skill) !== true ? skillWarning(agent.skill) : null);

// The agents whose row shows: each that `running(agent)` says still runs, so its row keeps its Stop;
// and of the others, unless its job is off, each that runs no skill, whose skill was found, or whose
// skill the person chose and was not found, to say so. A starting skill not looked for yet reads as
// not found, so a row never shows and then vanishes.
export const shownAgents = (list, installed, running = null) => list.filter((a) =>
  running?.(a) === true || (!a.off && (!a.skill || foundOf(installed, a.key, a.skill) === true || startProblem(a, installed) !== null)));
