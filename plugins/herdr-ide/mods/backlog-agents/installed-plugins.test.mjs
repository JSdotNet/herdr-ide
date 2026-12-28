// node --test installed-plugins.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { agentsFrom } from "./agents.js";
import { settingsFrom } from "./agent-settings.js";
import { claudeFolderOf, foundOf, installedAnywhere, installedFor, shownAgents, skillFinder, skillWarning, startProblem } from "./installed-plugins.js";
import { skillsFrom } from "./sources-settings.js";

const HOME = "C:/Users/you";
const FOLDER = `${HOME}/.claude`;
const LISTING = `${FOLDER}/plugins/installed_plugins.json`;
const listing = (plugins) => JSON.stringify({ version: 2, plugins });
const at = (...ids) => listing(Object.fromEntries(ids.map((id) => [id, [{ scope: "user", installPath: `C:\\cache\\${id}` }]])));
const skillFile = (id, skill) => `C:/cache/${id}/skills/${skill}/SKILL.md`;
// A disk of these texts; a value of null is a file that is there and not read.
const disk = (files, asked = []) => ({
  readText: async (file) => { asked.push(file); return files[file] ?? null; },
  exists: async (file) => file in files,
});
const find = (skill, files) => skillFinder(disk(files))(skill, FOLDER);
const TOOLS = "backlog-tools@jsdotnet-backlog", HERDR = "backlog-herdr@jsdotnet-backlog";
const tools = { [LISTING]: at(TOOLS), [skillFile(TOOLS, "tend-brain")]: "", [skillFile(TOOLS, "track-goals")]: "" };

test("a plugin's skill is found in an install that holds its SKILL.md, from any marketplace", async () => {
  assert.equal(await find("backlog-tools:tend-brain", tools), true);
  assert.equal(await find("mine:x", { [LISTING]: `\uFEFF${at("mine@elsewhere")}`, [skillFile("mine@elsewhere", "x")]: "" }), true, "a byte-order mark");
  assert.equal(await find("backlog-tools:nothing", tools), false, "the plugin has no such skill");
  assert.equal(await find("backlog-tools-extra:tend-brain", tools), false, "a missing plugin");
  assert.equal(await find("backlog-tools:tend-brain", { ...tools, [LISTING]: listing({ [TOOLS]: [] }) }), false, "no install left");
});

test("files that say nothing are no answer", async () => {
  for (const text of [null, "{ not json", '{"plugins": {"backlog-tools@m": [', '{"plugins": []}']) assert.equal(await find("backlog-tools:tend-brain", { ...tools, [LISTING]: text }), null, String(text));
  assert.equal(await find("backlog-tools:tend-brain", { ...tools, [`${FOLDER}/settings.json`]: "{ half" }), null);
  const denied = () => { throw new Error("denied"); };
  assert.equal(await skillFinder({ readText: denied, exists: denied })("backlog-tools:tend-brain", FOLDER), null);
  assert.equal(await skillFinder({ readText: denied, exists: denied })("mine", FOLDER), false);
});

test("a plugin turned off holds no skill, but for the ones the launcher turns on itself", async () => {
  const off = (...ids) => ({ [`${FOLDER}/settings.json`]: JSON.stringify({ enabledPlugins: Object.fromEntries(ids.map((id) => [id, false])) }) });
  assert.equal(await find("backlog-tools:tend-brain", { ...tools, ...off(TOOLS) }), false);
  assert.equal(await find("backlog-tools:tend-brain", { ...tools, ...off("other@m") }), true);
  assert.equal(await find("backlog-herdr:orchestrator", { [LISTING]: at(HERDR), [skillFile(HERDR, "orchestrator")]: "", ...off(HERDR) }), true);
  const own = "herdr-ide@jsdotnet-herdr";
  assert.equal(await find("herdr-ide:project-manager", { [LISTING]: at(own), [skillFile(own, "project-manager")]: "", ...off(own) }), true);
});

test("herdr-ide counts only from jsdotnet-herdr, and backlog-desktop not at all: the launcher turns them off", async () => {
  for (const id of ["herdr-ide@jsdotnet-backlog", "herdr-ide@elsewhere", "backlog-desktop@jsdotnet-backlog"]) {
    assert.equal(await find(`${id.split("@")[0]}:x`, { [LISTING]: at(id), [skillFile(id, "x")]: "" }), false, id);
  }
});

test("a bare name is the account's own skill, with no plugin looked for", async () => {
  const asked = [];
  const files = { [`${FOLDER}/skills/my-round/SKILL.md`]: "" };
  assert.equal(await skillFinder(disk(files, asked))("my-round", FOLDER), true);
  assert.equal(await skillFinder(disk(files, asked))("other", FOLDER), false);
  assert.deepEqual(asked, []);
});

test("the warning names the skill, and the install command only for Backlog's plugins", () => {
  assert.equal(skillWarning("backlog-tools:x"), "The skill backlog-tools:x was not found under the account it runs under, or its plugin is turned off there. To install it: claude plugin install backlog-tools@jsdotnet-backlog");
  assert.match(skillWarning("backlog-herdr:x"), /claude plugin install backlog-herdr@jsdotnet-backlog$/);
  assert.equal(skillWarning("acme:x"), "The skill acme:x was not found under the account it runs under, or its plugin is turned off there.");
  assert.equal(skillWarning("mine", "the account Work"), "The skill mine was not found under the account Work.");
});

const accounts = [{ id: "work", name: "Work", provider: "claude", configDir: "D:/claude-work" }];

test("an agent's Claude folder is its account's, ~/.claude for Default", () => {
  const settings = settingsFrom({ accounts, agentAccounts: { "tend-brain": "work" }, repositories: { "acme/shop": "work" } }, { home: HOME });
  assert.equal(claudeFolderOf("tend-brain", settings, HOME), "D:/claude-work");
  assert.equal(claudeFolderOf("goal-tracker", settings, HOME), FOLDER);
  assert.equal(claudeFolderOf("goal-tracker", settingsFrom(null), "C:\\Users\\you\\"), FOLDER);
  assert.equal(claudeFolderOf("project-manager", settings, HOME, "acme/shop"), "D:/claude-work");
  assert.equal(claudeFolderOf("project-manager", settings, HOME, "acme/other"), FOLDER);
});

const answers = (map) => Object.fromEntries([...map].map(([key, { found }]) => [key, found]));

test("installedFor looks in each agent's own Claude folder, each file read once", async () => {
  const settings = settingsFrom({ accounts, agentAccounts: { "goal-tracker": "work" } }, { home: HOME });
  const asked = [];
  const got = await installedFor(agentsFrom(), settings, { home: HOME, ...disk(tools, asked) });
  assert.deepEqual(answers(got), { orchestrator: false, "tend-brain": true }, "the Goal tracker's read said nothing: unknown");
  assert.deepEqual(asked, [LISTING, `${FOLDER}/settings.json`, "D:/claude-work/plugins/installed_plugins.json"]);
});

test("a read that says nothing keeps the earlier answer, and only about the same skill", async () => {
  const settings = settingsFrom(null);
  const previous = await installedFor(agentsFrom(), settings, { home: HOME, ...disk(tools) });
  const half = { home: HOME, ...disk({ ...tools, [LISTING]: "{ half" }), previous };
  assert.deepEqual(answers(await installedFor(agentsFrom(), settings, half)), { orchestrator: false, "tend-brain": true, "goal-tracker": true });
  const renamed = agentsFrom(null, skillsFrom({ inbox: "acme:tidy" }, true));
  assert.deepEqual(answers(await installedFor(renamed, settings, half)), { orchestrator: false, "goal-tracker": true });
  assert.equal(foundOf(previous, "tend-brain", "acme:tidy"), undefined);
});

test("installedAnywhere: found in any of the folders, so the settings dialog can still move an agent to the account that has it", async () => {
  const work = { "D:/claude-work/plugins/installed_plugins.json": tools[LISTING], [skillFile(TOOLS, "tend-brain")]: "", [skillFile(TOOLS, "track-goals")]: "" };
  assert.deepEqual(answers(await installedAnywhere(agentsFrom(), [FOLDER, "D:/claude-work"], disk(work))), { orchestrator: false, "tend-brain": true, "goal-tracker": true });
  assert.deepEqual(answers(await installedAnywhere(agentsFrom(), [FOLDER], disk(work))), { orchestrator: false, "tend-brain": false, "goal-tracker": false });
});

const keys = (list) => list.map((a) => a.key);
const held = (list, found) => new Map(list.filter((a) => a.key in found).map((a) => [a.key, { skill: a.skill, found: found[a.key] }]));

test("a starting skill's row shows only while it is found; not looked for yet reads as not found", () => {
  const all = agentsFrom();
  assert.deepEqual(keys(shownAgents(all, held(all, { orchestrator: true, "tend-brain": true, "goal-tracker": true }))), ["orchestrator", "tend-brain", "goal-tracker", "assistant"]);
  assert.deepEqual(keys(shownAgents(all, held(all, { orchestrator: true, "tend-brain": false }))), ["orchestrator", "assistant"]);
  assert.deepEqual(keys(shownAgents(all, null)), ["assistant"]);
  assert.deepEqual(keys(shownAgents(all, held(all, { "tend-brain": false }), (a) => a.key === "tend-brain")), ["tend-brain", "assistant"], "a running agent keeps its row and its Stop");
  assert.equal(startProblem(all[0], null), null);
});

test("a chosen skill that is not found keeps its row, with the warning in place of Start", () => {
  const all = agentsFrom(null, skillsFrom({ orchestrator: "acme:lead" }, true));
  for (const found of [held(all, { orchestrator: false }), new Map()]) {
    assert.deepEqual(keys(shownAgents(all, found)), ["orchestrator", "assistant"]);
    assert.match(startProblem(all[0], found), /^The skill acme:lead was not found/);
  }
  assert.equal(startProblem(all[0], held(all, { orchestrator: true })), null);
});

test("a job that is off has no row, but while its agent runs", () => {
  const all = agentsFrom(null, skillsFrom({ inbox: "off" }, true));
  const found = held(all, { orchestrator: true, "goal-tracker": true });
  assert.deepEqual(keys(shownAgents(all, found)), ["orchestrator", "goal-tracker", "assistant"]);
  assert.deepEqual(keys(shownAgents(all, found, (a) => a.key === "tend-brain")), ["orchestrator", "tend-brain", "goal-tracker", "assistant"]);
});
