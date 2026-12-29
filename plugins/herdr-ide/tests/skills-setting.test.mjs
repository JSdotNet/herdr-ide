// The skill of each started job as a setting: the file (mods/backlog-area/sources-settings.js), the
// Sources tab, and the Agents and Projects mods following it, run as herdr runs them over stand-ins.
//   node --test plugins/herdr-ide/tests/skills-setting.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { AGENT_SETTINGS, BACKLOG, SOURCES, claudeFolder, nodeOf, textsOf, windowWith } from "./fixtures/mod-window.mjs";
import { settingsFrom } from "../mods/backlog-area/agent-settings.js";
import { JOBS, choicesFrom, isSkill, skillChoicesFrom, skillsFrom, sourcesText } from "../mods/backlog-area/sources-settings.js";
import { SourceChoices } from "../mods/backlog-area/source-choices.js";
import { skillWarnings } from "../mods/backlog-area/started-skills.js";
import { JobSkills } from "../mods/backlog-agents/job-skills.js";
import { SourceFacts } from "../mods/backlog-session/session.js";

const { default: Agents } = await import("../mods/backlog-agents/main.js");
const { default: Projects } = await import("../mods/backlog-projects/main.js");
const { default: SessionSidebar } = await import("../mods/backlog-session/main.js");
const { SourcesTab } = await import("../mods/backlog-area/sources-tab.js");

const HERDR = "backlog-herdr@jsdotnet-backlog", TOOLS = "backlog-tools@jsdotnet-backlog", OWN = "herdr-ide@jsdotnet-herdr";
const ALL = [`${HERDR}:orchestrator`, `${HERDR}:project-manager`, `${TOOLS}:tend-brain`, `${TOOLS}:track-goals`, `${OWN}:project-manager`];
// An answer git and gh give for one clone, D:/Repos/Shop, of acme/shop.
const git = async (program, args) => {
  if (program !== "git") return { code: 1, stdout: "", stderr: "" };
  return { code: 0, stdout: args.includes("get-url") ? "https://github.com/acme/shop.git\n" : "D:/Repos/Shop/.git\nD:/Repos/Shop\n", stderr: "" };
};

// --- 1. The setting -------------------------------------------------------------------------------

const values = (skills) => Object.fromEntries(Object.entries(skills).map(([job, { value }]) => [job, value]));

test("each job starts as Backlog's skill where Backlog is set up, and only herdr's own manager and scout where it is not; the scout is herdr's own in both", () => {
  assert.deepEqual(JOBS.map((j) => j.label), ["Project manager", "Orchestrator", "Tidy the inbox", "Track goals", "Scout"]);
  assert.deepEqual(values(skillsFrom(skillChoicesFrom(null), true)), { manager: "backlog-herdr:project-manager", orchestrator: "backlog-herdr:orchestrator", inbox: "backlog-tools:tend-brain", goals: "backlog-tools:track-goals", scout: "herdr-ide:scout" });
  assert.deepEqual(values(skillsFrom(skillChoicesFrom(null), false)), { manager: "herdr-ide:project-manager", orchestrator: "off", inbox: "off", goals: "off", scout: "herdr-ide:scout" });
});

test("a saved name is used with and without Backlog, a bare one too; the rest keep their starting value", () => {
  const chosen = skillChoicesFrom(JSON.stringify({ skills: { orchestrator: "acme:lead", inbox: "my-round", goals: "off" } }));
  for (const setUp of [true, false]) {
    const skills = skillsFrom(chosen, setUp);
    assert.deepEqual([skills.orchestrator, skills.inbox, skills.goals].map((s) => [s.value, s.chosen]), [["acme:lead", true], ["my-round", true], ["off", true]]);
    assert.equal(skills.manager.chosen, false);
  }
});

test("only a skill's name passes: nothing else could reach a command line or leave the skills folder", () => {
  for (const name of ["a:b", "my-skill", "A.b_c-1:x.y"]) assert.equal(isSkill(name), true, name);
  for (const name of ["/a:b", "a:b c", "a b", "a:", ":b", "a:b:c", "a\n", "a;b", "a/b", "..", "a:..", "$(x)", "é", "", "off", null, 7, ["a"]]) assert.equal(isSkill(name), false, JSON.stringify(name));
  assert.deepEqual(skillChoicesFrom(JSON.stringify({ skills: { manager: "/a:b", orchestrator: "a b", inbox: true, goals: "ok", other: "x" } })), { goals: "ok" });
  for (const text of ["{", "null", '{"skills":null}', '{"skills":"off"}', '{"skills":["a"]}']) assert.deepEqual(skillChoicesFrom(text), {}, text);
});

test("the file keeps kinds and skills apart, and holds no skills while none is chosen", () => {
  const text = sourcesText({ queue: "off" }, { goals: "off", manager: "acme:pm", inbox: "a b" });
  assert.deepEqual(JSON.parse(text), { sources: { queue: "off" }, skills: { manager: "acme:pm", goals: "off" } });
  assert.deepEqual([choicesFrom(text), skillChoicesFrom(text)], [{ queue: "off" }, { manager: "acme:pm", goals: "off" }]);
  assert.deepEqual(JSON.parse(sourcesText({})), { sources: {} });
});

test("a chosen skill is looked for under every account that would run it, and the missing ones are named", async () => {
  const settings = settingsFrom({
    accounts: [{ id: "work", name: "Work", provider: "claude", configDir: "C:/Users/p/work" }, { id: "twin", name: "Work", provider: "claude", configDir: "C:/Users/p/twin" }],
    repositories: { "acme/shop": "work", "acme/twin": "twin" }, agentAccounts: { "tend-brain": "work" },
  }, { home: "C:/Users/p" });
  const files = { ...claudeFolder(["my-pm", `${TOOLS}:other`]), ...claudeFolder(["my-round"], "C:/Users/p/work"), ...claudeFolder(["my-pm"], "C:/Users/p/twin") };
  const reads = { home: "C:/Users/p", readText: async (file) => files[file] ?? null, exists: async (file) => file in files };
  const warnings = (chosen) => skillWarnings(skillsFrom(chosen, true), settings, reads);
  assert.deepEqual(await warnings({}), {}, "a starting value has no warning");
  assert.deepEqual(await warnings({ manager: "my-pm", inbox: "my-round", goals: "off" }), { manager: "The skill my-pm was not found under the account Work." });
  assert.deepEqual(await warnings({ scout: "my-pm" }), { scout: "The skill my-pm was not found under the account Work." }, "a scout runs under its repository's account, as a manager does");
  assert.match((await warnings({ manager: "acme:pm" })).manager, /under the accounts Default, Work, Work, or its plugin is turned off there\.$/);
  assert.match((await warnings({ goals: "backlog-tools:x" })).goals, /claude plugin install backlog-tools@jsdotnet-backlog$/);
});

// --- 2. The Sources tab ---------------------------------------------------------------------------

// `locked` is how many of the settings file's first reads fail.
async function openTab({ files = {}, backlog = true, missing = {}, locked = 0, sleep = null } = {}) {
  const w = windowWith(files);
  const told = [];
  const choices = new SourceChoices({
    read: async () => { if (locked > 0) { locked -= 1; throw new Error("locked"); } return w.files[SOURCES] ?? null; },
    write: async (text) => { w.files[SOURCES] = text; },
    backlogSetUp: async () => backlog, share: (key) => told.push(key), apply: async () => told.push("apply"),
  });
  let looked = 0;
  const plain = (_t, text) => ({ node: { text: typeof text === "string" ? text : null, parts: [] } });
  const tab = new SourcesTab({
    sources: () => choices, usage: { on: async () => false, folder: () => "usage" }, hint: plain, segmented: plain, switchView: plain, inputBox: (_t, state) => ({ node: { text: `[${state.value()}]`, parts: [] } }),
    warnings: async () => missing, skillsChanged: async () => { looked += 1; }, failed: (_operation, e) => { throw e; },
  });
  if (sleep) w.cx.sleep = sleep;
  tab.read(w.cx);
  await w.settle();
  const draw = () => tab.draw({}).node;
  return {
    w, tab, told, draw, looked: () => looked,
    row: (job) => textsOf(nodeOf(draw(), `skill-${job}`)),
    type: async (job, text) => { tab.boxes.get(job).set_value(text); tab.boxes.get(job).submit(w.cx); await w.settle(); },
    click: async (id) => { nodeOf(draw(), id).click?.(null, w.cx); await w.settle(); },
    kept: () => JSON.parse(w.files[SOURCES] ?? "{}").skills,
  };
}

test("the tab keeps a name, turns a job off and resets it, telling the mods and leaving the layout", async () => {
  const t = await openTab({ files: { [SOURCES]: '{"sources":{"queue":"off"}}' } });
  assert.deepEqual(t.row("orchestrator"), ["Orchestrator", "[backlog-herdr:orchestrator]", "Reset", "Off"]);
  await t.type("orchestrator", " acme:lead ");
  assert.deepEqual(t.kept(), { orchestrator: "acme:lead" });
  await t.click("skill-off-inbox");
  assert.deepEqual(t.kept(), { orchestrator: "acme:lead", inbox: "off" });
  assert.deepEqual(t.row("inbox"), ["Tidy the inbox", "[]", "Reset", "Off"]);
  await t.click("skill-reset-orchestrator");
  assert.deepEqual(t.kept(), { inbox: "off" });
  assert.deepEqual(t.row("orchestrator"), ["Orchestrator", "[backlog-herdr:orchestrator]", "Reset", "Off"]);
  assert.deepEqual(JSON.parse(t.w.files[SOURCES]).sources, { queue: "off" }, "the kinds stay");
  assert.deepEqual(t.told, ["backlog.sources", "backlog.sources", "backlog.sources"]);
  assert.equal(t.looked(), 4, "once at the opening and once per change");
});

test("a file that cannot be read says so in the tab, which opens once a retry reads it", async () => {
  const t = await openTab({ files: { [SOURCES]: '{"skills":{"inbox":"off"}}' }, locked: 1 });
  assert.equal(t.tab.loaded, true);
  assert.deepEqual(t.row("inbox"), ["Tidy the inbox", "[]", "Reset", "Off"]);
  const s = await openTab({ locked: Infinity, sleep: () => new Promise(() => {}) });
  assert.deepEqual(textsOf(s.draw()), ["The sources cannot be read just now. They are read again every few seconds."]);
});

test("a name of another shape is refused with the reason, and not kept", async () => {
  const t = await openTab();
  await t.type("manager", "/acme:pm");
  assert.equal(t.tab.error, 'Not kept: "/acme:pm" is not a skill\'s name. Use plugin:skill or a personal skill\'s name, in letters, digits, "-", "_" and ".", without a leading slash.');
  assert.equal(t.kept(), undefined);
  assert.deepEqual(t.told, []);
  await t.type("manager", "acme:pm");
  assert.equal(t.tab.error, null);
  assert.deepEqual(t.kept(), { manager: "acme:pm" });
});

test("a skill that is not found is kept with its warning", async () => {
  const t = await openTab({ missing: { goals: "The skill x was not found." } });
  await t.type("goals", "x");
  assert.deepEqual(t.kept(), { goals: "x" });
  assert.equal(t.row("goals").at(-1), "The skill x was not found.");
});

test("without Backlog the jobs stand on their starting value as not chosen, and the tab says whose manager it is", async () => {
  const t = await openTab({ backlog: false });
  const found = "Backlog was not found on this computer. What you have not chosen is off, and turns on once Backlog is set up.";
  assert.ok(textsOf(t.draw()).includes(`${found} The project manager is herdr's own.`));
  assert.deepEqual(t.row("manager"), ["Project manager", "[herdr-ide:project-manager]", "Not chosen", "Reset", "Off"]);
  assert.deepEqual(t.row("goals"), ["Track goals", "[]", "Not chosen", "Reset", "Off"]);
  await t.click("skill-off-goals");
  assert.deepEqual(t.kept(), { goals: "off" }, "Off is now a choice");
  assert.deepEqual(t.row("goals"), ["Track goals", "[]", "Reset", "Off"]);
  await t.type("manager", "acme:pm");
  assert.ok(textsOf(t.draw()).includes(found), "a manager the person chose is not herdr's own");
});

// --- 3. The Agents mod ----------------------------------------------------------------------------

const FOLDERS = JSON.stringify({ folders: { orchestrator: "D:/R", "tend-brain": "D:/B", "goal-tracker": "D:/G" } });

async function openAgents(files, over) {
  const w = windowWith({ [AGENT_SETTINGS]: FOLDERS, ...files }, over);
  const view = new Agents();
  view.init({}, w.cx);
  await w.settle();
  const draw = () => view.render(w.cx).node;
  return {
    w, draw,
    rows: () => ["orchestrator", "tend-brain", "goal-tracker", "assistant"].filter((key) => nodeOf(draw(), `agent-${key}`)),
    click: async (id) => { nodeOf(draw(), id).click(null, w.cx); await w.settle(); },
    command: async (name) => { w.command(name); await w.settle(); },
    tasks: () => w.ran.filter(([c]) => c === "tab.new").map(([, args]) => args.task),
    opened: () => w.ran.filter(([c]) => c === "mod.open").length,
  };
}
const running = (key, status = "idle") => ({ address: `t-${key}`, state: "live", status, created_ms: 0, labels: { "backlog.agent": key, "herdr.tab": `tab-${key}` } });
const reports = (t) => ({ address: t.address, status: t.status });

test("with nothing chosen the agents start today's exact commands", async () => {
  const a = await openAgents({ [BACKLOG]: "{}", ...claudeFolder(ALL) });
  assert.deepEqual(a.rows(), ["orchestrator", "tend-brain", "goal-tracker", "assistant"]);
  for (const key of ["orchestrator", "tend-brain", "goal-tracker"]) await a.click(`start-${key}`);
  assert.deepEqual(a.tasks(), ["/loop /backlog-herdr:orchestrator", "/loop /backlog-tools:tend-brain", "/loop /backlog-tools:track-goals"]);
});

test("without Backlog only the assistant has a row, and the others appear once Backlog is set up", async () => {
  const a = await openAgents(claudeFolder(ALL));
  assert.deepEqual(a.rows(), ["assistant"]);
  a.w.files[BACKLOG] = "{}";
  a.w.shared["backlog.sources"] = { at: 1 };
  await a.w.tick();
  assert.deepEqual(a.rows(), ["orchestrator", "tend-brain", "goal-tracker", "assistant"]);
});

// The settings file of a window, locked until `open()`.
function lockedSources(files) {
  let locked = true;
  const all = { ...files };
  return { over: { readTextFile: async (path) => { if (locked && path === SOURCES) throw new Error("locked"); return all[path] ?? null; } }, open: () => { locked = false; } };
}
const later = async (t, ms, f) => { t.mock.timers.tick(ms); await f(); };

test("while the settings file was never read no job can start, and a saved off holds once it is read", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const files = { [AGENT_SETTINGS]: FOLDERS, [BACKLOG]: "{}", [SOURCES]: '{"skills":{"orchestrator":"off","inbox":"my-round"}}', ...claudeFolder([...ALL, "my-round"]) };
  const { over, open } = lockedSources(files);
  const a = await openAgents(files, over);
  assert.deepEqual(a.rows(), ["assistant"]);
  await a.command("start-orchestrator");
  await later(t, 2_000, a.w.tick);
  assert.deepEqual([a.rows(), a.tasks()], [["assistant"], []]);
  open();
  await later(t, 1_000, a.w.tick);
  assert.deepEqual(a.rows(), ["assistant"], "read again no sooner than 2 seconds after the failed read");
  await later(t, 1_000, a.w.tick);
  assert.deepEqual(a.rows(), ["tend-brain", "goal-tracker", "assistant"]);
  await a.click("start-tend-brain");
  assert.deepEqual(a.tasks(), ["/loop /my-round"]);
});

test("a changed name applies at the next Start and leaves the running agent its row and Stop", async () => {
  const a = await openAgents({ [BACKLOG]: "{}", ...claudeFolder([...ALL, "acme@m:lead", "my-round"]) });
  const orchestrator = running("orchestrator");
  Object.assign(a.w, { live: [orchestrator], reporting: [reports(orchestrator)] });
  await a.w.setSkills({ orchestrator: "acme:lead", inbox: "my-round" });
  assert.ok(nodeOf(a.draw(), "stop-orchestrator"));
  assert.deepEqual(a.tasks(), []);
  Object.assign(a.w, { live: [], reporting: [] });
  await a.click("start-orchestrator");
  await a.click("start-tend-brain");
  assert.deepEqual(a.tasks(), ["/loop /acme:lead", "/loop /my-round"]);
});

test("off removes the row, but not while its agent runs", async () => {
  const a = await openAgents({ [BACKLOG]: "{}", ...claudeFolder(ALL) });
  const brain = running("tend-brain");
  Object.assign(a.w, { live: [brain], reporting: [reports(brain)] });
  await a.w.setSkills({ orchestrator: "off", inbox: "off" });
  assert.deepEqual(a.rows(), ["tend-brain", "goal-tracker", "assistant"]);
  assert.ok(nodeOf(a.draw(), "stop-tend-brain"));
  Object.assign(a.w, { live: [{ ...brain, status: null }], reporting: [] });
  assert.deepEqual(a.rows(), ["goal-tracker", "assistant"], "a shell its agent left is not running");
});

test("the palette's Open and Stop for an agent that is off open the Sources tab", async () => {
  const a = await openAgents({ [BACKLOG]: "{}", ...claudeFolder(ALL) });
  await a.w.setSkills({ orchestrator: "off" });
  await a.command("open-orchestrator");
  await a.command("stop-orchestrator");
  assert.equal(a.opened(), 2);
  assert.equal(a.w.shared["backlog.settingsTab"].tab, "sources");
  await a.command("stop-tend-brain");
  assert.equal(a.opened(), 2, "an agent that is on and not running has nothing to stop");
});

test("a chosen skill whose plugin is missing or turned off shows the warning in place of Start; a starting one no row", async () => {
  const a = await openAgents({ [BACKLOG]: "{}", ...claudeFolder([`${TOOLS}:tend-brain`]) });
  assert.deepEqual(a.rows(), ["tend-brain", "assistant"]);
  await a.w.setSkills({ orchestrator: "acme:lead", inbox: "backlog-tools:tend-brain" });
  assert.equal(nodeOf(a.draw(), "start-orchestrator"), null);
  assert.match(nodeOf(a.draw(), "missing-orchestrator").tip, /^The skill acme:lead was not found/);
  assert.ok(nodeOf(a.draw(), "start-tend-brain"));
  a.w.files["C:/Users/p/.claude/settings.json"] = JSON.stringify({ enabledPlugins: { [TOOLS]: false } });
  await a.command("start-tend-brain");
  assert.deepEqual(a.tasks(), [], "looked for again at the Start");
  assert.match(nodeOf(a.draw(), "missing-tend-brain").tip, /claude plugin install backlog-tools@jsdotnet-backlog$/);
});

// --- 4. The project manager -----------------------------------------------------------------------

const session = (address, over = {}) => ({ address, state: "live", status: "idle", cwd: "D:/Repos/Shop", labels: { "claude.session": address }, ...over });
const manager = { ...session("pm"), labels: { "backlog.agent": "project-manager", "backlog.repository": "acme/shop" } };

async function openProjects(files, live, over = {}) {
  const w = windowWith(files, { exec: git, ...over });
  const set = (list) => Object.assign(w, { live: list, reporting: list.filter((t) => t.status).map((t) => ({ address: t.address, status: t.status })) });
  set(live);
  const view = new Projects();
  view.init({}, w.cx);
  // The first tick asks git for the clone, the next looks for the skill.
  view.tick(w.cx);
  await w.settle();
  await w.tick();
  const draw = () => view.render(w.cx).node;
  return {
    w, set, draw,
    head: () => {
      const d = draw();
      if (!nodeOf(d, "manager-Shop")) return null;
      return ["stop", "start", "missing"].find((what) => nodeOf(d, `${what}-manager-Shop`)) ?? "bare";
    },
    start: async () => {
      nodeOf(draw(), "start-manager-Shop").click(null, w.cx);
      await w.settle();
      view.heads.pending.clear();
      return w.ran.filter(([c]) => c === "tab.new").at(-1)?.[1].task;
    },
  };
}

test("the manager's next Start follows Backlog being set up, a replaced name and a bare one; a running one stays through each", async () => {
  const p = await openProjects(claudeFolder([...ALL, "my-pm"]), [session("s")]);
  assert.equal(await p.start(), "/loop /herdr-ide:project-manager acme/shop");
  p.set([session("s"), manager]);
  assert.equal(p.head(), "stop");
  p.w.files[BACKLOG] = "{}";
  p.w.shared["backlog.sources"] = { at: 1 };
  await p.w.tick();
  assert.equal(p.head(), "stop", "found by its label, whatever the starting value");
  p.set([session("s")]);
  assert.equal(await p.start(), "/loop /backlog-herdr:project-manager acme/shop");
  p.set([session("s"), manager]);
  await p.w.setSkills({ manager: "my-pm" });
  assert.equal(p.head(), "stop");
  p.set([session("s")]);
  assert.equal(await p.start(), "/loop /my-pm acme/shop");
});

test("a manager that is off: no row with none, a running one keeps its Stop, a stopped one has no row", async () => {
  const p = await openProjects({ [BACKLOG]: "{}", ...claudeFolder(ALL) }, [session("s")]);
  assert.equal(p.head(), "start");
  await p.w.setSkills({ manager: "off" });
  assert.equal(p.head(), null);
  p.set([session("s"), manager]);
  assert.equal(p.head(), "stop");
  p.set([session("s"), { ...manager, status: null }]);
  assert.equal(p.head(), null);
});

test("while the settings file was never read no manager can start", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const files = { [BACKLOG]: "{}", [SOURCES]: '{"skills":{"manager":"my-pm"}}', ...claudeFolder([...ALL, "my-pm"]) };
  const { over, open } = lockedSources(files);
  const p = await openProjects(files, [session("s")], over);
  assert.equal(p.head(), null);
  open();
  await later(t, 2_000, p.w.tick);
  assert.equal(await p.start(), "/loop /my-pm acme/shop");
});

test("a chosen manager that is not found shows the warning in place of Start; a starting one no row", async () => {
  const p = await openProjects({ [BACKLOG]: "{}", ...claudeFolder([`${OWN}:project-manager`]) }, [session("s")]);
  assert.equal(p.head(), null);
  await p.w.setSkills({ manager: "backlog-herdr:manager" });
  assert.equal(p.head(), "missing");
  assert.match(nodeOf(p.draw(), "missing-manager-Shop").tip, /claude plugin install backlog-herdr@jsdotnet-backlog$/);
});

test("Projects leaves a replaced agent out of its list by the skill it runs", async () => {
  const lead = session("lead", { argv: ["pwsh", "-File", "l.ps1", "/loop /acme:lead"] });
  const p = await openProjects({ [BACKLOG]: "{}", ...claudeFolder(ALL) }, [session("s"), lead]);
  assert.ok(nodeOf(p.draw(), "project-lead"));
  await p.w.setSkills({ orchestrator: "acme:lead" });
  assert.equal(nodeOf(p.draw(), "project-lead"), null);
  assert.ok(nodeOf(p.draw(), "project-s"));
});

// --- 5. The Activity pane -------------------------------------------------------------------------

test("the Activity pane follows a replaced manager without its label, also after a file it could not read", async () => {
  let locked = true;
  const files = { [SOURCES]: '{"skills":{"manager":"my-pm"}}' };
  const w = windowWith(files, { readTextFile: async (path) => { if (locked && path === SOURCES) throw new Error("locked"); return files[path] ?? null; } });
  w.live = [{ address: "pm", state: "live", argv: ["claude", "/loop /my-pm acme/shop"], labels: {} }];
  const view = new SessionSidebar();
  view.init({}, w.cx);
  const idle = async () => { await view.sources.refresh(); return view.sources.changesNothing("pm"); };
  assert.equal(await idle(), false);
  locked = false;
  assert.equal(await idle(), true);
  files[SOURCES] = '{"skills":{"manager":"other"}}';
  assert.equal(await idle(), true, "read again only once it changed");
  w.shared["backlog.sources"] = { at: 1 };
  assert.equal(await idle(), false);
});

test("both followers of the setting report what a read throws, and keep what they last read", async () => {
  const bug = new TypeError("x is not a function");
  const said = [];
  const failed = (operation, e) => said.push([operation, e]);
  const read = async () => { throw bug; };
  const facts = new SourceFacts({ read, stamp: () => 1, setUp: async () => false, terminals: () => [{ address: "a", argv: ["claude", "/loop /mine"] }], failed });
  facts.skills = ["/mine"];
  await facts.refresh();
  assert.equal(facts.changesNothing("a"), true);
  const jobs = new JobSkills({ read, backlogSetUp: async () => true, stamp: () => 1, check: async () => new Map(), failed });
  assert.equal(await jobs.readNow(), false);
  assert.equal(jobs.unread, true);
  assert.deepEqual(said, [["read started skills", bug], ["read started skills", bug]]);
});
