// node --test agent-settings.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_MODE,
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
  withFolder,
  withProfile,
} from "./agent-settings.js";

const HOME = "C:/Users/you";

test("the person chooses among acceptEdits, auto and dontAsk; acceptEdits when nothing is set", () => {
  assert.deepEqual([...MODES], ["acceptEdits", "auto", "dontAsk"]);
  assert.equal(DEFAULT_MODE, "acceptEdits");
  const none = settingsFrom(null);
  assert.deepEqual(none, { folders: {}, agents: { mode: "acceptEdits", pluginCache: false }, entries: { mode: "acceptEdits", pluginCache: false } });
});

test("bypassPermissions is never a mode: a stored one reads as acceptEdits", () => {
  assert.equal(modeOf("bypassPermissions"), "acceptEdits");
  assert.equal(modeOf("default"), "acceptEdits");
  assert.equal(modeOf(undefined), "acceptEdits");
  const read = settingsFrom('{"agents":{"mode":"bypassPermissions"},"entries":{"mode":"dontAsk","pluginCache":true}}');
  assert.equal(read.agents.mode, "acceptEdits");
  assert.deepEqual(read.entries, { mode: "dontAsk", pluginCache: true });
});

test("bypassPermissions cannot be chosen", () => {
  assert.throws(() => withProfile(settingsFrom(null), "agents", { mode: "bypassPermissions" }), /bypassPermissions/);
  assert.throws(() => withProfile(settingsFrom(null), "nobody", { mode: "auto" }), /profile/);
  const chosen = withProfile(settingsFrom(null), "entries", { mode: "auto" });
  assert.deepEqual(chosen.entries, { mode: "auto", pluginCache: false });
  assert.deepEqual(withProfile(chosen, "entries", { pluginCache: true }).entries, { mode: "auto", pluginCache: true });
});

test("a profile's flags: its mode, then the plugin-cache settings file only when it is switched on", () => {
  const file = "C:/Users/you/.config/herdr-app/backlog/plugin-cache-read.json";
  assert.deepEqual(profileArguments(undefined, { pluginCacheFile: file }), ["--permission-mode", "acceptEdits"]);
  assert.deepEqual(profileArguments({ mode: "auto", pluginCache: false }, { pluginCacheFile: file }), ["--permission-mode", "auto"]);
  assert.deepEqual(profileArguments({ mode: "dontAsk", pluginCache: true }, { pluginCacheFile: file }), ["--permission-mode", "dontAsk", "--settings", file]);
  assert.deepEqual(profileArguments({ mode: "bypassPermissions", pluginCache: true }), ["--permission-mode", "acceptEdits"]);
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
  assert.deepEqual(entries, { profile: { mode: "dontAsk", pluginCache: true }, pluginCacheFile: "D:/herdr/backlog/plugin-cache-read.json", warning: null });
  assert.equal(fs.held["D:/herdr/backlog/plugin-cache-read.json"], pluginCacheSettingsText());
  assert.deepEqual(fs.made, ["D:/herdr/backlog"]);
  const agents = await launchProfile("agents", { appHome, home: HOME, ...fs.io });
  assert.deepEqual(agents, { profile: { mode: "acceptEdits", pluginCache: false }, pluginCacheFile: null, warning: null });
});

test("a plugin-cache file that cannot be written launches without the switch and says why, never failing the start", async () => {
  const appHome = "D:/herdr";
  const stored = settingsText(withProfile(settingsFrom(null), "entries", { mode: "auto", pluginCache: true }));
  const fs = files({ [settingsPath(appHome)]: stored }, { failWrite: true });
  const got = await launchProfile("entries", { appHome, home: HOME, ...fs.io });
  assert.deepEqual(got.profile, { mode: "auto", pluginCache: true });
  assert.equal(got.pluginCacheFile, null);
  assert.match(got.warning, /plugin-cache.*EACCES/);
  assert.deepEqual(profileArguments(got.profile, { pluginCacheFile: got.pluginCacheFile }), ["--permission-mode", "auto"]);
});

test("unreadable settings launch with the defaults", async () => {
  const got = await launchProfile("entries", { appHome: "D:/herdr", home: HOME, ...files({}, { failRead: true }).io });
  assert.deepEqual(got, { profile: { mode: "acceptEdits", pluginCache: false }, pluginCacheFile: null, warning: null });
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
  assert.deepEqual(got, { profile: { mode: "dontAsk", pluginCache: true }, pluginCacheFile: "D:/herdr/backlog/plugin-cache-read.json", warning: null });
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
