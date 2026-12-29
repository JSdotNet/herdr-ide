#!/usr/bin/env node
// One delivery.sequencer@1 operation, answered for the sequencer skill:
//
//   node sequencer.mjs <operation> [@<file with the arguments, one JSON object>]
//
// The installed delivery plugin's tools/factory/sequencer.mjs decides every step, edge and budget; this
// script keeps the run and holds its gates by held-gates.mjs. It calls git and that script, and never Backlog.
// Exit 0 prints the answer as JSON, 1 a refusal, 2 a malformed call.

import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { appHomeFrom, repositoryOfOrigin } from "./agent-settings.mjs";
import {
  DECISIONS, answerPath, isDecisionGate, isFactGate, isInform, isRunId, isTimedOut, managerAnswer, managerDecisionPath, outcomeOf, routeOf, runPath, sessionAnswer, tickName, tickProblem, ticksFolder,
} from "./held-gates.mjs";
import { readManagers, settingsOf } from "./manager-settings.mjs";

const FACTORY = ".devbook/factory.json";
const LIMIT_MS = { git: 30_000, delivery: 60_000 };
// Under the 10 minutes a session's shell call may take.
export const WAIT_MS = 9 * 60_000;
const LOOK_MS = 5_000;

// An expected failure, printed as its message. Anything else is a bug and shows its stack, which the
// plugin's tool-failure hook looks for.
export class Refusal extends Error {}
class Malformed extends Error {}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const slashed = (folder) => String(folder).replace(/\\/g, "/").replace(/\/+$/, "");
const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isText = (value) => typeof value === "string" && value.trim() !== "";

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------

// `work`, tried again for a moment when Windows refuses a file that another process has open or replaces.
async function patiently(work) {
  for (let left = 5; ; left--) {
    try {
      return await work();
    } catch (e) {
      if (left === 0 || !["EPERM", "EACCES", "EBUSY"].includes(e.code)) throw e;
      await sleep(50);
    }
  }
}

// Null for a file that is not there. One that cannot be read throws.
const readText = (file) => patiently(() => fs.readFile(file, "utf8")).catch((e) => {
  if (e.code === "ENOENT") return null;
  throw new Refusal(`${file} could not be read: ${e.message}`);
});

// Null for a file that is not there or holds no JSON.
async function readJson(file) {
  try {
    return JSON.parse((await readText(file)).replace(/^\uFEFF/, ""));
  } catch (e) {
    if (e instanceof Refusal) throw e;
    return null;
  }
}

// Writes `value` whole: a reader never sees half a file. With `once`, an existing file stays as it is.
async function writeJson(file, value, { once = false } = {}) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${randomUUID()}.tmp`;
  await fs.writeFile(temp, `${JSON.stringify(value, null, 2)}\n`);
  try {
    if (once) {
      await fs.link(temp, file).catch((e) => {
        if (e.code !== "EEXIST") throw e;
      });
      return;
    }
    await patiently(() => fs.rename(temp, file));
  } finally {
    await fs.rm(temp, { force: true });
  }
}

// ---------------------------------------------------------------------------
// Other programs
// ---------------------------------------------------------------------------

function run(command, args, { cwd, limit }) {
  return new Promise((resolve) => {
    execFile(command, args, { cwd, windowsHide: true, timeout: limit, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      const late = Boolean(error?.killed);
      resolve({ ok: !error, late, stdout: String(stdout ?? ""), problem: late ? `did not end within ${limit / 1000} seconds` : String(stderr || error?.message || "").trim() });
    });
  });
}

const git = (cwd, ...args) => run("git", args, { cwd, limit: LIMIT_MS.git });
const gitLine = async (cwd, ...args) => {
  const answer = await git(cwd, ...args);
  return answer.ok ? answer.stdout.trim() || null : null;
};

// The walker of the installed delivery plugin, from installed_plugins.json in the session's Claude folder.
async function deliveryScript({ env, home }) {
  const folder = slashed(env.CLAUDE_CONFIG_DIR || `${home}/.claude`);
  const plugins = (await readJson(`${folder}/plugins/installed_plugins.json`))?.plugins;
  const enabled = (await readJson(`${folder}/settings.json`))?.enabledPlugins;
  const installs = Object.entries(isObject(plugins) ? plugins : {})
    .filter(([id, list]) => id.startsWith("delivery@") && Array.isArray(list) && enabled?.[id] !== false)
    .flatMap(([, list]) => list);
  for (const install of installs.filter((i) => isText(i?.installPath))) {
    const script = `${slashed(install.installPath)}/tools/factory/sequencer.mjs`;
    if (await fs.access(script).then(() => true, () => false)) return script;
  }
  throw new Refusal(`delivery's tools/factory/sequencer.mjs was not found: ${folder} has no delivery plugin installed and turned on.`);
}

// One command of delivery's walker in `worktree`: its answer, and its state after it. The state goes
// through a file of its own, so a call that fails leaves the run as it was.
async function walk(ctx, worktree, state, command, args = [], changed = null) {
  const script = await deliveryScript(ctx);
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), "herdr-sequencer-"));
  try {
    const file = path.join(folder, "state.json");
    if (state) await fs.writeFile(file, JSON.stringify(state));
    if (changed) {
      const list = path.join(folder, "changed.txt");
      await fs.writeFile(list, changed.join("\n"));
      args = [...args, "--changed", list];
    }
    const answer = await run(process.execPath, [script, command, "--state", file, ...args], { cwd: worktree, limit: LIMIT_MS.delivery });
    if (!answer.ok) throw new Refusal(`delivery's sequencer refused ${command}: ${answer.problem}`);
    return { answer: JSON.parse(answer.stdout), state: await readJson(file) };
  } finally {
    await fs.rm(folder, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// The repository
// ---------------------------------------------------------------------------

// The checkout the call runs in, and its repository. A name that is not the checkout's own is refused:
// the person's choices are kept per repository.
async function checkoutOf(ctx, given) {
  const worktree = await gitLine(ctx.cwd, "rev-parse", "--show-toplevel");
  if (!worktree) throw new Refusal(`${ctx.cwd} is no git checkout.`);
  const origin = repositoryOfOrigin(await gitLine(worktree, "remote", "get-url", "origin"));
  if (origin && isText(given) && given.trim().toLowerCase() !== origin.toLowerCase()) throw new Refusal(`This checkout is ${origin}, not ${given}.`);
  const repository = origin ?? (isText(given) ? given.trim() : null);
  if (!repository || !/^[\w.-]+\/[\w.-]+$/.test(repository)) throw new Refusal("No repository: pass it as owner/name, or run in a checkout with an origin on GitHub.");
  return { worktree, repository };
}

async function commitOf(worktree, given) {
  const named = given ?? "HEAD";
  const commit = /^\w[\w./-]*$/.test(named) ? await gitLine(worktree, "rev-parse", "--verify", "--quiet", `${named}^{commit}`) : null;
  if (!commit) throw new Refusal(`${named} is no commit of this checkout.`);
  return commit;
}

const branchName = (value) => (isText(value) ? value.trim().replace(/^origin\//, "") : null);

// The default branch, when the run's own branch follows it, else null: delivery then holds every gate. Any
// other branch it follows may be its own push under another name, so only the runner names one as the target.
async function followedDefault(worktree, defaultBranch) {
  const upstream = await gitLine(worktree, "rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}");
  return defaultBranch && upstream === `origin/${defaultBranch}` ? defaultBranch : null;
}

// Every path that differs from the target, committed or not, a rename as both its paths. Null when it
// cannot be told, on which delivery holds the gates that depend on it.
async function changedPaths(worktree, target) {
  if (!target) return null;
  const base = await gitLine(worktree, "merge-base", `refs/remotes/origin/${target}`, "HEAD");
  if (!base) return null;
  const answers = [await git(worktree, "diff", "--name-only", "--no-renames", "--no-relative", "-z", base), await git(worktree, "ls-files", "--others", "--exclude-standard", "-z")];
  if (answers.some((a) => !a.ok)) return null;
  const paths = answers.flatMap((a) => a.stdout.split("\0").filter(Boolean));
  // delivery reads one path a line, trimmed.
  return paths.some((p) => /[\r\n]/.test(p) || p !== p.trim()) ? null : [...new Set(paths)];
}

// ---------------------------------------------------------------------------
// The run
// ---------------------------------------------------------------------------

async function readRun(ctx, runId) {
  if (!isText(runId)) throw new Refusal("No runId. This provider runs no ship steps.");
  const held = isRunId(runId) ? await readJson(runPath(ctx.appHome, runId)) : null;
  if (!held) throw new Refusal(`No run ${runId} here: start it with start_run.`);
  return held;
}

const stepsIn = (answer) => (answer.together ?? (answer.step ? [answer] : [])).map(({ step, phase }) => ({ step, phase }));

// The run after an answer of delivery's walker: where it stands now.
const standing = (held, { answer, state }, now) => ({
  ...held,
  walk: state,
  steps: stepsIn(answer),
  gate: answer.gate ? { ...answer.gate, at: new Date(now).toISOString(), visit: held.outcomes.length } : null,
  done: answer.done === true,
});

const startArguments = (held) => [
  "--flow", held.flow, "--commit", held.commit,
  ...(held.target ? ["--target", held.target] : []),
  ...(held.defaultBranch ? ["--default-branch", held.defaultBranch] : []),
  ...(held.heldForPerson ? ["--ceiling", "manual"] : []),
];

const answerFor = (held, answer, extra = {}) => ({
  runId: held.runId, ...extra, stages: held.stages, repository: held.repository, version: held.commit, target: held.target, ...answer,
});

async function getConfiguration(ctx, args) {
  try {
    await deliveryScript(ctx);
  } catch (e) {
    if (e instanceof Refusal) return { unavailable: true, reason: e.message };
    throw e;
  }
  const { worktree } = await checkoutOf(ctx, args.repository);
  const commit = await commitOf(worktree, args.commit);
  const listed = await git(worktree, "ls-tree", "--full-tree", "--name-only", commit, "--", FACTORY);
  if (!listed.ok) throw new Refusal(`git could not read ${commit}: ${listed.problem}`);
  if (listed.stdout.trim() === "") return { none: true };
  const shown = await git(worktree, "show", `${commit}:${FACTORY}`);
  if (!shown.ok) throw new Refusal(`git could not read ${FACTORY} at ${commit}: ${shown.problem}`);
  let file;
  try {
    file = JSON.parse(shown.stdout.replace(/^\uFEFF/, ""));
  } catch {
    file = null;
  }
  if (!isObject(file)) throw new Refusal(`${FACTORY} at ${commit} is not a JSON object.`);
  return { ...file, configuration: FACTORY, version: commit, autonomy: { ...file.autonomy, level: "assisted" } };
}

const LEVELS = ["manual", "assisted", "factory", "dark"];

async function startRun(ctx, args) {
  if (args.level !== undefined && !LEVELS.includes(args.level)) throw new Refusal(`${args.level} is no level: ${LEVELS.join(", ")}.`);
  if (args.runId !== undefined && !isRunId(args.runId)) throw new Refusal(`${args.runId} is no run id.`);
  const kept = args.runId ? await readJson(runPath(ctx.appHome, args.runId)) : null;
  if (kept) {
    if (args.level === "manual" && kept.level !== "manual") throw new Refusal(`The run ${kept.runId} started at ${kept.level}, and delivery's walker cannot lower it.`);
    return answerFor(kept, await nextStep(ctx, kept), { resumed: true });
  }
  const flow = String(args.flow ?? args.skillId ?? "").replace(/^delivery:/, "");
  if (!["flow-code", "flow-spec"].includes(flow)) throw new Refusal("start_run takes the flow it starts: flow-code or flow-spec.");
  const { worktree, repository } = await checkoutOf(ctx, args.repository);
  const branch = await gitLine(worktree, "branch", "--show-current");
  const defaultBranch = branchName(args.defaultBranch) ?? branchName(await gitLine(worktree, "symbolic-ref", "--short", "refs/remotes/origin/HEAD"));
  const session = [args.sessionId, ctx.env.CLAUDE_CODE_SESSION_ID].find((id) => isText(id) && !id.includes("${")) ?? null;
  const held = {
    runId: args.runId ?? randomUUID(), repository, worktree, branch,
    target: branchName(args.target) ?? await followedDefault(worktree, defaultBranch), defaultBranch,
    commit: await commitOf(worktree, args.version), session, flow, kind: args.changeKind ?? null,
    entryId: args.entryId ?? null, title: args.title ?? null, stages: args.stages ?? [], heldForPerson: args.level === "manual", outcomes: [],
    startedAt: new Date(ctx.now()).toISOString(),
  };
  const started = await walk(ctx, worktree, null, "start", startArguments(held));
  if (started.answer.none) throw new Refusal(`${held.commit} holds no ${FACTORY}: follow the built-in order.`);
  await writeJson(runPath(ctx.appHome, held.runId), { ...standing(held, started, ctx.now()), level: started.answer.autonomy.level });
  return answerFor(held, started.answer, { resumed: false });
}

const nextStep = async (ctx, held) => (await walk(ctx, held.worktree, held.walk, "next")).answer;

// The answer the run may leave its gate with.
async function gateOutcome(ctx, held, outcome) {
  const { gate } = held;
  const answer = await settle(ctx, held);
  if (answer) {
    if (outcomeOf(answer) !== outcome) throw new Refusal(`The gate ${gate.id} was answered ${outcomeOf(answer)}, not ${outcome}.`);
    return answer;
  }
  if (outcome === "parked" && isFactGate(gate) && isTimedOut(gate, ctx.now())) return { parked: true, note: null };
  throw new Refusal(`The gate ${gate.id} holds no answer yet: wait for it with wait_gate, or record the person's with decide_gate.`);
}

async function completeStep(ctx, held, args) {
  if (!isText(args.step) || !isText(args.outcome)) throw new Refusal("complete_step takes a step and its outcome.");
  const { step, outcome } = args;
  const answered = held.gate?.id === step ? await gateOutcome(ctx, held, outcome) : null;
  // Update Base fixes the base, so a run that started without one starts over with it: nothing ran before.
  if (!held.target && held.outcomes.length === 0) {
    const target = await followedDefault(held.worktree, held.defaultBranch);
    if (target) held = { ...held, target, walk: (await walk(ctx, held.worktree, null, "start", startArguments({ ...held, target }))).state };
  }
  const phase = held.steps.find((s) => s.step === step)?.phase ?? null;
  const kind = args.kind ?? (isObject(args.output) ? args.output.kind : undefined) ?? held.kind;
  const done = await walk(ctx, held.worktree, held.walk, "complete",
    ["--step", step, "--outcome", outcome, ...(phase === "phase-scope" && isText(kind) ? ["--kind", kind] : [])],
    await changedPaths(held.worktree, held.target));
  const recorded = { step, phase, outcome, output: args.output ?? null, ...(answered && { answer: answered }), at: new Date(ctx.now()).toISOString() };
  const outcomes = [...held.outcomes, recorded];
  await writeJson(runPath(ctx.appHome, held.runId), standing({ ...held, outcomes, ...(phase === "phase-scope" && { kind }) }, done, ctx.now()));
  return done.answer;
}

// ---------------------------------------------------------------------------
// The gate
// ---------------------------------------------------------------------------

function gateOf(held, args) {
  const id = isObject(args.gate) ? args.gate.id : args.gate;
  if (!held.gate || held.gate.id !== id) throw new Refusal(`The run ${held.runId} stands at ${held.gate ? `the gate ${held.gate.id}` : "no gate"}, not at ${id}.`);
  return held.gate;
}

const settingsFor = async (ctx, held) => settingsOf(await readManagers({ read: readText, appHome: ctx.appHome }), held.repository);

const managerSays = async (ctx, held, settings) => managerAnswer(held, settings, await readJson(managerDecisionPath(ctx.appHome, held)));

// The answer that stands at the run's gate, or null. The project manager's decision becomes that answer
// here, while the gate is its to answer; the first one written stays.
async function settle(ctx, held) {
  if (isInform(held.gate)) return { sent: true };
  const file = answerPath(ctx.appHome, held);
  const stands = await readJson(file);
  if (stands) return stands;
  const settings = await settingsFor(ctx, held);
  if (routeOf(held, settings).to !== "manager") return null;
  const said = await managerSays(ctx, held, settings);
  if (!said?.answer) return null;
  await writeJson(file, said.answer, { once: true });
  return readJson(file);
}

// The project manager's last round. The file's name is found whatever its case.
async function tickOf(ctx, repository) {
  const folder = ticksFolder(ctx.appHome);
  // No folder: no project manager ever looked.
  const names = await fs.readdir(folder).catch(() => []);
  const name = names.find((n) => n.toLowerCase() === tickName(repository).toLowerCase());
  return name ? readJson(`${folder}/${name}`) : null;
}

// One look at the gate: its answer, or null to look again.
async function lookAt(ctx, held) {
  const answer = await settle(ctx, held);
  if (answer) return answer;
  const { gate, repository } = held;
  if (isFactGate(gate) && isTimedOut(gate, ctx.now())) return { parked: true, note: `The gate waited ${gate.timeout} without clearing.` };
  const settings = await settingsFor(ctx, held);
  let { to, why } = routeOf(held, settings);
  if (to === "manager") {
    const said = await managerSays(ctx, held, settings);
    if (!said?.left) {
      const problem = tickProblem(await tickOf(ctx, repository), repository, ctx.now());
      if (problem) throw new Refusal(problem);
      return null;
    }
    why = said.left;
  }
  if (isText(ctx.env.BACKLOG_UNATTENDED)) throw new Refusal(`${why} Nobody watches this session.`);
  return { pending: true, waitsOn: "person", note: why };
}

async function waitGate(ctx, held, args) {
  gateOf(held, args);
  const end = ctx.now() + ctx.waitMs;
  for (;;) {
    const answer = await lookAt(ctx, held);
    if (answer) return answer;
    const left = end - ctx.now();
    if (left <= 0) return { pending: true, waitsOn: "project-manager", note: null };
    await ctx.sleep(Math.min(LOOK_MS, left));
  }
}

async function decideGate(ctx, held, args) {
  const gate = gateOf(held, args);
  if (!isDecisionGate(gate)) throw new Refusal(`The gate ${gate.id} takes no decision: ${gate.kind} is no question to a person.`);
  if (!DECISIONS.includes(args.decision)) throw new Refusal(`${args.decision} is no decision: ${DECISIONS.join(", ")}.`);
  const stands = await settle(ctx, held);
  if (stands) return stands;
  const file = answerPath(ctx.appHome, held);
  await writeJson(file, sessionAnswer(args.decision, args.note), { once: true });
  return readJson(file);
}

// ---------------------------------------------------------------------------
// The command line
// ---------------------------------------------------------------------------

const onRun = (work) => async (ctx, args) => work(ctx, await readRun(ctx, args.runId), args);
const OPERATIONS = {
  get_configuration: getConfiguration,
  start_run: startRun,
  next_step: onRun(nextStep),
  complete_step: onRun(completeStep),
  wait_gate: onRun(waitGate),
  decide_gate: onRun(decideGate),
};

// The answer to one operation. The tests pass their own environment, folder and clock.
export async function answer(operation, args, { env = process.env, cwd = process.cwd(), home = os.homedir(), now = Date.now, sleep: pause = sleep, waitMs = WAIT_MS } = {}) {
  if (!Object.hasOwn(OPERATIONS, operation ?? "")) throw new Malformed(`usage: sequencer.mjs ${Object.keys(OPERATIONS).join("|")} [@<arguments file>]`);
  if (!isObject(args)) throw new Malformed("The arguments are one JSON object.");
  return OPERATIONS[operation]({ env, cwd, home, appHome: appHomeFrom(env, home), now, sleep: pause, waitMs }, args);
}

async function argumentsFrom(given) {
  if (given === undefined) return {};
  try {
    return JSON.parse((given.startsWith("@") ? await fs.readFile(given.slice(1), "utf8") : given).replace(/^\uFEFF/, ""));
  } catch (e) {
    throw new Malformed(`The arguments could not be read: ${e.message}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [operation, given] = process.argv.slice(2);
    process.stdout.write(`${JSON.stringify(await answer(operation, await argumentsFrom(given)))}\n`);
  } catch (e) {
    const expected = e instanceof Refusal || e instanceof Malformed;
    process.stderr.write(`${expected ? e.message : e.stack}\n`);
    process.exitCode = e instanceof Malformed ? 2 : 1;
  }
}
