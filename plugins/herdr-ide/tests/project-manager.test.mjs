// The project-manager skill: what it concludes about sessions and pull requests, what its scripts run
// and write, and which note commands its text allows. Its gates are in gates.test.mjs.
//   node --test plugins/herdr-ide/tests/project-manager.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { AGENT_SKILLS as PROJECTS_AGENT_SKILLS, repositoryOf } from "../mods/backlog-projects/projects.js";
import { skillChoicesFrom } from "../mods/backlog-area/sources-settings.js";
import {
  AGENT_SKILLS, agentSkillsOf, checksOf, conversationsOf, inRepository, isSession, mergeOrder, pullRequestRow, repositoryNameOf, sessionRow, stateKey, transcriptIdOf,
} from "../skills/project-manager/assets/decide.mjs";

const SKILL = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "project-manager");
const NOW = Date.parse("2026-12-26T12:00:00Z");
const ago = (minutes) => NOW - minutes * 60_000;
const terminal = (over = {}) => ({
  address: "t1", state: "live", cwd: "/clones/app", argv: ["claude"], labels: { where: "space / Fix the login", "claude.session": "s1" },
  status: { app: "claude-code", state: "working" }, status_ms: ago(90), ...over,
});

test("a blocked session waits on the person, by its tab's name and with what herdr shows", () => {
  const row = sessionRow(terminal({ status: { state: "blocked", kind: "question", msg: "answer: Which\n colour?" } }), null, NOW);
  assert.deepEqual([row.tab, row.state, row.waitsOn], ["Fix the login", "waiting", "question: answer: Which colour?"]);
  assert.equal(sessionRow(terminal({ status: { state: "blocked" } }), null, NOW).waitsOn, null);
});

test("a session stopped on an error waits on the person", () => {
  const row = sessionRow(terminal({ status: { state: "error", msg: "API Error" } }), null, NOW);
  assert.deepEqual([row.state, row.waitsOn], ["waiting", "error: API Error"]);
});

test("a turn under way is stuck after 30 minutes without transcript activity, not before", () => {
  const { state, quietMinutes } = sessionRow(terminal(), ago(30), NOW);
  assert.deepEqual([state, quietMinutes], ["stuck", 30]);
  assert.equal(sessionRow(terminal(), ago(29), NOW).state, "working");
});

test("a turn that just began is not stuck by an old transcript", () => {
  assert.equal(sessionRow(terminal({ status_ms: ago(2) }), ago(300), NOW).state, "working");
});

test("a working session without a readable transcript is unknown, never stuck", () => {
  assert.equal(sessionRow(terminal(), null, NOW).state, "unknown");
});

test("a session whose turn ended is idle, one that has not reported is starting", () => {
  for (const state of ["idle", "done"]) assert.equal(sessionRow(terminal({ status: { state } }), null, NOW).state, "idle");
  assert.equal(sessionRow(terminal({ status: null }), null, NOW).state, "starting");
});

test("a finished terminal, a long-running agent, a review session, a plain shell and its own tab are no sessions", () => {
  assert.equal(isSession(terminal(), "t9"), true);
  assert.equal(isSession(terminal({ state: "finished" })), false);
  assert.equal(isSession(terminal(), "t1"), false);
  for (const labels of [{ "backlog.agent": "project-manager" }, { "backlog.agent": "orchestrator" }, { "backlog.review": "o/r#1" }]) {
    assert.equal(isSession(terminal({ labels })), false, JSON.stringify(labels));
  }
  assert.equal(isSession(terminal({ labels: {}, status: null })), false);
  for (const argv of [["claude", "/loop /backlog-herdr:orchestrator"], ["pwsh", "-Command", "& 'claude' '/loop 30m /herdr-ide:project-manager o/r'"]]) {
    assert.equal(isSession(terminal({ argv })), false, argv.join(" "));
    assert.equal(isSession(terminal({ foreground: { argv } })), false, argv.join(" "));
  }
});

test("the agents of the Agents menu are all known as long-running", () => {
  for (const skill of PROJECTS_AGENT_SKILLS) assert.ok(AGENT_SKILLS.includes(skill), skill);
});

test("an agent on the skill its job is set to is known without its label, beside the starting ones", () => {
  const skills = agentSkillsOf(skillChoicesFrom(JSON.stringify({ skills: { manager: "my:pm", orchestrator: "my:orch", inbox: "tidy", goals: "off" } })));
  const running = (command) => terminal({ labels: {}, argv: ["claude", command] });
  for (const command of ["/loop /my:pm o/app", "/loop 30m /my:orch", "/loop /tidy", ...AGENT_SKILLS.map((s) => `/loop ${s}`)]) {
    assert.equal(isSession(running(command), null, skills), false, command);
    assert.equal(isSession(terminal({ labels: {}, foreground: { argv: ["claude", command] } }), null, skills), false, command);
  }
  for (const command of ["/loop /off", "/loop /my:other", "/my:orch"]) assert.equal(isSession(running(command), null, skills), true, command);
  assert.equal(isSession(running("/loop /my:orch")), true);
});

test("a session's transcript is its label's, else its command line's", () => {
  assert.equal(transcriptIdOf(terminal()), "s1");
  assert.equal(transcriptIdOf(terminal({ labels: {}, argv: ["pwsh"], foreground: { argv: ["claude", "--session-id", "s2"] } })), "s2");
  assert.equal(transcriptIdOf(terminal({ labels: {} })), null);
});

test("after /clear the conversation running in the terminal's folder tells its activity", () => {
  const at = (sessionId, cwd = "/clones/app/") => ({ sessionId, cwd });
  assert.deepEqual(conversationsOf(terminal(), []), ["s1"]);
  assert.deepEqual(conversationsOf(terminal(), [at("s1"), at("s2")]), ["s1"]);
  assert.deepEqual(conversationsOf(terminal(), [at("s2"), at("s3", "/clones/other")]), ["s2"]);
});

test("a folder's repository name is the one Projects gives it", () => {
  for (const [cwd, common] of [
    ["D:\\worktrees\\herdr\\app\\one", null], ["/c/app/.claude/worktrees/x", null], ["/clones/app/", null], ["", null],
    ["/w/x", "/clones/app/.git"], ["/w/x", "/bare/app.git"], ["/clones/app/src", "D:/clones/app/.git"],
  ]) assert.equal(repositoryNameOf(cwd, common), repositoryOf(cwd, common), `${cwd} ${common}`);
});

test("a folder is the repository's by its origin, and by its name only without one", () => {
  assert.equal(inRepository("Me/App", { cwd: "/clones/other", origin: "me/app" }), true);
  assert.equal(inRepository("me/app", { cwd: "/clones/app", origin: "you/app" }), false);
  assert.equal(inRepository("me/app", { cwd: "/clones/app" }), true);
  assert.equal(inRepository("me/app", { cwd: "/clones/other" }), false);
});

const passed = { name: "build", workflowName: "CI", status: "COMPLETED", conclusion: "SUCCESS", startedAt: "2026-12-26T10:00:00Z" };
const view = (over = {}) => ({ mergeable: "MERGEABLE", statusCheckRollup: [passed], files: [{ path: "a.js" }], changedFiles: 1, ...over });
const pr = (number, over = {}, listed = {}) => pullRequestRow({ number, title: `PR ${number}`, isDraft: false, baseRefName: "main", ...listed }, view(over));

test("checks are failing, pending, green or none, and are named", () => {
  assert.equal(checksOf([passed, { context: "deploy", state: "SUCCESS" }, { ...passed, name: "lint", conclusion: "SKIPPED" }]).state, "green");
  assert.deepEqual(checksOf([passed, { ...passed, name: "test", status: "IN_PROGRESS", conclusion: "" }, { context: "deploy", state: "PENDING" }]),
    { state: "pending", failing: [], pending: ["CI / test", "deploy"] });
  assert.deepEqual(checksOf([{ ...passed, name: "test", conclusion: "TIMED_OUT" }, { context: "deploy", state: "ERROR" }]).failing, ["CI / test", "deploy"]);
  assert.equal(checksOf([]).state, "none");
});

const inRun = (id) => ({ detailsUrl: `https://github.com/o/app/actions/runs/${id}/job/1` });

test("two runs of one workflow both count, unless one was cancelled", () => {
  const push = { ...passed, ...inRun(1), conclusion: "FAILURE" };
  const later = { ...passed, ...inRun(2), startedAt: "2026-12-26T10:00:02Z" };
  assert.deepEqual([checksOf([push, later])].map((c) => [c.state, c.failing]), [["failing", ["CI / build"]]]);
  assert.equal(checksOf([{ ...push, conclusion: "CANCELLED" }, later]).state, "green");
  assert.equal(checksOf([{ ...push, conclusion: "CANCELLED" }]).state, "failing");
});

test("a job rerun in one run counts by its latest try, a queued one first", () => {
  assert.equal(checksOf([passed, { ...passed, status: "QUEUED", conclusion: "", startedAt: "0001-01-01T00:00:00Z" }]).state, "pending");
  const failed = { ...passed, conclusion: "FAILURE", startedAt: "2026-12-26T09:00:00Z" };
  assert.equal(checksOf([passed, failed]).state, "green");
  assert.equal(checksOf([passed, { ...failed, startedAt: "2026-12-26T11:00:00Z" }]).state, "failing");
});

test("a draft, a red, a pending, a conflicting, an undecided and an unread pull request are not ready", () => {
  assert.equal(pr(1).ready, true);
  assert.equal(pr(1, {}, { isDraft: true }).ready, false);
  assert.equal(pr(1, { statusCheckRollup: [{ ...passed, conclusion: "FAILURE" }] }).ready, false);
  assert.equal(pr(1, { statusCheckRollup: [{ ...passed, status: "QUEUED", conclusion: "" }] }).ready, false);
  assert.deepEqual([pr(1, { mergeable: "CONFLICTING" })].map((r) => [r.conflict, r.ready]), [[true, false]]);
  assert.deepEqual([pr(1, { mergeable: "UNKNOWN" })].map((r) => [r.conflict, r.ready]), [[null, false]]);
  assert.deepEqual([pullRequestRow({ number: 1, title: "x" }, null)].map((r) => [r.checks, r.ready]), [["unknown", false]]);
});

test("the merge order holds the ready ones, those sharing files last", () => {
  const rows = [pr(9, { files: [{ path: "z.js" }] }), pr(3), pr(2, {}, { isDraft: true }), pr(1), pr(5, { files: [{ path: "b.js" }] })];
  assert.deepEqual(mergeOrder(rows), [{ number: 5, sharesWith: [] }, { number: 9, sharesWith: [] }, { number: 1, sharesWith: [3] }, { number: 3, sharesWith: [1] }]);
});

test("a ready pull request that shares files only with one not ready shares with none", () => {
  assert.deepEqual(mergeOrder([pr(1), pr(2, { mergeable: "CONFLICTING" })]), [{ number: 1, sharesWith: [] }]);
});

test("a pull request with more files than gh names comes last", () => {
  const files = Array.from({ length: 100 }, (_, i) => ({ path: `f${i}` }));
  assert.deepEqual(mergeOrder([pr(1, { files, changedFiles: 140 }), pr(2)]).map((o) => [o.number, o.sharesWith]), [[2, []], [1, null]]);
  assert.deepEqual(mergeOrder([pr(1, { files, changedFiles: 100 })])[0].sharesWith, []);
});

test("the state changes with a session or a pull request, not with the minutes", () => {
  const at = (session, prs = [pr(1)]) => stateKey({ sessions: session ? [session] : [], pullRequests: prs, order: mergeOrder(prs), problems: [] });
  const stuck = at(sessionRow(terminal(), ago(40), NOW));
  assert.equal(at(sessionRow(terminal(), ago(70), NOW)), stuck);
  assert.notEqual(at(sessionRow(terminal(), ago(1), NOW)), stuck);
  assert.notEqual(at(sessionRow(terminal(), ago(40), NOW), [pr(1, { mergeable: "CONFLICTING" })]), stuck);
  const other = { files: [{ path: "b.js" }] };
  assert.notEqual(at(null, [pr(1), pr(2)]), at(null, [pr(1), pr(2, other)]));
});

// --- the script, run as a session runs it, with stand-ins for hc, git and gh ---------------------

// The only commands look.mjs and gates.mjs may run.
const READS = [
  /^hc ls --json$/, /^hc get \S+ --json$/,
  /^git -C \S+ rev-parse --path-format=absolute --git-common-dir$/, /^git -C \S+ remote get-url origin$/,
  /^gh auth token --hostname github\.com( --user \S+)?$/,
  /^gh pr list --repo o\/app --state open --limit \d+ --json [\w,]+$/, /^gh pr view \d+ --repo o\/app --json [\w,]+$/,
];
const GATE_READS = [
  /^git --no-optional-locks -C \S+ (rev-parse --verify --quiet HEAD(\^1)?\^\{commit\}|branch --show-current|merge-base \S+ \S+|diff --name-only --no-renames --no-relative -z \S+ \S+|status --porcelain --untracked-files=all -z)$/,
  /^gh auth token --hostname github\.com( --user \S+)?$/,
  /^gh pr list --repo o\/app --head \S+ --state open --json [\w,]+$/,
];
// The only files gates.mjs may leave, under herdr's app home; it writes each to a .tmp beside it first.
const GATE_FILES = String.raw`backlog/project-manager/(ticks/[\w.-]+__[\w.-]+\.json|decisions/[\w-]+\.\d+\.(manager|facts)\.json)`;

// Loaded before the script: every program it starts and every call that could write a file is logged,
// and execFile answers from the scenario instead of starting anything. A write goes through only when each
// path it names matches `mayWrite`; any other is refused.
const STAND_INS = `
import child from "node:child_process";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
const { answers, missing, log, mayWrite } = JSON.parse(process.env.STAND_INS);
const write = fs.writeSync;
const to = fs.openSync(log, "a");
const say = (kind, text) => write(to, JSON.stringify([kind, text]) + "\\n");
child.execFile = (command, args, options, done) => {
  const line = [command, ...args].join(" ");
  say("run", line);
  if (missing.includes(command)) return void setImmediate(done, Object.assign(new Error("spawn " + command + " ENOENT"), { code: "ENOENT" }), "", "");
  const a = answers[line] ?? (line.endsWith("remote get-url origin") ? answers.anyOrigin : null) ?? { code: 1, stderr: "no answer for " + line };
  setImmediate(done, a.code ? Object.assign(new Error("exit"), { code: a.code }) : null, a.stdout ?? "", a.stderr ?? "");
};
for (const name of ["exec", "spawn", "fork", "execSync", "execFileSync", "spawnSync"]) child[name] = (c) => { say("run", name + " " + c); throw new Error(name); };
const writes = ["writeFile", "appendFile", "mkdir", "mkdtemp", "rm", "rmdir", "unlink", "rename", "copyFile", "cp", "truncate", "ftruncate", "write", "writev", "symlink", "link", "chmod", "chown", "utimes", "createWriteStream"];
const refuse = (name) => (target) => { say("write", name + " " + target); throw new Error(name); };
const slashed = (p) => String(p).replace(/\\\\/g, "/");
const allowed = (p) => mayWrite && new RegExp(mayWrite).test(slashed(p));
const guarded = (name, real) => (...args) => {
  const paths = ["rename", "link"].includes(name) ? args.slice(0, 2) : args.slice(0, 1);
  return paths.every(allowed) ? real(...args) : refuse("promises." + name)(paths.join(" "));
};
for (const name of writes) {
  if (fs[name]) fs[name] = refuse(name);
  if (fs[name + "Sync"]) fs[name + "Sync"] = refuse(name + "Sync");
  if (fs.promises[name]) fs.promises[name] = guarded(name, fs.promises[name].bind(fs.promises));
}
for (const [on, name] of [[fs, "open"], [fs, "openSync"], [fs.promises, "open"]]) {
  const real = on[name];
  on[name] = (file, flags, ...rest) => (flags === undefined || typeof flags === "function" || flags === "r" || flags === fs.constants.O_RDONLY ? real.call(on, file, flags, ...rest) : refuse(name)(file));
}
syncBuiltinESMExports();
`;

const ok = (value) => ({ code: 0, stdout: typeof value === "string" ? `${value}\n` : JSON.stringify(value) });

function scenario({ missing = [], answers = {}, files = {}, args = ["o/app"], script = "look.mjs", mayWrite = null } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "project-manager-"));
  const home = path.join(root, "home");
  const appHome = path.join(home, "herdr");
  try {
    const put = (file, text, minutes = 0) => {
      fs.mkdirSync(path.dirname(path.join(home, file)), { recursive: true });
      fs.writeFileSync(path.join(home, file), text);
      const at = new Date(Date.now() - minutes * 60_000);
      fs.utimesSync(path.join(home, file), at, at);
    };
    // The stuck and the busy session run under an account of their own; busy's own transcript is old,
    // its sub-agent's is not.
    put("herdr/backlog/agent-settings.json", JSON.stringify({ accounts: [{ id: "work", name: "Work", provider: "claude", configDir: path.join(home, "work") }] }));
    put("work/projects/-w-stuck/stuck-1.jsonl", "{}", 45);
    put("work/projects/-elsewhere/busy-1.jsonl", "{}", 45);
    put("work/projects/-elsewhere/busy-1/subagents/agent-a.jsonl", "{}", 3);
    for (const [file, text] of Object.entries(files)) put(file, text);

    const old = Date.now() - 90 * 60_000;
    const terminals = [
      { address: "t1", cwd: "/w/waiting", status: { state: "blocked", kind: "permission", msg: "approve Bash" }, labels: { where: "s / Waiting" } },
      { address: "t2", cwd: "/w/stuck", status: { state: "working" }, labels: { where: "s / Stuck", "claude.session": "stuck-1" } },
      { address: "t3", cwd: "/w/busy", status: { state: "working" }, labels: { where: "s / Busy", "claude.session": "busy-1" } },
      { address: "t4", cwd: "/w/idle", status: { state: "done" }, labels: { where: "s / Idle" } },
      { address: "t5", cwd: "/w/other", status: { state: "blocked" }, labels: { where: "s / Other" } },
      { address: "t6", cwd: "/w/app", status: { state: "working" }, labels: { where: "s / PM app", "backlog.agent": "project-manager" } },
      { address: "t7", cwd: "/w/app", status: { state: "working" }, labels: { where: "s / Me" } },
    ].map((t) => ({ state: "live", argv: ["claude"], status_ms: old, ...t }));
    const all = {
      "hc ls --json": ok({ terminals: terminals.map(({ address, cwd }) => ({ address, cwd, state: "live" })) }),
      "gh pr list --repo o/app --state open --limit 100 --json number,title,url,isDraft,baseRefName": ok([{ number: 2, title: "Two", isDraft: false }, { number: 1, title: "One", isDraft: true }]),
      "git -C /w/other rev-parse --path-format=absolute --git-common-dir": ok("/clones/other/.git"),
      "git -C /w/other remote get-url origin": ok("https://github.com/o/other.git"),
      ...Object.fromEntries([1, 2].map((n) => [`gh pr view ${n} --repo o/app --json mergeable,statusCheckRollup,files,changedFiles`, ok(view())])),
      ...Object.fromEntries(terminals.map((t) => [`hc get ${t.address} --json`, ok(t)])),
    };
    for (const cwd of ["/w/waiting", "/w/stuck", "/w/busy", "/w/idle", "/w/app"]) {
      all[`git -C ${cwd} rev-parse --path-format=absolute --git-common-dir`] = ok("/clones/app/.git");
      all[`git -C ${cwd} remote get-url origin`] = ok("git@github.com:o/app.git");
    }
    fs.writeFileSync(path.join(root, "stand-ins.mjs"), STAND_INS);
    const log = path.join(root, "log");
    fs.writeFileSync(log, "");
    const tree = () => fs.readdirSync(home, { recursive: true }).map(String).sort();
    const before = tree();
    const { HERDR_APP_HOME, HC_TERMINAL_ID, ...base } = process.env;
    const r = spawnSync(process.execPath, ["--import", pathToFileURL(path.join(root, "stand-ins.mjs")).href, path.join(SKILL, "assets", script), ...args], {
      cwd: home, encoding: "utf8",
      env: { ...base, HOME: home, USERPROFILE: home, HERDR_APP_HOME: appHome, HC_TERMINAL_ID: "t7", STAND_INS: JSON.stringify({ answers: { ...all, ...answers }, missing, log, mayWrite }) },
    });
    const logged = fs.readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    return {
      code: r.status, stderr: r.stderr, out: r.status === 0 ? JSON.parse(r.stdout) : null,
      ran: logged.filter(([kind]) => kind === "run").map(([, line]) => line),
      wrote: [...logged.filter(([kind]) => kind === "write").map(([, line]) => line), ...tree().filter((f) => !before.includes(f))],
    };
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}
const states = (out) => out.sessions.map((s) => [s.tab, s.state]);

test("a round reads this repository's sessions and pull requests", () => {
  const { out, stderr } = scenario();
  assert.ok(out, stderr);
  assert.deepEqual(states(out), [["Waiting", "waiting"], ["Stuck", "stuck"], ["Busy", "working"], ["Idle", "idle"]]);
  assert.equal(out.sessions[0].waitsOn, "permission: approve Bash");
  assert.deepEqual(out.pullRequests.map((p) => [p.number, p.draft, p.checks, p.ready]), [[2, false, "green", true], [1, true, "green", false]]);
  assert.deepEqual(out.suggestedMergeOrder, [{ number: 2, sharesWith: [] }]);
  assert.deepEqual(out.problems, []);
});

test("a round leaves out an unlabelled agent on the skill set in sources.json, and a file it cannot read sets none", () => {
  const running = (address, tab, command) => ({ [`hc get ${address} --json`]: ok({ address, state: "live", cwd: "/w/waiting", argv: ["claude", command], status: { state: "blocked" }, labels: { where: `s / ${tab}` } }) });
  const answers = { ...running("t1", "Orchestrator", "/loop /my:orch"), ...running("t2", "Manager", "/loop 30m /pm o/app"), ...running("t3", "Goals", "/loop /backlog-tools:track-goals") };
  const tabs = (text) => {
    const { out, stderr, wrote } = scenario({ answers, files: text === null ? {} : { "herdr/backlog/sources.json": text } });
    assert.ok(out, stderr);
    assert.deepEqual([out.problems, wrote], [[], []]);
    return out.sessions.map((s) => s.tab);
  };
  assert.deepEqual(tabs(JSON.stringify({ skills: { orchestrator: "my:orch", manager: "pm", goals: "off" } })), ["Idle"]);
  for (const text of [null, "{ not json", JSON.stringify({ skills: "my:orch" })]) assert.deepEqual(tabs(text), ["Orchestrator", "Manager", "Idle"], String(text));
});

test("the script runs nothing outside its read-only list and writes no file", () => {
  const chosen = { "herdr/backlog/github-accounts.json": JSON.stringify({ "o/app": "me" }) };
  const token = { "gh auth token --hostname github.com --user me": ok("gho_standin") };
  for (const given of [{}, { files: chosen, answers: token }, { missing: ["hc"] }, { missing: ["git"] }, { missing: ["gh"] }]) {
    const { code, stderr, ran, wrote } = scenario(given);
    assert.equal(code, 0, stderr);
    assert.ok(ran.length > 0);
    assert.deepEqual(ran.filter((line) => !READS.some((read) => read.test(line))), []);
    assert.deepEqual(wrote, []);
  }
});

const GATE_RUN = {
  runId: "r1", repository: "o/app", worktree: "/w/one", branch: "work", target: "main", level: "assisted", flow: "flow-code",
  outcomes: [{ step: "scope", phase: "phase-scope", outcome: "scoped", output: "Two criteria, each with its chapter." }],
  gate: { id: "pv", kind: "personal-validation", at: "2026-12-26T10:00:00Z", visit: 1 },
};

test("gates.mjs runs nothing outside its read-only list, and writes only the tick and the decision files", () => {
  const settings = JSON.stringify({ version: 1, repositories: { "o/app": { validation: "manager", validationSince: "2026-12-26T09:00:00Z" } } });
  const home = "herdr/backlog/project-manager";
  const files = { "herdr/backlog/project-managers.json": settings, [`${home}/runs/r1.json`]: JSON.stringify(GATE_RUN), [`${home}/runs/r2.json`]: JSON.stringify({ ...GATE_RUN, runId: "r2", gate: { ...GATE_RUN.gate, id: "go", kind: "in-iteration" } }) };
  const folder = "/herdr/backlog/project-manager/(ticks|decisions)(/|$)";
  const left = { list: "ticks/o__app.json", facts: "decisions/r1.1.facts.json", decide: "decisions/r1.1.manager.json", fact: "decisions/r2.1.manager.json" };
  for (const args of [["list", "o/app"], ["facts", "r1"], ["decide", "r1"], ["fact", "r2", "cleared"]]) {
    const { code, stderr, ran, wrote } = scenario({ script: "gates.mjs", args, files, mayWrite: folder });
    assert.equal(code, 0, stderr);
    assert.deepEqual(ran.filter((line) => !GATE_READS.some((read) => read.test(line))), [], args[0]);
    const named = wrote.map((f) => f.replace(/\\/g, "/")).filter((f) => /\.\w+$/.test(f));
    assert.deepEqual(named, [`${home}/${left[args[0]]}`]);
    assert.match(named[0], new RegExp(`^herdr/${GATE_FILES}$`));
  }
  const elsewhere = scenario({ script: "gates.mjs", args: ["list", "o/app"], files, mayWrite: null });
  assert.deepEqual([elsewhere.code, elsewhere.wrote.length > 0], [1, true], "the stand-in refuses a write that is not allowed");
});

test("while Stop all is on gates.mjs writes nothing and runs nothing", () => {
  const { out, ran, wrote } = scenario({ script: "gates.mjs", args: ["list", "o/app"], files: { "herdr/backlog/quotas.json": JSON.stringify({ version: 1, stopAll: true }) } });
  assert.deepEqual([out, ran, wrote], [{ stopAll: true }, [], []]);
});

test("pull requests are read as the account chosen for the repository, or say why not", () => {
  const files = { "herdr/backlog/github-accounts.json": JSON.stringify({ "o/app": "me" }) };
  const read = scenario({ files, answers: { "gh auth token --hostname github.com --user me": ok("gho_standin") } });
  assert.equal(read.out.pullRequests.length, 2);
  assert.ok(read.ran.includes("gh auth token --hostname github.com --user me"));
  const refused = scenario({ files, answers: { "gh auth token --hostname github.com --user me": { code: 1, stderr: "no oauth token found" } } });
  assert.equal(refused.out.pullRequests, null);
  assert.deepEqual(refused.out.problems.map((p) => p.tool), ["GitHub login"]);
});

test("without hc the pull requests are still read", () => {
  const { out } = scenario({ missing: ["hc"] });
  assert.deepEqual([out.sessions, out.pullRequests.length, out.problems.map((p) => p.tool)], [null, 2, ["hc"]]);
});

test("without gh, or without a GitHub login, the sessions are still read", () => {
  const list = "gh pr list --repo o/app --state open --limit 100 --json number,title,url,isDraft,baseRefName";
  for (const [given, tool] of [[{ missing: ["gh"] }, "gh"], [{ answers: { [list]: { code: 4, stderr: "To get started with GitHub CLI, please run:  gh auth login" } } }, "GitHub login"]]) {
    const { out } = scenario(given);
    assert.deepEqual([out.sessions.length, out.pullRequests, out.problems.map((p) => p.tool)], [4, null, [tool]]);
  }
});

test("without git a session's repository is its folder's name", () => {
  const listed = { "hc ls --json": ok({ terminals: [{ address: "t1", cwd: "/clones/app", state: "live" }, { address: "t5", cwd: "/clones/other", state: "live" }] }) };
  const { out } = scenario({ missing: ["git"], answers: listed });
  assert.deepEqual([states(out), out.problems.map((p) => p.tool)], [[["Waiting", "waiting"]], ["git"]]);
});

test("a terminal closed during the round is left out without a problem", () => {
  const { out } = scenario({ answers: { "hc get t1 --json": { code: 3, stderr: '{"error":{"kind":"not_found"}}' } } });
  assert.deepEqual([out.sessions.length, out.problems], [3, []]);
});

test("without a name the repository is the folder's origin, and with neither the script says so", () => {
  const here = scenario({ args: [], answers: { anyOrigin: ok("https://github.com/o/app.git") } });
  assert.deepEqual([here.out.repository, here.out.sessions.length], ["o/app", 4]);
  const none = scenario({ args: [] });
  assert.equal(none.code, 1);
  assert.match(none.stderr, /^No repository given/);
});

test("while Stop all is on the script runs nothing", () => {
  const { out, ran } = scenario({ files: { "herdr/backlog/quotas.json": JSON.stringify({ version: 1, stopAll: true }) } });
  assert.deepEqual([out, ran], [{ stopAll: true }, []]);
});

test("Stop all off, or a file that cannot be read, stops nothing", () => {
  for (const text of [JSON.stringify({ version: 1, stopAll: false }), "{ not json", JSON.stringify({ version: 1, stopAll: "yes" })]) {
    const { out } = scenario({ files: { "herdr/backlog/quotas.json": text } });
    assert.deepEqual([out.stopAll, out.sessions.length], [false, 4], text);
  }
});

test("the skill names read and resolve as the only note commands", () => {
  const text = fs.readFileSync(path.join(SKILL, "SKILL.md"), "utf8");
  const notes = /## Notes\r?\n([\s\S]*?)\r?\n## /.exec(text)[1];
  assert.match(notes, /`read` and `resolve`, exactly as the line gives them, are the only ones you run/);
  const verbs = ["add", "sent", "read", "resolve", "list", "delete", "remove", "edit"].filter((verb) => new RegExp(`\`${verb}\``).test(text));
  assert.deepEqual(verbs, ["read", "resolve"]);
});
