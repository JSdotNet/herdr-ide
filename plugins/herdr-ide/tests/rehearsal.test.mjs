// The gate from start to finish: a run on a throwaway copy of the herd board, driven as delivery's
// flow-runner drives it, with the project manager's round beside it. git and devbook's trace run for real,
// gh and the judge answer from the test. The steps are delivery's own lanes on the delivery plugin, or on
// a stand-in for its walker where that is not installed.
//   node --test plugins/herdr-ide/tests/rehearsal.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { withSetting, managersFrom, managersText } from "../skills/project-manager/assets/manager-settings.mjs";
import { answer as decides } from "../skills/project-manager/assets/gates.mjs";
import { Refusal, answer as walks } from "../skills/sequencer/assets/sequencer.mjs";
import { WALKER, deliveryFolder } from "./fixtures/delivery.mjs";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const REPOSITORY = "Octo/herd-board";
const MINUTE = 60_000;
const START = Date.parse("2026-12-29T12:00:00Z");
const SINCE = new Date(START - 60 * MINUTE).toISOString();
const DELIVERY = deliveryFolder();
const REQUIREMENTS = ".devbook/domain/herdr-board/requirements.md";
const CLAIM = `${REQUIREMENTS}#requirement-card-count`;
const LINK = "integration:node:samples/herdr-board/board.test.mjs#A person sees the card count";

const write = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof value === "string" ? value : JSON.stringify(value));
};
const read = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

// ---------------------------------------------------------------------------
// The throwaway repository
// ---------------------------------------------------------------------------

const PATH_TO_GATE = ["update-base", "scope", "implement", "review", "build-test", "verify", "spec-check", "ready"];
const OUTCOMES = { "update-base": "updated", scope: "scoped", implement: "built", review: "clean", "build-test": "green", verify: "passed", "spec-check": "aligned", ready: "ready" };

// delivery's default lanes, with a pr-checks gate after Create Pull Request when asked.
function lanesWith(checks) {
  const gate = { kind: "pr-checks", timeout: "P1D" };
  if (!DELIVERY) {
    const step = (id) => ({ step: id, phase: `phase-${id}` });
    const list = [...PATH_TO_GATE.map(step), { gate: { id: "personal-validation", kind: "personal-validation" } }, step("create-pr"), ...(checks ? [{ gate: { id: "pr-checks", ...gate } }] : []), step("report-back"), step("summary")];
    return { list };
  }
  const lanes = read(path.join(DELIVERY, "resources/factory/lanes.json"));
  if (checks) {
    const { steps } = lanes.lanes.feature;
    steps["create-pr"].next = "pr-checks";
    steps["pr-checks"] = { gate, next: { cleared: "report-back", parked: "summary" } };
  }
  return lanes;
}

// The board and its requirements on `main`, a work branch, a scratch app home, and one clock for all.
function stage(t, { checks = false } = {}) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "rehearsal-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const at = (...parts) => path.join(root, ...parts);
  const repo = at("repo");
  const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "core.autocrlf=false", ...args], { cwd: repo, encoding: "utf8" }).trim();
  const env = { HERDR_APP_HOME: at("app") };
  for (const part of ["samples/herdr-board", ".devbook/domain/herdr-board", ".devbook/_tools/devbook-meta"]) {
    fs.cpSync(path.join(ROOT, part), path.join(repo, part), { recursive: true, filter: (file) => !/devbook-meta.*\.test\.mjs$/.test(file) });
  }
  write(at("repo/.devbook/factory.json"), lanesWith(checks));
  write(at("repo/.devbook/config.json"), { id: "herd-board", bindings: { "delivery.sequencer": { provider: "herdr-ide:sequencer" } } });
  write(at("repo/.gitignore"), ".evidence/\n");
  if (!DELIVERY) write(at("delivery/tools/factory/sequencer.mjs"), WALKER);
  write(at("home/.claude/plugins/installed_plugins.json"), { plugins: { "delivery@market": [{ installPath: DELIVERY ?? at("delivery") }] } });
  git("init", "-q", "-b", "main");
  git("remote", "add", "origin", `https://github.com/${REPOSITORY}.git`);
  git("add", ".");
  git("commit", "-q", "-m", "board");
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  git("symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  git("switch", "-q", "-c", "work");

  const w = {
    git, repo, now: START, env, pr: null, waits: 0, beside: null,
    pm: (...parts) => at("app/backlog/project-manager", ...parts),
    // The person's choice on the Factory tab, kept as the tab keeps it.
    choose(value, when = SINCE) {
      const file = at("app/backlog/project-managers.json");
      const managers = managersFrom(fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null);
      write(file, managersText(withSetting(managers, REPOSITORY, "validation", value, new Date(when))));
    },
    // One sequencer operation. While it waits, `beside` is what the rest of the machine does.
    ask: (operation, args = {}) => walks(operation, args, { env, cwd: repo, home: at("home"), now: () => w.now, sleep: async (ms) => { w.now += ms; w.waits++; await w.beside?.(); } }),
    gates: (...args) => decides(args, {
      env, home: at("home"), now: () => w.now,
      gh: async () => ({ code: 0, stdout: JSON.stringify(w.pr ? [{ number: 1, url: `https://github.com/${REPOSITORY}/pull/1`, headRefOid: git("rev-parse", "HEAD"), baseRefName: "main", isCrossRepository: false, statusCheckRollup: [{ name: "test", status: "COMPLETED", conclusion: w.pr }] }] : []), stderr: "" }),
    }),
    file: (name, value) => write(at(name), value),
    at,
  };
  return w;
}

// ---------------------------------------------------------------------------
// The flow-runner
// ---------------------------------------------------------------------------

const SCOPE = `Scope: show the card count in words.\n1. The board shows how many cards it holds. Chapter: ${CLAIM}\nNo criterion is unchaptered, and there are no specs to write.`;

// What the change commits beside the board's own files.
function build(w, files = {}) {
  const requirements = path.join(w.repo, REQUIREMENTS);
  fs.writeFileSync(requirements, fs.readFileSync(requirements, "utf8").replace("SHALL show how many cards it holds.", "SHALL show how many cards it holds, in words."));
  for (const [file, text] of Object.entries({ "samples/herdr-board/board.js": "export const cardCount = (cards) => `${cards.length} cards`;\n", ...files })) write(path.join(w.repo, file), text);
  w.git("add", ".");
  w.git("commit", "-q", "-m", "feat: count the cards");
  w.pr ??= "SUCCESS";
}

// Spec Check's trace, by devbook's own tool from the run's manifest, and the summary that names it.
function specCheck(w) {
  const manifest = {
    version: 1, branch: "work", commit: w.git("rev-parse", "HEAD"), ranAt: new Date(w.now).toISOString(), depth: "full",
    items: [{ claim: CLAIM, link: LINK, kind: "test", path: "tests.tap", outcome: "passed" }],
  };
  write(path.join(w.repo, ".evidence/run/manifest.json"), manifest);
  try {
    execFileSync(process.execPath, [".devbook/_tools/devbook-meta/build.mjs", "--check", "--results", ".evidence/run/manifest.json", "--base", "origin/main"], { cwd: w.repo, encoding: "utf8", stdio: "pipe" });
  } catch (e) {
    // The board's chapters point at architecture chapters the copy leaves out, which fails the check, not the trace.
    if (!e.stdout?.includes("trace.json")) throw e;
  }
  return "One row, aligned. The marked trace is `.evidence/run/trace.json`, with no flag.";
}

// Runs the flow up to Personal Validation, each step with its whole summary as `output`.
async function toGate(w, { files, scope = SCOPE, unchaptered = [] } = {}) {
  const { version } = await w.ask("get_configuration", { repository: REPOSITORY, commit: "HEAD" });
  let next = await w.ask("start_run", { flow: "flow-code", target: "main", defaultBranch: "main", version, title: "Count the cards" });
  const { runId } = next;
  for (const step of PATH_TO_GATE) {
    assert.equal(next.step, step);
    if (step === "implement") build(w, files);
    const output = { scope, "spec-check": () => specCheck(w), ready: "Ready. Criteria recorded as unchaptered: none, by Scope or by this check." }[step] ?? "Done.";
    next = await w.ask("complete_step", { runId, step, outcome: OUTCOMES[step], output: typeof output === "function" ? output() : output, ...(step === "scope" && { kind: "feature" }), ...((step === "scope" || step === "ready") && { unchaptered }) });
  }
  assert.equal(next.gate.kind, "personal-validation");
  return { runId, gate: next.gate.id };
}
const waits = (w, { runId, gate }) => w.ask("wait_gate", { runId, gate });

// ---------------------------------------------------------------------------
// The project manager
// ---------------------------------------------------------------------------

const approves = ({ run, head }) => ({ run, head, approve: true, scope: true, evidence: true, reasons: [], settledBy: "\"how many cards it holds\": board.js", provider: "anthropic", model: "opus" });
const doubts = (facts) => ({ ...approves(facts), approve: false, evidence: false, reasons: ["No capture shows the count."] });

// The Gates step of the skill, once. Answers what it decided, per gate.
async function round(w, judge = approves) {
  const { gates } = await w.gates("list", REPOSITORY);
  const done = [];
  for (const { run, kind, route, decided } of gates) {
    if (route === "person" || decided) done.push({ kind, route, decided });
    else if (kind === "pr-checks") done.push({ kind, ...(await w.gates("fact", run, "cleared")) });
    else {
      const facts = await w.gates("facts", run);
      if (facts.pending) continue;
      if (facts.judge) w.file("judge.json", judge(facts));
      done.push({ kind, ...(await w.gates("decide", run, ...(facts.judge ? [`@${w.at("judge.json")}`] : []))) });
      await w.gates("list", REPOSITORY);
    }
  }
  return done;
}
// The project manager looks every minute while the run waits.
const looking = (w, judge) => async () => { if (w.waits % 12 === 0) await round(w, judge); };

// ---------------------------------------------------------------------------
// The rehearsal
// ---------------------------------------------------------------------------

describe("the gate, from start to finish", { concurrency: 4 }, () => {
  test("1. nothing chosen: Personal Validation waits for the person", async (t) => {
    const w = stage(t);
    const at = await toGate(w);
    assert.deepEqual((await round(w)).map((g) => [g.kind, g.route, g.decided]), [["personal-validation", "person", null]]);
    const { pending, waitsOn } = await waits(w, at);
    assert.deepEqual([pending, waitsOn, w.waits], [true, "person", 0]);
    await w.ask("decide_gate", { ...at, decision: "approve" });
    assert.equal((await waits(w, at)).by, "session");
    assert.equal((await w.ask("complete_step", { runId: at.runId, step: at.gate, outcome: "approve" })).step, "create-pr");
  });

  test("2. handed over and green: the project manager approves, recorded as delegated since the switch", async (t) => {
    const w = stage(t);
    w.choose("manager");
    await round(w);
    const at = await toGate(w);
    let marked = null;
    w.beside = looking(w, (facts) => {
      marked = facts.proof.marked.map(({ chapter, change, result }) => ({ chapter, change, result }));
      return approves(facts);
    });
    const said = await waits(w, at);
    assert.deepEqual(marked, [{ chapter: CLAIM, change: "changed", result: "passed" }], "the judge saw the spec the change touched, with its proof");
    assert.deepEqual([said.decision, said.by, said.provider, said.model], ["approve", "stand-in", "anthropic", "opus"]);
    assert.deepEqual(said.delegated, { to: "project-manager", queued: `every session of ${REPOSITORY}`, at: SINCE });
    assert.equal((await w.ask("complete_step", { runId: at.runId, step: at.gate, outcome: "approve" })).step, "create-pr");
    assert.deepEqual(read(w.pm(`runs/${at.runId}.json`)).outcomes.at(-1).answer, said, "the run keeps the answer");
  });

  const STAYS = [
    ["a protected path", { files: { LICENSE: "MIT\n" } }, /protected path LICENSE/],
    ["a red check", { checks: "FAILURE" }, /checks of pull request 1 fail: test/],
    ["an ADR change", { files: { ".devbook/architecture/adr/0001-count.md": "# Count\n" } }, /0001-count\.md, a devbook file/],
    ["an unchaptered criterion", { scope: "Scope: show the card count in words. Two criteria.", unchaptered: ["The count is in words."] }, /unchaptered criterion/],
    ["a judge in doubt", { judge: doubts }, /did not approve\. No capture shows the count/],
  ];
  for (const [what, { files, scope, unchaptered, checks, judge }, why] of STAYS) {
    test(`3. handed over, with ${what}: the gate stays with the person, with its reason`, async (t) => {
      const w = stage(t);
      w.choose("manager");
      await round(w);
      if (checks) w.pr = checks;
      const at = await toGate(w, { files, scope, unchaptered });
      w.beside = looking(w, judge);
      const said = await waits(w, at);
      assert.deepEqual([said.pending, said.waitsOn], [true, "person"]);
      assert.match(said.note, why);
      const { route, why: listed, decided } = (await w.gates("list", REPOSITORY)).gates[0];
      assert.match(route === "person" ? listed : decided.note, why, "the project manager reports the same reason");
      assert.equal((await w.ask("decide_gate", { ...at, decision: "approve" })).by, "session");
    });
  }

  test("4. switched off while the gate waits: the person gets it, whatever the project manager decided since", async (t) => {
    const w = stage(t);
    w.choose("manager");
    await round(w);
    const at = await toGate(w);
    w.beside = async () => {
      if (w.waits !== 3) return;
      assert.equal((await round(w))[0].decision, "approve");
      w.choose(null);
    };
    const said = await waits(w, at);
    assert.deepEqual([said.waitsOn, w.waits], ["person", 3]);
    assert.deepEqual((await round(w)).map((g) => g.route), ["person"]);
    assert.equal((await w.ask("decide_gate", { ...at, decision: "decline" })).by, "session");
  });

  test("5. the project manager stops ticking: the wait ends, and delivery's own sequencer holds the same gate for the session", async (t) => {
    const w = stage(t);
    w.choose("manager");
    await round(w);
    const at = await toGate(w);
    w.now += 35 * MINUTE;
    await assert.rejects(waits(w, at), (e) => e instanceof Refusal && /last looked at .* Start \/loop \/herdr-ide:project-manager/.test(e.message));
    assert.ok(w.now - START > 40 * MINUTE && w.now - START < 41 * MINUTE, "it ended once the round was older than its pace plus 10 minutes");
    // The runner mirrors every step into this walker, and goes on with it.
    const state = w.at("mirror.json");
    fs.writeFileSync(state, JSON.stringify(read(w.pm(`runs/${at.runId}.json`)).walk));
    const walker = path.join(DELIVERY ?? w.at("delivery"), "tools/factory/sequencer.mjs");
    const next = JSON.parse(execFileSync(process.execPath, [walker, "next", "--state", state], { cwd: w.repo, encoding: "utf8" }));
    assert.equal(next.gate.kind, "personal-validation");
  });

  test("6. a pr-checks gate clears through the project manager once the checks are green", async (t) => {
    const w = stage(t, { checks: true });
    const at = await toGate(w);
    await w.ask("decide_gate", { ...at, decision: "approve" });
    await w.ask("complete_step", { runId: at.runId, step: at.gate, outcome: "approve" });
    const { gate } = await w.ask("complete_step", { runId: at.runId, step: "create-pr", outcome: "opened", output: "Opened." });
    assert.equal(gate.kind, "pr-checks");
    w.pr = "FAILURE";
    assert.deepEqual((await round(w)).map((g) => [g.cleared, g.reasons]), [[false, ["The checks of pull request 1 fail: test."]]]);
    w.pr = "SUCCESS";
    w.beside = looking(w);
    assert.equal((await waits(w, { runId: at.runId, gate: gate.id })).cleared, true);
    assert.equal((await w.ask("complete_step", { runId: at.runId, step: gate.id, outcome: "cleared" })).step, "report-back");
  });
});
