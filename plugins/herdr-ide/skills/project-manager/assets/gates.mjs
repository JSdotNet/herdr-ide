#!/usr/bin/env node
// The gates herdr-ide holds, and the only way a project manager decides one. Prints JSON:
//
//   node gates.mjs list <owner/name> [<minutes>]   the settings and the waiting gates; writes the tick
//   node gates.mjs facts <run>                     the scripted checks at Personal Validation
//   node gates.mjs decide <run> [@<file>]          approves, or leaves the gate to the person; the file
//                                                  holds the judge's answer
//   node gates.mjs fact <run> cleared              clears a gate that checks a fact
//
// Under <herdr app home>/backlog/project-manager/ it writes ticks/<owner>__<name>.json and, per gate,
// decisions/<run>.<visit>.manager.json (held-gates.mjs) and decisions/<run>.<visit>.facts.json, which holds
// the head commit `facts` checked. It runs git and gh to read alone, and changes nothing else.
// Exit 0 prints the answer, 1 a refusal, 2 a malformed call.

import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { appHomeFrom } from "./agent-settings.mjs";
import { buildFailures, checkFailures, judgeFrom, judgeRefusals, namedTraces, pathFailures, proofOf, runFailures, stepFailures } from "./gate-rules.mjs";
import { isRepository, runGh } from "./github-accounts.mjs";
import { LEFT_TO_PERSON, answerPath, isFactGate, isInform, isRunId, managerAnswer, managerDecisionPath, routeOf, runPath, tickName, ticksFolder } from "./held-gates.mjs";
import { Refusal, readJson, readText, writeJson } from "./json-files.mjs";
import { readManagers, settingsOf } from "./manager-settings.mjs";
import { quotasFrom, quotasPath } from "./quotas.mjs";

const LIMIT_MS = { git: 30_000, gh: 60_000 };
// How long after it reached the gate a run may still be committing and pushing what it hands over.
const HANDOVER_MS = 15 * 60_000;
const BRIEF = fileURLToPath(new URL("gate-judge.md", import.meta.url));

class Malformed extends Error {}

const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

// ---------------------------------------------------------------------------
// Other programs
// ---------------------------------------------------------------------------

function run(command, args, { env } = {}) {
  return new Promise((resolve) => {
    execFile(command, args, { env, windowsHide: true, timeout: LIMIT_MS[command], maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      const code = error ? (typeof error.code === "number" ? error.code : null) : 0;
      const why = error?.killed ? `${command} did not end within ${LIMIT_MS[command] / 1000} seconds.` : String(error?.message ?? "");
      resolve({ code, stdout: String(stdout ?? ""), stderr: code === null ? why : String(stderr ?? "") });
    });
  });
}

// What git printed, or null when it failed: each caller then says what it could not read.
async function git(worktree, ...args) {
  const answer = await run("git", ["--no-optional-locks", "-C", worktree, ...args]);
  return answer.code === 0 ? answer.stdout : null;
}
const gitLine = async (worktree, ...args) => (await git(worktree, ...args))?.trim() || null;
const headOf = (worktree) => gitLine(worktree, "rev-parse", "--verify", "--quiet", "HEAD^{commit}");
const namesIn = (text) => text?.split("\0").filter(Boolean) ?? null;

// ---------------------------------------------------------------------------
// The run and its gate
// ---------------------------------------------------------------------------

export const isAnswered = async (ctx, held) => (await readText(answerPath(ctx.appHome, held))) !== null;
const factsPath = (ctx, held) => managerDecisionPath(ctx.appHome, held).replace(/\.manager\.json$/, ".facts.json");
const settingsFor = async (ctx, repository) => settingsOf(await readManagers({ read: readText, appHome: ctx.appHome }), repository);

// The run, standing at a gate that still waits for an answer.
async function waitingRun(ctx, runId) {
  if (!isRunId(runId)) throw new Malformed(`${runId} is no run id.`);
  const held = await readJson(runPath(ctx.appHome, runId));
  if (!held) throw new Refusal(`No run ${runId} here.`);
  if (!held.gate || isInform(held.gate)) throw new Refusal(`The run ${runId} waits at no gate.`);
  if (await isAnswered(ctx, held)) throw new Refusal(`The gate ${held.gate.id} of run ${runId} is already answered.`);
  return held;
}

// Every run whose file can be read, and the names of those that cannot.
export async function allRuns(ctx) {
  const folder = path.posix.dirname(runPath(ctx.appHome, "x"));
  const names = await fs.readdir(folder).catch((e) => {
    // No folder: no run ever started.
    if (e.code === "ENOENT") return [];
    throw e;
  });
  const runs = [];
  const problems = [];
  for (const name of names.filter((n) => n.endsWith(".json")).sort()) {
    const held = await readJson(`${folder}/${name}`);
    if (isObject(held) && `${held.runId}.json` === name && Array.isArray(held.outcomes)) runs.push(held);
    else problems.push(`${name} could not be read as a run.`);
  }
  return { runs, problems };
}

async function writeTick(ctx, repository, paceMinutes) {
  const folder = ticksFolder(ctx.appHome);
  // No folder yet: this is the first round of any project manager. The reader ignores a name's case.
  const names = await fs.readdir(folder).catch(() => []);
  const name = names.find((n) => same(n, tickName(repository))) ?? tickName(repository);
  await writeJson(`${folder}/${name}`, { repository, at: ctx.time(), paceMinutes });
}

async function list(ctx, repository, minutes) {
  if (!isRepository(repository)) throw new Malformed(`"${repository ?? ""}" is no owner/name repository.`);
  if (minutes !== undefined && !(/^\d{1,4}$/.test(minutes) && minutes >= 1 && minutes <= 1440)) throw new Malformed(`${minutes} is no pace from 1 to 1440 minutes.`);
  const settings = await settingsFor(ctx, repository);
  const { runs, problems } = await allRuns(ctx);
  const gates = [];
  for (const held of runs.filter((r) => same(r.repository, repository) && r.gate && !isInform(r.gate))) {
    if (await isAnswered(ctx, held)) continue;
    const { to, why } = routeOf(held, settings);
    const given = await readJson(managerDecisionPath(ctx.appHome, held));
    const counts = to === "manager" && managerAnswer(held, settings, given) && (given.decision !== "approve" || given.head === await headOf(held.worktree));
    gates.push({
      run: held.runId, title: held.title, worktree: held.worktree, branch: held.branch, gate: held.gate.id, kind: held.gate.kind, since: held.gate.at,
      route: to, why, decided: counts ? { decision: given.decision, note: given.note, at: given.at } : null,
    });
  }
  await writeTick(ctx, repository, minutes === undefined ? settings.paceMinutes : Number(minutes));
  return { repository, settings, gates, problems };
}

// ---------------------------------------------------------------------------
// The checks
// ---------------------------------------------------------------------------

// The open pull request of a branch: { pr } with null for none, or { why } it cannot be told.
async function pullRequestOf(ctx, repository, branch) {
  if (!branch) return { pr: null, why: "The worktree is on no branch, so its pull request cannot be found." };
  const fields = "number,url,headRefOid,baseRefName,isCrossRepository,statusCheckRollup";
  const answer = await runGh(repository, ["pr", "list", "--repo", repository, "--head", branch, "--state", "open", "--json", fields], { appHome: ctx.appHome, run: ctx.run });
  if (!answer.ok) return { pr: null, why: `The pull request could not be read: ${answer.error}` };
  let found;
  try {
    found = JSON.parse(answer.stdout);
  } catch {
    found = null;
  }
  if (!Array.isArray(found)) return { pr: null, why: "The pull request could not be read: gh answered no list." };
  // A fork's branch may have the same name.
  const own = found.filter((pr) => !pr.isCrossRepository);
  return own.length > 1 ? { pr: null, why: `The branch ${branch} has ${own.length} open pull requests.` } : { pr: own[0] ?? null, why: null };
}

// The one trace.json inside the worktree that the run's Spec Check names, or null.
async function readTrace(held) {
  const root = await fs.realpath(held.worktree).catch(() => null);
  if (!root) return { file: null, trace: null };
  const files = new Set();
  for (const named of namedTraces(held)) {
    // A name that leads to no file is one of the words around the path.
    const file = await fs.realpath(path.resolve(root, named)).catch(() => null);
    const inside = file && path.relative(root, file);
    if (inside && !inside.startsWith("..") && !path.isAbsolute(inside)) files.add(file);
  }
  const [file] = files;
  return files.size === 1 ? { file, trace: await readJson(file) } : { file: null, trace: null };
}

// Every scripted check of a run at Personal Validation, made now.
async function check(ctx, held, settings) {
  const { worktree, repository } = held;
  const head = await headOf(worktree);
  const parent = await gitLine(worktree, "rev-parse", "--verify", "--quiet", "HEAD^1^{commit}");
  const branch = await gitLine(worktree, "branch", "--show-current");
  const { pr, why } = await pullRequestOf(ctx, repository, branch);
  const base = pr?.baseRefName ?? held.target ?? null;
  const from = base && head ? await gitLine(worktree, "merge-base", `refs/remotes/origin/${base}`, head) : null;
  const files = from ? namesIn(await git(worktree, "diff", "--name-only", "--no-renames", "--no-relative", "-z", from, head)) : null;
  const loose = namesIn(await git(worktree, "status", "--porcelain", "--untracked-files=all", "-z"))?.filter((line) => !line.startsWith("?? .evidence/")) ?? null;

  const failures = [...runFailures(held), ...stepFailures(held)];
  // Those a run that is still handing over, or a check that still runs, can yet undo.
  const passing = [];
  const handingOver = ctx.now() - Date.parse(held.gate.at) < HANDOVER_MS;
  if (!head) failures.push(`The head commit of ${worktree} could not be read.`);
  if (!loose) failures.push("Whether everything is committed could not be read.");
  else if (loose.length) passing.push(`Not everything is committed: ${loose[0].slice(3)}${loose.length > 1 ? ` and ${loose.length - 1} more` : ""}.`);
  failures.push(...pathFailures(files, settings.protectedPaths));
  if (pr && pr.headRefOid !== head) passing.push(`Pull request ${pr.number} is at ${pr.headRefOid}, not at the worktree's head commit.`);
  const checks = pr ? checkFailures(pr) : null;
  if (why) failures.push(why);
  else if (!pr) failures.push(...buildFailures(held));
  else (checks.soon ? passing : failures).push(...checks.failures);
  const { file, trace } = await readTrace(held);
  const proof = proofOf(trace, { branch, head, parent, base });
  failures.push(...proof.failures);
  const pending = failures.length === 0 && passing.length > 0 && (handingOver || (passing.length === 1 && checks?.soon === "always"));
  failures.push(...passing);
  return {
    head, branch, base: { ref: base, commit: from }, pr: pr ? { number: pr.number, url: pr.url } : null, files, failures,
    pending, proof: { trace: file, marked: proof.marked, removed: proof.removed },
  };
}

async function facts(ctx, runId) {
  const held = await waitingRun(ctx, runId);
  if (held.gate.kind !== "personal-validation") throw new Refusal(`The gate ${held.gate.id} is ${held.gate.kind}: facts is for Personal Validation.`);
  const settings = await settingsFor(ctx, held.repository);
  const { to, why } = routeOf(held, settings);
  const checked = await check(ctx, held, settings);
  await writeJson(factsPath(ctx, held), { gate: held.gate.id, head: checked.head, failures: checked.failures, at: ctx.time() });
  return {
    run: runId, repository: held.repository, gate: held.gate.id, worktree: held.worktree, route: to, why, ...checked,
    judge: to === "manager" && checked.failures.length === 0, judgeModel: settings.judgeModel, brief: BRIEF, runFile: runPath(ctx.appHome, runId),
  };
}

// ---------------------------------------------------------------------------
// The decisions
// ---------------------------------------------------------------------------

async function record(ctx, held, decision, note, judge = null, model = null) {
  const by = decision === "approve" ? { provider: judge.provider, model, head: judge.head } : { provider: null, model: null };
  await writeJson(managerDecisionPath(ctx.appHome, held), { gate: held.gate.id, decision, note, ...by, at: ctx.time() });
}

// Why the gate goes to the person: [] when the project manager may approve it.
async function reasonsAgainst(ctx, held, settings, judge) {
  const { to, why } = routeOf(held, settings);
  if (to !== "manager") return [why];
  const kept = await readJson(factsPath(ctx, held));
  if (!kept) return ["Its facts were not checked."];
  const now = await check(ctx, held, settings);
  const moved = kept.head === now.head ? [] : [`The head commit moved from ${kept.head} to ${now.head} since its facts were checked.`];
  return [...moved, ...now.failures, ...judgeRefusals(judge, { run: held.runId, head: now.head })];
}

async function decide(ctx, runId, given) {
  if (given !== undefined && !given.startsWith("@")) throw new Malformed("The judge's answer is a file, named as @<file>.");
  const held = await waitingRun(ctx, runId);
  if (isFactGate(held.gate)) throw new Refusal(`The gate ${held.gate.id} checks a fact: clear it with fact.`);
  const judge = given === undefined ? null : judgeFrom(await readText(given.slice(1)));
  if (given !== undefined && !judge) throw new Refusal(`${given.slice(1)} holds no answer of a judge: nothing is decided.`);
  const settings = await settingsFor(ctx, held.repository);
  const reasons = await reasonsAgainst(ctx, held, settings, judge);
  // The person may have answered in the session while the checks ran.
  await waitingRun(ctx, runId);
  if (reasons.length) {
    await record(ctx, held, LEFT_TO_PERSON, reasons.join(" "));
    return { run: runId, gate: held.gate.id, decision: LEFT_TO_PERSON, reasons };
  }
  const model = settings.judgeModel ?? judge.model;
  const note = `${judge.settledBy.trim()} (judged by ${judge.provider}/${model})`;
  await record(ctx, held, "approve", note, judge, model);
  return { run: runId, gate: held.gate.id, decision: "approve", note };
}

async function fact(ctx, runId, word) {
  if (word !== "cleared") throw new Malformed("A gate that checks a fact is only ever cleared.");
  const held = await waitingRun(ctx, runId);
  if (!isFactGate(held.gate)) throw new Refusal(`The gate ${held.gate.id} is ${held.gate.kind}, which checks no fact: use decide.`);
  const answer = { run: runId, gate: held.gate.id, kind: held.gate.kind };
  if (held.gate.kind === "pr-checks") {
    const branch = await gitLine(held.worktree, "branch", "--show-current") ?? held.branch;
    const { pr, why } = await pullRequestOf(ctx, held.repository, branch);
    const reasons = why ? [why] : pr ? checkFailures(pr).failures : [`The branch ${branch} has no open pull request.`];
    if (reasons.length) return { ...answer, cleared: false, reasons };
  }
  await record(ctx, held, "cleared", null);
  return { ...answer, cleared: true, reasons: [] };
}

// ---------------------------------------------------------------------------
// The command line
// ---------------------------------------------------------------------------

const COMMANDS = { list: [list, 2], facts: [facts, 1], decide: [decide, 2], fact: [fact, 2] };

// The answer to one command. The tests pass their own environment, clock and gh.
export async function answer([command, ...args], { env = process.env, home = os.homedir(), now = Date.now, gh = run } = {}) {
  const [work, most] = Object.hasOwn(COMMANDS, command ?? "") ? COMMANDS[command] : [];
  if (!work || args.length === 0 || args.length > most) throw new Malformed("usage: gates.mjs list <owner/name> [<minutes>] | facts <run> | decide <run> [@<judge's answer>] | fact <run> cleared");
  const appHome = appHomeFrom(env, home);
  if (quotasFrom(await readText(quotasPath(appHome))).quotas.stopAll) return { stopAll: true };
  return work({ appHome, run: gh, now, time: () => new Date(now()).toISOString() }, ...args);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.stdout.write(`${JSON.stringify(await answer(process.argv.slice(2)), null, 2)}\n`);
  } catch (e) {
    const expected = e instanceof Refusal || e instanceof Malformed;
    process.stderr.write(`${expected ? e.message : e.stack}\n`);
    process.exitCode = e instanceof Malformed ? 2 : 1;
  }
}
