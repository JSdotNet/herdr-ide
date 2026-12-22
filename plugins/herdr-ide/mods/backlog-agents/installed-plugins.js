// Which plugins a Claude folder has installed, for a row that shows only while the plugin its skill
// comes from is there: an agent's `requires` (backlog-agents' agents.js AGENTS). Free of herdr, so
// `node --test installed-plugins.test.mjs` can hold it; copied into backlog-area for the settings
// dialog's Agents tab and into backlog-projects for a project manager's Start
// (tests/shared-copies.test.mjs holds the copies equal).

import { accountFor } from "./agent-settings.js";

// Whether a Claude folder's plugins/installed_plugins.json (`installedText`) lists an install of
// plugin `name`, from any marketplace: true or false, or null when the text says nothing — absent
// (null), or not the file's shape, as one read while Claude Code rewrites it may be.
export function pluginListed(installedText, name) {
  let plugins = null;
  try {
    plugins = JSON.parse(String(installedText ?? "null").replace(/^\uFEFF/, ""))?.plugins ?? null;
  } catch {
    plugins = null;
  }
  if (!plugins || typeof plugins !== "object" || Array.isArray(plugins)) return null;
  return Object.entries(plugins).some(([id, installs]) => id.slice(0, id.lastIndexOf("@")) === name && Array.isArray(installs) && installs.length > 0);
}

// pluginListed with nothing said read as not installed.
export const pluginInstalled = (installedText, name) => pluginListed(installedText, name) === true;

// The Claude folder an agent starts under: its account's (./agent-settings.js accountFor), else
// ~/.claude for Default.
export function claudeFolderOf(key, settings, home) {
  const { configDir } = accountFor(key, settings).account;
  return configDir || `${String(home ?? "").replace(/\\/g, "/").replace(/\/+$/, "")}/.claude`;
}

// key → whether the plugin each agent `requires` is installed in the Claude folder it starts under,
// for the agents that require one; `readText(file)` answers a file's text, or null (it may throw).
// A read that says nothing (pluginListed null) keeps the agent's `previous` answer, so one failed
// read never hides a row; with none before, the agent stays unknown (absent from the map).
export async function installedFor(agents, settings, { home, readText, previous = null }) {
  const out = new Map();
  for (const agent of agents.filter((a) => a.requires)) {
    const text = await Promise.resolve().then(() => readText(`${claudeFolderOf(agent.key, settings, home)}/plugins/installed_plugins.json`)).catch(() => null);
    const listed = pluginListed(text, agent.requires);
    const kept = listed ?? previous?.get(agent.key);
    if (typeof kept === "boolean") out.set(agent.key, kept);
  }
  return out;
}

// key → whether the plugin each agent `requires` is installed in any of the Claude `folders`, for the
// settings dialog, where an agent's account is chosen: its rows show while some account could run it.
export async function installedAnywhere(agents, folders, { readText }) {
  const texts = [];
  for (const folder of folders) texts.push(await Promise.resolve().then(() => readText(`${folder}/plugins/installed_plugins.json`)).catch(() => null));
  return new Map(agents.filter((a) => a.requires).map((a) => [a.key, texts.some((text) => pluginInstalled(text, a.requires))]));
}

// The agents whose row shows: each that needs no other plugin, each whose plugin `installed`
// (key → boolean) says is there — not yet known reads as not installed, so a row never shows and
// then vanishes — and each `running(agent)` says still runs, so its row keeps its Stop.
export const shownAgents = (list, installed, running = null) =>
  list.filter((a) => !a.requires || installed?.get(a.key) === true || running?.(a) === true);
