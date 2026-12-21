// node --test installed-plugins.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { agentsFrom } from "./agents.js";
import { settingsFrom } from "./agent-settings.js";
import { claudeFolderOf, installedAnywhere, installedFor, pluginInstalled, pluginListed, shownAgents } from "./installed-plugins.js";

const HOME = "C:/Users/you";
const listing = (plugins) => JSON.stringify({ version: 2, plugins });

test("a plugin is installed when installed_plugins.json lists an install of it, from any marketplace", () => {
  assert.equal(pluginInstalled(listing({ "backlog-tools@jsdotnet-backlog": [{ scope: "user", installPath: "C:/x" }] }), "backlog-tools"), true);
  assert.equal(pluginInstalled(listing({ "backlog-tools@elsewhere": [{ scope: "project" }] }), "backlog-tools"), true);
  assert.equal(pluginInstalled(listing({ "backlog-tools@jsdotnet-backlog": [] }), "backlog-tools"), false, "no install left");
  assert.equal(pluginInstalled(listing({ "backlog-tools-extra@m": [{}] }), "backlog-tools"), false, "another plugin's name");
  assert.equal(pluginInstalled(listing({ "backlog-herdr@jsdotnet-backlog": [{}] }), "backlog-tools"), false);
  assert.equal(pluginInstalled(null, "backlog-tools"), false, "no file");
  assert.equal(pluginInstalled("{ not json", "backlog-tools"), false, "unreadable");
  assert.equal(pluginInstalled(`\uFEFF${listing({ "backlog-tools@m": [{}] })}`, "backlog-tools"), true, "a byte-order mark");
  assert.equal(pluginListed(listing({}), "backlog-tools"), false, "a file that lists other plugins says no");
  assert.equal(pluginListed(null, "backlog-tools"), null, "no file says nothing");
  assert.equal(pluginListed('{"plugins": {"backlog-tools@m": [', "backlog-tools"), null, "a half-written file says nothing");
  assert.equal(pluginListed('{"version": 2}', "backlog-tools"), null);
});

test("an agent's Claude folder is its account's, ~/.claude for Default", () => {
  const accounts = [{ id: "work", name: "Work", provider: "claude", configDir: "D:/claude-work" }];
  const settings = settingsFrom({ accounts, agentAccounts: { "tend-brain": "work" } }, { home: HOME });
  assert.equal(claudeFolderOf("tend-brain", settings, HOME), "D:/claude-work");
  assert.equal(claudeFolderOf("goal-tracker", settings, HOME), `${HOME}/.claude`);
  assert.equal(claudeFolderOf("goal-tracker", settingsFrom(null), "C:\\Users\\you\\"), `${HOME}/.claude`);
});

test("installedFor reads each requiring agent's own Claude folder; a read that fails reads as not installed", async () => {
  const accounts = [{ id: "work", name: "Work", provider: "claude", configDir: "D:/claude-work" }];
  const settings = settingsFrom({ accounts, agentAccounts: { "goal-tracker": "work" } }, { home: HOME });
  const files = { [`${HOME}/.claude/plugins/installed_plugins.json`]: listing({ "backlog-tools@jsdotnet-backlog": [{}] }) };
  const asked = [];
  const readText = (file) => {
    asked.push(file);
    if (file.startsWith("D:/")) throw new Error("denied");
    return files[file] ?? null;
  };
  const got = await installedFor(agentsFrom(), settings, { home: HOME, readText });
  assert.deepEqual([...got], [["orchestrator", false], ["tend-brain", true]], "the Goal tracker's read failed: unknown, so no row yet");
  assert.deepEqual(asked, [`${HOME}/.claude/plugins/installed_plugins.json`, `${HOME}/.claude/plugins/installed_plugins.json`, "D:/claude-work/plugins/installed_plugins.json"]);
  assert.deepEqual([...(await installedFor(agentsFrom(), settings, { home: HOME, readText: async () => null }))], []);
});

test("installedFor keeps the earlier answer when a read says nothing, and changes it only on a file that lists", async () => {
  const before = new Map([["tend-brain", true], ["goal-tracker", true]]);
  const settings = settingsFrom(null);
  const failing = await installedFor(agentsFrom(), settings, { home: HOME, readText: () => '{"plugins": {', previous: before });
  assert.deepEqual([...failing], [["tend-brain", true], ["goal-tracker", true]], "a half-written file hides no row");
  const removed = await installedFor(agentsFrom(), settings, { home: HOME, readText: () => listing({ "backlog-herdr@m": [{}] }), previous: before });
  assert.deepEqual([...removed], [["orchestrator", true], ["tend-brain", false], ["goal-tracker", false]], "uninstalled: the rows go");
});

test("installedAnywhere: installed in any of the folders, so the settings dialog can still move an agent to the account that has it", async () => {
  const files = { "D:/claude-work/plugins/installed_plugins.json": listing({ "backlog-tools@jsdotnet-backlog": [{}] }) };
  const readText = (file) => {
    if (file.startsWith("E:/")) throw new Error("denied");
    return files[file] ?? null;
  };
  assert.deepEqual([...(await installedAnywhere(agentsFrom(), [`${HOME}/.claude`, "E:/x", "D:/claude-work"], { readText }))], [["orchestrator", false], ["tend-brain", true], ["goal-tracker", true]]);
  assert.deepEqual([...(await installedAnywhere(agentsFrom(), [`${HOME}/.claude`, "E:/x"], { readText }))], [["orchestrator", false], ["tend-brain", false], ["goal-tracker", false]]);
  assert.deepEqual([...(await installedAnywhere(agentsFrom(), [], { readText }))], [["orchestrator", false], ["tend-brain", false], ["goal-tracker", false]]);
});

test("a row shows only while the plugin its agent needs is installed where it starts; not known yet reads as not installed", () => {
  const all = agentsFrom();
  const keys = (list) => list.map((a) => a.key);
  assert.deepEqual(keys(shownAgents(all, new Map([["orchestrator", true], ["tend-brain", true], ["goal-tracker", true]]))), ["orchestrator", "tend-brain", "goal-tracker", "assistant"]);
  assert.deepEqual(keys(shownAgents(all, new Map([["orchestrator", true], ["tend-brain", false], ["goal-tracker", false]]))), ["orchestrator", "assistant"]);
  assert.deepEqual(keys(shownAgents(all, new Map())), ["assistant"]);
  assert.deepEqual(keys(shownAgents(all, null)), ["assistant"]);
  assert.deepEqual(keys(shownAgents(all, new Map([["orchestrator", false], ["goal-tracker", true]]))), ["goal-tracker", "assistant"]);
  assert.deepEqual(keys(shownAgents(all, new Map([["tend-brain", false]]), (a) => a.key === "tend-brain")), ["tend-brain", "assistant"], "a running agent keeps its row and its Stop");
});

test("the Agents mod draws and commands only the shown agents, reading each one's installed_plugins.json", () => {
  const main = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "main.js"), "utf8");
  assert.match(main, /shownAgents\(agentsFrom\(props\(\)\?\.agents\), this\.installed, \(a\) => Boolean\(terminalOf\(a\.key, terminals\(\)\)\)\)/);
  assert.match(main, /installedFor\(agentsFrom\(props\(\)\?\.agents\), settings, \{ home: home\(\), readText: claudeFs\.readText, previous: this\.installed \}\)/);
});
