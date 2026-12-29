// What the Factory tab draws, without herdr: which session it follows, whether that is a repository's
// project manager, where the repository's factory configuration comes from, and the map read off it —
// the shared start and each lane's steps in the order a run meets them, as the Backlog app's Factory
// map reads them (Backlog's FactoryMap.cs). main.js draws it; factory.test.mjs holds it.

import { BUILT_IN } from "./built-in-lanes.js";

// The menu's selected session: { terminal, tab, from }.
export const SELECTED = "backlog.selectedSession";
// The configuration's path in a repository, committed.
export const FILE = ".devbook/factory.json";
// The repository's devbook configuration, committed; it names who steers a run.
export const CONFIG = ".devbook/config.json";

const labelsOf = (t) => (t && typeof t.labels === "object" && t.labels) || {};

// Which terminal the tab follows. A copy of backlog-delivery's (delivery.js).
export function followedAddress(selected, focusedAgent, liveAddresses) {
  // A question or a pull request's page with no live terminal: nothing to follow, never the focused agent.
  if ((selected?.from === "notifications" || selected?.from === "review") && !selected.terminal) return null;
  const picked = selected?.terminal ?? null;
  if (picked && liveAddresses.has(picked)) return picked;
  return focusedAgent ?? null;
}

// Whether a terminal is a repository's project manager. A copy of backlog-projects' (projects.js).
export const isManager = (t) => labelsOf(t)["backlog.agent"] === "project-manager";

// The repository a project manager's terminal is labelled with, owner/name, or null.
export const repositoryOf = (t) => labelsOf(t)["backlog.repository"] || null;

// --- reading the configuration

// The factory configuration committed at the HEAD of the checkout at `cwd`:
// { source: "file" | "built-in" | "unreadable", commit, branch, map, problem, sequencer, personOnly, error }.
// - "file": the committed file. `map` is null, with `problem`, when its text is no configuration.
// - "built-in": the repository commits none, so its runs follow delivery's own order.
// - "unreadable": git did not answer; `problem` says why, and `error` is what was thrown.
// `sequencer` and `personOnly` are the same commit's sequencerOf.
// Only the commit counts, as for a run: an edit not committed yet is not drawn. `branch` is null on a
// detached HEAD. `exec` is herdr's.
export async function readFactory(exec, cwd) {
  const git = async (...args) => {
    const r = await exec("git", ["-C", cwd, ...args], { timeout: 10_000 });
    if (r.code !== 0) throw new Error(String(r.stderr ?? "").trim() || `git ${args[0]} ended with ${r.code}`);
    return r.stdout;
  };
  try {
    // The full commit is read once and named in each later call, so a commit in between mixes nothing.
    const head = (await git("rev-parse", "HEAD")).trim();
    const at = { commit: head.slice(0, 7), branch: null };
    const branch = (await git("rev-parse", "--abbrev-ref", "HEAD")).trim();
    if (branch && branch !== "HEAD") at.branch = branch;
    // --full-tree: the path is the repository's even when cwd is a folder inside it.
    const committed = async (file) => ((await git("ls-tree", "--full-tree", head, "--", file)).trim() ? git("show", `${head}:${file}`) : null);
    Object.assign(at, sequencerOf(await committed(CONFIG)));
    const json = await committed(FILE);
    if (json === null) return { source: "built-in", ...at, map: mapOf(BUILT_IN), problem: null };
    const map = parseFactory(json);
    return { source: "file", ...at, map, problem: map ? null : `${FILE} is not a factory configuration. Fix it in the repository to draw the map again.` };
  } catch (e) {
    return { source: "unreadable", commit: null, branch: null, sequencer: null, personOnly: false, map: null, problem: `${FILE} could not be read: ${String(e?.message ?? e)}`, error: e };
  }
}

// Who steers the repository's runs, from the text of its .devbook/config.json (null when absent):
// { sequencer, personOnly }. `sequencer` is "herdr-ide", "backlog", "other", "none" without a
// `delivery.sequencer` binding, or "unreadable". `personOnly`: the team's `autonomy.ceiling` is manual,
// so only a person answers Personal Validation (ADR 0008).
export function sequencerOf(json) {
  let config = {};
  if (json !== null) {
    try { config = JSON.parse(json.replace(/^\uFEFF/, "")); } catch { config = null; }
    if (!isObject(config)) return { sequencer: "unreadable", personOnly: false };
  }
  const personOnly = config.policy?.["autonomy.ceiling"] === "manual";
  const binding = config.bindings?.["delivery.sequencer"];
  if (!isObject(binding)) return { sequencer: "none", personOnly };
  if (binding.provider === "herdr-ide:sequencer") return { sequencer: "herdr-ide", personOnly };
  const backlog = binding.provider === "backlog-herdr:sequencer" || (binding.provider === "mcp" && binding.server === "backlog");
  return { sequencer: backlog ? "backlog" : "other", personOnly };
}

// Where the lanes drawn came from, in the tab's header.
export function sourceText(read) {
  if (!read || read.source === "unreadable") return "";
  if (read.source === "built-in") return `No ${FILE}: the built-in order`;
  return `${FILE} at ${read.commit}${read.branch ? ` on ${read.branch}` : ""}`;
}

// --- the map

const isObject = (x) => Boolean(x) && typeof x === "object" && !Array.isArray(x);
const text = (x) => (typeof x === "string" && x.trim() !== "" ? x.trim() : null);
const texts = (x) => (Array.isArray(x) ? x.filter((s) => typeof s === "string") : []);

// The map a configuration's text holds, or null when it is no JSON object with lanes.
export function parseFactory(json) {
  let configuration;
  try { configuration = JSON.parse(json); } catch { return null; }
  // Outside the catch: an error of the map's own code is a bug, not a broken file.
  return mapOf(configuration);
}

// { start: [phase name], lanes: [{ id, name, flow, kinds, route, steps }] }, or null.
export function mapOf(configuration) {
  if (!isObject(configuration) || !isObject(configuration.lanes)) return null;
  // Scope may be written { step: "scope", withPrevious }, so an entry is an id or an object naming one.
  const start = (Array.isArray(configuration.start) ? configuration.start : [])
    .map((s) => text(isObject(s) ? s.step : s)).filter(Boolean)
    .map((id) => phaseName(id.startsWith("phase-") ? id : `phase-${id}`));
  const lanes = Object.entries(configuration.lanes).filter(([, lane]) => isObject(lane)).map(([id, lane]) => laneOf(id, lane));
  return { start, lanes };
}

function laneOf(id, lane) {
  const steps = isObject(lane.steps) ? lane.steps : {};
  const has = (step) => typeof step === "string" && Object.hasOwn(steps, step);
  const order = [];
  for (let at = lane.first; has(at) && !order.includes(at); at = forwardOf(steps[at], has, order)) order.push(at);
  // A step no forward edge reaches is still the lane's: it is listed after the path.
  for (const step of Object.keys(steps)) if (!order.includes(step)) order.push(step);
  const flow = text(lane.flow) ?? "flow-code";
  const kinds = texts(lane.kinds);
  const read = order.map((step, i) => stepOf(step, isObject(steps[step]) ? steps[step] : {}, order.slice(0, i)));
  const nameOf = new Map(read.map((s) => [s.id, s.name]));
  return {
    id, name: text(lane.name) ?? id, flow, kinds, route: routeOf(flow, kinds),
    steps: read.map((s) => ({ ...s, back: s.back && nameOf.get(s.back) })),
  };
}

// Where a step leads when its block passes: its one `next`, or the first outcome's step not met yet.
function forwardOf(step, has, met) {
  const next = step?.next;
  if (typeof next === "string") return next;
  return isObject(next) ? Object.values(next).find((to) => has(to) && !met.includes(to)) ?? null : null;
}

// The label on the branch from Which lane? into a lane.
function routeOf(flow, kinds) {
  if (flow === "flow-spec") return flow;
  if (kinds.length === 0) return "no kind";
  return kinds.length < 3 ? kinds.join(", ") : "other kinds";
}

const PHASES = {
  "phase-update-base": "Update base", "phase-scope": "Scope", "phase-plan": "Plan", "phase-structure": "Structure",
  "phase-reproduce": "Reproduce", "phase-implement": "Implement",
  "phase-review": "Review", "phase-build-test": "Build & test", "phase-verify": "Verify", "phase-spec-check": "Spec check",
  "phase-drafting": "Drafting", "phase-check-review": "Check review", "phase-create-pr": "Ready for review",
  "phase-report-back": "Report back", "phase-summary": "Summary",
};

// A phase's name, its qualifier after it: phase-drafting:design is Drafting (design).
export function phaseName(phase) {
  const [block, qualifier] = String(phase).split(/:(.*)/s);
  const name = PHASES[block] ?? block;
  return qualifier ? `${name} (${qualifier})` : name;
}

// The gates a lane may hold: name, and who answers — "you", or "manager", the project manager,
// watching a fact or telling the person and carrying on (ADR 0008).
const GATES = {
  approval: ["Approval", "you"],
  "notification-inform": ["Notification, inform", "manager"],
  "notification-ask": ["Notification, ask", "you"],
  dependencies: ["Dependencies done", "manager"],
  "no-impediment": ["No open impediment", "manager"],
  "pr-checks": ["Pull request checks green", "manager"],
  "in-iteration": ["In this iteration", "manager"],
};

// One step as its card shows it: { id, kind: "phase" | "check" | "gate", name, who, set, tune, tone,
// budget, back, with, note, validation }. `who` is the second line, `set` whether the configuration names it;
// `tune` the model and effort set; `tone` "you" or "manager" on a gate; `back` the id of the step its
// loop goes back to; `with` how it runs beside the step before it.
function stepOf(id, step, before) {
  const phase = text(step.phase);
  const gate = isObject(step.gate) ? step.gate : null;
  const kind = phase ? "phase" : step.check ? "check" : "gate";
  const validation = kind === "gate" && !gate;
  const gateId = gate?.kind === "notification" ? `notification-${gate.mode === "inform" ? "inform" : "ask"}` : gate?.kind;
  const [gateName, answers] = validation ? ["Personal Validation", "you"] : (Object.hasOwn(GATES, gateId ?? "") ? GATES[gateId] : ["Gate", "manager"]);
  const back = isObject(step.next) && !validation ? Object.values(step.next).find((to) => before.includes(to)) ?? null : null;
  const agent = text(step.agent);
  const skill = text(step.skill);
  const runner = agent ?? (skill ? `/${skill}` : null);
  return {
    id, kind,
    name: kind === "phase" ? phaseName(phase) : kind === "check" ? "Ready check" : gateName,
    who: kind === "phase" ? runner ?? "default agent" : kind === "check" ? "Check" : answers === "you" ? "You" : MANAGER,
    set: kind !== "phase" || runner !== null,
    tune: kind === "phase" ? [text(step.model), text(step.effort)].filter(Boolean).join(" · ") : "",
    tone: kind === "gate" ? answers : null,
    budget: Number.isInteger(step.budget) ? step.budget : null,
    back,
    with: WITH[step.withPrevious] ?? null,
    note: noteOf(step, gate, validation),
    validation,
  };
}

const MANAGER = "Project manager";

// A lane's step as it stands while the person's override is on: the project manager answers Personal
// Validation, but never of a flow-spec run.
export const answered = (step, override, flow) => (override && flow === "flow-code" && step.validation ? { ...step, who: MANAGER, tone: "manager" } : step);

const WITH = { together: "At the same time as the step before", sliced: "Slice by slice with the step before", continue: "In the same session as the step before" };

// What a step waits on or opens, the kinds it runs for, and the condition it applies under.
function noteOf(step, gate, validation) {
  const kinds = texts(step.when?.kinds);
  const what = text(gate?.timeout) ? `waits ${describeDuration(gate.timeout)}` : validation ? "draft opens here" : kinds.length ? `${kinds.join(", ")} only` : null;
  const applies = validation ? step.appliesWhen : gate?.appliesWhen;
  const target = text(applies?.target);
  const paths = texts(applies?.paths);
  const conditions = [
    target === "default-branch" ? "target is the default branch" : target ? `target is ${target}` : null,
    paths.length ? `${paths.join(", ")} change` : null,
  ].filter(Boolean);
  return [what, conditions.length ? `if ${conditions.join(" and ")}` : null].filter(Boolean).join(" · ");
}

// A longest wait in words, from its ISO 8601 duration: P3D is "3 days". Anything else stands as written.
export function describeDuration(iso) {
  const m = /^P(?!$)(?:(\d+)W)?(?:(\d+)D)?(?:T(?=\d)(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(iso);
  if (!m) return iso;
  return ["week", "day", "hour", "minute"].map((unit, i) => (m[i + 1] ? `${Number(m[i + 1])} ${unit}${Number(m[i + 1]) === 1 ? "" : "s"}` : null)).filter(Boolean).join(" ");
}

// What a step's loop says: the step it goes back to and how often it may, or null without a loop.
export function loopText(step) {
  if (!step.back) return null;
  return `back to ${step.back}, ${step.budget === null ? "no limit" : `${step.budget} ${step.budget === 1 ? "round" : "rounds"}`}`;
}

// The lanes in the rows the tab draws them in: as many side by side as fit `width`, at least one.
export const LANE_MIN = 210;
export function laneRows(lanes, width) {
  const n = Math.max(1, Math.min(lanes.length, Math.floor(width / LANE_MIN)));
  const rows = [];
  for (let i = 0; i < lanes.length; i += n) rows.push(lanes.slice(i, i + n));
  return rows;
}
