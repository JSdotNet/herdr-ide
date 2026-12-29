// The scout in the Projects menu: its row for each combination of the repository's switch, the skill
// and a running scout, how it is started and held to reading, and that no list of sessions or agents
// holds it. The mod runs as herdr runs it, over stand-ins.
//   node --test plugins/herdr-ide/tests/scout-row.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AGENT_SETTINGS, claudeFolder, nodeOf, textsOf, windowWith } from "./fixtures/mod-window.mjs";
import { SCOUT_MARKER as HOOK_MARKER } from "../hooks/review-policy.mjs";
import { AGENTS, terminalOf } from "../mods/backlog-agents/agents.js";
import { SCOUT, SCOUT_MARKER, headLabels, headRowOf, headStartArguments, headStopCommand, holdRefusal, launcherHolds } from "../mods/backlog-projects/group-heads.js";
import { groupsOf, isAgentTerminal, isSession as isRow, withStarts } from "../mods/backlog-projects/projects.js";
import { agentSkillsOf, isSession as isReported } from "../skills/project-manager/assets/decide.mjs";

const { default: Agents } = await import("../mods/backlog-agents/main.js");
const { default: Projects } = await import("../mods/backlog-projects/main.js");

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const own = (file) => fs.readFileSync(path.join(PLUGIN, file), "utf8");
const ID = "herdr-ide@jsdotnet-herdr";
const LAUNCHER = "C:/herdr/bin/start-claude.ps1";
const REPOSITORIES = "C:/herdr/backlog/repositories.json";
const repositories = (scout, repository = "acme/shop") => JSON.stringify({ repositories: [{ repository, folder: "D:/Repos/Shop", scout }] });

// The plugin as this repository ships it, installed in a Claude folder, with the launcher beside it.
const HOOK = "C:/Users/p/cache/herdr-ide@jsdotnet-herdr/hooks/review-policy.mjs";
const HOOKS = "C:/Users/p/cache/herdr-ide@jsdotnet-herdr/hooks/hooks.json";
const installed = (skills = ["project-manager", "scout"], folder = undefined) => ({
  ...claudeFolder(skills.map((s) => `${ID}:${s}`), folder),
  [HOOK]: own("hooks/review-policy.mjs"), [HOOKS]: own("hooks/hooks.json"), [LAUNCHER]: own("scripts/start-claude.ps1"),
});

const git = async (program, args) => {
  if (program !== "git") return { code: 1, stdout: "", stderr: "" };
  return { code: 0, stdout: args.includes("get-url") ? "https://github.com/acme/shop.git\n" : "D:/Repos/Shop/.git\nD:/Repos/Shop\n", stderr: "" };
};
const session = { address: "s", state: "live", status: "idle", cwd: "D:/Repos/Shop", labels: { "claude.session": "s" } };
const scout = { address: "sc", state: "live", status: "idle", cwd: "D:/Repos/Shop", labels: { "backlog.agent": "scout", "backlog.repository": "acme/shop", "claude.session": "sc", "herdr.tab": "tab-sc" } };
const manager = { ...scout, address: "pm", labels: { ...scout.labels, "backlog.agent": "project-manager", "claude.session": "pm" } };

async function openProjects(files, live) {
  const labelled = [];
  const w = windowWith(files, { exec: git, hc: async (args) => { labelled.push(args); return { code: 0 }; } });
  const set = (list) => Object.assign(w, { live: list, reporting: list.filter((t) => t.status).map((t) => ({ address: t.address, status: t.status })) });
  set(live);
  const view = new Projects();
  view.init({}, w.cx);
  // The first tick asks git for the clone, the next looks for the skills.
  view.tick(w.cx);
  await w.settle();
  await w.tick();
  const draw = () => view.render(w.cx).node;
  const click = async (id) => { nodeOf(draw(), id).click({}, w.cx); await w.settle(); };
  return {
    w, view, set, draw, click, labelled,
    row: () => (nodeOf(draw(), "scout-Shop") ? ["stop", "start", "missing"].find((what) => nodeOf(draw(), `${what}-scout-Shop`)) : null),
    started: () => w.ran.filter(([c]) => c === "tab.new").map(([, args]) => args),
    switchTo: async (on) => {
      w.files[REPOSITORIES] = repositories(on);
      w.shared["backlog.repositories"] = { at: (w.shared["backlog.repositories"]?.at ?? 0) + 1 };
      await w.tick();
    },
  };
}

test("the row for each combination of switch, skill found and running scout", async () => {
  for (const [on, found, running, expected] of [
    [true, true, true, "stop"], [true, true, false, "start"], [true, false, true, "stop"], [true, false, false, null],
    [false, true, true, "stop"], [false, true, false, null], [false, false, true, "stop"], [false, false, false, null],
  ]) {
    const p = await openProjects({ ...installed(found ? undefined : ["project-manager"]), [REPOSITORIES]: repositories(on) }, running ? [session, scout] : [session]);
    assert.equal(p.row(), expected, JSON.stringify({ on, found, running }));
    assert.ok(nodeOf(p.draw(), "start-manager-Shop"), "the project manager's row does not depend on the scout's");
  }
});

test("a scout skill the person named that is not found says so, only while the switch is on; a job that is off has no row", async () => {
  const p = await openProjects({ ...installed(), [REPOSITORIES]: repositories(true) }, [session]);
  await p.w.setSkills({ scout: "acme:look" });
  assert.equal(p.row(), "missing");
  assert.match(nodeOf(p.draw(), "missing-scout-Shop").tip, /^The skill acme:look was not found/);
  await p.switchTo(false);
  assert.equal(p.row(), null);
  await p.switchTo(true);
  await p.w.setSkills({ scout: "off" });
  assert.equal(p.row(), null);
  p.set([session, scout]);
  assert.equal(p.row(), "stop");
});

test("no list, or another repository's switch, is off", async () => {
  for (const text of [undefined, "{ half", repositories("true"), repositories(true, "acme/other")]) {
    const p = await openProjects({ ...installed(), ...(text === undefined ? {} : { [REPOSITORIES]: text }) }, [session]);
    assert.equal(p.row(), null, String(text));
  }
  const p = await openProjects({ ...installed(), [REPOSITORIES]: repositories(true, "Acme/Shop") }, [session]);
  assert.equal(p.row(), "start", "a repository's name is matched without regard to case");
});

test("a switch turned on shows Start and starts nothing; turned off, a running scout keeps its row and Stop until it ends", async () => {
  const p = await openProjects({ ...installed(), [REPOSITORIES]: repositories(false) }, [session]);
  await p.switchTo(true);
  assert.equal(p.row(), "start");
  assert.deepEqual(p.started(), []);
  p.set([session, scout]);
  await p.switchTo(false);
  assert.equal(p.row(), "stop");
  await p.click("stop-scout-Shop");
  assert.deepEqual(p.w.ran.filter(([c]) => c === "tab.close"), [["tab.close", { id: "tab-sc" }]]);
  p.set([session, { ...scout, status: null }]);
  assert.equal(p.row(), null, "a shell its agent left is not running");
  await p.switchTo(true);
  assert.equal(p.row(), "start");
  assert.ok(textsOf(p.draw()).includes("Scout stopped"));
});

test("the scout's row is directly under the project manager's", async () => {
  const p = await openProjects({ ...installed(), [REPOSITORIES]: repositories(true) }, [session]);
  const drawn = textsOf(p.draw());
  assert.equal(drawn.indexOf("Scout"), drawn.indexOf("Project manager") + 1);
  p.set([session, scout, manager]);
  const both = textsOf(p.draw());
  assert.equal(both.indexOf("Scout"), both.indexOf("Project manager") + 1, "whichever started first");
});

test("Start opens a held scout under the repository's account, without an interval, and labels it", async () => {
  const account = "C:/Users/p/work";
  const settings = JSON.stringify({ accounts: [{ id: "work", name: "Work", provider: "claude", configDir: account }], repositories: { "acme/shop": "work" } });
  const p = await openProjects({ ...installed(undefined, account), [AGENT_SETTINGS]: settings, [REPOSITORIES]: repositories(true) }, [session]);
  await p.click("start-scout-Shop");
  const [start, ...more] = p.started();
  assert.deepEqual(more, []);
  assert.deepEqual([start.name, start.folder, start.task], ["Scout shop", "D:/Repos/Shop", "/loop /herdr-ide:scout acme/shop"]);
  const id = start.argv[start.argv.indexOf("--session-id") + 1];
  assert.deepEqual(start.argv.slice(start.argv.indexOf("-File")), ["-File", LAUNCHER, "--session-id", id, "--backlog-scout", "--config-dir", account, "--permission-mode", "auto"]);
  p.w.tabs = [{ id: "new", name: "Scout shop" }];
  p.set([session, { ...scout, status: null, labels: { "herdr.tab": "new" } }]);
  p.view.heads.claim(p.w.cx);
  await p.w.settle();
  assert.deepEqual(p.labelled, [["label", "sc", "backlog.agent=scout", "backlog.repository=acme/shop", `claude.session=${id}`]]);
});

test("a scout that would not be held to reading is not started, and the menu says why; a project manager still is", async () => {
  const older = (file, text) => ({ [file]: own(file === LAUNCHER ? "scripts/start-claude.ps1" : file === HOOK ? "hooks/review-policy.mjs" : "hooks/hooks.json").replaceAll(...text) });
  for (const [what, change, says] of [
    ["an older launcher", older(LAUNCHER, ["# accepts: --backlog-scout", ""]), /the installed launcher cannot hold it to reading/],
    ["no launcher", { [LAUNCHER]: null }, /the installed launcher cannot hold it to reading/],
    ["an older hook", older(HOOK, ["BACKLOG_SCOUT", "BACKLOG_OTHER"]), /herdr-ide plugin of the account/],
    ["a hook that lets a call through when it fails", older(HOOKS, ['"onFailure": "block"', '"onFailure": "continue"']), /herdr-ide plugin of the account/],
  ]) {
    const p = await openProjects({ ...installed(), ...change, [REPOSITORIES]: repositories(true) }, [session]);
    await p.click("start-scout-Shop");
    assert.deepEqual(p.started(), [], what);
    assert.match(textsOf(p.draw()).join("\n"), says, what);
    assert.equal(p.row(), "start", "it can be tried again");
    await p.click("start-manager-Shop");
    assert.deepEqual(p.started().map((s) => [s.name, s.argv.includes("--backlog-scout")]), [["PM shop", false]], what);
  }
});

test("a scout without an account runs under the folder whose hook was checked, whatever CLAUDE_CONFIG_DIR herdr passes on", async () => {
  const p = await openProjects({ ...installed(), [REPOSITORIES]: repositories(true) }, [session]);
  await p.click("start-scout-Shop");
  await p.click("start-manager-Shop");
  assert.deepEqual(p.started().map((s) => [s.name, s.argv.includes("--default-account")]), [["Scout shop", true], ["PM shop", false]]);
});

test("why a scout did not start stays while the project manager beside it starts", async () => {
  const p = await openProjects({ ...installed(), [LAUNCHER]: null, [REPOSITORIES]: repositories(true) }, [session]);
  await p.click("start-manager-Shop");
  await p.click("start-scout-Shop");
  p.w.tabs = [{ id: "new", name: "PM shop" }];
  p.set([session, { ...manager, status: null, labels: { "herdr.tab": "new" } }]);
  p.view.heads.claim(p.w.cx);
  await p.w.settle();
  assert.equal(p.labelled.length, 1);
  assert.match(textsOf(p.draw()).join("\n"), /cannot hold it to reading/);
});

test("a switch turned off elsewhere is read again at the Start, which then starts nothing", async () => {
  const p = await openProjects({ ...installed(), [REPOSITORIES]: repositories(true) }, [session]);
  p.w.files[REPOSITORIES] = repositories(false);
  await p.click("start-scout-Shop");
  assert.deepEqual([p.started(), p.row()], [[], null]);
});

test("what Projects looks for is what this plugin ships", () => {
  assert.equal(SCOUT_MARKER, HOOK_MARKER);
  assert.equal(launcherHolds(own("scripts/start-claude.ps1")), true);
  assert.equal(launcherHolds("  # accepts: --backlog-review\n"), false);
  assert.equal(holdRefusal({ launcherText: own("scripts/start-claude.ps1"), held: true }), null);
  assert.match(holdRefusal({ launcherText: own("scripts/start-claude.ps1"), held: false }), /^No scout was started/);
});

test("the scout's decision, arguments, labels and Stop", () => {
  const skill = { value: "herdr-ide:scout", chosen: false, found: true };
  assert.equal(headRowOf(null, "a/b", { ...skill, on: true }), "start");
  assert.equal(headRowOf(null, "a/b", { ...skill, on: false }), null);
  assert.equal(headRowOf(null, null, { ...skill, on: true }), null);
  const args = headStartArguments(SCOUT, { repository: "a/b", skill: "my-scout", folder: "D:/b", launcher: "L", transcriptId: "t", profile: { mode: "bypassPermissions" } });
  assert.deepEqual([args.name, args.task, args.argv.slice(-5)], ["Scout b", "/loop /my-scout a/b", ["--session-id", "t", "--backlog-scout", "--permission-mode", "auto"]]);
  assert.deepEqual(headLabels(SCOUT, { repository: "a/b", transcriptId: "t" }), ["backlog.agent=scout", "backlog.repository=a/b", "claude.session=t"]);
  assert.deepEqual(headStopCommand({ address: "x", tab: null }), { command: "terminal.kill", args: { terminal: "x" } });
});

test("a scout heads its group and is in neither Agents nor the project manager's sessions", async () => {
  const [group] = groupsOf([session, scout, manager], { waiting: { sessions: ["sc"] } });
  assert.deepEqual([group.manager.address, group.scout.address, group.rows.map((r) => r.address), group.needs], ["pm", "sc", ["s"], 1]);
  const [alone] = groupsOf([scout]);
  assert.deepEqual([alone.manager, alone.scout.address, alone.rows], [null, "sc", []]);
  assert.deepEqual([isAgentTerminal(scout), isRow(scout)], [false, false]);
  assert.deepEqual(AGENTS.map((a) => terminalOf(a.key, [scout])).filter(Boolean), []);
  const w = windowWith(installed());
  Object.assign(w, { live: [scout], reporting: [{ address: "sc", status: "idle" }] });
  const agents = new Agents();
  agents.init({}, w.cx);
  await w.settle();
  assert.equal(textsOf(agents.render(w.cx).node).some((text) => /scout/i.test(text)), false);
  const reported = { address: "sc", state: "live", status: { state: "working" }, labels: scout.labels };
  assert.equal(isReported(reported), false);
  assert.equal(isReported({ ...reported, labels: {}, argv: ["claude", "/loop /my-scout acme/shop"] }, null, agentSkillsOf({ scout: "my-scout" })), false, "nor one without its label");
});

test("a scout already listed stands for its own pending start", () => {
  const groups = groupsOf([scout]);
  const { groups: shown } = withStarts(groups, [{ transcriptId: "sc", folder: "D:/Repos/Shop" }], { terminalOf: () => scout, repoOf: () => "Shop" });
  assert.equal(shown[0].starting, undefined);
});
