// The sequencer skill: delivery's walk vectors through its six operations, and who answers a gate. The
// rules run on a small stand-in for delivery's walker; the vectors run on delivery itself, from
// DELIVERY_SOURCE (its plugin folder) or the plugin installed here, and are skipped without either.
//   node --test plugins/herdr-ide/tests/sequencer.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { heldForPerson, isRunId, managerAnswer, namesUnchaptered, tickProblem, timeoutAt } from "../skills/sequencer/assets/held-gates.mjs";
import { Malformed, Refusal, WAIT_MS, answer } from "../skills/sequencer/assets/sequencer.mjs";
import { WALKER, deliveryFolder } from "./fixtures/delivery.mjs";

const SCRIPT = fileURLToPath(new URL("../skills/sequencer/assets/sequencer.mjs", import.meta.url));
const NOW = Date.parse("2026-12-29T12:00:00Z");
const REPOSITORY = "Octo/App";
const minutes = (n) => new Date(NOW + n * 60_000).toISOString();
const write = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof value === "string" ? value : JSON.stringify(value));
};
const read = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

const step = (id) => ({ step: id, phase: `phase-${id}`, budgetLeft: null, fields: {} });
const validation = { gate: { id: "pv", kind: "personal-validation" } };

// A home, an app home and a repository on a branch that follows `main`, whose committed file is `file`.
function world(t, file, { delivery = null } = {}) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "sequencer-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const at = (...parts) => path.join(root, ...parts);
  const cwd = at("repo");
  const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "core.autocrlf=false", ...args], { cwd, encoding: "utf8" }).trim();
  const installPath = delivery ?? at("delivery");
  if (!delivery) write(at("delivery/tools/factory/sequencer.mjs"), WALKER);
  write(at("home/.claude/plugins/installed_plugins.json"), { version: 2, plugins: { "delivery@market": [{ scope: "user", installPath }] } });
  fs.mkdirSync(cwd);
  git("init", "-q", "-b", "main");
  git("remote", "add", "origin", `https://github.com/${REPOSITORY}.git`);
  write(at("repo/base.txt"), "base\n");
  if (file) write(at("repo/.devbook/factory.json"), file);
  git("add", ".");
  git("commit", "-q", "-m", "base");
  const base = git("rev-parse", "HEAD");
  git("update-ref", "refs/remotes/origin/main", base);
  git("symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  git("switch", "-q", "-c", "work");
  const w = {
    at, cwd, git, base, now: NOW, env: { HERDR_APP_HOME: at("app") }, waits: 0, onWait: null,
    pm: (...parts) => at("app/backlog/project-manager", ...parts),
    settings: (entry) => write(at("app/backlog/project-managers.json"), { version: 1, repositories: { "octo/app": entry } }),
    tick: (when = 0, paceMinutes = 30) => write(at("app/backlog/project-manager/ticks/octo__app.json"), { repository: REPOSITORY, at: minutes(when), paceMinutes }),
    call: (operation, args = {}) => answer(operation, args, {
      env: w.env, cwd, home: at("home"), now: () => w.now, sleep: async (ms) => { w.now += ms; w.waits++; w.onWait?.(); },
    }),
    run: (runId) => read(w.pm(`runs/${runId}.json`)),
    // What the project manager writes for the gate the run stands at.
    decide: (runId, given) => {
      const { gate } = w.run(runId);
      write(w.pm(`decisions/${runId}.${gate.visit}.manager.json`), { gate: gate.id, provider: "anthropic", model: "opus", at: new Date(w.now).toISOString(), note: "Checks green.", ...given });
    },
  };
  return w;
}

const HANDED_OVER = { validation: "manager", validationSince: minutes(-600) };
// A run at a gate that follows Scope.
async function atGate(w, { output = "Three criteria, each with its chapter.", unchaptered, ...start } = {}) {
  const { runId } = await w.call("start_run", { flow: "flow-code", ...start });
  await w.call("complete_step", { runId, step: "scope", outcome: "scoped", kind: "feature", output, ...(unchaptered !== undefined && { unchaptered }) });
  return runId;
}
const gated = (gate = validation) => ({ list: [step("scope"), gate, step("summary")] });
const refused = (pattern) => (e) => {
  assert.ok(e instanceof Refusal, e.stack);
  assert.match(e.message, pattern);
  return true;
};

// ---------------------------------------------------------------------------
// The configuration and the run
// ---------------------------------------------------------------------------

test("get_configuration answers the file at the commit, at level assisted", async (t) => {
  const w = world(t, { list: [step("scope")], autonomy: { limits: { a: 1 } } });
  write(w.at("repo/.devbook/factory.json"), "{ not committed");
  assert.deepEqual(await w.call("get_configuration", { repository: "octo/app", commit: w.base }), {
    list: [step("scope")], configuration: ".devbook/factory.json", version: w.base, autonomy: { limits: { a: 1 }, level: "assisted" },
  });
});

test("get_configuration answers none without a file, and refuses a commit it does not have", async (t) => {
  const w = world(t, null);
  assert.deepEqual(await w.call("get_configuration", { commit: w.base }), { none: true });
  await assert.rejects(w.call("get_configuration", { commit: "0".repeat(40) }), refused(/no commit of this checkout/));
  await assert.rejects(w.call("get_configuration", { commit: "--help" }), refused(/no commit of this checkout/));
});

test("get_configuration is unavailable while delivery's script is not found or the plugin is off", async (t) => {
  const w = world(t, gated());
  write(w.at("home/.claude/settings.json"), { enabledPlugins: { "delivery@market": false } });
  const off = await w.call("get_configuration", { commit: w.base });
  assert.deepEqual([off.unavailable, /not found/.test(off.reason)], [true, true]);
  write(w.at("home/.claude/settings.json"), {});
  fs.rmSync(w.at("delivery"), { recursive: true });
  assert.equal((await w.call("get_configuration", { commit: w.base })).unavailable, true);
});

test("delivery is looked for in the session's own Claude folder", async (t) => {
  const w = world(t, gated());
  w.env.CLAUDE_CONFIG_DIR = w.at("account");
  assert.equal((await w.call("get_configuration", { commit: w.base })).unavailable, true);
  fs.cpSync(w.at("home/.claude"), w.at("account"), { recursive: true });
  assert.equal((await w.call("get_configuration", { commit: w.base })).version, w.base);
});

test("a repository that is not the checkout's is refused", async (t) => {
  const w = world(t, gated());
  await assert.rejects(w.call("get_configuration", { repository: "octo/other" }), refused(/This checkout is Octo\/App/));
  await assert.rejects(w.call("start_run", { flow: "flow-code", repository: "octo/other" }), refused(/This checkout is/));
});

test("a run is kept with what it works on, every outcome with its output, and its gate with the time", async (t) => {
  const w = world(t, gated());
  w.git("branch", "-q", "-u", "origin/main");
  const started = await w.call("start_run", { skillId: "delivery:flow-code", sessionId: "s1", version: w.base, stages: ["Scope"] });
  assert.deepEqual([started.step, started.resumed, started.version, started.stages, started.autonomy.level], ["scope", false, w.base, ["Scope"], "assisted"]);
  w.now += 60_000;
  await w.call("complete_step", { runId: started.runId, step: "scope", outcome: "scoped", kind: "defect", output: { criteria: 2 } });
  const run = w.run(started.runId);
  assert.deepEqual([run.repository, fs.realpathSync.native(run.worktree), run.branch, run.target, run.defaultBranch, run.commit, run.session, run.kind],
    [REPOSITORY, w.cwd, "work", "main", "main", w.base, "s1", "defect"]);
  assert.deepEqual(run.outcomes, [{ step: "scope", phase: "phase-scope", outcome: "scoped", output: { criteria: 2 }, at: minutes(1) }]);
  assert.deepEqual(run.gate, { ...validation.gate, at: minutes(1), visit: 1 });
  assert.equal(run.walk.kind, "defect");
});

test("delivery's walker is started without a level, in the run's worktree", async (t) => {
  const w = world(t, gated());
  const { runId } = await w.call("start_run", { flow: "flow-code", target: "main", defaultBranch: "main", level: "assisted" });
  const { started, cwd } = w.run(runId).walk;
  assert.deepEqual(Object.keys(started).sort(), ["commit", "default-branch", "flow", "state", "target"]);
  assert.equal(fs.realpathSync.native(cwd), w.cwd);
});

test("a run its brief holds for a person starts delivery's walker at manual", async (t) => {
  const w = world(t, gated());
  const { runId } = await w.call("start_run", { flow: "flow-code", level: "manual" });
  assert.equal(w.run(runId).walk.started.ceiling, "manual");
  await assert.rejects(w.call("start_run", { flow: "flow-code", level: "bogus" }), refused(/no level/));
});

test("a target that only shows once Update Base ran is still the run's", async (t) => {
  const w = world(t, { list: [step("update-base"), step("scope")] });
  const { runId } = await w.call("start_run", { flow: "flow-code" });
  assert.equal(w.run(runId).target, null);
  w.git("branch", "-q", "-u", "origin/main");
  assert.equal((await w.call("complete_step", { runId, step: "update-base", outcome: "updated" })).step, "scope");
  assert.deepEqual([w.run(runId).target, w.run(runId).walk.started.target], ["main", "main"]);
});

test("a branch that follows its own push, under any name, names no target", async (t) => {
  const w = world(t, gated());
  for (const pushed of ["work", "me/work"]) {
    w.git("update-ref", `refs/remotes/origin/${pushed}`, "HEAD");
    w.git("branch", "-q", "-u", `origin/${pushed}`);
    assert.equal((await w.call("start_run", { flow: "flow-code" })).target, null, pushed);
  }
});

test("the change is every path that differs from the target, committed or not", async (t) => {
  const w = world(t, gated());
  w.git("mv", "base.txt", "guide.txt");
  w.git("commit", "-q", "-m", "rename");
  write(w.at("repo/née.md"), "x");
  const runId = await atGate(w, { target: "main" });
  assert.deepEqual(w.run(runId).walk.changed, ["base.txt", "guide.txt", "née.md"]);
});

test("without a target the change is unknown", async (t) => {
  const w = world(t, gated());
  assert.equal(w.run(await atGate(w)).walk.changed, null);
});

test("a skipped gate is passed on as delivery answered it", async (t) => {
  const skipped = [{ step: "pv", gate: "personal-validation", small: { files: 1, lines: 2, head: "abc" } }];
  const w = world(t, { list: [step("scope"), { ...step("summary"), skipped }] });
  const { runId } = await w.call("start_run", { flow: "flow-code" });
  assert.deepEqual((await w.call("complete_step", { runId, step: "scope", outcome: "scoped" })).skipped, skipped);
});

test("a step delivery refuses leaves the run as it was", async (t) => {
  const w = world(t, gated());
  const { runId } = await w.call("start_run", { flow: "flow-code" });
  const before = w.run(runId);
  await assert.rejects(w.call("complete_step", { runId, step: "review", outcome: "clean" }), refused(/not the current step/));
  assert.deepEqual(w.run(runId), before);
  assert.equal((await w.call("next_step", { runId })).step, "scope");
});

test("a started run is found again by its id, and a run id is never a path", async (t) => {
  const w = world(t, gated());
  await w.call("start_run", { flow: "flow-code", runId: "r1" });
  await w.call("complete_step", { runId: "r1", step: "scope", outcome: "scoped" });
  const again = await w.call("start_run", { flow: "flow-code", runId: "r1" });
  assert.deepEqual([again.resumed, again.gate.id], [true, "pv"]);
  await assert.rejects(w.call("start_run", { flow: "flow-code", runId: "r1", level: "manual" }), refused(/cannot lower it/));
  await assert.rejects(w.call("start_run", { flow: "flow-code", runId: "../r1" }), refused(/no run id/));
  await assert.rejects(w.call("next_step", { runId: "../../quotas" }), refused(/No run/));
  await assert.rejects(w.call("next_step", { repository: REPOSITORY, pullRequest: 1, head: "abc" }), refused(/no ship steps/));
  assert.equal(isRunId("a/b"), false);
});

// ---------------------------------------------------------------------------
// Who answers
// ---------------------------------------------------------------------------

test("a gate for the person is pending at once in an attended session, and fails in an unattended one", async (t) => {
  const w = world(t, gated());
  const runId = await atGate(w);
  const { pending, waitsOn } = await w.call("wait_gate", { runId, gate: "pv" });
  assert.deepEqual([pending, waitsOn, w.waits], [true, "person", 0]);
  w.env.BACKLOG_UNATTENDED = "plan";
  await assert.rejects(w.call("wait_gate", { runId, gate: "pv" }), refused(/Nobody watches/));
});

test("the person's answer from the chat is by session, and the first one stands", async (t) => {
  const w = world(t, gated());
  const runId = await atGate(w);
  const first = await w.call("decide_gate", { runId, gate: "pv", decision: "revise", note: "Rename it." });
  assert.deepEqual([first.decision, first.note, first.by], ["revise", "Rename it.", "session"]);
  assert.deepEqual(await w.call("decide_gate", { runId, gate: "pv", decision: "approve" }), first);
  assert.deepEqual(await w.call("wait_gate", { runId, gate: "pv" }), first);
  await assert.rejects(w.call("complete_step", { runId, step: "pv", outcome: "approve" }), refused(/answered revise, not approve/));
  assert.equal((await w.call("complete_step", { runId, step: "pv", outcome: "revise" })).step, "summary");
  assert.deepEqual(w.run(runId).outcomes[1].answer, first);
});

test("a gate without an answer is not passed", async (t) => {
  const w = world(t, gated());
  const runId = await atGate(w);
  await assert.rejects(w.call("complete_step", { runId, step: "pv", outcome: "approve" }), refused(/holds no answer yet/));
  await assert.rejects(w.call("decide_gate", { runId, gate: "pv", decision: "yes" }), refused(/no decision/));
  await assert.rejects(w.call("wait_gate", { runId, gate: "other" }), refused(/stands at the gate pv/));
});

test("a gate reached a second time waits for a new answer", async (t) => {
  const w = world(t, { list: [step("scope"), validation, step("implement"), validation] });
  const runId = await atGate(w);
  await w.call("decide_gate", { runId, gate: "pv", decision: "revise" });
  await w.call("complete_step", { runId, step: "pv", outcome: "revise" });
  await w.call("complete_step", { runId, step: "implement", outcome: "built" });
  assert.equal((await w.call("wait_gate", { runId, gate: "pv" })).pending, true);
});

test("the project manager's approval at Personal Validation is a delegated stand-in's", async (t) => {
  const w = world(t, gated());
  w.settings(HANDED_OVER);
  w.tick();
  w.env.BACKLOG_UNATTENDED = "plan";
  const runId = await atGate(w);
  w.onWait = () => w.waits === 3 && w.decide(runId, { decision: "approve" });
  assert.deepEqual(await w.call("wait_gate", { runId, gate: "pv" }), {
    decision: "approve", note: "Checks green.", choice: null, followUpEntryId: null, by: "stand-in", provider: "anthropic", model: "opus",
    delegated: { to: "project-manager", queued: "every session of Octo/App", at: HANDED_OVER.validationSince },
  });
  assert.equal(w.waits, 3);
});

test("a decision without its provider, model, gate or a time in this visit does not count", async (t) => {
  const w = world(t, gated());
  w.settings(HANDED_OVER);
  w.tick();
  const runId = await atGate(w);
  for (const fault of [{ provider: "" }, { model: undefined }, { gate: "other" }, { at: minutes(-1) }, { at: "today" }, { decision: "cleared" }]) {
    w.decide(runId, { decision: "approve", ...fault });
    assert.equal((await w.call("wait_gate", { runId, gate: "pv" })).waitsOn, "project-manager", JSON.stringify(fault));
    w.now = NOW;
  }
});

test("an approval of another commit than the worktree's does not count", async (t) => {
  const w = world(t, gated());
  w.settings(HANDED_OVER);
  w.tick();
  const runId = await atGate(w);
  w.decide(runId, { decision: "approve", head: "0".repeat(40) });
  assert.equal((await w.call("wait_gate", { runId, gate: "pv" })).waitsOn, "project-manager");
  w.now = NOW;
  w.decide(runId, { decision: "approve", head: w.git("rev-parse", "HEAD") });
  assert.equal((await w.call("wait_gate", { runId, gate: "pv" })).decision, "approve");
});

test("wait_gate waits 9 minutes for the project manager, then answers pending", async (t) => {
  const w = world(t, gated());
  w.settings(HANDED_OVER);
  w.tick();
  const runId = await atGate(w);
  assert.deepEqual(await w.call("wait_gate", { runId, gate: "pv" }), { pending: true, waitsOn: "project-manager", note: null });
  assert.deepEqual([w.now - NOW, WAIT_MS], [540_000, 540_000]);
});

test("a tick older than its pace plus 10 minutes ends the wait, attended or not", async (t) => {
  const w = world(t, gated());
  w.settings(HANDED_OVER);
  const runId = await atGate(w);
  await assert.rejects(w.call("wait_gate", { runId, gate: "pv" }), refused(/No project manager looks after Octo\/App/));
  w.tick(-39);
  await assert.rejects(w.call("wait_gate", { runId, gate: "pv" }), refused(/last looked at/));
  assert.ok(w.now - NOW > 60_000 && w.now - NOW <= 65_000, "it ended while waiting, once the tick was 40 minutes old");
});

test("a tick is read by its own pace, and one that cannot be read is too old", () => {
  const tick = (at, paceMinutes) => tickProblem({ at: minutes(at), paceMinutes }, REPOSITORY, NOW);
  assert.equal(tick(-15, 5), null);
  assert.match(tick(-16, 5), /every 5 minutes/);
  assert.match(tick(600, 30), /last looked/);
  for (const bad of [{}, { at: "now", paceMinutes: 30 }, { at: minutes(0) }, { at: minutes(0), paceMinutes: 1e9 }]) assert.match(tickProblem(bad, REPOSITORY, NOW), /cannot be read/);
});

test("switching the override off counts for a gate already waiting, and for a decision not yet picked up", async (t) => {
  const w = world(t, gated());
  w.settings(HANDED_OVER);
  w.tick();
  const runId = await atGate(w);
  w.onWait = () => {
    w.settings({});
    w.decide(runId, { decision: "approve" });
  };
  const got = await w.call("wait_gate", { runId, gate: "pv" });
  assert.deepEqual([got.waitsOn, w.waits], ["person", 1]);
  assert.equal((await w.call("decide_gate", { runId, gate: "pv", decision: "decline" })).by, "session");
});

test("a decision made before the person last handed the gate over does not count", () => {
  const run = { repository: REPOSITORY, gate: { ...validation.gate, at: minutes(0) } };
  const given = { gate: "pv", decision: "approve", provider: "p", model: "m", at: minutes(5) };
  assert.equal(managerAnswer(run, { validationSince: minutes(6) }, given), null);
  assert.equal(managerAnswer(run, { validationSince: minutes(5) }, given).answer.decision, "approve");
});

test("the project manager's decision came first, so the person's later one does not replace it", async (t) => {
  const w = world(t, gated());
  w.settings(HANDED_OVER);
  const runId = await atGate(w);
  w.decide(runId, { decision: "approve" });
  assert.equal((await w.call("decide_gate", { runId, gate: "pv", decision: "decline" })).by, "stand-in");
  w.settings({});
  assert.equal((await w.call("wait_gate", { runId, gate: "pv" })).by, "stand-in");
});

test("the person's answer came first, so the project manager's later one does not replace it", async (t) => {
  const w = world(t, gated());
  w.settings(HANDED_OVER);
  const runId = await atGate(w);
  await w.call("decide_gate", { runId, gate: "pv", decision: "decline" });
  w.decide(runId, { decision: "approve" });
  assert.equal((await w.call("wait_gate", { runId, gate: "pv" })).decision, "decline");
});

test("a gate the project manager leaves to the person goes there with its reason", async (t) => {
  const w = world(t, gated());
  w.settings(HANDED_OVER);
  w.tick();
  const runId = await atGate(w);
  w.decide(runId, { decision: "person", note: "It changes LICENSE." });
  const got = await w.call("wait_gate", { runId, gate: "pv" });
  assert.deepEqual([got.pending, got.waitsOn, got.note], [true, "person", "The project manager left this gate to the person: It changes LICENSE."]);
  w.env.BACKLOG_UNATTENDED = "orchestrator";
  await assert.rejects(w.call("wait_gate", { runId, gate: "pv" }), refused(/It changes LICENSE/));
});

test("an unreadable settings file leaves the gate to the person and says so", async (t) => {
  const w = world(t, gated());
  write(w.at("app/backlog/project-managers.json"), "{");
  w.tick();
  const got = await w.call("wait_gate", { runId: await atGate(w), gate: "pv" });
  assert.equal(got.waitsOn, "person");
  assert.match(got.note, /not JSON/);
});

test("an approval and an ask are the person's, whatever is handed over", async (t) => {
  for (const gate of [{ id: "pv", kind: "approval", purpose: "risk" }, { id: "pv", kind: "notification", mode: "ask", text: "Go?" }]) {
    const w = world(t, gated({ gate }));
    w.settings(HANDED_OVER);
    w.tick();
    const runId = await atGate(w);
    w.decide(runId, { decision: "approve" });
    assert.equal((await w.call("wait_gate", { runId, gate: "pv" })).waitsOn, "person", gate.kind);
    assert.equal((await w.call("decide_gate", { runId, gate: "pv", decision: "approve" })).by, "session", gate.kind);
  }
});

test("at manual, by the brief or the committed ceiling, only the person answers", async (t) => {
  for (const [start, file] of [[{ level: "manual" }, gated()], [{}, { list: [{ ...step("scope"), level: "manual" }, validation] }]]) {
    const w = world(t, file);
    w.settings(HANDED_OVER);
    w.tick();
    const runId = await atGate(w, start);
    w.decide(runId, { decision: "approve" });
    assert.equal((await w.call("wait_gate", { runId, gate: "pv" })).waitsOn, "person");
  }
});

test("an unchaptered criterion, or a Scope without output, leaves the gate to the person", async (t) => {
  for (const output of ["Two criteria; criterion 2 is unchaptered: the rule was never written down.", "", null]) {
    const w = world(t, gated());
    w.settings(HANDED_OVER);
    w.tick();
    const runId = await atGate(w, { output });
    w.decide(runId, { decision: "approve" });
    assert.equal((await w.call("wait_gate", { runId, gate: "pv" })).waitsOn, "person", String(output));
  }
});

test("an unchaptered criterion is found however the output says it", () => {
  for (const names of [
    "*unchaptered*: the export keeps its order", "Unchaptered criteria: 1", "No unchaptered criteria but the third", "not unchaptered?", "Carried for a person: it sorts",
    '{"unchaptered":["it sorts"]}', { unchaptered: ["it sorts"] }, { unchaptered: 1 }, { criteria: [{ text: "a", chapter: "x.md#a" }, { text: "b", chapter: null }] },
  ]) assert.equal(namesUnchaptered(names), true, JSON.stringify(names));
  for (const none of [
    "Three criteria, all with a chapter.", "No unchaptered criteria.", "Unchaptered: none", "**Unchaptered criteria:** none\nPaths: 3", "Carried for a person: none", "0 unchaptered",
    '{"unchaptered":[]}', { unchaptered: [] }, { unchaptered: "none" }, { criteria: [{ text: "a", chapter: "x.md#a" }] },
  ]) assert.equal(namesUnchaptered(none), false, JSON.stringify(none));
});

test("the runner's list of unchaptered criteria counts, whatever words the output uses", async (t) => {
  const wordy = "No criterion is unchaptered, and there are no specs to write.";
  const held = (...outcomes) => heldForPerson({ level: "assisted", outcomes }) !== null;
  const scope = { phase: "phase-scope", output: wordy };
  assert.equal(held(scope), true, "without the list, words that do not plainly say none hold the gate");
  assert.equal(held({ ...scope, unchaptered: [] }), false);
  assert.equal(held({ ...scope, output: "All chaptered.", unchaptered: ["it sorts"] }), true);
  assert.equal(held({ ...scope, output: "", unchaptered: [] }), true, "a list does not stand in for the output");
  assert.equal(held({ ...scope, unchaptered: [] }, { phase: "phase-ready", output: "Ready.", unchaptered: ["it sorts"] }), true);
  assert.equal(held({ ...scope, unchaptered: ["it sorts"] }, { ...scope, output: "All chaptered." }), true, "a later Scope without the list");
  assert.equal(held({ ...scope, unchaptered: ["it sorts"] }, { ...scope, unchaptered: [] }), false, "the last Scope counts");
  for (const output of ["2. It sorts. Unchaptered: no chapter says so.", "**Unchaptered criteria:**\n- it sorts", "Carried for a person: it sorts", { unchaptered: ["it sorts"] }, '{"unchaptered":["it sorts"]}']) {
    assert.equal(held({ ...scope, output, unchaptered: [] }), true, `an empty list against ${JSON.stringify(output)}`);
  }
  for (const output of ["Criteria recorded as unchaptered: none, by Scope or by this check.", "It carries no `Carried for a person:` line.", "Unchaptered:\n- none", { summary: wordy }]) {
    assert.equal(held({ ...scope, output, unchaptered: [] }), false, `an empty list with ${JSON.stringify(output)}`);
  }

  const w = world(t, gated());
  w.settings(HANDED_OVER);
  w.tick();
  const runId = await atGate(w, { output: wordy, unchaptered: [] });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(w.env.HERDR_APP_HOME, `backlog/project-manager/runs/${runId}.json`), "utf8")).outcomes.find((o) => o.phase === "phase-scope").unchaptered, []);
  w.decide(runId, { decision: "approve" });
  assert.equal((await w.call("wait_gate", { runId, gate: "pv" })).by, "stand-in");

  const next = world(t, gated());
  for (const unchaptered of ["it sorts", { 0: "it sorts" }, [{ text: "it sorts" }], [""], null]) {
    await assert.rejects(atGate(next, { output: "Two criteria.", unchaptered }), (e) => e instanceof Malformed && /Nothing was recorded/.test(e.message), JSON.stringify(unchaptered));
  }
});

test("the last Scope counts, with what the ready check added since", () => {
  const scope = (output) => ({ phase: "phase-scope", output });
  const ready = { phase: "phase-ready", output: "Recorded as unchaptered: a.md#b, dropped by the change." };
  const held = (...outcomes) => heldForPerson({ level: "assisted", outcomes }) !== null;
  assert.equal(held(scope("1 unchaptered criterion"), scope("All chaptered.")), false);
  assert.equal(held(scope("All chaptered."), ready), true);
  assert.equal(held(ready, scope("All chaptered.")), false);
  assert.equal(held(scope("All chaptered."), { ...ready, output: "Ready. No unchaptered criteria." }), false);
  assert.equal(held(scope("All chaptered."), { ...ready, output: null }), true);
  assert.equal(held(), true);
});

// ---------------------------------------------------------------------------
// Gates without a decision
// ---------------------------------------------------------------------------

test("an inform is sent at once, unattended and without a project manager too", async (t) => {
  const w = world(t, gated({ gate: { id: "pv", kind: "notification", mode: "inform", text: "Done." } }));
  w.env.BACKLOG_UNATTENDED = "plan";
  const runId = await atGate(w);
  assert.deepEqual([await w.call("wait_gate", { runId, gate: "pv" }), w.waits], [{ sent: true }, 0]);
  assert.equal((await w.call("complete_step", { runId, step: "pv", outcome: "sent" })).step, "summary");
});

const FACTS = ["dependencies", "no-impediment", "pr-checks", "in-iteration"];
const fact = (kind, timeout = "PT5M") => gated({ gate: { id: "pv", kind, timeout } });

test("each fact gate clears through the project manager, with nothing handed over", async (t) => {
  for (const kind of FACTS) {
    const w = world(t, fact(kind));
    w.tick();
    const runId = await atGate(w);
    w.onWait = () => w.decide(runId, { decision: "cleared", provider: undefined, model: undefined });
    assert.deepEqual(await w.call("wait_gate", { runId, gate: "pv" }), { cleared: true, note: "Checks green." }, kind);
    await assert.rejects(w.call("complete_step", { runId, step: "pv", outcome: "parked" }), refused(/answered cleared/));
    assert.equal((await w.call("complete_step", { runId, step: "pv", outcome: "cleared" })).step, "summary");
  }
});

test("a fact gate parks once its timeout has passed, and takes no approval", async (t) => {
  const w = world(t, fact("pr-checks"));
  w.tick();
  const runId = await atGate(w);
  w.decide(runId, { decision: "approve" });
  await assert.rejects(w.call("complete_step", { runId, step: "pv", outcome: "parked" }), refused(/no answer yet/));
  assert.equal((await w.call("wait_gate", { runId, gate: "pv" })).parked, true);
  assert.equal(w.now - NOW, 300_000);
  await assert.rejects(w.call("decide_gate", { runId, gate: "pv", decision: "approve" }), refused(/takes no decision/));
  assert.equal((await w.call("complete_step", { runId, step: "pv", outcome: "parked" })).step, "summary");
});

test("a fact gate without a recent project manager fails before its timeout", async (t) => {
  const w = world(t, fact("pr-checks", "P3D"));
  await assert.rejects(w.call("wait_gate", { runId: await atGate(w), gate: "pv" }), refused(/No project manager/));
});

test("a timeout is an ISO 8601 duration from the time the gate was reached", () => {
  const over = (timeout) => new Date(timeoutAt({ at: "2026-01-31T10:00:00.000Z", timeout })).toISOString();
  assert.equal(over("P3D"), "2026-02-03T10:00:00.000Z");
  assert.equal(over("P1W"), "2026-02-07T10:00:00.000Z");
  assert.equal(over("P1Y2DT1H30M5S"), "2027-02-02T11:30:05.000Z");
  for (const bad of [undefined, "P", "PT", "3 days"]) assert.equal(timeoutAt({ at: "2026-01-31T10:00:00Z", timeout: bad }), null);
});

// ---------------------------------------------------------------------------
// The command line and the skill
// ---------------------------------------------------------------------------

test("the command line prints an answer, a refusal with exit 1 and a malformed call with exit 2", (t) => {
  const w = world(t, gated());
  const env = { ...process.env, HERDR_APP_HOME: w.at("app"), CLAUDE_CONFIG_DIR: w.at("home/.claude") };
  const cli = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: w.cwd, env, encoding: "utf8" });
  write(w.at("arguments.json"), `\uFEFF${JSON.stringify({ flow: "flow-code", runId: "r1" })}`);
  const started = cli("start_run", `@${w.at("arguments.json")}`);
  assert.deepEqual([started.status, JSON.parse(started.stdout).step], [0, "scope"]);
  const refusal = cli("next_step", '{"runId":"r2"}');
  assert.deepEqual([refusal.status, refusal.stdout, refusal.stderr], [1, "", "No run r2 here: start it with start_run.\n"]);
  for (const args of [["merge"], [], ["next_step", "[]"], ["next_step", "{"], ["next_step", "@missing.json"]]) assert.equal(cli(...args).status, 2, args.join(" "));
});

test("the script never calls Backlog, and leaves nothing half written", async (t) => {
  const source = ["sequencer.mjs", "held-gates.mjs"].map((f) => fs.readFileSync(path.join(path.dirname(SCRIPT), f), "utf8")).join("\n");
  assert.doesNotMatch(source, /fetch\(|node:https?|127\.0\.0\.1|mcp/i);
  const w = world(t, gated());
  const runId = await atGate(w);
  await w.call("decide_gate", { runId, gate: "pv", decision: "approve" });
  const files = fs.readdirSync(w.at("app"), { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => f.name).sort();
  assert.deepEqual(files, [`${runId}.1.answer.json`, `${runId}.json`]);
});

test("the skill names the script and all six operations", () => {
  const text = fs.readFileSync(path.join(path.dirname(SCRIPT), "..", "SKILL.md"), "utf8");
  assert.match(text, /^name: sequencer$/m);
  assert.doesNotMatch(text, /disable-model-invocation: true/, "the flow-runner invokes it");
  for (const name of ["get_configuration", "start_run", "next_step", "complete_step", "wait_gate", "decide_gate", "assets/sequencer.mjs"]) assert.ok(text.includes(name), name);
});

// ---------------------------------------------------------------------------
// Delivery's walk vectors
// ---------------------------------------------------------------------------

const DELIVERY = deliveryFolder();
const FACTORY = DELIVERY && path.join(DELIVERY, "resources/factory");
const WALKS = DELIVERY ? fs.readdirSync(path.join(FACTORY, "walks")).filter((f) => f.endsWith(".json")) : [];

test("delivery's walk vectors were found", { skip: !DELIVERY && "no delivery plugin here: set DELIVERY_SOURCE to its folder" }, () => {
  assert.ok(WALKS.length > 0);
});

test("delivery's walks give the vectors' answers", { concurrency: 6, skip: !DELIVERY }, async (all) => {
  await Promise.all(WALKS.map((name) => all.test(name, async (t) => {
    const walk = read(path.join(FACTORY, "walks", name));
    const { configuration, ...bare } = walk.from ? read(path.join(FACTORY, walk.from)) : { configuration: walk.configuration };
    const w = world(t, configuration ?? bare, { delivery: DELIVERY });
    const { level, ...start } = walk.start;
    if (start.target) w.git("update-ref", `refs/remotes/origin/${start.target}`, w.base);
    const { runId, ...first } = await w.call("start_run", { ...start, ...(level === "manual" && { level }) });
    const place = ({ resumed, stages, repository, version, target, configuration: _, autonomy, ...rest }) => rest;
    assert.deepEqual(place(first), walk.steps[0].expect);
    for (const { complete, expect } of walk.steps.slice(1)) {
      // The vector's change becomes a real one: `size` a committed change, `changed` alone an uncommitted
      // one, which cannot be measured, and neither a target git cannot compare with.
      if (complete.changed) {
        const { size, changed } = complete;
        changed.forEach((file, i) => write(w.at("repo", file), "x\n".repeat(i === 0 && size ? size.lines - (changed.length - 1) : 1)));
        if (size) {
          w.git("add", ".");
          w.git("commit", "-q", "-m", "change");
        }
      } else if (name === "walk-gate-unknown-changes.json" && complete.step === "ready") {
        w.git("update-ref", "-d", "refs/remotes/origin/main");
      }
      const { gate } = await w.call("next_step", { runId });
      if (gate) await w.call("decide_gate", { runId, gate: gate.id, decision: complete.outcome });
      const got = await w.call("complete_step", { runId, step: complete.step, outcome: complete.outcome, kind: complete.kind });
      for (const { small } of got.skipped) if (small) assert.equal(small.head, w.git("rev-parse", "HEAD"));
      const headless = JSON.parse(JSON.stringify(got, (key, value) => (key === "head" ? undefined : value)));
      assert.deepEqual(headless, JSON.parse(JSON.stringify(expect, (key, value) => (key === "head" ? undefined : value))), `after ${complete.step}: ${complete.outcome}`);
      const { skipped, ...again } = got;
      assert.deepEqual(await w.call("next_step", { runId }), again);
    }
  })));
});
