// The Factory tab's logic.   node --test plugins/herdr-ide/mods/backlog-factory/factory.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BUILT_IN, RELEASE } from "./built-in-lanes.js";
import { CONFIG, FILE, answered, describeDuration, followedAddress, isManager, laneRows, loopText, mapOf, parseFactory, phaseName, readFactory, repositoryOf, sequencerOf, sourceText } from "./factory.js";

const exec = (file, args) => new Promise((resolve) => execFile(file, args, (e, stdout, stderr) => resolve({ code: e ? e.code ?? 1 : 0, stdout, stderr })));

async function repository(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "factory-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  const git = async (...args) => {
    const r = await exec("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args]);
    assert.equal(r.code, 0, r.stderr);
  };
  await git("init", "-q", "-b", "main");
  await git("commit", "-q", "--allow-empty", "-m", "first");
  fs.mkdirSync(path.join(dir, ".devbook"));
  return { dir, git, write: (text) => fs.writeFileSync(path.join(dir, FILE), text) };
}

const lane = (steps, more = {}) => mapOf({ lanes: { x: { name: "X", flow: "flow-code", kinds: ["defect"], first: Object.keys(steps)[0], steps, ...more } } }).lanes[0];

const OWN_CONFIG = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../../../.devbook/config.json");

// devbook's plugins share one version, and this repository's config records the release it adopted.
test("the built-in lanes are copied from the devbook release this repository adopted", { skip: fs.existsSync(OWN_CONFIG) ? false : "an installed plugin has no repository around it" }, () => {
  const adopted = JSON.parse(fs.readFileSync(OWN_CONFIG, "utf8")).components.devbook.pluginVersion;
  assert.equal(RELEASE, adopted,
    `copy plugins/delivery/resources/factory/lanes.json of devbook ${adopted} into built-in-lanes.js and set RELEASE`);
});

test("a project manager is known by its label, and names its repository", () => {
  const pm = { labels: { "backlog.agent": "project-manager", "backlog.repository": "acme/webshop" } };
  assert.equal(isManager(pm), true);
  assert.equal(repositoryOf(pm), "acme/webshop");
  assert.equal(isManager({ labels: { "backlog.agent": "orchestrator" } }), false);
  assert.equal(isManager(undefined), false);
  assert.equal(repositoryOf({}), null);
});

test("the tab follows the menu's live pick, else the focused agent, and nothing on a page", () => {
  const live = new Set(["a", "b"]);
  assert.equal(followedAddress({ terminal: "a" }, "b", live), "a");
  assert.equal(followedAddress({ terminal: "gone" }, "b", live), "b");
  assert.equal(followedAddress({ terminal: null, from: "review" }, "b", live), null);
});

test("the built-in lanes read in the order a run meets them", () => {
  const map = mapOf(BUILT_IN);
  assert.deepEqual(map.start, ["Update base", "Scope"]);
  assert.deepEqual(map.lanes.map((l) => [l.name, l.route]), [["Feature", "other kinds"], ["Bug", "defect"], ["Spec", "flow-spec"]]);
  assert.deepEqual(map.lanes[0].steps.map((s) => s.name), ["Structure", "Implement", "Review", "Build & test", "Verify", "Spec check", "Ready check",
    "Personal Validation", "Ready for review", "Report back", "Summary"]);
  const step = (id) => map.lanes[0].steps.find((s) => s.id === id);
  assert.equal(step("structure").note, "create only");
  assert.equal(map.lanes[1].steps[0].name, "Reproduce");
  assert.equal(loopText(step("review")), "back to Implement, 3 rounds");
  assert.equal(loopText(step("ready")), "back to Implement, 2 rounds");
  assert.equal(loopText(step("personal-validation")), null, "a revise is the person's, not a loop");
  assert.deepEqual([step("personal-validation").who, step("personal-validation").tone, step("personal-validation").note], ["You", "you", "draft opens here"]);
  assert.deepEqual([step("implement").who, step("implement").set], ["default agent", false]);
});

test("a step names its agent or skill, the model and effort set, and how it runs beside the one before", () => {
  const { steps } = lane({
    implement: { phase: "phase-implement", agent: "csharp-coding:coding", model: "opus", effort: "high", next: "review" },
    review: { phase: "phase-review", skill: "acme:review", effort: "low", withPrevious: "sliced", next: { clean: "summary", blockers: "implement" } },
    summary: { phase: "phase-summary", withPrevious: "in-turns", next: null },
  });
  assert.deepEqual(steps.map((s) => [s.who, s.set, s.tune]), [["csharp-coding:coding", true, "opus · high"], ["/acme:review", true, "low"], ["default agent", false, ""]]);
  assert.deepEqual(steps.map((s) => s.with), [null, "Slice by slice with the step before", null]);
  assert.equal(loopText(steps[1]), "back to Implement, no limit");
});

test("a gate names who answers it, how long it waits and when it applies", () => {
  const { steps } = lane({
    deps: { gate: { kind: "dependencies", timeout: "P3D" }, next: { cleared: "ask", parked: null } },
    ask: { gate: { kind: "notification", mode: "ask", appliesWhen: { target: "release/*", paths: ["src/**"] } }, next: "inform" },
    inform: { gate: { kind: "notification", mode: "inform" }, next: "pv" },
    pv: { gate: "personal-validation", appliesWhen: { target: "default-branch" }, next: { approve: null } },
  });
  assert.deepEqual(steps.map((s) => [s.name, s.who, s.tone, s.note]), [
    ["Dependencies done", "Project manager", "manager", "waits 3 days"],
    ["Notification, ask", "You", "you", "if target is release/* and src/** change"],
    ["Notification, inform", "Project manager", "manager", ""],
    ["Personal Validation", "You", "you", "draft opens here · if target is the default branch"],
  ]);
});

test("while the override is on, Personal Validation alone changes hands", () => {
  const { steps } = lane({
    ask: { gate: { kind: "approval" }, next: "pv" },
    pv: { gate: "personal-validation", next: { approve: null } },
  });
  assert.deepEqual(steps.map((s) => answered(s, true, "flow-code")).map((s) => [s.name, s.who, s.tone, s.note]), [
    ["Approval", "You", "you", ""], ["Personal Validation", "Project manager", "manager", "draft opens here"]]);
  assert.deepEqual(steps.map((s) => answered(s, false, "flow-code")), steps);
  assert.deepEqual(steps.map((s) => answered(s, true, "flow-spec")), steps, "a flow-spec run always goes to the person");
});

test("the sequencer is read off the repository's binding, in both its shapes", () => {
  const of = (binding, policy) => sequencerOf(JSON.stringify({ bindings: { "delivery.sequencer": binding }, policy }));
  assert.equal(of({ provider: "herdr-ide:sequencer" }).sequencer, "herdr-ide");
  assert.equal(of({ provider: "backlog-herdr:sequencer" }).sequencer, "backlog");
  assert.equal(of({ provider: "mcp", server: "backlog" }).sequencer, "backlog");
  assert.equal(of({ provider: "mcp", server: "acme" }).sequencer, "other");
  assert.equal(of(null).sequencer, "none", "null: none ever steers");
  for (const none of [null, "{}", '{"bindings":{}}']) assert.deepEqual(sequencerOf(none), { sequencer: "none", personOnly: false });
  for (const bad of ["{", "[]", "null"]) assert.equal(sequencerOf(bad).sequencer, "unreadable", bad);
  assert.equal(of({ provider: "herdr-ide:sequencer" }, { "autonomy.ceiling": "manual" }).personOnly, true);
  assert.equal(of({ provider: "herdr-ide:sequencer" }, { "autonomy.ceiling": "assisted" }).personOnly, false);
});

test("the binding is read at HEAD, never from the working tree", async (t) => {
  const { dir, git } = await repository(t);
  fs.writeFileSync(path.join(dir, CONFIG), JSON.stringify({ bindings: { "delivery.sequencer": { provider: "herdr-ide:sequencer" } } }));
  assert.equal((await readFactory(exec, dir)).sequencer, "none", "written but not committed");
  await git("add", ".");
  await git("commit", "-q", "-m", "bind");
  assert.deepEqual([(await readFactory(exec, dir)).sequencer, (await readFactory(exec, dir)).source], ["herdr-ide", "built-in"]);
});

test("a step no edge reaches is listed last, and a cycle ends", () => {
  const { steps } = lane({ a: { phase: "phase-plan", next: "b" }, stray: { phase: "phase-verify", next: null }, b: { phase: "phase-implement", next: "a" } });
  assert.deepEqual(steps.map((s) => s.id), ["a", "b", "stray"]);
});

test("names and durations read as words", () => {
  assert.equal(phaseName("phase-drafting:design"), "Drafting (design)");
  assert.equal(phaseName("phase-new"), "phase-new");
  assert.equal(describeDuration("PT2H"), "2 hours");
  assert.equal(describeDuration("P1DT1H30M"), "1 day 1 hour 30 minutes");
  assert.equal(describeDuration("soon"), "soon");
});

test("text that is no configuration gives no map, and a malformed one never throws", () => {
  for (const bad of ["", "{", "[]", "null", "{}", '{"lanes":[]}']) assert.equal(parseFactory(bad), null, bad);
  const map = mapOf({ start: [{ step: "scope", withPrevious: "continue" }, 4], lanes: { a: null, b: { steps: { s: null, g: { gate: { kind: "constructor" } } }, first: 3, kinds: "x" } } });
  assert.deepEqual(map.start, ["Scope"]);
  assert.deepEqual(map.lanes.map((l) => [l.name, l.route, l.steps.length]), [["b", "no kind", 2]]);
  assert.equal(map.lanes[0].steps[1].name, "Gate");
});

test("lanes sit side by side while they fit, one a row when narrow", () => {
  assert.deepEqual(laneRows([1, 2, 3], 700), [[1, 2, 3]]);
  assert.deepEqual(laneRows([1, 2, 3], 450), [[1, 2], [3]]);
  assert.deepEqual(laneRows([1, 2, 3], -32), [[1], [2], [3]]);
  assert.deepEqual(laneRows([], 700), []);
});

test("the committed file is read, never the working tree's, from a folder inside the clone too", async (t) => {
  const { dir, git, write } = await repository(t);
  write("{}");
  const none = await readFactory(exec, dir);
  assert.equal(none.source, "built-in", "written but not committed");
  assert.equal(sourceText(none), "No .devbook/factory.json: the built-in order");

  write(JSON.stringify({ lanes: { only: { name: "Only", kinds: [], steps: {} } } }));
  await git("add", ".");
  await git("commit", "-q", "-m", "factory");
  write("broken");
  const read = await readFactory(exec, path.join(dir, ".devbook"));
  assert.equal(read.source, "file");
  assert.deepEqual(read.map.lanes.map((l) => l.name), ["Only"]);
  assert.match(sourceText(read), /^\.devbook\/factory\.json at [0-9a-f]{7} on main$/);

  await git("commit", "-qam", "broken");
  const broken = await readFactory(exec, dir);
  assert.deepEqual([broken.source, broken.map], ["file", null]);
  assert.match(broken.problem, /not a factory configuration/);
});

test("a folder git cannot read says so rather than showing the built-in order", async (t) => {
  const { dir } = await repository(t);
  const read = await readFactory(exec, path.join(dir, "gone"));
  assert.deepEqual([read.source, read.map], ["unreadable", null]);
  assert.match(read.problem, /could not be read/);
  const threw = await readFactory(() => Promise.reject(new Error("timed out")), dir);
  assert.match(threw.problem, /timed out/);
  assert.equal(threw.error.message, "timed out");
});

test("only text that is no JSON is the person's to fix: a bug in the map is thrown", (t) => {
  t.mock.method(JSON, "parse", () => ({ get lanes() { throw new TypeError("a bug"); } }));
  assert.throws(() => parseFactory("{}"), /a bug/);
});
