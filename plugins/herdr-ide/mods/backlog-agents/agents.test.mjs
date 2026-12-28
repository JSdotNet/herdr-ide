// node --test agents.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AGENTS, GRACE_MS, LABEL, agentsFrom, folderName, lastTickOf, needsYou, newTranscriptId, resumeIdOf, runs, startArguments, startable, stateOf, stopCommand, terminalOf, tickText, transcriptPath, unlabelledIn } from "./agents.js";
import { settingsFrom } from "./agent-settings.js";
import { skillsFrom } from "./sources-settings.js";

const MIN = 60_000;

test("the four long-running agents, in the design's order", () => {
  assert.deepEqual(AGENTS.map((a) => a.title), ["Orchestrator", "tend-brain", "Goal tracker", "Assistant"]);
  assert.deepEqual(agentsFrom().map((a) => a.skill), ["backlog-herdr:orchestrator", "backlog-tools:tend-brain", "backlog-tools:track-goals", null]);
});

test("each agent has its own glyph, shipped beside the mod and kept through the layout's overrides", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  assert.deepEqual(AGENTS.map((a) => a.icon), ["network", "brain", "target", "chat"]);
  for (const a of AGENTS) assert.ok(fs.existsSync(path.join(here, `${a.icon}.svg`)), `${a.icon}.svg`);
  assert.deepEqual(agentsFrom({ orchestrator: { folder: "D:/x" } }).map((a) => a.icon), AGENTS.map((a) => a.icon));
  assert.match(fs.readFileSync(path.join(here, "main.js"), "utf8"), /svg\(`mods\/backlog-agents\/\$\{agent\.icon\}\.svg`\)/);
});

test("Start and Stop are play and stop icon buttons, shipped beside the mod, their label the tooltip", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  for (const glyph of ["play", "stop"]) assert.ok(fs.existsSync(path.join(here, `${glyph}.svg`)), `${glyph}.svg`);
  const main = fs.readFileSync(path.join(here, "main.js"), "utf8");
  assert.match(main, /svg\(`mods\/backlog-agents\/\$\{glyph\}\.svg`\)/);
  assert.match(main, /this\.iconButton\(`start-\$\{agent\.key\}`, "play", `Start \$\{agent\.title\}`, shown\)/);
  assert.match(main, /this\.iconButton\(`stop-\$\{agent\.key\}`, "stop", `Stop \$\{agent\.title\}: closes its tab`, shown\)/);
  assert.match(main, /\.tooltip\(label\)\s*\.accessibility_label\(label\)/);
  assert.doesNotMatch(main, /\.child\("(Start|Stop)"\)/);
});

test("a row's button and the header's gear show on hover only", () => {
  const main = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "main.js"), "utf8");
  assert.match(main, /hoverItem\(rowStyle\(h_flex\(\)\.id\(`agent-\$\{agent\.key\}`\), \{ selected, hover: opens \}\), this, agent\.key\)/);
  assert.match(main, /const shown = this\.hovered === agent\.key;/);
  assert.match(main, /hoverButton\(button\(div\(\)\.id\(id\)\), shown\)/);
  assert.match(main, /hoverItem\(sectionHeader\(h_flex\(\)\.id\("agents-header"\)\), this, HEADER\)/);
  assert.match(main, /hoverButton\(div\(\)\.id\("agents-settings"\), this\.hovered === HEADER\)/);
});

test("layout overrides set a folder, a pace and a skill; nonsense is ignored", () => {
  const [orch, brain, goals] = agentsFrom({ "tend-brain": { folder: "D:/Brain", pace: 15 }, "goal-tracker": { pace: "soon", skill: "" }, orchestrator: 7 });
  assert.equal(orch.folder, null);
  assert.equal(orch.pace, 30);
  assert.equal(brain.folder, "D:/Brain");
  assert.equal(brain.pace, 15);
  assert.equal(goals.pace, 30);
  assert.equal(goals.skill, "backlog-tools:track-goals");
  assert.equal(agentsFrom(null).length, 4);
});

test("an agent's terminal is the live one labelled with its key", () => {
  const all = [
    { address: "t1", state: "finished", labels: { [LABEL]: "orchestrator" } },
    { address: "t2", state: "live", labels: { [LABEL]: "tend-brain" } },
    { address: "t3", state: "live", labels: { [LABEL]: "orchestrator" } },
    { address: "t4", state: "live" },
  ];
  assert.equal(terminalOf("orchestrator", all)?.address, "t3");
  assert.equal(terminalOf("assistant", all), null);
  assert.equal(terminalOf("orchestrator", undefined), null);
});

test("a Start's terminal is its tab's live terminal no agent label claims", () => {
  const all = [
    { address: "t5", state: "live", labels: { "herdr.tab": "b", [LABEL]: "orchestrator" } },
    { address: "t6", state: "live", labels: { "herdr.tab": "b" } },
    { address: "t7", state: "live", labels: { "herdr.tab": "c" } },
  ];
  assert.equal(unlabelledIn("b", all)?.address, "t6");
  assert.equal(unlabelledIn("z", all), null);
});

const HOME = "C:/Users/you";
const withOrchestrator = settingsFrom({ folders: { orchestrator: "D:/Repos/Backlog" } }, { home: HOME });

test("Start opens a named, focused tab in the agent's folder running the launcher with /loop <skill>", () => {
  const [orch] = agentsFrom();
  assert.deepEqual(startArguments(orch, { launcher: "C:/h/bin/start-claude.ps1", settings: withOrchestrator, home: HOME }), {
    name: "Orchestrator",
    argv: ["pwsh", "-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "C:/h/bin/start-claude.ps1", "--permission-mode", "auto"],
    focus: true,
    folder: "D:/Repos/Backlog",
    task: "/loop /backlog-herdr:orchestrator",
  });
  const assistant = agentsFrom()[3];
  const args = startArguments(assistant, { launcher: "l", settings: settingsFrom({ folders: { assistant: "D:/Work" } }), home: HOME });
  assert.equal("task" in args, false);
  assert.equal(args.folder, "D:/Work");
});

test("the folder set in the settings wins over the layout's; the layout's still serves when none is set", () => {
  const [orch, brain] = agentsFrom({ orchestrator: { folder: "D:/Layout" }, "tend-brain": { folder: "D:/Brain" } });
  assert.equal(startArguments(orch, { launcher: "l", settings: withOrchestrator, home: HOME }).folder, "D:/Repos/Backlog");
  assert.equal(startArguments(brain, { launcher: "l", settings: withOrchestrator, home: HOME }).folder, "D:/Brain");
});

test("Start never opens an agent in the home folder, nor anywhere unchosen: no folder means ask", () => {
  const [orch, brain] = agentsFrom({ "tend-brain": { folder: "C:\\Users\\you\\" } });
  assert.equal(startArguments(orch, { launcher: "l", settings: settingsFrom(null), home: HOME }), null);
  assert.equal(startArguments(brain, { launcher: "l", settings: settingsFrom(null), home: HOME }), null);
  assert.equal(startArguments(orch, { launcher: "l", settings: settingsFrom({ folders: { orchestrator: "c:/users/YOU" } }, { home: HOME }), home: HOME }), null);
});

test("Start carries the long-running agents' profile, never the entry sessions'", () => {
  const [orch] = agentsFrom();
  const file = "C:/Users/you/.config/herdr-app/backlog/plugin-cache-read.json";
  const settings = settingsFrom({ folders: { orchestrator: "D:/R" }, agents: { mode: "dontAsk", pluginCache: true }, entries: { mode: "auto" } });
  const { argv } = startArguments(orch, { launcher: "l", settings, home: HOME, pluginCacheFile: file, transcriptId: "abc" });
  assert.deepEqual(argv.slice(-6), ["--session-id", "abc", "--permission-mode", "dontAsk", "--settings", file]);
  const bypass = settingsFrom({ folders: { orchestrator: "D:/R" }, agents: { mode: "bypassPermissions" } });
  assert.deepEqual(startArguments(orch, { launcher: "l", settings: bypass, home: HOME }).argv.slice(-2), ["--permission-mode", "auto"]);
  const acceptEdits = settingsFrom({ folders: { orchestrator: "D:/R" }, agents: { mode: "acceptEdits" } });
  assert.deepEqual(startArguments(orch, { launcher: "l", settings: acceptEdits, home: HOME }).argv.slice(-2), ["--permission-mode", "acceptEdits"]);
});

test("Start runs an agent under its account: its own, else the long-running agents', with --config-dir first", () => {
  const [orch, brain] = agentsFrom();
  const accounts = [{ id: "work", name: "Work", provider: "claude", configDir: "D:/claude-work" }, { id: "home", name: "Home", provider: "claude", configDir: "E:/claude-home" }];
  const settings = settingsFrom({ folders: { orchestrator: "D:/R", "tend-brain": "D:/B" }, accounts, agentAccounts: { orchestrator: "home" }, agents: { account: "work" } }, { home: HOME });
  assert.deepEqual(startArguments(orch, { launcher: "l", settings, home: HOME, transcriptId: "abc" }).argv.slice(-6), ["--session-id", "abc", "--config-dir", "E:/claude-home", "--permission-mode", "auto"]);
  assert.deepEqual(startArguments(brain, { launcher: "l", settings, home: HOME }).argv.slice(-4), ["--config-dir", "D:/claude-work", "--permission-mode", "auto"]);
  // No account set: the argv is today's.
  assert.deepEqual(startArguments(orch, { launcher: "l", settings: withOrchestrator, home: HOME, transcriptId: "abc" }).argv.slice(-4), ["--session-id", "abc", "--permission-mode", "auto"]);
});

test("state: missing, starting until it reports, stopped once a shell outlives the grace, else herdr's status", () => {
  const now = 100 * MIN;
  assert.equal(stateOf(null, null, now), "missing");
  assert.equal(stateOf({ status: null, created_ms: now - 5_000 }, null, now), "starting");
  assert.equal(stateOf({ status: null }, null, now), "starting");
  assert.equal(stateOf({ status: null, created_ms: now - GRACE_MS - 1 }, null, now), "stopped");
  assert.equal(stateOf({ status: "idle", created_ms: 0 }, { status: "blocked" }, now), "blocked");
  assert.equal(stateOf({ status: "done" }, null, now), "done");
  assert.deepEqual(["missing", "stopped", "starting", "idle"].map(startable), [true, true, false, false]);
});

test("last tick: working since, else remembered for this terminal, else the tab's last change", () => {
  const kept = { address: "t3", at: 3 };
  assert.equal(lastTickOf({ state: "working", workingSince: 5, remembered: kept, address: "t3", changedAt: 1 }), 5);
  assert.equal(lastTickOf({ state: "idle", workingSince: null, remembered: kept, address: "t3", changedAt: 1 }), 3);
  assert.equal(lastTickOf({ state: "idle", workingSince: null, remembered: kept, address: "t9", changedAt: 1 }), 1);
  assert.equal(lastTickOf({ state: "idle", workingSince: null, remembered: undefined, address: "t3", changedAt: 1 }), 1);
  assert.equal(lastTickOf({ state: "idle" }), null);
});

test("tick text", () => {
  const now = 1_000 * MIN;
  assert.equal(tickText({ state: "missing", lastTick: now, pace: 30, now }), "");
  assert.equal(tickText({ state: "stopped", lastTick: now, pace: 30, now }), "stopped");
  assert.equal(tickText({ state: "working", lastTick: now, pace: 30, now }), "now");
  assert.equal(tickText({ state: "idle", lastTick: null, pace: 30, now }), "");
  assert.equal(tickText({ state: "idle", lastTick: now - 8 * MIN, pace: 30, now }), "8m ago · in 22m");
  assert.equal(tickText({ state: "blocked", lastTick: now - 45 * MIN, pace: 30, now }), "45m ago · due");
  assert.equal(tickText({ state: "idle", lastTick: now - 90 * MIN, pace: null, now }), "1h 30m ago");
  assert.equal(tickText({ state: "idle", lastTick: now - 10_000, pace: 30, now }), "<1m ago · in 30m");
});

test("Start names the conversation when given a transcript id", () => {
  const [orch] = agentsFrom();
  const { argv } = startArguments(orch, { launcher: "l", settings: withOrchestrator, home: HOME, transcriptId: "abc" });
  assert.deepEqual(argv.slice(-4), ["--session-id", "abc", "--permission-mode", "auto"]);
  assert.match(newTranscriptId(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test("needs you: blocked in herdr, or a Backlog question from its session", () => {
  const terminal = { labels: { "claude.session": "s1" } };
  assert.equal(needsYou("blocked", null, null), true);
  assert.equal(needsYou("idle", terminal, { sessions: ["s1"] }), true);
  assert.equal(needsYou("idle", terminal, { sessions: ["s2"] }), false);
  assert.equal(needsYou("idle", { labels: {} }, { sessions: ["s1"] }), false);
  assert.equal(needsYou("idle", terminal, null), false);
});

test("Stop closes the agent's tab, or ends its terminal when no tab is known", () => {
  const terminal = { address: "t3", state: "live", labels: { [LABEL]: "orchestrator" } };
  assert.deepEqual(stopCommand(terminal, "tab-2"), { command: "tab.close", args: { id: "tab-2" } });
  assert.deepEqual(stopCommand(terminal, null), { command: "terminal.kill", args: { terminal: "t3" } });
  assert.equal(stopCommand(null, "tab-2"), null);
});

const ID = "0f4e2a1c-9b3d-4c7e-8a2b-1d2e3f4a5b6c";

test("a stopped agent's conversation is the transcript id its terminal carries, when it is one", () => {
  assert.equal(resumeIdOf({ labels: { [LABEL]: "orchestrator", "claude.session": ID } }), ID);
  assert.equal(resumeIdOf({ labels: { "claude.session": ID.toUpperCase() } }), ID);
  assert.equal(resumeIdOf({ labels: { "claude.session": "abc; rm -rf" } }), null);
  assert.equal(resumeIdOf({ labels: {} }), null);
  assert.equal(resumeIdOf(null), null);
});

test("Start resumes a named conversation with --resume in place of --session-id, and still sends its /loop task", () => {
  const [orch] = agentsFrom();
  const args = startArguments(orch, { launcher: "l", settings: withOrchestrator, home: HOME, transcriptId: ID, resume: true });
  assert.deepEqual(args.argv.slice(-4), ["--resume", ID, "--permission-mode", "auto"]);
  assert.equal(args.argv.includes("--session-id"), false);
  assert.equal(args.task, "/loop /backlog-herdr:orchestrator");
});

test("an agent's transcript sits in Claude's projects folder named for the folder it started in", () => {
  assert.equal(folderName("D:\\Repos\\Backlog"), "D--Repos-Backlog");
  assert.equal(folderName("C:/Users/you/My Brain"), "C--Users-you-My-Brain");
  assert.equal(transcriptPath("C:/Users/you/.claude", "D:/Repos/Backlog", ID), `C:/Users/you/.claude/projects/D--Repos-Backlog/${ID}.jsonl`);
});

test("folderName is the session mod's, byte for byte (a mod cannot import a sibling's file)", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const line = (file) => fs.readFileSync(file, "utf8").split(/\r?\n/).find((l) => l.startsWith("export const folderName"));
  assert.ok(line(path.join(here, "agents.js")));
  assert.equal(line(path.join(here, "agents.js")), line(path.join(here, "..", "backlog-session", "session.js")));
});

test("Start under Default chosen on purpose while accounts exist tells the launcher to clear an inherited account", () => {
  const [orch, brain] = agentsFrom();
  const accounts = [{ id: "work", name: "Work", provider: "claude", configDir: "D:/claude-work" }];
  const settings = settingsFrom({ folders: { orchestrator: "D:/R", "tend-brain": "D:/B" }, accounts, agentAccounts: { orchestrator: "default" } }, { home: HOME });
  assert.deepEqual(startArguments(orch, { launcher: "l", settings, home: HOME }).argv.slice(-3), ["--default-account", "--permission-mode", "auto"]);
  // Default for want of any choice: nothing added.
  assert.deepEqual(startArguments(brain, { launcher: "l", settings, home: HOME }).argv.slice(-3), ["l", "--permission-mode", "auto"]);
});

test("Start launches an agent on its own model and effort, after its profile, and on Claude's default when none is set", () => {
  const [orch, brain] = agentsFrom();
  const settings = settingsFrom({ folders: { orchestrator: "D:/R", "tend-brain": "D:/B" }, agentModels: { orchestrator: { model: "opus", effort: "medium" } } }, { home: HOME });
  assert.deepEqual(startArguments(orch, { launcher: "l", settings, home: HOME, transcriptId: "abc", resume: true }).argv.slice(-8),
    ["--resume", "abc", "--permission-mode", "auto", "--model", "opus", "--effort", "medium"]);
  assert.deepEqual(startArguments(brain, { launcher: "l", settings, home: HOME }).argv.slice(-2), ["--permission-mode", "auto"]);
});

test("each agent but the assistant runs the skill its job is set to; the rest of the row stays", () => {
  const { orchestrator, "tend-brain": brain } = Object.fromEntries(agentsFrom(null, skillsFrom({ orchestrator: "acme:lead", inbox: "my-round" }, true)).map((a) => [a.key, a]));
  const settings = settingsFrom({ folders: { orchestrator: "D:/R", "tend-brain": "D:/B" } }, { home: HOME });
  assert.equal(startArguments(orchestrator, { launcher: "l", settings, home: HOME }).task, "/loop /acme:lead");
  assert.equal(startArguments(brain, { launcher: "l", settings, home: HOME }).task, "/loop /my-round");
  assert.deepEqual([orchestrator.title, orchestrator.icon, brain.title, brain.icon], ["Orchestrator", "network", "tend-brain", "brain"]);
  assert.deepEqual(agentsFrom(null, skillsFrom({}, false)).map((a) => [a.skill, a.off]), [[null, true], [null, true], [null, true], [null, false]], "without Backlog");
});

test("a layout's skill applies only while the setting is the default, and only as a skill's name", () => {
  const given = { orchestrator: { skill: "/x" }, "tend-brain": { skill: "/x --more" }, "goal-tracker": { skill: null } };
  assert.deepEqual(agentsFrom(given).map((a) => a.skill), ["x", "backlog-tools:tend-brain", null, null]);
  assert.deepEqual(agentsFrom(given, skillsFrom({ orchestrator: "acme:lead", goals: "off" }, true)).map((a) => [a.skill, a.off]).slice(0, 3),
    [["acme:lead", false], ["backlog-tools:tend-brain", false], [null, true]]);
});

test("an agent runs while its terminal does, not once Claude left its shell", () => {
  const terminal = { address: "t", state: "live", created_ms: 0, labels: { [LABEL]: "orchestrator" } };
  assert.equal(runs("orchestrator", [terminal], [{ address: "t", status: "idle" }], GRACE_MS + 1), true);
  assert.equal(runs("orchestrator", [terminal], [], 1), true, "starting");
  assert.equal(runs("orchestrator", [terminal], [], GRACE_MS + 1), false);
  assert.equal(runs("tend-brain", [terminal], []), false);
});
