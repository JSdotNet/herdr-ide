// What the Plan tab shows, without herdr (design artboard Plan): a plan's entries from Backlog's
// get_plan_items, grouped into waves by their dependsOn edges, each matched to the session that
// runs it — a herdr child labelled backlog.entry, or an execute-plan sub-agent — and that session's
// delivery run and pull request. main.js reads and draws; plan.test.mjs holds this.

import { awaitsValidation, currentStage, pullRequestRef } from "./delivery.js";
import { landsOnPlanBranch } from "./run-state.js";

const lower = (v) => String(v ?? "").trim().toLowerCase();

// The plan's work entries, in rank order: its `plan` entry (the plan's own card) and archived ones
// left out. Each: { id, itemId, title, status, type, effort, dependsOn, blocked }.
export function planItemsOf(answer) {
  const list = Array.isArray(answer?.entries) ? answer.entries : Array.isArray(answer) ? answer : [];
  return list
    .filter((e) => e && lower(e.type) !== "plan" && lower(e.status) !== "archived")
    .map((e) => ({
      id: String(e.id ?? ""), itemId: e.planItemId ? String(e.planItemId) : null, title: String(e.title ?? ""),
      status: lower(e.status), type: lower(e.type), effort: Number.isFinite(Number(e.effort)) && e.effort != null ? Number(e.effort) : null,
      dependsOn: (Array.isArray(e.dependsOn) ? e.dependsOn : []).map(String),
      blocked: Boolean(e.blockedSince),
    }));
}

// Each item's wave: 1 for an item that waits on none of the plan's items, else one more than the
// latest wave it waits on. A dependency outside the plan (or unresolved) does not count; a cycle
// is cut where it closes. Answers Map(id -> wave).
export function wavesOf(items) {
  const byRef = new Map();
  for (const it of items) {
    byRef.set(lower(it.id), it);
    if (it.itemId && !byRef.has(lower(it.itemId))) byRef.set(lower(it.itemId), it);
  }
  const wave = new Map();
  const visiting = new Set();
  const of = (it) => {
    if (wave.has(it.id)) return wave.get(it.id);
    if (visiting.has(it.id)) return 0;
    visiting.add(it.id);
    let w = 1;
    for (const ref of it.dependsOn) {
      const dep = byRef.get(lower(ref));
      if (dep && dep !== it) w = Math.max(w, of(dep) + 1);
    }
    visiting.delete(it.id);
    wave.set(it.id, w);
    return w;
  };
  for (const it of items) of(it);
  return wave;
}

// The titles of the plan items an item waits on, in its order.
export function dependencyTitles(item, items) {
  const byRef = new Map();
  for (const it of items) {
    byRef.set(lower(it.id), it);
    if (it.itemId) byRef.set(lower(it.itemId), it);
  }
  return item.dependsOn.map((ref) => byRef.get(lower(ref))).filter((d) => d && d !== item).map((d) => d.title);
}

// backlog-desktop execute-plan names each entry's sub-agent `<n> - <Title>`, cut to 60 characters.
const CUT = 60;
const NUMBERED = /^\d+ - /;

// A sub-agent's description reduced to its title part, lower case, a cut's ellipsis dropped.
const describedTitle = (description) => lower(description).replace(NUMBERED, "").replace(/(…|\.\.\.)$/, "").trim();

// Whether a description was cut short: it reaches the cut, or ends in an ellipsis.
const isCut = (description) => String(description ?? "").trim().length >= CUT || /(…|\.\.\.)$/.test(String(description ?? "").trim());

// Each item's session, one to one, of the plan's sessions (delivery.js planEntries), in three
// passes so a closer match always wins: the herdr child whose backlog.entry label is the item's id
// or plan item id; then the sub-agent whose description names exactly the item's title; then a cut
// description the item's title starts with. A session claimed once is offered to no later item.
// Answers Map(item id -> session).
export function assignSessions(items, sessions) {
  const list = Array.isArray(sessions) ? sessions : [];
  const out = new Map();
  const claimed = new Set();
  const pass = (fits) => {
    for (const item of items) {
      if (out.has(item.id)) continue;
      const s = list.find((x) => !claimed.has(x) && fits(item, x));
      if (s) { out.set(item.id, s); claimed.add(s); }
    }
  };
  pass((item, s) => Boolean(s.entryId) && [lower(item.id), lower(item.itemId)].filter(Boolean).includes(lower(s.entryId)));
  pass((item, s) => !s.entryId && (lower(s.description) === lower(item.title) || describedTitle(s.description) === lower(item.title)));
  pass((item, s) => !s.entryId && isCut(s.description) && describedTitle(s.description) !== "" && lower(item.title).startsWith(describedTitle(s.description)));
  return out;
}

// The session running one item, of the plan's sessions; null when none has started.
export const sessionOfItem = (item, sessions) => assignSessions([item], sessions).get(item.id) ?? null;

// An item's state, as the bar and its dot colour it: done (Done in Backlog, or its pull request
// merged), needs (its Personal Validation waits on the person), working (its run or entry is under
// way, or its parked draft is the run's to land: run-state.js landsOnPlanBranch — unless execute-plan
// blocked the entry, red checks it could not fix), or waiting
// (everything else: queued, ready, blocked on another entry).
export function itemState(item, run, pr) {
  if (item.status === "done" || pr?.state === "MERGED") return "done";
  const lands = landsOnPlanBranch(pr);
  if (awaitsValidation(run) && (!lands || item.blocked === true)) return "needs";
  if (lands || run?.inProgress === true || item.status === "in_progress") return "working";
  return "waiting";
}

const STATE_TONE = { done: "done", working: "working", needs: "needsYou", waiting: "idle" };
export const stateTone = (state) => STATE_TONE[state] ?? "idle";

// The line under an item's title: its flow, the stage it stands at (with the loop's slice and
// round when the run recorded them), what it waits on, and its points while nothing runs it.
export function itemLine(item, run, depTitles) {
  const parts = [];
  if (run?.skillId) parts.push(String(run.skillId));
  const stage = currentStage(run);
  if (stage) {
    const live = (run.stages ?? []).find((s) => String(s.name ?? "") === stage);
    const e = live?.execution ?? null;
    const loop = [e?.slice != null && e.slice !== "" ? `slice ${e.slice}` : null, Number(e?.round) > 0 ? `round ${e.round}` : null].filter(Boolean).join(", ");
    parts.push(loop ? `${stage}, ${loop}` : stage);
  }
  if (depTitles.length && item.status !== "done") parts.push(`needs ${depTitles.join(", ")}`);
  if (!run && item.effort != null) parts.push(`${item.effort} pts`);
  return parts.join(" · ");
}

// The plan as the tab draws it. `items` from planItemsOf; `sessions` the plan's sessions with their
// worktree's run and pull request: [{ ...entry, run, pr }]. Answers
// { waves: [{ wave, label, rows }], others, counts, total, done, current, waveCount, status, needs, integration }.
// A row: { id, title, state, tone, line, pr: { text, tone } | null, address, queued }.
export function planModel(items, sessions) {
  const waves = wavesOf(items);
  const assigned = assignSessions(items, sessions);
  const rowOf = (item, s, wave) => {
    const run = s?.run ?? null;
    const pr = s?.pr ?? null;
    const state = itemState(item, run, pr);
    return {
      id: item.id, title: item.title, wave, state, tone: stateTone(state),
      line: itemLine(item, run, dependencyTitles(item, items)), pr: pullRequestRef(pr), address: s?.address ?? null,
      queued: !s && state === "waiting", prNumber: pr?.number ?? null, base: pr?.base ?? null,
    };
  };
  const rows = items.map((item) => rowOf(item, assigned.get(item.id) ?? null, waves.get(item.id) ?? 1));
  // A session that matches no item (an archived entry's, a retried worktree, one filed outside the
  // plan) is still listed, apart from the plan's rows: it counts toward no total, wave or status.
  const used = new Set(assigned.values());
  const others = (Array.isArray(sessions) ? sessions : []).filter((s) => !used.has(s))
    .map((s) => rowOf({ id: `session:${s.key}`, title: s.description, status: "", effort: null, dependsOn: [] }, s, null));
  const counts = { done: 0, working: 0, needs: 0, waiting: 0 };
  for (const r of rows) counts[r.state] += 1;
  const numbers = [...new Set(rows.map((r) => r.wave))].sort((a, b) => a - b);
  const current = numbers.find((w) => rows.some((r) => r.wave === w && r.state !== "done")) ?? numbers[numbers.length - 1] ?? null;
  const groups = numbers.map((w) => {
    const its = rows.filter((r) => r.wave === w);
    // A later wave may already run: stacked landing starts a dependent on its parent's open pull request.
    const label = its.every((r) => r.state === "done") ? "done"
      : its.some((r) => r.state === "working" || r.state === "needs") ? "running"
        : w <= current ? "next" : `waiting on wave ${w - 1}`;
    return { wave: w, label: `Wave ${w} · ${label}`, rows: its };
  });
  const total = rows.length;
  const status = counts.needs > 0 ? { label: "Needs you", tone: "needsYou" }
    : counts.working > 0 ? { label: "Running", tone: "working" }
      : total > 0 && counts.done === total ? { label: "Done", tone: "done" }
        : { label: "Waiting", tone: "idle" };
  return {
    waves: groups, others, counts, total, done: counts.done, current, waveCount: numbers.length, status,
    // A wait on the person is called out wherever its session is listed, Other sessions included.
    needs: [...rows, ...others].filter((r) => r.state === "needs"), integration: integrationOf(rows.map((r) => r.base)),
  };
}

// The branch the plan's entries land on: the plan/ branch most of their pull requests target, or
// null when none targets one (stacked mode, or no pull request yet).
export function integrationOf(bases) {
  const tally = new Map();
  for (const b of bases ?? []) if (typeof b === "string" && b.startsWith("plan/")) tally.set(b, (tally.get(b) ?? 0) + 1);
  let best = null;
  for (const [b, n] of tally) if (!best || n > best[1]) best = [b, n];
  return best ? best[0] : null;
}

// The bar's segments, as fractions of its width, in the design's order: done, working, needs you,
// waiting. Each: { state, tone, part }.
export function planSegments(counts, total) {
  if (!total) return [];
  return ["done", "working", "needs", "waiting"]
    .map((state) => ({ state, tone: stateTone(state), part: (counts?.[state] ?? 0) / total }))
    .filter((s) => s.part > 0);
}

// The legend's words for each state.
export const STATE_WORDS = Object.freeze({ done: "done", working: "working", needs: "needs you", waiting: "waiting" });

// The Plan tab's title mark: done of total, once the plan has entries.
export const planMark = (model) => (model && model.total > 0 ? { count: `${model.done}/${model.total}` } : null);

// The plan's name: its tag without the sigil.
export const planName = (tag) => String(tag ?? "").replace(/^\+/, "") || null;
