// The Backlog mods' self-update: whether the installed backlog-herdr plugin is newer than the mods
// herdr runs, and what mods.lock.json asks to copy where. Free of herdr and Node, so the layout
// settings dialog (./main.js) and scripts/install-mods.mjs share it and the tests run it as is.
//
// The stamp, <herdr app home>/backlog/mods-version.json, is { version, at }: the plugin version the
// mods were last copied from, written by install-mods.mjs only once every copy and check passed.
// No stamp means the version in herdr is unknown, so the update is offered. Nothing here updates
// anything on its own: the dialog offers it and the person clicks.

// Under herdr's app home (`appHome()` in a mod).
export const STAMP_FILE = "backlog/mods-version.json";
export const PLUGIN_KEY = "backlog-herdr@";
export const KINDS = Object.freeze(["mod", "layout", "file"]);

const slashed = (folder) => String(folder ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
export const stampPath = (appHome) => `${slashed(appHome)}/${STAMP_FILE}`;

// The same rule as backlog-agents' agent-settings.js (a mod imports only from its own folder).
export function appHomeFrom(env, homeDir) {
  const given = env?.HERDR_APP_HOME;
  return slashed(given ? given : `${slashed(homeDir)}/.config/herdr-app`);
}

const parse = (text) => {
  if (text && typeof text === "object") return text;
  if (typeof text !== "string") return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

// [major, minor, patch] of an x.y.z version (a leading v and any prerelease or build ignored), or
// null when it is not one.
function partsOf(version) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(String(version ?? "").trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

export const isVersion = (version) => partsOf(version) !== null;

// -1, 0 or 1 as a is older, the same as or newer than b. A version that is not x.y.z sorts below
// every one that is.
export function compareVersions(a, b) {
  const pa = partsOf(a);
  const pb = partsOf(b);
  if (!pa || !pb) return pa ? 1 : pb ? -1 : 0;
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  return 0;
}

// The newest backlog-herdr install in one installed_plugins.json's text, as
// { version, installPath } with the path slashed, or null when there is none.
export function installedPluginFrom(text) {
  const plugins = parse(text)?.plugins;
  if (!plugins || typeof plugins !== "object") return null;
  let best = null;
  for (const [key, installs] of Object.entries(plugins)) {
    if (!key.startsWith(PLUGIN_KEY) || !Array.isArray(installs)) continue;
    for (const i of installs) {
      if (!i || !isVersion(i.version) || typeof i.installPath !== "string" || !i.installPath) continue;
      if (!best || compareVersions(i.version, best.version) > 0) best = { version: i.version, installPath: slashed(i.installPath) };
    }
  }
  return best;
}

// installedPluginFrom over several Claude folders (~/.claude and each account's): the newest of
// their installs, the first folder's on a tie, or null. `read(file)` answers the text or null; a
// folder it cannot read adds nothing.
export async function newestPluginIn(folders, read) {
  let best = null;
  for (const folder of folders) {
    let text = null;
    try {
      text = await read(`${slashed(folder)}/plugins/installed_plugins.json`);
    } catch {}
    const found = installedPluginFrom(text);
    if (found && (!best || compareVersions(found.version, best.version) > 0)) best = found;
  }
  return best;
}

// The stamp, or null when absent or not a stamp.
export function stampFrom(text) {
  const s = parse(text);
  return s && isVersion(s.version) ? { version: s.version, at: typeof s.at === "string" ? s.at : null } : null;
}

export const stampText = ({ version, at }) => `${JSON.stringify({ version, at }, null, 2)}\n`;

// What the dialog shows: `offered` the plugin's version (null with no plugin), `installed` the
// stamp's (null when unknown), `available` when the plugin is newer than the stamp or there is none.
export function updateState(plugin, stamp) {
  const offered = plugin && isVersion(plugin.version) ? plugin.version : null;
  const installed = stamp && isVersion(stamp.version) ? stamp.version : null;
  const available = offered !== null && (installed === null || compareVersions(offered, installed) > 0);
  return { available, installed, offered };
}

// The dialog's one status line for that state. Update is offered only while `available`.
export function updateText({ available, installed, offered }) {
  if (available) return `Mods ${offered} available — ${installed === null ? "installed version unknown" : `installed ${installed}`}`;
  if (offered === null) return installed === null ? "Mods version unknown: no backlog-herdr plugin found" : `Mods ${installed} installed — no backlog-herdr plugin found`;
  return `Mods up to date (${installed})`;
}

const PLAIN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const REPO = /^github:([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/;
const COMMIT = /^[0-9a-f]{40}$/;

// A relative path that stays where it starts: no root, drive, backslash, `..` or empty segment.
function isInside(rel) {
  if (typeof rel !== "string" || rel === "" || rel.includes("\\") || rel.startsWith("/") || /^[A-Za-z]:/.test(rel)) return false;
  return rel.split("/").every((seg) => seg !== "" && seg !== "." && seg !== "..");
}

// The entries of mods.lock.json, checked against the README's "Pinned mods and layouts": throws
// naming the first entry that breaks it. A github entry comes back with { owner, repo }.
export function lockEntriesFrom(text) {
  let list;
  try {
    list = typeof text === "string" ? JSON.parse(text) : text;
  } catch (e) {
    throw new Error(`mods.lock.json is not JSON: ${e.message}`);
  }
  if (!Array.isArray(list)) throw new Error("mods.lock.json is not a list.");
  const seen = new Set();
  return list.map((entry, i) => {
    const where = `mods.lock.json entry ${i + 1}${entry && typeof entry.name === "string" ? ` (${entry.name})` : ""}`;
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error(`${where} is not an object.`);
    const { kind, name, source } = entry;
    if (!KINDS.includes(kind)) throw new Error(`${where}: kind must be mod, layout or file.`);
    if (typeof name !== "string" || !PLAIN.test(name)) throw new Error(`${where}: name must be a plain name.`);
    if (seen.has(`${kind}:${name}`)) throw new Error(`${where}: a second ${kind} named ${name}.`);
    seen.add(`${kind}:${name}`);
    if (typeof source !== "string") throw new Error(`${where}: source is missing.`);
    if (source.startsWith("local:")) {
      if (!isInside(source.slice("local:".length))) throw new Error(`${where}: a local source must be a path inside the plugin folder.`);
      if ("path" in entry || "commit" in entry) throw new Error(`${where}: path and commit are for github sources only.`);
      return { kind, name, source };
    }
    const repo = REPO.exec(source);
    if (!repo) throw new Error(`${where}: source must be github:<owner>/<repo> or local:<path>.`);
    if (!isInside(entry.path)) throw new Error(`${where}: a github source needs a path inside the repository.`);
    if (typeof entry.commit !== "string" || !COMMIT.test(entry.commit)) throw new Error(`${where}: a github source needs the full 40-character commit.`);
    return { kind, name, source, path: entry.path, commit: entry.commit, owner: repo[1], repo: repo[2] };
  });
}

// Where an entry is installed under the app home.
export function targetOf(entry, appHome) {
  const home = slashed(appHome);
  if (entry.kind === "mod") return `${home}/mods/${entry.name}`;
  if (entry.kind === "layout") return `${home}/layouts/${entry.name}.json`;
  if (entry.kind === "file") return `${home}/bin/${entry.name}`;
  throw new Error(`${entry.kind} is not a kind mods.lock.json knows.`);
}

// Where a local entry is copied from. Refuses a path that leaves the plugin folder.
export function localSourceOf(entry, pluginDir) {
  const rel = String(entry.source ?? "").replace(/^local:/, "");
  if (!String(entry.source ?? "").startsWith("local:") || !isInside(rel)) {
    throw new Error(`${entry.name}: ${entry.source} is not a path inside the plugin folder.`);
  }
  return `${slashed(pluginDir)}/${rel}`;
}

// The order to copy in: the lock file's, with backlog-area (which hosts the dialog running the
// update) last.
export const copyOrder = (entries) => [
  ...entries.filter((e) => !(e.kind === "mod" && e.name === "backlog-area")),
  ...entries.filter((e) => e.kind === "mod" && e.name === "backlog-area"),
];
