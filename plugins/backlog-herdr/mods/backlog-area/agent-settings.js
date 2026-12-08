// The person's launch settings for the agents herdr starts, free of herdr and Node so every launch
// site can hold the same rules: the mods (backlog-agents, backlog-projects, backlog-area) and the
// orchestrator's and execute-plan's node steps each carry a byte-for-byte copy (tests/shared-copies.test.mjs).
//
// Stored in <herdr app home>/backlog/agent-settings.json, which the Agents tab of the Backlog settings
// dialog (backlog-area) writes:
//   { folders: { <agent key>: <absolute folder> },
//     agents:  { mode, pluginCache },    the long-running agents and the project managers
//     entries: { mode, pluginCache } }   the dispatched and plan entry sessions (folder: their worktree)
//
// Nothing set launches as before this file existed: acceptEdits, no extra settings. bypassPermissions
// is never offered, never stored and never passed on; the launcher refuses it as well.

export const MODES = Object.freeze(["acceptEdits", "auto", "dontAsk"]);
export const DEFAULT_MODE = "acceptEdits";
export const PROFILES = Object.freeze(["agents", "entries"]);

// Both paths under herdr's app home (`appHome()` in a mod, ~/.config/herdr-app in node).
export const SETTINGS_FILE = "backlog/agent-settings.json";
export const PLUGIN_CACHE_FILE = "backlog/plugin-cache-read.json";

// The one rule the plugin-cache switch grants: reading, never editing, the installed plugins.
export const PLUGIN_CACHE_RULE = "Read(~/.claude/plugins/cache/**)";

// The settings file `--settings` is given when the plugin-cache switch is on.
export const pluginCacheSettingsText = () => `${JSON.stringify({ permissions: { allow: [PLUGIN_CACHE_RULE] } }, null, 2)}\n`;

// A mode the person may choose; anything else is the default.
export const modeOf = (mode) => (MODES.includes(mode) ? mode : DEFAULT_MODE);

// Forward slashes and no trailing one, except a drive root's: `C:` alone is the drive's current
// folder on Windows, not its root.
const slashed = (folder) => {
  const s = String(folder ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
  return /^[A-Za-z]:$/.test(s) ? `${s}/` : s;
};
const isAbsolute = (folder) => /^[A-Za-z]:(\/|$)/.test(folder) || folder.startsWith("/");
const sameFolder = (a, b) => slashed(a) !== "" && slashed(a).toLowerCase() === slashed(b).toLowerCase();

// A folder an agent may start in: absolute and not the home folder, where Claude Code asks for
// workspace trust on every start. Forward slashes, no trailing one; null when it may not.
function startFolder(folder, home) {
  const s = slashed(folder);
  if (typeof folder !== "string" || !s || !isAbsolute(s)) return null;
  return home && sameFolder(s, home) ? null : s;
}

const profileFrom = (value) => ({ mode: modeOf(value?.mode), pluginCache: value?.pluginCache === true });

// The stored settings, read from their text (or an object), each part checked.
export function settingsFrom(value, { home = null } = {}) {
  let given = value;
  if (typeof value === "string") {
    try {
      given = JSON.parse(value);
    } catch {
      given = null;
    }
  }
  const o = given && typeof given === "object" ? given : {};
  const folders = {};
  for (const [key, folder] of Object.entries(o.folders && typeof o.folders === "object" ? o.folders : {})) {
    const kept = startFolder(folder, home);
    if (kept && /^[a-z0-9-]+$/.test(key)) folders[key] = kept;
  }
  return { folders, agents: profileFrom(o.agents), entries: profileFrom(o.entries) };
}

export const settingsText = (settings) => `${JSON.stringify(settings, null, 2)}\n`;

// Where an agent starts: the folder set for it in the settings, else the layout's, else none —
// and Start then asks for one rather than start anywhere else.
export function folderFor(key, settings, layoutFolder, { home = null } = {}) {
  return settings?.folders?.[key] ?? startFolder(layoutFolder, home);
}

// The settings with an agent's folder chosen, or cleared with null.
export function withFolder(settings, key, folder, { home = null } = {}) {
  const folders = { ...settings.folders };
  if (folder === null) delete folders[key];
  else {
    const s = slashed(folder);
    if (!isAbsolute(s)) throw new Error(`${folder} is not an absolute folder.`);
    if (home && sameFolder(s, home)) throw new Error("An agent cannot start in the home folder: Claude Code would ask for trust on every start.");
    folders[key] = s;
  }
  return { ...settings, folders };
}

// The settings with one profile changed. Only the offered modes are accepted.
export function withProfile(settings, which, change) {
  if (!PROFILES.includes(which)) throw new Error(`No ${which} profile.`);
  if (change.mode !== undefined && !MODES.includes(change.mode)) throw new Error(`${change.mode} is not a mode the settings offer (${MODES.join(", ")}).`);
  const next = { ...settings[which] };
  if (change.mode !== undefined) next.mode = change.mode;
  if (change.pluginCache !== undefined) next.pluginCache = change.pluginCache === true;
  return { ...settings, [which]: next };
}

// The flags a profile adds to Claude's command line, always in this order: the mode, then the
// plugin-cache settings file when that switch is on and its path is known.
export function profileArguments(profile, { pluginCacheFile = null } = {}) {
  const argv = ["--permission-mode", modeOf(profile?.mode)];
  if (profile?.pluginCache === true && pluginCacheFile) argv.push("--settings", pluginCacheFile);
  return argv;
}

// herdr's app home as its `appHome()` answers it, for a node step: $HERDR_APP_HOME when set, else
// ~/.config/herdr-app. Both files below live under it, so the steps read what the dialog wrote.
export function appHomeFrom(env, homeDir) {
  const given = env?.HERDR_APP_HOME;
  return slashed(given ? given : `${slashed(homeDir)}/.config/herdr-app`);
}

export const settingsPath = (appHome) => `${slashed(appHome)}/${SETTINGS_FILE}`;
export const pluginCachePath = (appHome) => `${slashed(appHome)}/${PLUGIN_CACHE_FILE}`;
const folderOf = (file) => file.slice(0, file.lastIndexOf("/"));

// The file access a host gives the two functions below, so this module stays free of herdr and
// Node: `read(path)` → text or null when absent, `write(path, text, previous)`, `mkdir(folder)`;
// each may answer a promise. herdr's readTextFile/writeTextFile in a mod, node's fs in a step.

// Writes the plugin-cache settings file when it is missing or says anything else. Its path; throws
// when it cannot be written.
export async function ensurePluginCacheFile({ appHome, read, write, mkdir }) {
  const file = pluginCachePath(appHome);
  const want = pluginCacheSettingsText();
  const have = await read(file);
  if (have !== want) {
    await mkdir(folderOf(file));
    await write(file, want, have ?? null);
  }
  return file;
}

// What a start launches with: the stored settings' `which` profile ("agents" or "entries"), and the
// plugin-cache file when its switch is on. Never throws: unreadable settings are the defaults, and a
// plugin-cache file that cannot be written leaves the switch out — Claude would not start on a
// missing --settings file — with the reason in `warning`.
export async function launchProfile(which, { appHome, home = null, read, write, mkdir }) {
  let text = null;
  try {
    text = await read(settingsPath(appHome));
  } catch {
    text = null;
  }
  const profile = settingsFrom(text, { home })[which] ?? settingsFrom(null).agents;
  if (!profile.pluginCache) return { profile, pluginCacheFile: null, warning: null };
  try {
    return { profile, pluginCacheFile: await ensurePluginCacheFile({ appHome, read, write, mkdir }), warning: null };
  } catch (e) {
    return { profile, pluginCacheFile: null, warning: `The plugin-cache settings file could not be written (${e?.message ?? e}); started without it.` };
  }
}

// launchProfile for a node step (the orchestrator's and execute-plan's starts): herdr's app home
// from `env` and `homeDir` as the dialog's appHome() resolves it, node's `fs` handed in so this
// module stays free of Node, and a warning passed to `warn` (the step's stderr).
export async function launchFrom(which, { env, homeDir, fs, warn = () => {} }) {
  const got = await launchProfile(which, {
    appHome: appHomeFrom(env, homeDir),
    home: homeDir,
    read: (file) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null),
    write: (file, text) => fs.writeFileSync(file, text),
    mkdir: (folder) => fs.mkdirSync(folder, { recursive: true }),
  });
  if (got.warning) warn(got.warning);
  return got;
}
