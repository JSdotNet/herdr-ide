// The person's launch settings for the agents herdr starts, free of herdr and Node so every launch
// site can hold the same rules: the mods (backlog-agents, backlog-projects, backlog-area) and the
// orchestrator's and execute-plan's node steps each carry a byte-for-byte copy (tests/shared-copies.test.mjs).
//
// Stored in <herdr app home>/backlog/agent-settings.json, which the Agents tab of the Backlog settings
// dialog (backlog-area) writes:
//   { folders:       { <agent key>: <absolute folder> },
//     accounts:      [{ id, name, provider, configDir }],   Claude config folders (CLAUDE_CONFIG_DIR)
//     agentAccounts: { <agent key>: <account id> },          a long-running agent's own account
//     agentModels:   { <agent key>: { model?, effort? } },   a long-running agent's model and effort
//     repositories:  { "<owner/name>": <account id> },       a repository's project manager and entries
//     agents:  { mode, pluginCache, account },  the long-running agents and the project managers
//     entries: { mode, pluginCache, account } } the dispatched and plan entry sessions (folder: their worktree)
//
// Nothing set launches in auto, with no extra settings, under the Default account (~/.claude, no
// --config-dir). An account id may also be "default", chosen on purpose.
// bypassPermissions is never offered, never stored and never passed on; the launcher refuses it as well.

export const MODES = Object.freeze(["acceptEdits", "auto", "dontAsk"]);
export const DEFAULT_MODE = "auto";
export const PROFILES = Object.freeze(["agents", "entries"]);
// The providers an account may be for: the ones a launcher exists for.
export const PROVIDERS = Object.freeze(["claude"]);
// The account every launch runs under unless one is chosen: Claude's own ~/.claude.
export const DEFAULT_ACCOUNT = Object.freeze({ id: "default", name: "Default", provider: "claude", configDir: null });

// The models and efforts an agent may start on: Claude Code's aliases (`--model opus`), so a new
// version of a family needs no change here, and its effort levels (`--effort`). None set is
// Claude's own default, the account's settings.json or the newest model.
export const MODELS = Object.freeze(["opus", "fable", "sonnet", "haiku"]);
export const EFFORTS = Object.freeze(["low", "medium", "high", "xhigh", "max"]);

// Both paths under herdr's app home (`appHome()` in a mod, ~/.config/herdr-app in node).
export const SETTINGS_FILE = "backlog/agent-settings.json";
export const PLUGIN_CACHE_FILE = "backlog/plugin-cache-read.json";

// The one rule the plugin-cache switch grants: reading, never editing, the installed plugins.
export const PLUGIN_CACHE_RULE = "Read(~/.claude/plugins/cache/**)";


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

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const REPOSITORY = /^[\w.-]+\/[\w.-]+$/;
const objectOr = (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : {});

// An account's config folder: absolute, and not ~/.claude, which is the Default account's. Forward
// slashes, no trailing one; throws why it may not be.
function configFolder(folder, home) {
  const s = slashed(folder);
  if (typeof folder !== "string" || !s || !isAbsolute(s)) throw new Error(`${folder} is not an absolute folder.`);
  if (home && sameFolder(s, `${slashed(home)}/.claude`)) throw new Error("~/.claude is the Default account's folder: choose another for an account.");
  return s;
}

// One stored account, checked; throws why it is not one.
function accountFrom(value, { home }) {
  const a = objectOr(value);
  const id = String(a.id ?? "");
  if (!KEBAB.test(id) || id === DEFAULT_ACCOUNT.id) throw new Error(`${a.id} is not an account id.`);
  const name = typeof a.name === "string" ? a.name.trim() : "";
  if (!name) throw new Error("An account needs a name.");
  const provider = a.provider ?? "claude";
  if (!PROVIDERS.includes(provider)) throw new Error(`${provider} accounts cannot be launched yet (${PROVIDERS.join(", ")}).`);
  return { id, name, provider, configDir: configFolder(a.configDir, home) };
}

const known = (accounts, id) => id === DEFAULT_ACCOUNT.id || accounts.some((a) => a.id === id);

// One agent's stored model and effort, each kept only when it is one offered.
const modelChoiceFrom = (value) => {
  const o = objectOr(value);
  return {
    ...(MODELS.includes(o.model) ? { model: o.model } : {}),
    ...(EFFORTS.includes(o.effort) ? { effort: o.effort } : {}),
  };
};

const profileFrom = (value, accounts) => ({
  mode: modeOf(value?.mode),
  pluginCache: value?.pluginCache === true,
  account: known(accounts, value?.account) ? value.account : null,
});

// The stored settings, read from their text (or an object), each part checked. A choice naming an
// account that is not kept is no choice.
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
  const accounts = [];
  for (const value of Array.isArray(o.accounts) ? o.accounts : []) {
    try {
      const account = accountFrom(value, { home });
      if (!accounts.some((a) => a.id === account.id)) accounts.push(account);
    } catch {
      // Not an account: left out.
    }
  }
  const agentAccounts = {};
  for (const [key, id] of Object.entries(objectOr(o.agentAccounts))) {
    if (KEBAB.test(key) && !PROFILES.includes(key) && known(accounts, id)) agentAccounts[key] = id;
  }
  const agentModels = {};
  for (const [key, value] of Object.entries(objectOr(o.agentModels))) {
    const kept = modelChoiceFrom(value);
    if (KEBAB.test(key) && !PROFILES.includes(key) && Object.keys(kept).length) agentModels[key] = kept;
  }
  const repositories = {};
  for (const [repository, id] of Object.entries(objectOr(o.repositories))) {
    if (REPOSITORY.test(repository) && known(accounts, id)) repositories[repository] = id;
  }
  return { folders, accounts, agentAccounts, agentModels, repositories, agents: profileFrom(o.agents, accounts), entries: profileFrom(o.entries, accounts) };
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

// The settings with an account added, or changed by its id (a rename). A new account's id is its
// name in kebab case, made unique. Throws why it is not an account.
export function withAccount(settings, change, { home = null } = {}) {
  const accounts = settings.accounts ?? [];
  const at = change.id ? accounts.findIndex((a) => a.id === change.id) : -1;
  const given = { ...(at >= 0 ? accounts[at] : {}), ...Object.fromEntries(Object.entries(change).filter(([, v]) => v !== undefined)) };
  if (at < 0 && !change.id) {
    const base = String(given.name ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "account";
    let id = base === DEFAULT_ACCOUNT.id ? `${base}-2` : base;
    for (let n = 2; accounts.some((a) => a.id === id); n += 1) id = `${base}-${n}`;
    given.id = id;
  }
  const account = accountFrom(given, { home });
  const next = [...accounts];
  if (at >= 0) next[at] = account;
  else next.push(account);
  return { ...settings, accounts: next };
}

// Who chose an account: the agent keys, "agents" and "entries" (the profiles' own account) and the
// repositories, in that order.
export function accountUses(settings, id) {
  return [
    ...Object.entries(settings.agentAccounts ?? {}).filter(([, a]) => a === id).map(([key]) => key),
    ...PROFILES.filter((which) => settings[which]?.account === id),
    ...Object.entries(settings.repositories ?? {}).filter(([, a]) => a === id).map(([repository]) => repository),
  ];
}

// The settings without an account, and without every choice of it: each falls back to its default.
export function withoutAccount(settings, id) {
  const keep = (map) => Object.fromEntries(Object.entries(map ?? {}).filter(([, a]) => a !== id));
  const profile = (which) => ({ ...settings[which], account: settings[which]?.account === id ? null : settings[which]?.account ?? null });
  return {
    ...settings,
    accounts: (settings.accounts ?? []).filter((a) => a.id !== id),
    agentAccounts: keep(settings.agentAccounts),
    repositories: keep(settings.repositories),
    agents: profile("agents"),
    entries: profile("entries"),
  };
}

const chosen = (settings, id) => {
  if (id !== null && !known(settings.accounts ?? [], id)) throw new Error(`No account ${id}.`);
  return id;
};

// The settings with the account an agent ("orchestrator", …) or a profile ("agents", "entries")
// runs under chosen, or the choice cleared with null.
export function withAgentAccount(settings, who, id) {
  chosen(settings, id);
  if (PROFILES.includes(who)) return { ...settings, [who]: { ...settings[who], account: id } };
  if (!KEBAB.test(who)) throw new Error(`No agent ${who}.`);
  const agentAccounts = { ...settings.agentAccounts };
  if (id === null) delete agentAccounts[who];
  else agentAccounts[who] = id;
  return { ...settings, agentAccounts };
}

// The settings with an agent's model or effort chosen (`change.model`, `change.effort`), or the
// choice cleared with null; a field left undefined is kept. Only the offered values are accepted.
export function withAgentModel(settings, key, change) {
  if (!KEBAB.test(key) || PROFILES.includes(key)) throw new Error(`No agent ${key}.`);
  if (change.model != null && !MODELS.includes(change.model)) throw new Error(`${change.model} is not a model the settings offer (${MODELS.join(", ")}).`);
  if (change.effort != null && !EFFORTS.includes(change.effort)) throw new Error(`${change.effort} is not an effort the settings offer (${EFFORTS.join(", ")}).`);
  const next = { ...settings.agentModels?.[key] };
  for (const field of ["model", "effort"]) {
    if (change[field] === null) delete next[field];
    else if (change[field] !== undefined) next[field] = change[field];
  }
  const agentModels = { ...settings.agentModels };
  if (Object.keys(next).length) agentModels[key] = next;
  else delete agentModels[key];
  return { ...settings, agentModels };
}

// The flags an agent's model and effort add to Claude's command line, model first; none for what
// is not set, so Claude's own default holds. The launcher passes both to claude as they are.
export function modelArguments(settings, key) {
  const { model, effort } = modelChoiceFrom(settings?.agentModels?.[key]);
  return [...(model ? ["--model", model] : []), ...(effort ? ["--effort", effort] : [])];
}

// The settings with the account a repository's project manager and entry sessions run under
// chosen, or the choice cleared with null.
export function withRepositoryAccount(settings, repository, id) {
  const name = String(repository ?? "").trim();
  if (!REPOSITORY.test(name)) throw new Error(`${repository} is not an owner/name.`);
  chosen(settings, id);
  const repositories = Object.fromEntries(Object.entries(settings.repositories ?? {}).filter(([r]) => r.toLowerCase() !== name.toLowerCase()));
  if (id !== null) repositories[name] = id;
  return { ...settings, repositories };
}

const accountOf = (settings, id) => (id === DEFAULT_ACCOUNT.id ? DEFAULT_ACCOUNT : (settings?.accounts ?? []).find((a) => a.id === id) ?? null);

// The account a start runs under, and why. `who` is an agent key, "project-manager", or "entries"
// (a dispatched or plan entry session, and New session's default). In order: the agent's own
// account; the repository's (a project manager, an entry); for an entry, the account whose folder
// the plan session runs under (`inherited`, its CLAUDE_CONFIG_DIR); the profile's account; Default.
export function accountFor(who, settings, { repository = null, inherited = null } = {}) {
  const pick = (id, reason) => {
    const account = id ? accountOf(settings, id) : null;
    return account ? { account, reason } : null;
  };
  const repo = repository
    ? Object.entries(settings?.repositories ?? {}).find(([r]) => r.toLowerCase() === String(repository).trim().toLowerCase())
    : null;
  const entry = who === "entries";
  const profile = entry ? "entries" : "agents";
  return (
    (!entry && who !== "project-manager" ? pick(settings?.agentAccounts?.[who], `set for ${who}`) : null) ??
    (repo && (entry || who === "project-manager") ? pick(repo[1], `repository ${repo[0]}`) : null) ??
    (entry && inherited ? pick((settings?.accounts ?? []).find((a) => sameFolder(a.configDir, inherited))?.id, "plan session's account") : null) ??
    pick(settings?.[profile]?.account, entry ? "entry sessions' account" : "long-running agents' account") ?? { account: DEFAULT_ACCOUNT, reason: "no account set" }
  );
}

// Whether Default was chosen on purpose — named by a choice, not reached for want of one — while
// accounts exist: the launcher is then told (--default-account) to clear an inherited CLAUDE_CONFIG_DIR.
export const defaultChosen = (settings, { account, reason }) =>
  (settings?.accounts ?? []).length > 0 && account?.id === DEFAULT_ACCOUNT.id && reason !== "no account set";

// The owner/name a clone's `origin` URL names on GitHub, https or ssh — an ssh host alias such as
// github.com-work included — else null: the repository whose account a start in that clone runs under.
export function repositoryOfOrigin(url) {
  const m = /github\.com[^:/\s]*[:/]+([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i.exec(String(url ?? "").trim());
  return m ? `${m[1]}/${m[2]}` : null;
}

// Whether a folder sits inside the home folder (never home itself), whatever its case or slashes:
// herdr lets a mod's fs/promises read only there; claude-files.js reads anywhere else another way.
export function underHome(folder, home) {
  const base = slashed(home).replace(/\/$/, "");
  const s = slashed(folder);
  return base !== "" && s !== "" && s.toLowerCase().startsWith(`${base.toLowerCase()}/`);
}

// The Claude folders a session's transcript may be under: ~/.claude, then each account's, wherever
// it is (the mods read one outside the home folder through claude-files.js).
export function claudeFolders(settings, home) {
  const all = [`${slashed(home)}/.claude`, ...(settings?.accounts ?? []).map((a) => a.configDir)];
  return all.filter((f, i) => all.findIndex((g) => sameFolder(f, g)) === i);
}

// claudeFolders as a reader the mods share: the settings under `appHome` (a folder, or a function
// answering it, asked at each read) read through `read(path)` (text, or null when absent; it may
// answer a promise or throw) at most once every `ttl` ms.
export function claudeFoldersReader({ read, appHome, home, now = () => Date.now(), ttl = 30_000 }) {
  let held = null;
  return async () => {
    if (held && now() - held.at < ttl) return held.folders;
    let text = null;
    try {
      text = await read(settingsPath(typeof appHome === "function" ? appHome() : appHome));
    } catch {
      text = null;
    }
    held = { at: now(), folders: claudeFolders(settingsFrom(text, { home }), home) };
    return held.folders;
  };
}

// What an account's folder lacks to run the agents herdr starts: a login, and the backlog-herdr
// plugin in its plugins/installed_plugins.json (`installedText`, null when absent). A login is
// `.credentials.json` (`credentials`) or an `oauthAccount` in the folder's `.claude.json`
// (`claudeJson`, its text). macOS keeps the credentials in the keychain, which is not read: there a
// folder with neither is said to be unchecked, never logged out.
export function accountWarnings({ credentials, claudeJson = null, installedText, platform = null }) {
  const warnings = [];
  let oauth = false;
  try {
    oauth = Boolean(JSON.parse(claudeJson ?? "null")?.oauthAccount);
  } catch {
    oauth = false;
  }
  if (!credentials && !oauth) warnings.push(platform === "darwin" ? "login not checked (macOS keeps it in the keychain)" : "no login (.credentials.json)");
  let plugins = null;
  try {
    plugins = JSON.parse(installedText ?? "null")?.plugins ?? null;
  } catch {
    plugins = null;
  }
  if (!Object.keys(objectOr(plugins)).some((name) => name.startsWith("backlog-herdr@"))) warnings.push("no backlog-herdr plugin installed");
  return warnings;
}

// The flags a profile adds to Claude's command line, always in this order: the account's config
// folder (the launcher's own --config-dir) when it is not Default, or the launcher's own
// --default-account when Default was chosen on purpose while accounts exist (`defaultAccount`), so an
// inherited CLAUDE_CONFIG_DIR is cleared; the mode; then the plugin-cache settings file when that
// switch is on and its path is known.
export function profileArguments(profile, { pluginCacheFile = null, configDir = null, defaultAccount = false } = {}) {
  const argv = configDir ? ["--config-dir", configDir] : defaultAccount ? ["--default-account"] : [];
  argv.push("--permission-mode", modeOf(profile?.mode));
  if (profile?.pluginCache === true && pluginCacheFile) argv.push("--settings", pluginCacheFile);
  return argv;
}

// The rule an account's plugin-cache switch grants: reading its own plugins/cache. Under the home
// folder as ~/…; elsewhere absolute, which Claude Code writes //<path>, a drive as //d/….
export function pluginCacheRule(account, { home = null } = {}) {
  if (!account?.configDir) return PLUGIN_CACHE_RULE;
  const folder = slashed(account.configDir);
  const base = home ? slashed(home) : null;
  if (base && folder.toLowerCase().startsWith(`${base.toLowerCase()}/`)) return `Read(~/${folder.slice(base.length + 1)}/plugins/cache/**)`;
  const drive = /^([A-Za-z]):\/?(.*)$/.exec(folder);
  const absolute = drive ? `//${drive[1].toLowerCase()}/${drive[2]}`.replace(/\/$/, "") : `/${folder}`;
  return `Read(${absolute}/plugins/cache/**)`;
}

// The settings file `--settings` is given when the plugin-cache switch is on, for an account.
export const pluginCacheSettingsText = (account = DEFAULT_ACCOUNT, { home = null } = {}) =>
  `${JSON.stringify({ permissions: { allow: [pluginCacheRule(account, { home })] } }, null, 2)}\n`;

// herdr's app home as its `appHome()` answers it, for a node step: $HERDR_APP_HOME when set, else
// ~/.config/herdr-app. Both files below live under it, so the steps read what the dialog wrote.
export function appHomeFrom(env, homeDir) {
  const given = env?.HERDR_APP_HOME;
  return slashed(given ? given : `${slashed(homeDir)}/.config/herdr-app`);
}

export const settingsPath = (appHome) => `${slashed(appHome)}/${SETTINGS_FILE}`;
// The plugin-cache file of an account: Default's is today's, any other one of its own.
export const pluginCachePath = (appHome, account = null) =>
  account?.configDir ? `${slashed(appHome)}/backlog/plugin-cache-read-${account.id}.json` : `${slashed(appHome)}/${PLUGIN_CACHE_FILE}`;
const folderOf = (file) => file.slice(0, file.lastIndexOf("/"));

// The file access a host gives the two functions below, so this module stays free of herdr and
// Node: `read(path)` → text or null when absent, `write(path, text, previous)`, `mkdir(folder)`;
// each may answer a promise. herdr's readTextFile/writeTextFile in a mod, node's fs in a step.

// Writes an account's plugin-cache settings file (Default's when none) when it is missing or says
// anything else. Its path; throws when it cannot be written.
export async function ensurePluginCacheFile({ appHome, read, write, mkdir, account = null, home = null }) {
  const file = pluginCachePath(appHome, account);
  const want = pluginCacheSettingsText(account ?? DEFAULT_ACCOUNT, { home });
  const have = await read(file);
  if (have !== want) {
    await mkdir(folderOf(file));
    await write(file, want, have ?? null);
  }
  return file;
}

// What a start launches with: the stored settings' `which` profile ("agents" or "entries"), the
// account `who` runs under (accountFor; `who` is `which` unless an agent key or "project-manager"),
// its config folder (null for Default), and the account's plugin-cache file when the switch is on.
// `accounts` is how many accounts the settings hold — none means a start says nothing of accounts —
// and `defaultAccount` is true when Default was chosen on purpose while some exist.
// Never throws: unreadable settings are the defaults, and a plugin-cache file that cannot be written
// leaves the switch out — Claude would not start on a missing --settings file — with the reason in
// `warning`.
export async function launchProfile(which, { appHome, home = null, read, write, mkdir, who = which, repository = null, inherited = null }) {
  let text = null;
  try {
    text = await read(settingsPath(appHome));
  } catch {
    text = null;
  }
  const settings = settingsFrom(text, { home });
  const profile = settings[which] ?? settingsFrom(null).agents;
  const { account, reason } = accountFor(who, settings, { repository, inherited });
  const accounts = settings.accounts.length;
  const defaultAccount = defaultChosen(settings, { account, reason });
  const chosen = { account, reason, configDir: account.configDir, accounts, defaultAccount };
  if (!profile.pluginCache) return { profile, pluginCacheFile: null, warning: null, ...chosen };
  try {
    return { profile, pluginCacheFile: await ensurePluginCacheFile({ appHome, read, write, mkdir, account, home }), warning: null, ...chosen };
  } catch (e) {
    return { profile, pluginCacheFile: null, warning: `The plugin-cache settings file could not be written (${e?.message ?? e}); started without it.`, ...chosen };
  }
}

// launchProfile for a node step (the orchestrator's and execute-plan's starts): herdr's app home
// from `env` and `homeDir` as the dialog's appHome() resolves it, node's `fs` handed in so this
// module stays free of Node, and a warning passed to `warn` (the step's stderr).
export async function launchFrom(which, { env, homeDir, fs, warn = () => {}, who = which, repository = null, inherited = null }) {
  const got = await launchProfile(which, {
    appHome: appHomeFrom(env, homeDir),
    home: homeDir,
    who,
    repository,
    inherited,
    read: (file) => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null),
    write: (file, text) => fs.writeFileSync(file, text),
    mkdir: (folder) => fs.mkdirSync(folder, { recursive: true }),
  });
  if (got.warning) warn(got.warning);
  return got;
}
