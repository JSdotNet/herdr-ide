// The gates a project manager decides, through gates.mjs: the checks at Personal Validation, and which
// decision it writes. Git runs for real in a scratch repository; gh answers from the test.
//   node --test plugins/herdr-ide/tests/gates.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { globMatches, judgeFrom, judgeRefusals, namedTraces, pathFailures, proofOf } from "../skills/project-manager/assets/gate-rules.mjs";
import { answer } from "../skills/project-manager/assets/gates.mjs";
import { managerAnswer } from "../skills/sequencer/assets/held-gates.mjs";
import { settingsOf } from "../skills/sequencer/assets/manager-settings.mjs";

const NOW = Date.parse("2026-12-29T12:00:00Z");
const at = (minutes) => new Date(NOW + minutes * 60_000).toISOString();
const REPOSITORY = "Octo/App";
const write = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof value === "string" ? value : JSON.stringify(value));
};
const outcome = (phase, ended, output = "Done.") => ({ step: phase.slice(6), phase, outcome: ended, output, at: at(-10) });
const BUILT = [
  outcome("phase-scope", "scoped", "Two criteria, each with its chapter."), outcome("phase-implement", "built"), outcome("phase-review", "clean"),
  outcome("phase-build-test", "green"), outcome("phase-verify", "passed"), outcome("phase-spec-check", "aligned", "The marked trace is `.evidence/r1/trace.json`."), outcome("phase-ready", "ready"),
];
const JUDGED = { approve: true, scope: true, evidence: true, reasons: [], settledBy: "\"It greets\": a.js", provider: "anthropic", model: "opus" };
const GREEN = [{ name: "build", status: "COMPLETED", conclusion: "SUCCESS" }];

// A run at Personal Validation whose every check passes, handed to the project manager, without a pull request.
function world(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "gates-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const repo = path.join(root, "repo");
  const pm = (...parts) => path.join(root, "app/backlog/project-manager", ...parts);
  const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "core.autocrlf=false", ...args], { cwd: repo, encoding: "utf8" }).trim();
  fs.mkdirSync(repo);
  git("init", "-q", "-b", "main");
  const w = {
    repo, pm, git, now: NOW, prs: [], asked: [],
    commit(files) {
      for (const [file, text] of Object.entries(files)) write(path.join(repo, file), text);
      git("add", ".");
      git("commit", "-q", "-m", "change");
      return git("rev-parse", "HEAD");
    },
    settings: (entry) => write(path.join(root, "app/backlog/project-managers.json"), { version: 1, repositories: { "octo/app": entry } }),
    run: (over = {}) => write(pm("runs/r1.json"), {
      runId: "r1", repository: REPOSITORY, worktree: repo, branch: "work", target: "main", level: "assisted", flow: "flow-code", title: "Greet", outcomes: BUILT,
      gate: { id: "pv", kind: "personal-validation", at: at(-5), visit: 7 }, ...over,
    }),
    trace: (over = {}) => write(path.join(repo, ".evidence/r1/trace.json"), { branch: "work", commit: git("rev-parse", "HEAD"), base: { ref: "origin/main", commit: "x" }, rows: [], removed: [], ...over }),
    pr: (over = {}) => ({ number: 5, url: "https://github.com/Octo/App/pull/5", headRefOid: git("rev-parse", "HEAD"), baseRefName: "main", isCrossRepository: false, statusCheckRollup: GREEN, ...over }),
    call: (...args) => answer(args, {
      env: { HERDR_APP_HOME: path.join(root, "app") }, home: root, now: () => w.now,
      gh: async (command, args) => {
        w.asked.push([command, ...args].join(" "));
        return w.prs ? { code: 0, stdout: JSON.stringify(w.prs), stderr: "" } : { code: 1, stdout: "", stderr: "HTTP 502" };
      },
    }),
    judge(given = JUDGED) {
      write(path.join(root, "judge.json"), typeof given === "string" ? given : { run: "r1", head: git("rev-parse", "HEAD"), ...given });
      return `@${path.join(root, "judge.json")}`;
    },
    decided: () => JSON.parse(fs.readFileSync(pm("decisions/r1.7.manager.json"), "utf8")),
  };
  w.commit({ "base.txt": "base", ".gitignore": ".evidence/\n" });
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  git("switch", "-q", "-c", "work");
  w.commit({ "a.js": "hello" });
  w.settings({ validation: "manager", validationSince: at(-600), judgeModel: "opus" });
  w.run();
  w.trace();
  return w;
}
const failing = async (w) => (await w.call("facts", "r1")).failures;

// ---------------------------------------------------------------------------
// The list
// ---------------------------------------------------------------------------

test("list writes the tick at the settings' pace or the loop's own, and answers the settings", async (t) => {
  const w = world(t);
  const { settings } = await w.call("list", "Octo/App");
  const tick = () => JSON.parse(fs.readFileSync(w.pm("ticks/Octo__App.json"), "utf8"));
  assert.deepEqual([settings.validation, settings.judgeModel, tick()], ["manager", "opus", { repository: "Octo/App", at: at(0), paceMinutes: 30 }]);
  await w.call("list", "octo/app", "120");
  assert.deepEqual([tick().paceMinutes, fs.readdirSync(w.pm("ticks"))], [120, ["Octo__App.json"]]);
  await assert.rejects(w.call("list", "octo/app", "0"), /no pace/);
  await assert.rejects(w.call("list", "app"), /no owner\/name/);
});

test("list names each waiting gate with its route, and no other", async (t) => {
  const w = world(t);
  const other = (runId, over) => write(w.pm(`runs/${runId}.json`), { runId, repository: REPOSITORY, worktree: w.repo, level: "assisted", outcomes: [], ...over });
  const gate = (kind, mode) => ({ gate: { id: "g", kind, mode, at: at(-1), visit: 1 } });
  other("approval", gate("approval"));
  other("checks", gate("pr-checks"));
  other("inform", gate("notification", "inform"));
  other("between", { gate: null });
  other("elsewhere", { ...gate("approval"), repository: "octo/other" });
  other("answered", gate("approval"));
  write(w.pm("decisions/answered.1.answer.json"), { decision: "approve" });
  write(w.pm("runs/broken.json"), "{");
  const { gates, problems } = await w.call("list", "octo/app");
  assert.deepEqual(gates.map((g) => [g.run, g.kind, g.route]), [["approval", "approval", "person"], ["checks", "pr-checks", "manager"], ["r1", "personal-validation", "manager"]]);
  assert.deepEqual([gates[2].worktree, gates[2].decided, problems], [w.repo, null, ["broken.json could not be read as a run."]]);
  w.settings({});
  assert.equal((await w.call("list", "octo/app")).gates[2].route, "person");
});

test("a gate already left to the person says so in the list", async (t) => {
  const w = world(t);
  await w.call("decide", "r1");
  const { decided } = (await w.call("list", "octo/app")).gates[0];
  assert.deepEqual([decided.decision, /not checked/.test(decided.note)], ["person", true]);
});

// ---------------------------------------------------------------------------
// The facts
// ---------------------------------------------------------------------------

test("a run that passes every check is for the judge, with what the judge reads", async (t) => {
  const w = world(t);
  const facts = await w.call("facts", "r1");
  assert.deepEqual([facts.failures, facts.judge, facts.pending, facts.judgeModel, facts.files], [[], true, false, "opus", ["a.js"]]);
  assert.deepEqual([facts.head, facts.base], [w.git("rev-parse", "HEAD"), { ref: "main", commit: w.git("rev-parse", "main") }]);
  assert.ok(fs.existsSync(facts.brief) && fs.existsSync(facts.runFile));
});

test("facts refuses a gate that is no Personal Validation, is answered, or is not there", async (t) => {
  const w = world(t);
  await assert.rejects(w.call("facts", "r2"), /No run r2/);
  await assert.rejects(w.call("facts", "../r1"), /no run id/);
  write(w.pm("decisions/r1.7.answer.json"), { decision: "approve" });
  await assert.rejects(w.call("facts", "r1"), /already answered/);
  w.run({ gate: null });
  await assert.rejects(w.call("facts", "r1"), /waits at no gate/);
  w.run({ gate: { id: "ok", kind: "approval", at: at(-1), visit: 8 } });
  await assert.rejects(w.call("facts", "r1"), /facts is for Personal Validation/);
});

test("a protected path fails, also one the person added, and a deleted or renamed one", async (t) => {
  const w = world(t);
  w.settings({ validation: "manager", validationSince: at(-600), protectedPaths: ["Base.txt"] });
  w.git("mv", "base.txt", "moved.txt");
  w.commit({ "infra/main.tf": "x" });
  w.trace();
  assert.deepEqual(await failing(w), ["It changes the protected path base.txt.", "It changes the protected path infra/main.tf."]);
});

test("the path rules", () => {
  const caught = (file, own = []) => pathFailures([file], own).length === 1;
  for (const file of [".devbook/config.json", ".github/workflows/a/b.yml", "LICENSE", "license.md", "infra/x", "a/b/c.bicep", "c.bicep", "infra", ".github/workflows", ".devbook", ".devbook/architecture/adr/1.md", ".Devbook/x.md", ".devbook/domain/requirements/x.md"]) assert.ok(caught(file), file);
  for (const file of ["src/LICENSE", "a.js", "src/infra/x", ".devbook/domain/a/requirements.md", ".devbook/domain/requirements.b.md", ".devbook/domain/a/domain.b.invariants.md"]) assert.equal(caught(file), false, file);
  for (const [glob, file] of [["docs", "docs/a/b.md"], ["docs/", "docs/a.md"], ["./docs/**", "docs/a.md"], ["src\\*.js", "src/a.js"], ["a?.js", "ab.js"], ["**/secret/**", "x/secret/y"]]) assert.ok(globMatches(glob, file), glob);
  assert.equal(globMatches("src/*.js", "src/a/b.js"), false);
  assert.match(pathFailures(["a.js"], ["src/{a,b}"])[0], /no glob this check reads/);
  assert.equal(pathFailures(null, []).length, 1);
  assert.equal(pathFailures([], []).length, 1);
});

test("a flow-spec run and an unchaptered criterion are the person's", async (t) => {
  const w = world(t);
  w.run({ flow: "flow-spec" });
  assert.match((await failing(w))[0], /flow-spec run/);
  w.run({ outcomes: [outcome("phase-scope", "scoped", "Unchaptered: the colour."), ...BUILT.slice(1)] });
  const facts = await w.call("facts", "r1");
  assert.deepEqual([facts.route, facts.judge, facts.failures.length], ["person", false, 1]);
});

test("without a pull request Review, Build & Test and Verify count since the last Implement", async (t) => {
  const w = world(t);
  for (const [phase, ended] of [["phase-review", "blockers"], ["phase-build-test", "red"], ["phase-verify", "skipped"]]) {
    w.run({ outcomes: BUILT.map((o) => (o.phase === phase ? { ...o, outcome: ended } : o)) });
    assert.match((await failing(w)).join(), new RegExp(`ended ${ended}`));
  }
  w.run({ outcomes: [...BUILT, outcome("phase-implement", "built"), BUILT[5]] });
  assert.equal((await failing(w)).filter((f) => /ended not run/.test(f)).length, 3);
});

test("a run whose own step ended badly fails with green checks too", async (t) => {
  const w = world(t);
  w.prs = [w.pr()];
  for (const [phase, ended] of [["phase-review", "blockers"], ["phase-build-test", "red"], ["phase-verify", "failed"], ["phase-ready", "missing"]]) {
    w.run({ outcomes: BUILT.map((o) => (o.phase === phase ? { ...o, outcome: ended } : o)) });
    assert.deepEqual(await failing(w), [`The run's last ${phase.slice(6)} step ended ${ended}.`]);
  }
});

test("a run still handing over is pending, and after 15 minutes its gate is the person's", async (t) => {
  const w = world(t);
  w.commit({ "b.js": "x" });
  w.trace();
  write(path.join(w.repo, "loose.txt"), "x");
  w.prs = [w.pr({ headRefOid: "0".repeat(40), statusCheckRollup: [] })];
  const early = await w.call("facts", "r1");
  assert.deepEqual([early.pending, early.judge, early.failures.length], [true, false, 3]);
  w.now += 10 * 60_000;
  assert.equal((await w.call("facts", "r1")).pending, false);
});

test("with a pull request its checks count, at the worktree's head commit", async (t) => {
  const w = world(t);
  w.run({ outcomes: BUILT.filter((o) => o.phase !== "phase-verify"), gate: { id: "pv", kind: "personal-validation", at: at(-60), visit: 7 } });
  w.prs = [w.pr(), w.pr({ number: 6, isCrossRepository: true })];
  const good = await w.call("facts", "r1");
  assert.deepEqual([good.failures, good.pr.number], [[], 5]);
  w.prs = [w.pr({ statusCheckRollup: [{ name: "build", status: "IN_PROGRESS" }] })];
  const waiting = await w.call("facts", "r1");
  assert.deepEqual([waiting.pending, waiting.judge, waiting.failures], [true, false, ["The checks of pull request 5 still run: build."]]);
  for (const [prs, why] of [
    [[w.pr({ statusCheckRollup: [{ name: "build", status: "COMPLETED", conclusion: "FAILURE" }] })], /fail: build/], [[w.pr({ statusCheckRollup: [] })], /are not there/], [[w.pr({ statusCheckRollup: [{ name: "build", status: "COMPLETED", conclusion: "SKIPPED" }] })], /all skipped/],
    [[w.pr({ headRefOid: "0".repeat(40) })], /not at the worktree's head/], [[w.pr(), w.pr({ number: 6 })], /2 open pull requests/], [null, /could not be read/],
  ]) {
    w.prs = prs;
    const facts = await w.call("facts", "r1");
    assert.deepEqual([facts.judge, facts.pending], [false, false]);
    assert.match(facts.failures.join(), why);
  }
});

test("work not committed, an unknown target and a worktree that is gone fail", async (t) => {
  const w = world(t);
  write(path.join(w.repo, "loose.txt"), "x");
  assert.deepEqual(await failing(w), ["Not everything is committed: loose.txt."]);
  fs.rmSync(path.join(w.repo, "loose.txt"));
  w.run({ target: null });
  assert.match((await failing(w))[0], /files could not be read/);
  w.run({ worktree: path.join(w.repo, "gone") });
  assert.ok((await failing(w)).length > 3);
});

test("the trace is the run's own, of this branch, commit and base", async (t) => {
  const w = world(t);
  const parent = w.git("rev-parse", "HEAD");
  w.commit({ "b.js": "x" });
  w.trace({ commit: parent });
  assert.deepEqual(await failing(w), []);
  for (const [over, why] of [[{ commit: w.git("rev-parse", "main") }, /of commit/], [{ branch: "other" }, /of branch other/], [{ base: undefined }, /not marked/], [{ base: { ref: "origin/dev" } }, /not marked against main/], [{ rows: null }, /no single trace/]]) {
    w.trace(over);
    assert.match((await failing(w)).join(), why);
  }
  fs.rmSync(path.join(w.repo, ".evidence"), { recursive: true });
  assert.match((await failing(w)).join(), /no single trace/);
});

test("a trace outside the worktree is not read", async (t) => {
  const w = world(t);
  const outside = path.join(w.repo, "..", "trace.json");
  fs.copyFileSync(path.join(w.repo, ".evidence/r1/trace.json"), outside);
  w.run({ outcomes: BUILT.map((o) => (o.phase === "phase-spec-check" ? { ...o, output: { trace: outside } } : o)) });
  assert.match((await failing(w)).join(), /no single trace/);
});

test("every spec the trace marks is passed and carries no error", () => {
  const of = (rows) => proofOf({ branch: "b", commit: "abcdef1", base: { ref: "origin/main" }, rows }, { branch: "b", head: "abcdef1234", parent: null, base: "main" });
  const row = { chapter: "r.md#a", change: "added", result: "passed", flags: [{ flag: "name drift", severity: "warning" }] };
  assert.deepEqual([of([row, { chapter: "r.md#b", result: "failed" }])].map((p) => [p.failures, p.marked.length]), [[[], 1]]);
  assert.match(of([{ ...row, result: "failed" }]).failures[0], /reads failed/);
  assert.match(of([{ ...row, result: null }]).failures[0], /no result/);
  assert.match(of([{ ...row, flags: [{ flag: "vacuous", severity: "error" }] }]).failures[0], /flagged: vacuous/);
});

test("the trace's path is found in words, in fields and with spaces", () => {
  const named = (output) => namedTraces({ outcomes: [outcome("phase-spec-check", "aligned", output)] });
  assert.deepEqual(named("Wrote `.evidence/r/trace.json` and trace.md."), [".evidence/r/trace.json"]);
  assert.ok(named({ proof: { trace: "D:\\my work\\r\\trace.json" } }).includes("D:\\my work\\r\\trace.json"));
  for (const text of ["**.evidence/r/trace.json**", "trace=.evidence/r/trace.json"]) assert.ok(named(text).includes(".evidence/r/trace.json"), text);
  assert.deepEqual(named(null), []);
});

// ---------------------------------------------------------------------------
// The decision
// ---------------------------------------------------------------------------

test("an approval is one the sequencer accepts, with the judge's reason and model", async (t) => {
  const w = world(t);
  await w.call("facts", "r1");
  assert.equal((await w.call("decide", "r1", w.judge({ ...JUDGED, model: "claude-opus" }))).decision, "approve");
  const given = w.decided();
  assert.deepEqual(given, { gate: "pv", decision: "approve", note: "\"It greets\": a.js (judged by anthropic/opus)", provider: "anthropic", model: "opus", head: w.git("rev-parse", "HEAD"), at: at(0) });
  assert.equal((await w.call("list", "octo/app")).gates[0].decided.decision, "approve");
  const held = JSON.parse(fs.readFileSync(w.pm("runs/r1.json"), "utf8"));
  const settings = settingsOf({ state: "ok", repositories: { "octo/app": { validation: "manager", validationSince: at(-600) } } }, REPOSITORY);
  assert.equal(managerAnswer(held, settings, given).answer.decision, "approve");
  w.commit({ "b.js": "x" });
  assert.equal((await w.call("list", "octo/app")).gates[0].decided, null, "an approval of another commit does not count");
});

const leaves = async (w, why, judge = w.judge()) => {
  const { decision, reasons } = await w.call("decide", "r1", ...(judge ? [judge] : []));
  assert.equal(decision, "person");
  assert.match(reasons.join(" "), why);
  assert.deepEqual([w.decided().decision, w.decided().note], ["person", reasons.join(" ")]);
};

test("each thing an approval needs leaves the gate to the person when it is missing", async (t) => {
  const w = world(t);
  await leaves(w, /facts were not checked/);
  await w.call("facts", "r1");
  await leaves(w, /No judge answered/, null);
  await leaves(w, /did not approve\. Too wide\./, w.judge({ ...JUDGED, approve: false, reasons: ["Too wide."] }));
  w.settings({});
  await leaves(w, /the person's/);
  w.settings({ validation: "manager", validationSince: at(-600) });
  w.prs = [w.pr({ statusCheckRollup: [{ name: "build", status: "COMPLETED", conclusion: "FAILURE" }] })];
  await leaves(w, /fail: build/);
  w.prs = [];
  w.commit({ "b.js": "x" });
  w.trace();
  await leaves(w, /head commit moved/);
});

test("a judge's answer approves only when it is complete", () => {
  const here = { run: "r1", head: "abc" };
  const given = { ...JUDGED, ...here };
  assert.deepEqual(judgeRefusals(given, here), []);
  for (const other of [{ run: "r2" }, { head: "abd" }, { head: undefined }]) assert.match(judgeRefusals({ ...given, ...other }, here)[0], /not about this run/);
  assert.equal(judgeRefusals(null, here).length, 1);
  for (const over of [{ approve: "yes" }, { scope: false }, { evidence: undefined }, { settledBy: " " }, { provider: null }, { model: "" }]) assert.equal(judgeRefusals({ ...given, ...over }, here).length, 1, JSON.stringify(over));
});

test("a judge's answer is read inside a code fence, and one that is none decides nothing", async (t) => {
  assert.deepEqual(judgeFrom(`\`\`\`json\n${JSON.stringify(JUDGED, null, 2)}\n\`\`\`\n`), JUDGED);
  const w = world(t);
  await w.call("facts", "r1");
  for (const none of ["I approve.", "[]", "null"]) await assert.rejects(w.call("decide", "r1", w.judge(none)), /nothing is decided/);
  assert.equal(fs.existsSync(w.pm("decisions/r1.7.manager.json")), false);
});

test("a gate of another kind is left to the person, and a fact gate is not decided", async (t) => {
  const w = world(t);
  w.run({ gate: { id: "ok", kind: "approval", at: at(-1), visit: 7 } });
  await leaves(w, /Only the person answers/);
  w.run({ gate: { id: "it", kind: "in-iteration", at: at(-1), visit: 7 } });
  await assert.rejects(w.call("decide", "r1"), /clear it with fact/);
});

test("fact clears a fact gate only, and pr-checks only when they are green", async (t) => {
  const w = world(t);
  await assert.rejects(w.call("fact", "r1", "cleared"), /checks no fact/);
  w.run({ gate: { id: "ci", kind: "pr-checks", at: at(-1), visit: 7 } });
  await assert.rejects(w.call("fact", "r1", "parked"), /only ever cleared/);
  for (const [prs, why] of [[[], /no open pull request/], [null, /could not be read/], [[w.pr({ statusCheckRollup: [{ name: "build", status: "QUEUED" }] })], /still run/]]) {
    w.prs = prs;
    const { cleared, reasons } = await w.call("fact", "r1", "cleared");
    assert.deepEqual([cleared, why.test(reasons[0]), fs.existsSync(w.pm("decisions/r1.7.manager.json"))], [false, true, false]);
  }
  w.prs = [w.pr()];
  assert.equal((await w.call("fact", "r1", "cleared")).cleared, true);
  const held = JSON.parse(fs.readFileSync(w.pm("runs/r1.json"), "utf8"));
  assert.deepEqual(managerAnswer(held, {}, w.decided()), { answer: { cleared: true, note: null } });
});

test("a call that is no command is malformed", async (t) => {
  const w = world(t);
  for (const args of [[], ["list"], ["approve", "r1"], ["facts", "r1", "x"], ["decide", "r1", "judge.json"], ["constructor", "x"]]) await assert.rejects(w.call(...args), /usage|file, named as/);
});
