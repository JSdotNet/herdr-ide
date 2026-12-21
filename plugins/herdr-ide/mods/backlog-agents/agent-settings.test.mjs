// node --test agent-settings.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_ACCOUNT,
  DEFAULT_MODE,
  PROVIDERS,
  accountFor,
  accountUses,
  accountWarnings,
  claudeFolders,
  claudeFoldersReader,
  defaultChosen,
  pluginCacheRule,
  repositoryOfOrigin,
  withAccount,
  withAgentAccount,
  withRepositoryAccount,
  withoutAccount,
  MODES,
  PLUGIN_CACHE_RULE,
  appHomeFrom,
  ensurePluginCacheFile,
  folderFor,
  launchFrom,
  launchProfile,
  modeOf,
  pluginCachePath,
  settingsPath,
  pluginCacheSettingsText,
  profileArguments,
  settingsFrom,
  settingsText,
  underHome,
  withFolder,
  withProfile,
} from "./agent-settings.js";

const HOME = "C:/Users/you";

test("the person chooses among acceptEdits, auto and dontAsk; auto when nothing is set", () => {
  assert.deepEqual([...MODES], ["acceptEdits", "auto", "dontAsk"]);
  assert.equal(DEFAULT_MODE, "auto");
  const none = settingsFrom(null);
  assert.deepEqual(none, {
    folders: {},
    accounts: [],
    agentAccounts: {},
    agentModels: {},
    repositories: {},
    agents: { mode: "auto", pluginCache: false, account: null },
    entries: { mode: "auto", pluginCache: false, account: null },
  });
});

test("bypassPermissions is never a mode: a stored one reads as auto", () => {
  assert.equal(modeOf("bypassPermissions"), "auto");
  assert.equal(modeOf("default"), "auto");
  assert.equal(modeOf(undefined), "auto");
  assert.equal(modeOf("acceptEdits"), "acceptEdits");
  const read = settingsFrom('{"agents":{"mode":"bypassPermissions"},"entries":{"mode":"dontAsk","pluginCache":true}}');
  assert.equal(read.agents.mode, "auto");
  assert.deepEqual(read.entries, { mode: "dontAsk", pluginCache: true, account: null });
});

test("bypassPermissions cannot be chosen", () => {
  assert.throws(() => withProfile(settingsFrom(null), "agents", { mode: "bypassPermissions" }), /bypassPermissions/);
  assert.throws(() => withProfile(settingsFrom(null), "nobody", { mode: "auto" }), /profile/);
  const chosen = withProfile(settingsFrom(null), "entries", { mode: "auto" });
  assert.deepEqual(chosen.entries, { mode: "auto", pluginCache: false, account: null });
  assert.deepEqual(withProfile(chosen, "entries", { pluginCache: true }).entries, { mode: "auto", pluginCache: true, account: null });
});

test("a profile's flags: its mode, then the plugin-cache settings file only when it is switched on", () => {
  const file = "C:/Users/you/.config/herdr-app/backlog/plugin-cache-read.json";
  assert.deepEqual(profileArguments(undefined, { pluginCacheFile: file }), ["--permission-mode", "auto"]);
  assert.deepEqual(profileArguments({ mode: "auto", pluginCache: false }, { pluginCacheFile: file }), ["--permission-mode", "auto"]);
  assert.deepEqual(profileArguments({ mode: "acceptEdits", pluginCache: false }, { pluginCacheFile: file }), ["--permission-mode", "acceptEdits"]);
  assert.deepEqual(profileArguments({ mode: "dontAsk", pluginCache: true }, { pluginCacheFile: file }), ["--permission-mode", "dontAsk", "--settings", file]);
  assert.deepEqual(profileArguments({ mode: "bypassPermissions", pluginCache: true }), ["--permission-mode", "auto"]);
});

test("the plugin-cache settings file allows reading the plugin cache and nothing else", () => {
  assert.equal(PLUGIN_CACHE_RULE, "Read(~/.claude/plugins/cache/**)");
  assert.deepEqual(JSON.parse(pluginCacheSettingsText()), { permissions: { allow: ["Read(~/.claude/plugins/cache/**)"] } });
});

test("a stored folder is kept only when absolute and not the home folder; unreadable text is no settings", () => {
  const read = settingsFrom(JSON.stringify({ folders: { orchestrator: "D:\\Repos\\Backlog\\", "tend-brain": "C:/Users/you/", "goal-tracker": "relative/x", assistant: 7 } }), { home: HOME });
  assert.deepEqual(read.folders, { orchestrator: "D:/Repos/Backlog" });
  assert.deepEqual(settingsFrom("{not json").folders, {});
});

test("an agent's folder: the one set in the settings, else the layout's, never the home folder", () => {
  const settings = settingsFrom({ folders: { orchestrator: "D:/Repos/Backlog" } }, { home: HOME });
  assert.equal(folderFor("orchestrator", settings, "D:/Elsewhere", { home: HOME }), "D:/Repos/Backlog");
  assert.equal(folderFor("tend-brain", settings, "D:/Brain", { home: HOME }), "D:/Brain");
  assert.equal(folderFor("tend-brain", settings, "C:\\Users\\you", { home: HOME }), null);
  assert.equal(folderFor("assistant", settings, null, { home: HOME }), null);
});

test("choosing a folder refuses the home folder and a relative one; clearing it removes it", () => {
  const set = withFolder(settingsFrom(null), "assistant", "D:\\Work", { home: HOME });
  assert.equal(set.folders.assistant, "D:/Work");
  assert.throws(() => withFolder(set, "assistant", "c:/users/YOU/", { home: HOME }), /home folder/);
  assert.throws(() => withFolder(set, "assistant", "Work", { home: HOME }), /absolute/);
  assert.deepEqual(withFolder(set, "assistant", null, { home: HOME }).folders, {});
});

test("a picked drive root stays the root, never the drive-relative folder", () => {
  assert.equal(withFolder(settingsFrom(null), "assistant", "C:\\", { home: HOME }).folders.assistant, "C:/");
  assert.equal(settingsFrom({ folders: { assistant: "D:\\" } }).folders.assistant, "D:/");
  assert.equal(folderFor("orchestrator", settingsFrom(null), "E:", { home: HOME }), "E:/");
});

test("herdr's app home is $HERDR_APP_HOME when set, else ~/.config/herdr-app, as the dialog's appHome() is", () => {
  assert.equal(appHomeFrom({ HERDR_APP_HOME: "D:\\herdr\\" }, "C:\\Users\\you"), "D:/herdr");
  assert.equal(appHomeFrom({}, "C:\\Users\\you"), "C:/Users/you/.config/herdr-app");
  assert.equal(appHomeFrom({ HERDR_APP_HOME: "" }, "C:/Users/you"), "C:/Users/you/.config/herdr-app");
  assert.equal(settingsPath("D:/herdr"), "D:/herdr/backlog/agent-settings.json");
  assert.equal(pluginCachePath("D:/herdr/"), "D:/herdr/backlog/plugin-cache-read.json");
});

// A stand-in for the file system both hosts give the module: herdr's readTextFile/writeTextFile in
// a mod, node's fs in the skills' steps.
function files(initial = {}, { failWrite = false, failRead = false } = {}) {
  const held = { ...initial };
  const made = [];
  return {
    held,
    made,
    io: {
      read: async (p) => {
        if (failRead) throw new Error("EISDIR");
        return held[p] ?? null;
      },
      write: async (p, text) => {
        if (failWrite) throw new Error("EACCES");
        held[p] = text;
      },
      mkdir: async (d) => {
        made.push(d);
      },
    },
  };
}

test("a launch profile is the chosen profile of the stored settings, with the plugin-cache file written when its switch is on", async () => {
  const appHome = "D:/herdr";
  const stored = settingsText(withProfile(settingsFrom(null), "entries", { mode: "dontAsk", pluginCache: true }));
  const fs = files({ [settingsPath(appHome)]: stored });
  const entries = await launchProfile("entries", { appHome, home: HOME, ...fs.io });
  assert.deepEqual(entries, { profile: { mode: "dontAsk", pluginCache: true, account: null }, pluginCacheFile: "D:/herdr/backlog/plugin-cache-read.json", warning: null, account: DEFAULT_ACCOUNT, reason: "no account set", configDir: null, accounts: 0, defaultAccount: false });
  assert.equal(fs.held["D:/herdr/backlog/plugin-cache-read.json"], pluginCacheSettingsText());
  assert.deepEqual(fs.made, ["D:/herdr/backlog"]);
  const agents = await launchProfile("agents", { appHome, home: HOME, ...fs.io });
  assert.deepEqual(agents, { profile: { mode: "auto", pluginCache: false, account: null }, pluginCacheFile: null, warning: null, account: DEFAULT_ACCOUNT, reason: "no account set", configDir: null, accounts: 0, defaultAccount: false });
});

test("a plugin-cache file that cannot be written launches without the switch and says why, never failing the start", async () => {
  const appHome = "D:/herdr";
  const stored = settingsText(withProfile(settingsFrom(null), "entries", { mode: "auto", pluginCache: true }));
  const fs = files({ [settingsPath(appHome)]: stored }, { failWrite: true });
  const got = await launchProfile("entries", { appHome, home: HOME, ...fs.io });
  assert.deepEqual(got.profile, { mode: "auto", pluginCache: true, account: null });
  assert.equal(got.pluginCacheFile, null);
  assert.match(got.warning, /plugin-cache.*EACCES/);
  assert.deepEqual(profileArguments(got.profile, { pluginCacheFile: got.pluginCacheFile }), ["--permission-mode", "auto"]);
});

test("unreadable settings launch with the defaults", async () => {
  const got = await launchProfile("entries", { appHome: "D:/herdr", home: HOME, ...files({}, { failRead: true }).io });
  assert.deepEqual(got, { profile: { mode: "auto", pluginCache: false, account: null }, pluginCacheFile: null, warning: null, account: DEFAULT_ACCOUNT, reason: "no account set", configDir: null, accounts: 0, defaultAccount: false });
});

test("the plugin-cache file is left alone when it already says what it should", async () => {
  const fs = files({ "D:/herdr/backlog/plugin-cache-read.json": pluginCacheSettingsText() });
  fs.io.write = async () => assert.fail("rewritten");
  assert.equal(await ensurePluginCacheFile({ appHome: "D:/herdr", ...fs.io }), "D:/herdr/backlog/plugin-cache-read.json");
});

// node's fs as the skills' steps hand it over, over an in-memory folder.
function nodeFs(initial = {}, { failWrite = false } = {}) {
  const held = { ...initial };
  return {
    held,
    fs: {
      existsSync: (p) => p in held,
      readFileSync: (p) => held[p],
      writeFileSync: (p, text) => {
        if (failWrite) throw new Error("EACCES");
        held[p] = text;
      },
      mkdirSync: () => {},
    },
  };
}

test("a node step launches with the profile stored under $HERDR_APP_HOME, through node's fs", async () => {
  const stored = settingsText(withProfile(settingsFrom(null), "entries", { mode: "dontAsk", pluginCache: true }));
  const { held, fs } = nodeFs({ "D:/herdr/backlog/agent-settings.json": stored });
  const warned = [];
  const got = await launchFrom("entries", { env: { HERDR_APP_HOME: "D:\\herdr" }, homeDir: "C:\\Users\\you", fs, warn: (m) => warned.push(m) });
  assert.deepEqual(got, { profile: { mode: "dontAsk", pluginCache: true, account: null }, pluginCacheFile: "D:/herdr/backlog/plugin-cache-read.json", warning: null, account: DEFAULT_ACCOUNT, reason: "no account set", configDir: null, accounts: 0, defaultAccount: false });
  assert.equal(held["D:/herdr/backlog/plugin-cache-read.json"], pluginCacheSettingsText());
  assert.deepEqual(warned, []);
});

test("a node step that cannot write the plugin-cache file says so and launches without it", async () => {
  const stored = settingsText(withProfile(settingsFrom(null), "entries", { pluginCache: true }));
  const { fs } = nodeFs({ "C:/Users/you/.config/herdr-app/backlog/agent-settings.json": stored }, { failWrite: true });
  const warned = [];
  const got = await launchFrom("entries", { env: {}, homeDir: "C:/Users/you", fs, warn: (m) => warned.push(m) });
  assert.equal(got.pluginCacheFile, null);
  assert.equal(warned.length, 1);
  assert.match(warned[0], /EACCES/);
});

test("settings round-trip through their stored text", () => {
  const settings = withProfile(withFolder(settingsFrom(null), "orchestrator", "D:/Repos/Backlog", { home: HOME }), "agents", { mode: "dontAsk", pluginCache: true });
  assert.deepEqual(settingsFrom(settingsText(settings), { home: HOME }), settings);
});

// ── Accounts: each a Claude config folder (CLAUDE_CONFIG_DIR) the launcher starts Claude under ──

const WORK = { id: "work", name: "Work", provider: "claude", configDir: "D:/claude-work" };
const withWork = () => settingsFrom({ accounts: [WORK] }, { home: HOME });

test("Default is the absence of every account: no folder, so no CLAUDE_CONFIG_DIR", () => {
  assert.deepEqual(DEFAULT_ACCOUNT, { id: "default", name: "Default", provider: "claude", configDir: null });
  assert.deepEqual([...PROVIDERS], ["claude"]);
});

test("a stored account is kept only with a kebab id, a name, a provider that can launch and an absolute folder other than ~/.claude", () => {
  const read = settingsFrom({
    accounts: [
      { id: "work", name: " Work ", provider: "claude", configDir: "D:\\claude-work\\" },
      { id: "Bad Id", name: "x", provider: "claude", configDir: "D:/x" },
      { id: "no-name", name: "  ", provider: "claude", configDir: "D:/y" },
      { id: "codex", name: "Codex", provider: "codex", configDir: "D:/codex" },
      { id: "relative", name: "Rel", provider: "claude", configDir: "claude-rel" },
      { id: "home-claude", name: "Home", provider: "claude", configDir: "C:\\Users\\you\\.claude" },
      { id: "default", name: "Reserved", provider: "claude", configDir: "D:/z" },
      { id: "work", name: "Second work", provider: "claude", configDir: "D:/other" },
    ],
  }, { home: HOME });
  assert.deepEqual(read.accounts, [{ id: "work", name: "Work", provider: "claude", configDir: "D:/claude-work" }]);
});

test("a choice naming an account that is not kept reads as no choice", () => {
  const read = settingsFrom({
    accounts: [WORK],
    agentAccounts: { orchestrator: "work", "tend-brain": "gone", "goal-tracker": "default" },
    repositories: { "JSdotNet/Backlog": "work", "JSdotNet/Other": "gone", "not a repo": "work" },
    agents: { account: "gone" },
    entries: { account: "work" },
  }, { home: HOME });
  assert.deepEqual(read.agentAccounts, { orchestrator: "work", "goal-tracker": "default" });
  assert.deepEqual(read.repositories, { "JSdotNet/Backlog": "work" });
  assert.equal(read.agents.account, null);
  assert.equal(read.entries.account, "work");
});

test("adding an account derives its id from its name; renaming keeps the id; a bad one is refused", () => {
  const added = withAccount(settingsFrom(null), { name: "Second Account", configDir: "D:\\claude-two" }, { home: HOME });
  assert.deepEqual(added.accounts, [{ id: "second-account", name: "Second Account", provider: "claude", configDir: "D:/claude-two" }]);
  const again = withAccount(added, { name: "Second account", configDir: "D:/claude-three" }, { home: HOME });
  assert.deepEqual(again.accounts.map((a) => a.id), ["second-account", "second-account-2"]);
  const renamed = withAccount(added, { id: "second-account", name: "Two" }, { home: HOME });
  assert.deepEqual(renamed.accounts, [{ id: "second-account", name: "Two", provider: "claude", configDir: "D:/claude-two" }]);
  assert.throws(() => withAccount(added, { name: "Home", configDir: "c:/users/you/.claude/" }, { home: HOME }), /~\/\.claude/);
  assert.throws(() => withAccount(added, { name: "Rel", configDir: "x" }, { home: HOME }), /absolute/);
  assert.throws(() => withAccount(added, { name: "  ", configDir: "D:/n" }, { home: HOME }), /name/);
  assert.throws(() => withAccount(added, { name: "Codex", provider: "codex", configDir: "D:/c" }, { home: HOME }), /codex/);
});

test("removing an account clears every choice of it, so those fall back to their default, and says which", () => {
  let s = withWork();
  s = withAgentAccount(s, "orchestrator", "work");
  s = withAgentAccount(s, "entries", "work");
  s = withRepositoryAccount(s, "JSdotNet/Backlog", "work");
  assert.deepEqual(accountUses(s, "work"), ["orchestrator", "entries", "JSdotNet/Backlog"]);
  const removed = withoutAccount(s, "work");
  assert.deepEqual(removed.accounts, []);
  assert.deepEqual(removed.agentAccounts, {});
  assert.deepEqual(removed.repositories, {});
  assert.equal(removed.entries.account, null);
  assert.equal(accountFor("orchestrator", removed).account, DEFAULT_ACCOUNT);
});

test("choosing an account refuses one that does not exist; null clears the choice", () => {
  const s = withWork();
  assert.throws(() => withAgentAccount(s, "orchestrator", "gone"), /gone/);
  assert.throws(() => withRepositoryAccount(s, "not a repo", "work"), /owner\/name/);
  assert.deepEqual(withAgentAccount(withAgentAccount(s, "assistant", "work"), "assistant", null).agentAccounts, {});
  assert.deepEqual(withRepositoryAccount(withRepositoryAccount(s, "a/b", "work"), "a/b", null).repositories, {});
  assert.equal(withAgentAccount(s, "agents", "default").agents.account, "default");
});

test("a long-running agent runs under its own account, else the long-running agents' account, else Default", () => {
  let s = withWork();
  assert.deepEqual(accountFor("orchestrator", s), { account: DEFAULT_ACCOUNT, reason: "no account set" });
  s = withAgentAccount(s, "agents", "work");
  assert.deepEqual(accountFor("tend-brain", s), { account: WORK, reason: "long-running agents' account" });
  s = withAgentAccount(s, "tend-brain", "default");
  assert.deepEqual(accountFor("tend-brain", s), { account: DEFAULT_ACCOUNT, reason: "set for tend-brain" });
});

test("a project manager runs under its repository's account, else the long-running agents' account", () => {
  let s = withAgentAccount(withWork(), "agents", "work");
  assert.deepEqual(accountFor("project-manager", s, { repository: "JSdotNet/Backlog" }), { account: WORK, reason: "long-running agents' account" });
  s = withRepositoryAccount(s, "JSdotNet/Backlog", "default");
  assert.deepEqual(accountFor("project-manager", s, { repository: "jsdotnet/backlog" }), { account: DEFAULT_ACCOUNT, reason: "repository JSdotNet/Backlog" });
});

test("an entry session runs under its repository's account, else the plan session's, else the entry sessions' account", () => {
  const other = { id: "other", name: "Other", provider: "claude", configDir: "E:/claude-other" };
  let s = withAgentAccount(settingsFrom({ accounts: [WORK, other] }, { home: HOME }), "entries", "other");
  assert.deepEqual(accountFor("entries", s, { repository: "JSdotNet/Backlog" }), { account: other, reason: "entry sessions' account" });
  assert.deepEqual(accountFor("entries", s, { repository: "JSdotNet/Backlog", inherited: "D:\\claude-work\\" }), { account: WORK, reason: "plan session's account" });
  // A config folder no account names is not inherited: the plan session's own launch is not this file's.
  assert.deepEqual(accountFor("entries", s, { inherited: "D:/elsewhere" }), { account: other, reason: "entry sessions' account" });
  s = withRepositoryAccount(s, "JSdotNet/Backlog", "work");
  assert.deepEqual(accountFor("entries", s, { repository: "JSdotNet/Backlog", inherited: "E:/claude-other" }), { account: WORK, reason: "repository JSdotNet/Backlog" });
});

test("an account adds --config-dir before the mode; Default adds nothing", () => {
  const file = "D:/herdr/backlog/plugin-cache-read-work.json";
  assert.deepEqual(profileArguments({ mode: "auto", pluginCache: true }, { pluginCacheFile: file, configDir: "D:/claude-work" }), ["--config-dir", "D:/claude-work", "--permission-mode", "auto", "--settings", file]);
  assert.deepEqual(profileArguments({ mode: "auto" }, { configDir: null }), ["--permission-mode", "auto"]);
});

test("an account's plugin-cache file allows reading that account's plugin cache, in a file of its own", () => {
  assert.equal(pluginCacheRule(DEFAULT_ACCOUNT, { home: HOME }), PLUGIN_CACHE_RULE);
  assert.equal(pluginCacheRule(WORK, { home: HOME }), "Read(//d/claude-work/plugins/cache/**)");
  assert.equal(pluginCacheRule({ ...WORK, configDir: "C:\\Users\\you\\.claude-work" }, { home: HOME }), "Read(~/.claude-work/plugins/cache/**)");
  assert.equal(pluginCacheRule({ ...WORK, configDir: "/home/you/claude-work" }, { home: "/home/me" }), "Read(//home/you/claude-work/plugins/cache/**)");
  assert.deepEqual(JSON.parse(pluginCacheSettingsText(WORK, { home: HOME })), { permissions: { allow: ["Read(//d/claude-work/plugins/cache/**)"] } });
  assert.equal(pluginCachePath("D:/herdr", WORK), "D:/herdr/backlog/plugin-cache-read-work.json");
  assert.equal(pluginCachePath("D:/herdr", DEFAULT_ACCOUNT), "D:/herdr/backlog/plugin-cache-read.json");
});

test("a launch under an account names its folder and writes that account's plugin-cache file", async () => {
  const appHome = "D:/herdr";
  let s = withProfile(withWork(), "entries", { pluginCache: true });
  s = withRepositoryAccount(s, "JSdotNet/Backlog", "work");
  const fs = files({ [settingsPath(appHome)]: settingsText(s) });
  const got = await launchProfile("entries", { appHome, home: HOME, ...fs.io, repository: "JSdotNet/Backlog" });
  assert.equal(got.configDir, "D:/claude-work");
  assert.equal(got.reason, "repository JSdotNet/Backlog");
  assert.equal(got.pluginCacheFile, "D:/herdr/backlog/plugin-cache-read-work.json");
  assert.equal(fs.held["D:/herdr/backlog/plugin-cache-read-work.json"], pluginCacheSettingsText(WORK, { home: HOME }));
  const pm = await launchProfile("agents", { appHome, home: HOME, ...fs.io, who: "project-manager", repository: "JSdotNet/Backlog" });
  assert.equal(pm.configDir, "D:/claude-work");
  const node = nodeFs({ "D:/herdr/backlog/agent-settings.json": settingsText(s) });
  const step = await launchFrom("entries", { env: { HERDR_APP_HOME: "D:/herdr", CLAUDE_CONFIG_DIR: "D:/claude-work" }, homeDir: HOME, fs: node.fs, inherited: "D:/claude-work" });
  assert.equal(step.configDir, "D:/claude-work");
  assert.equal(step.reason, "plan session's account");
});

test("with no account stored every launch is today's: no --config-dir, today's plugin-cache file", async () => {
  const appHome = "D:/herdr";
  const s = withProfile(settingsFrom(null), "entries", { pluginCache: true });
  const fs = files({ [settingsPath(appHome)]: settingsText(s) });
  const got = await launchProfile("entries", { appHome, home: HOME, ...fs.io, repository: "JSdotNet/Backlog", inherited: "D:/claude-work" });
  assert.deepEqual(profileArguments(got.profile, { pluginCacheFile: got.pluginCacheFile, configDir: got.configDir }), ["--permission-mode", "auto", "--settings", "D:/herdr/backlog/plugin-cache-read.json"]);
});

// An account whose folder is under the home folder, the only place herdr lets a mod read.
const HOME_WORK = { id: "home-work", name: "Home work", provider: "claude", configDir: "C:/Users/you/.claude-work" };
const withHomeWork = () => settingsFrom({ accounts: [HOME_WORK] }, { home: HOME });

test("a folder is under the home folder when it sits inside it, whatever its case or slashes; home itself is not", () => {
  assert.equal(underHome("C:/Users/you/.claude-work", HOME), true);
  assert.equal(underHome("c:\\users\\YOU\\.claude-work\\", "C:\\Users\\you\\"), true);
  assert.equal(underHome("C:/Users/you", HOME), false);
  assert.equal(underHome("C:/Users/your-other", HOME), false);
  assert.equal(underHome("D:/claude-work", HOME), false);
  assert.equal(underHome("/home/me/.claude-work", "/home/me"), true);
  assert.equal(underHome("D:/claude-work", null), false);
  assert.equal(underHome(null, HOME), false);
});

test("the Claude folders a transcript may be under: ~/.claude, then every account's", () => {
  assert.deepEqual(claudeFolders(settingsFrom(null), "C:\\Users\\you"), ["C:/Users/you/.claude"]);
  assert.deepEqual(claudeFolders(withHomeWork(), HOME), ["C:/Users/you/.claude", "C:/Users/you/.claude-work"]);
  assert.deepEqual(claudeFolders(null, HOME), ["C:/Users/you/.claude"]);
});

test("an account folder outside the home folder is a Claude folder too: claude-files.js reads it", () => {
  assert.deepEqual(claudeFolders(withWork(), HOME), ["C:/Users/you/.claude", "D:/claude-work"]);
  const both = settingsFrom({ accounts: [WORK, HOME_WORK] }, { home: HOME });
  assert.deepEqual(claudeFolders(both, HOME), ["C:/Users/you/.claude", "D:/claude-work", "C:/Users/you/.claude-work"]);
});

test("an account's folder is warned about when it has no login or no backlog-herdr plugin", () => {
  const installed = JSON.stringify({ version: 2, plugins: { "backlog-herdr@jsdotnet-backlog": [{ scope: "user" }] } });
  assert.deepEqual(accountWarnings({ credentials: true, installedText: installed }), []);
  assert.deepEqual(accountWarnings({ credentials: false, installedText: installed }), ["no login (.credentials.json)"]);
  assert.deepEqual(accountWarnings({ credentials: true, installedText: null }), ["no backlog-herdr plugin installed"]);
  assert.deepEqual(accountWarnings({ credentials: true, installedText: "{not json" }), ["no backlog-herdr plugin installed"]);
});

test("a folder is logged in when its .claude.json names an oauthAccount, whatever holds the credentials", () => {
  const installed = JSON.stringify({ plugins: { "backlog-herdr@jsdotnet-backlog": [] } });
  const claudeJson = JSON.stringify({ oauthAccount: { emailAddress: "you@example.com" } });
  assert.deepEqual(accountWarnings({ credentials: false, claudeJson, installedText: installed }), []);
  assert.deepEqual(accountWarnings({ credentials: false, claudeJson: "{not json", installedText: installed }), ["no login (.credentials.json)"]);
  assert.deepEqual(accountWarnings({ credentials: false, claudeJson: "{}", installedText: installed, platform: "win32" }), ["no login (.credentials.json)"]);
});

test("on macOS a folder with neither signal is not called logged out: the keychain is not checked", () => {
  const installed = JSON.stringify({ plugins: { "backlog-herdr@jsdotnet-backlog": [] } });
  assert.deepEqual(accountWarnings({ credentials: false, claudeJson: null, installedText: installed, platform: "darwin" }), ["login not checked (macOS keeps it in the keychain)"]);
  assert.deepEqual(accountWarnings({ credentials: false, claudeJson: JSON.stringify({ oauthAccount: {} }), installedText: installed, platform: "darwin" }), []);
});

test("accounts round-trip through their stored text", () => {
  let s = withAccount(settingsFrom(null), { name: "Work", configDir: "D:/claude-work" }, { home: HOME });
  s = withAgentAccount(withRepositoryAccount(s, "JSdotNet/Backlog", "work"), "orchestrator", "work");
  assert.deepEqual(settingsFrom(settingsText(s), { home: HOME }), s);
});

test("a clone's repository, for its account, is the owner/name of its GitHub origin", () => {
  assert.equal(repositoryOfOrigin("https://github.com/JSdotNet/Backlog.git\n"), "JSdotNet/Backlog");
  assert.equal(repositoryOfOrigin("git@github.com:JSdotNet/Backlog.git"), "JSdotNet/Backlog");
  assert.equal(repositoryOfOrigin("git@github.com-work:JSdotNet/Backlog.git"), "JSdotNet/Backlog");
  assert.equal(repositoryOfOrigin("ssh://git@github.com-work/JSdotNet/Backlog"), "JSdotNet/Backlog");
  assert.equal(repositoryOfOrigin("https://example.com/x/y"), null);
  assert.equal(repositoryOfOrigin(null), null);
});

test("an explicit Default while accounts exist adds the launcher's --default-account; a Default by absence adds nothing", async () => {
  assert.deepEqual(profileArguments({ mode: "auto" }, { defaultAccount: true }), ["--default-account", "--permission-mode", "auto"]);
  assert.deepEqual(profileArguments({ mode: "auto" }, { defaultAccount: true, configDir: "D:/claude-work" }), ["--config-dir", "D:/claude-work", "--permission-mode", "auto"]);
  const appHome = "D:/herdr";
  const launch = async (s, given = {}) => launchProfile("entries", { appHome, home: HOME, ...files({ [settingsPath(appHome)]: settingsText(s) }).io, ...given });
  const chosen = await launch(withRepositoryAccount(withWork(), "JSdotNet/Backlog", "default"), { repository: "JSdotNet/Backlog" });
  assert.equal(chosen.defaultAccount, true);
  assert.equal(chosen.accounts, 1);
  const absent = await launch(withWork());
  assert.equal(absent.defaultAccount, false);
  assert.equal(absent.accounts, 1);
  const none = await launch(withAgentAccount(settingsFrom(null), "entries", "default"));
  assert.equal(none.defaultAccount, false);
  assert.equal(none.accounts, 0);
  assert.deepEqual(profileArguments(none.profile, { configDir: none.configDir, defaultAccount: none.defaultAccount }), ["--permission-mode", "auto"]);
});

test("the Claude folders reader reads the settings at most once a window, then again", async () => {
  let text = settingsText(settingsFrom(null));
  let reads = 0;
  let clock = 1_000;
  const folders = claudeFoldersReader({ appHome: "D:/herdr", home: HOME, read: async (p) => (reads++, p === settingsPath("D:/herdr") ? text : null), now: () => clock, ttl: 30_000 });
  assert.deepEqual(await folders(), ["C:/Users/you/.claude"]);
  text = settingsText(withHomeWork());
  clock += 29_000;
  assert.deepEqual(await folders(), ["C:/Users/you/.claude"]);
  assert.equal(reads, 1);
  clock += 2_000;
  assert.deepEqual(await folders(), ["C:/Users/you/.claude", "C:/Users/you/.claude-work"]);
  assert.equal(reads, 2);
  const lazy = claudeFoldersReader({ appHome: () => "D:/herdr", home: HOME, read: async (p) => (p === settingsPath("D:/herdr") ? settingsText(withHomeWork()) : null) });
  assert.deepEqual(await lazy(), ["C:/Users/you/.claude", "C:/Users/you/.claude-work"]);
  const failing = claudeFoldersReader({ appHome: "D:/herdr", home: HOME, read: async () => { throw new Error("EACCES"); } });
  assert.deepEqual(await failing(), ["C:/Users/you/.claude"]);
});

test("Default is chosen on purpose only when accounts exist and something named it", () => {
  const s = withWork();
  assert.equal(defaultChosen(s, { account: DEFAULT_ACCOUNT, reason: "set for orchestrator" }), true);
  assert.equal(defaultChosen(s, { account: DEFAULT_ACCOUNT, reason: "no account set" }), false);
  assert.equal(defaultChosen(s, { account: WORK, reason: "set for orchestrator" }), false);
  assert.equal(defaultChosen(settingsFrom(null), { account: DEFAULT_ACCOUNT, reason: "set for orchestrator" }), false);
});

test("Default picked on a profile is kept as \"default\" and counts as chosen; a cleared profile does not", () => {
  for (const [which, who] of [["agents", "orchestrator"], ["entries", "entries"]]) {
    const picked = settingsFrom(settingsText(withAgentAccount(withWork(), which, DEFAULT_ACCOUNT.id)), { home: HOME });
    assert.equal(picked[which].account, "default");
    assert.equal(defaultChosen(picked, accountFor(who, picked)), true);
    const cleared = withAgentAccount(withWork(), which, null);
    assert.equal(defaultChosen(cleared, accountFor(who, cleared)), false);
  }
});

test("an agent's model and effort: one of the offered aliases and levels each, else none, kept through a save", async () => {
  const { EFFORTS, MODELS, modelArguments, settingsText, withAgentModel } = await import("./agent-settings.js");
  assert.deepEqual(MODELS, ["opus", "fable", "sonnet", "haiku"]);
  assert.deepEqual(EFFORTS, ["low", "medium", "high", "xhigh", "max"]);
  const read = settingsFrom({ agentModels: { orchestrator: { model: "opus", effort: "medium" }, "tend-brain": { model: "gpt-5", effort: "huge" }, agents: { model: "opus" } } });
  assert.deepEqual(read.agentModels, { orchestrator: { model: "opus", effort: "medium" } });
  assert.deepEqual(settingsFrom(settingsText(read)).agentModels, read.agentModels);
  assert.deepEqual(settingsFrom({}).agentModels, {});
  let s = withAgentModel(settingsFrom({}), "assistant", { model: "sonnet" });
  s = withAgentModel(s, "assistant", { effort: "high" });
  assert.deepEqual(s.agentModels, { assistant: { model: "sonnet", effort: "high" } });
  assert.deepEqual(modelArguments(s, "assistant"), ["--model", "sonnet", "--effort", "high"]);
  s = withAgentModel(s, "assistant", { model: null });
  assert.deepEqual(modelArguments(s, "assistant"), ["--effort", "high"]);
  assert.deepEqual(withAgentModel(s, "assistant", { effort: null }).agentModels, {});
  assert.deepEqual(modelArguments(s, "orchestrator"), []);
  assert.throws(() => withAgentModel(s, "assistant", { model: "claude-opus-5-5" }), /not a model/);
  assert.throws(() => withAgentModel(s, "assistant", { effort: "ultra" }), /not an effort/);
  assert.throws(() => withAgentModel(s, "agents", { model: "opus" }), /No agent/);
});
