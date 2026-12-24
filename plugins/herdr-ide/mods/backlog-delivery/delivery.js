// What the Delivery tab shows, without herdr: which of a worktree's delivery runs belongs to the
// followed session, and how that run's stages read — done, waiting or to do — and whether its
// Personal Validation waits on the person. main.js reads the runs and draws; delivery.test.mjs holds
// this.

// How a run is read — which run is a session's, whether its Personal Validation waits — lives in
// ./run-state.js, which the Projects menu carries a copy of; re-exported here for this mod's view.
import { awaitsValidation, gateDismissed, gateHeldUntil, gateQuestion, hasEnded as ended, isValidation, labelledSession, landsItself, namesSession as names, pickRun, worktreeKey } from "./run-state.js";

export { awaitsValidation, labelledSession, pickRun, worktreeKey } from "./run-state.js";

// The session selected in the menu, shared by Shaping, Agents and Projects:
// { terminal, tab, from }.
export const SELECTED = "backlog.selectedSession";

// Which terminal the tab follows: the menu's pick while it names a live terminal, else the
// focused tab's agent.
export function followedAddress(selected, focusedAgent, liveAddresses) {
  // A question picked in Notifications with no live terminal (backlog-notify's review.js
  // selection()): nothing to follow, never the focused agent.
  // A pull request's page (from "review") follows nothing either.
  if ((selected?.from === "notifications" || selected?.from === "review") && !selected.terminal) return null;
  const picked = selected?.terminal ?? null;
  if (picked && liveAddresses.has(picked)) return picked;
  return focusedAgent ?? null;
}

// done | waiting | todo, the mark a stage's status draws.
export function stageMark(status) {
  if (status === "done" || status === "skipped") return "done";
  if (status === "in_progress" || status === "blocked") return "waiting";
  return "todo";
}

export function duration(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return "";
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 ? `${m}m ${s % 60}s` : `${m}m`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

// The line under a stage's name.
export function stageNote(stage, waits) {
  if (waits && isValidation(stage)) return "waiting on you";
  if (stage.status === "skipped") return "skipped";
  if (stage.status === "blocked") return "blocked";
  if (stage.status === "in_progress") return "running";
  const parts = [];
  if (stage.doneCount > 1) parts.push(`pass ${stage.doneCount}`);
  const d = duration(stage.durationMs);
  if (d) parts.push(d);
  return parts.join(" · ");
}

// A run as the tab draws it, and a key that changes whenever anything drawn changes.
export function runView(run) {
  if (!run) return null;
  const waits = awaitsValidation(run);
  const stages = (run.stages ?? []).map((s) => {
    const mark = waits && isValidation(s) ? "waiting" : stageMark(s.status);
    return { name: String(s.name ?? ""), mark, note: stageNote(s, waits) };
  });
  const sub = [run.changeKind, run.repo, run.status].filter(Boolean).join(" · ");
  const view = { id: run.id, title: `${run.skillId ?? "run"} · ${run.title ?? ""}`, sub, stages, waits };
  return { ...view, key: JSON.stringify(view) };
}

// The plan tag a plan session runs, with its `+`: execute-plan titles its tab `<tag>:execute-plan`;
// a session the orchestrator or the app started carries `execute-plan +<tag>` in its launch argv.
// A copy of backlog-projects/projects.js planTagOf: a mod imports only its own folder.
export function planTagOf(terminal, title = null) {
  const named = /^\+?([A-Za-z0-9][\w.-]*):execute-plan(?![\w-])/.exec(String(title ?? terminal?.name ?? "").trim());
  if (named) return `+${named[1]}`;
  const argv = Array.isArray(terminal?.argv) ? terminal.argv.join(" ") : "";
  const m = /execute-plan\s+(\+[A-Za-z0-9][\w.-]*)/.exec(argv);
  return m ? m[1] : null;
}

const labelsOf = (t) => (t && typeof t.labels === "object" && t.labels) || {};

// Whether a terminal is a repository's project manager. A copy of backlog-projects/projects.js
// isManager.
export const isManager = (t) => labelsOf(t)["backlog.agent"] === "project-manager";

// What the followed session is: { kind: "manager" }, { kind: "plan", tag } — its title or argv
// names a plan, or herdr entry sessions hang under it — or { kind: "task" }.
export function sessionKind(terminal, title, entryCount) {
  if (isManager(terminal)) return { kind: "manager" };
  const tag = terminal ? planTagOf(terminal, title) : null;
  if (tag || entryCount > 0) return { kind: "plan", tag };
  return { kind: "task" };
}

// The folder a session works in: its pane's, else its terminal's while no pane shows it.
export function sessionCwd(paneCwd, terminal) {
  return paneCwd || terminal?.cwd || null;
}

// The folder name Claude files a working folder's transcripts under in ~/.claude/projects.
export function claudeProjectFolder(cwd) {
  const p = String(cwd ?? "").trim().replace(/[\\/]+$/, "");
  return p ? p.replace(/[^A-Za-z0-9]/g, "-") : null;
}

// The sub-agent ids a transcript's subagents folder holds a meta file for.
export function agentIdsOf(fileNames) {
  return (Array.isArray(fileNames) ? fileNames : [])
    .map((n) => /^agent-([\w-]+)\.meta\.json$/.exec(String(n)))
    .filter(Boolean)
    .map((m) => m[1]);
}

// A plan's entries run as sub-agents (backlog-desktop execute-plan): one per top-level sub-agent
// that got a worktree of its own. A sub-agent an entry starts — a reviewer — inherits the worktree
// and is no entry. metas: [{ id, meta }].
export function entryAgents(metas) {
  return (Array.isArray(metas) ? metas : [])
    .filter(({ meta }) => typeof meta?.worktreePath === "string" && meta.worktreePath && !meta.parentAgentId && (meta.spawnDepth ?? 1) <= 1)
    .map(({ id, meta }) => ({
      key: `agent-${id}`, description: String(meta.description ?? id), worktree: worktreeKey(meta.worktreePath),
      finished: meta.finished === true, sessionId: null, address: null, entryId: null,
    }));
}

// A plan's entries run as herdr children (backlog-herdr execute-plan): the terminals under the
// plan's labelled backlog.entry, each in its entry worktree. tabNames: address -> the tab name the
// plan gave it, the entry's title.
export function entryChildren(all, address, tabNames) {
  if (!address) return [];
  return (Array.isArray(all) ? all : [])
    .filter((t) => t?.parent === address && labelsOf(t)["backlog.entry"] && t.cwd)
    .map((t) => ({
      key: t.address,
      description: String(tabNames?.get(t.address) || t.name || t.title || `Entry ${labelsOf(t)["backlog.entry"]}`),
      worktree: worktreeKey(t.cwd), finished: t.state !== "live", sessionId: labelledSession(t), address: t.address,
      entryId: String(labelsOf(t)["backlog.entry"]),
    }));
}

const entryNumber = (e) => {
  const m = /^\s*(\d+)\b/.exec(e.description);
  return m ? Number(m[1]) : Number.POSITIVE_INFINITY;
};

// Both sources as one list, one entry per worktree — a herdr child wins, it knows its session —
// in entry order: the number either source's description starts with, else as found.
export function planEntries(agentEntries, childEntries) {
  const byWorktree = new Map();
  for (const e of [...(childEntries ?? []), ...(agentEntries ?? [])]) {
    const k = e.worktree.toLowerCase();
    const had = byWorktree.get(k);
    if (had) had.n = Math.min(had.n, entryNumber(e));
    else byWorktree.set(k, { e, n: entryNumber(e), i: byWorktree.size });
  }
  return [...byWorktree.values()].sort((a, b) => a.n - b.n || a.i - b.i).map(({ e }) => e);
}

// The stage a run stands at: Personal Validation while it waits on the person, else the one under
// way or blocked, else the next to do; null once every stage is done.
export function currentStage(run) {
  if (!run) return null;
  const list = run.stages ?? [];
  if (awaitsValidation(run)) return String(list.find(isValidation)?.name ?? "Personal Validation");
  const at = list.find((s) => s.status === "in_progress" || s.status === "blocked")
    ?? (ended(run) ? null : list.find((s) => stageMark(s.status) === "todo"));
  return at ? String(at.name ?? "") : null;
}

// One entry's row in a plan's list, and a key that changes whenever anything drawn changes.
export function entryRow(entry, run) {
  const status = run ? String(run.status ?? "") : entry.finished ? "finished, no run" : "no run yet";
  const row = { entry: entry.key, description: entry.description, status, stage: currentStage(run), waits: awaitsValidation(run) };
  return { ...row, key: JSON.stringify(row) };
}

// Whether an entry's run is settled, so its worktree is not listed again: the run ended, or the
// entry finished and its run was found or its worktree listed once — it starts no run later.
const settled = (entry, held) => (Boolean(held?.run) && ended(held.run)) || (entry.finished === true && (Boolean(held?.run) || (held?.listedAt ?? 0) > 0));

// The entries whose runs to list this tick: those not settled and not listed within `listMs`, the
// longest unlisted first, at most `max` — so a plan's first look catches up over a few ticks.
// runs: key -> { listedAt, run }.
export function dueEntries(entries, runs, now, listMs, max) {
  return (Array.isArray(entries) ? entries : [])
    .map((e) => ({ e, held: runs?.get(e.key) }))
    .filter(({ e, held }) => !settled(e, held) && now - (held?.listedAt ?? 0) > listMs)
    .sort((a, b) => (a.held?.listedAt ?? 0) - (b.held?.listedAt ?? 0))
    .slice(0, max)
    .map(({ e }) => e.key);
}

// Whether the opened entry's run is re-read: it was found and is not settled.
export const rereads = (entry, held) => Boolean(held?.run?.id) && !settled(entry, held);

const slashedFolder = (folder) => String(folder ?? "").replace(/\\/g, "/").replace(/\/+$/, "");

// The Claude folders transcripts live in: ~/.claude and every account's config folder under home,
// from the text of herdr's backlog/agent-settings.json. A reduced copy of backlog-artifacts'
// agent-settings.js claudeFolders, which this mod cannot import and does not ship.
export function claudeFoldersFrom(settingsText, home) {
  const base = slashedFolder(home);
  let accounts = [];
  try {
    const parsed = JSON.parse(settingsText ?? "null");
    accounts = Array.isArray(parsed?.accounts) ? parsed.accounts : [];
  } catch {
    accounts = [];
  }
  const under = (f) => base !== "" && f.toLowerCase().startsWith(`${base.toLowerCase()}/`);
  const all = [`${base}/.claude`, ...accounts.map((a) => (typeof a?.configDir === "string" ? slashedFolder(a.configDir) : "")).filter(under)];
  return all.filter((f, i) => all.findIndex((g) => g.toLowerCase() === f.toLowerCase()) === i);
}

// The run the Delivery tab shows: the newest open one that names the session, else the newest that
// does. Null when none does, as another session's run in the same checkout is not this one's.
export function ownRun(runs, sessionId) {
  const id = sessionId ? String(sessionId).toLowerCase() : null;
  return pickRun(id ? (runs ?? []).filter((r) => names(r, id)) : [], id);
}

// Whether the Delivery tab has content for the followed session: a run of its worktree that names
// the session — not merely the newest run there — or the run a question names. Null before the
// worktree's runs are first listed.
export function hasContent(runs, sessionId, runId = null) {
  if (!Array.isArray(runs)) return null;
  const id = sessionId ? String(sessionId).toLowerCase() : null;
  return runs.some((r) => (id && names(r, id)) || (runId != null && r?.id === runId));
}

// --- The Delivery tab's single run (design artboard Delivery): its header, the phase stepper and
// the detail of the stage it stands at. Only what the run itself records is drawn; a fact no
// source answers (tokens, a pull request's checks) is left out rather than guessed.

const isImplement = (stage) => /^implement$/i.test(String(stage?.name ?? "").trim());
const isReview = (stage) => /^review$/i.test(String(stage?.name ?? "").trim());
const execOf = (stage) => (stage?.execution && typeof stage.execution === "object" ? stage.execution : null);
const roundOf = (stage) => {
  const r = Number(execOf(stage)?.round);
  return Number.isFinite(r) && r > 0 ? r : null;
};
const sliceOf = (stage) => {
  const s = execOf(stage)?.slice;
  return s == null || s === "" ? null : String(s);
};
const DONE = new Set(["done", "skipped"]);
const ACTIVE = new Set(["in_progress", "blocked"]);

// A step's mark: done, active (under way or blocked), needs (Personal Validation waiting on the
// person), skipped, or todo.
function stepMark(statuses, { waits = false, gate = false, over = false } = {}) {
  if (gate && waits) return "needs";
  if (statuses.every((s) => s === "skipped")) return "skipped";
  if (statuses.every((s) => DONE.has(s))) return "done";
  if (statuses.some((s) => ACTIVE.has(s))) return "active";
  // Half a loop done is under way while the run is; once it has ended, the rest never comes.
  if (statuses.some((s) => DONE.has(s))) return over ? "todo" : "active";
  return "todo";
}

// The run's stages as the stepper draws them, in the run's own order (the engine order its flow
// declared): Implement and Review folded into one "Implement ⇄ Review" step, Personal Validation a
// gate. Each step: { name, mark, gate, meta, stages: [the run's stages it stands for] }. `meta` is
// the right-hand note: the time a finished step took, the slice and round of the loop under way,
// "skipped", or "gate" for Personal Validation still to come. A gate parked on a draft the run lands
// itself (`pr`, run-state.js landsItself) is under way, not waiting on the person.
export function stepsOf(run, pr = null) {
  const list = Array.isArray(run?.stages) ? run.stages : [];
  const waits = awaitsValidation(run) && !landsItself(run, pr);
  const folds = list.some(isImplement) && list.some(isReview);
  const steps = [];
  for (const stage of list) {
    if (folds && isReview(stage)) continue;
    const members = folds && isImplement(stage) ? [stage, list.find(isReview)] : [stage];
    const gate = isValidation(stage);
    const mark = stepMark(members.map((m) => String(m.status ?? "pending")), { waits, gate, over: ended(run) });
    const name = members.length > 1 ? "Implement ⇄ Review" : String(stage.name ?? "");
    let meta = "";
    if (mark === "skipped") meta = "skipped";
    else if (mark === "done") meta = duration(members.reduce((n, m) => n + (Number(m.durationMs) || 0), 0));
    else if (mark === "active") {
      const live = members.find((m) => ACTIVE.has(m.status)) ?? members.find((m) => m.status === "pending") ?? members[0];
      const slice = sliceOf(live) ?? sliceOf(members[0]);
      const round = Math.max(0, ...members.map((m) => roundOf(m) ?? 0)) || null;
      meta = [slice ? `slice ${slice}` : null, round ? `round ${round}` : null].filter(Boolean).join(" · ")
        || (live.status === "blocked" ? "blocked" : "");
    } else if (gate) meta = "gate";
    steps.push({ name, mark, gate, meta, stages: members });
  }
  return steps;
}

// The step the run stands at: the one waiting on the person, else the one under way, else the
// first to do; the last when every step is done. -1 for no steps.
export function currentStepIndex(steps) {
  if (!steps.length) return -1;
  const needs = steps.findIndex((s) => s.mark === "needs");
  if (needs >= 0) return needs;
  const active = steps.findIndex((s) => s.mark === "active");
  if (active >= 0) return active;
  const todo = steps.findIndex((s) => s.mark === "todo");
  return todo >= 0 ? todo : steps.length - 1;
}

// What a stage's execution names, as chips: who ran it (agent, else skill), its model, its effort,
// its round, and how it ran (inline, fork, delegated). Only fields the run recorded.
export function executionChips(stage) {
  const e = execOf(stage);
  if (!e) return [];
  const chips = [];
  const who = e.agent || e.skill || e.runner;
  if (who) chips.push(String(who));
  if (e.model) chips.push(String(e.model));
  if (e.effort) chips.push(`effort ${e.effort}`);
  if (roundOf(stage)) chips.push(`round ${roundOf(stage)}`);
  if (e.mode) chips.push(String(e.mode));
  return chips;
}

// The slices a loop's executions name (execution.runs [{ slice, round }], else the live stage's own
// slice), each with the highest round it reached: [{ slice, round }], in first-seen order.
export function slicesOf(stages) {
  const seen = new Map();
  for (const stage of Array.isArray(stages) ? stages : []) {
    const e = execOf(stage);
    const runs = Array.isArray(e?.runs) ? e.runs : [];
    for (const r of [...runs, ...(e?.slice != null ? [{ slice: e.slice, round: e.round }] : [])]) {
      if (r?.slice == null || r.slice === "") continue;
      const key = String(r.slice);
      const round = Number(r.round) > 0 ? Number(r.round) : null;
      const had = seen.get(key);
      if (!had) seen.set(key, { slice: key, round });
      else if (round && (!had.round || round > had.round)) had.round = round;
    }
  }
  return [...seen.values()];
}

// The run's latest moves, newest first: the stage under way, then the stages done, from the last
// back — what the surface recorded, as "<stage> · <state>". At most `max`.
export function recentMoves(run, max = 3) {
  const list = Array.isArray(run?.stages) ? run.stages : [];
  const moves = [];
  for (let i = list.length - 1; i >= 0; i--) {
    const s = list[i];
    if (ACTIVE.has(s.status)) moves.push({ name: String(s.name ?? ""), what: s.status === "blocked" ? "blocked" : "under way" });
    else if (s.status === "done") {
      const parts = [s.doneCount > 1 ? `done, pass ${s.doneCount}` : "done", duration(s.durationMs)].filter(Boolean);
      moves.push({ name: String(s.name ?? ""), what: parts.join(" · ") });
    }
  }
  const under = moves.filter((m) => m.what === "under way" || m.what === "blocked");
  return [...under, ...moves.filter((m) => !under.includes(m))].slice(0, max);
}

// How long the run has taken: from its start to now while it is open, else to its last update.
export function elapsedOf(run, now = Date.now()) {
  const start = Date.parse(run?.startedAt ?? "");
  if (!Number.isFinite(start)) return "";
  const end = run?.inProgress === true ? now : Date.parse(run?.updatedAt ?? "");
  return duration((Number.isFinite(end) ? end : now) - start);
}

// The run's status chip: { label, tone } — tone a state colour name (working, needsYou, done, idle).
// Personal Validation parked on a draft the run lands itself (`pr`) reads Landing, not Needs you; one
// Backlog holds for the project manager first reads so.
export function statusChip(run, pr = null) {
  if (!run) return null;
  if (awaitsValidation(run)) {
    if (!landsItself(run, pr)) return { label: "Needs you", tone: "needsYou" };
    return { label: gateHeldUntil(run) ? "With project manager" : "Landing", tone: "working" };
  }
  const status = String(run.status ?? "").toLowerCase();
  if (status === "blocked") return { label: "Blocked", tone: "needsYou" };
  if (status === "done") return { label: "Done", tone: "done" };
  if (status === "cancelled") return { label: "Cancelled", tone: "idle" };
  if (status === "parked") return { label: "Parked", tone: "idle" };
  if (run.inProgress === true || status === "in_progress") return { label: "Running", tone: "working" };
  return { label: status ? status[0].toUpperCase() + status.slice(1) : "Unknown", tone: "idle" };
}

// The kind a run records: the flow's own kind (feature, defect, a devbook folder) when its context
// carries one, else the surface's change kind.
export const kindOf = (run) => String(run?.runContext?.kind ?? run?.changeKind ?? "") || null;

// The header's second line: flow · kind · branch → base, each part only when known.
export function runLine(run, branch = null, base = null) {
  const where = branch ? (base ? `${branch} → ${base}` : branch) : null;
  return [run?.skillId, kindOf(run), where].filter(Boolean).join(" · ");
}

// The pull request a `gh pr list --head <branch> --state all --json number,state,isDraft,baseRefName`
// answer names: the open one first, else the newest. Null for none or an unreadable answer.
export function pullRequestOf(stdout) {
  let list;
  try { list = JSON.parse(String(stdout ?? "").trim() || "[]"); } catch { return null; }
  if (!Array.isArray(list) || list.length === 0) return null;
  const pick = list.find((p) => String(p?.state).toUpperCase() === "OPEN") ?? list[0];
  if (!Number.isFinite(Number(pick?.number))) return null;
  return { number: Number(pick.number), state: String(pick.state ?? "").toUpperCase(), draft: pick.isDraft === true, base: pick.baseRefName ? String(pick.baseRefName) : null };
}

// A pull request as a row names it: "#12 merged", "draft #12", "#12 open", "#12 closed"; its tone.
export function pullRequestRef(pr) {
  if (!pr) return null;
  if (pr.state === "MERGED") return { text: `#${pr.number} merged`, tone: "done" };
  if (pr.state === "CLOSED") return { text: `#${pr.number} closed`, tone: "idle" };
  if (pr.draft) return { text: `draft #${pr.number}`, tone: "working" };
  return { text: `#${pr.number} open`, tone: "working" };
}

// The Delivery tab's title mark: a live dot while the run is under way.
export const runMark = (run) => (run && run.inProgress === true && !ended(run) ? { live: true } : null);

// The callout under a gate the person may approve, or null when there is nothing to approve: it waits
// on them, or Backlog holds it for the project manager and they may go first.
export function gateCallout(run, pr = null, now = Date.now(), clock = (iso) => new Date(iso).toTimeString().slice(0, 5)) {
  if (!awaitsValidation(run)) return null;
  if (!landsItself(run, pr)) return "Personal Validation waits on you: the draft pull request is ready to check.";
  const until = gateHeldUntil(run);
  if (until && Date.parse(until) <= now) return "The project manager did not decide Personal Validation in time. You can approve it now.";
  return until ? `Backlog holds Personal Validation for the project manager until ${clock(until)}, then asks you. You can approve it now.` : null;
}

// Approve on a Personal Validation callout: the gate is inline, decided in the session's own chat,
// so the button types this reply there (`hc send`), as the person would.
export const APPROVAL = "Approved: open the pull request.";

// The reply typed into a session that waits on Backlog for its gate: that session records it there.
// It names the run, so that it is read as no other gate's.
export const heldApproval = (run) => `I approve Personal Validation of delivery run ${(run.runIds ?? [run.id]).join(" / ")}. Record my approval on its gate and carry on.`;

// How Approve reaches a run's gate. A session at work waits in Backlog's wait_gate: with a question
// open its answer goes to Backlog, { via: "backlog", args } for answer_question; while the gate is
// held for the project manager, or the person dismissed the question, none is open, so the reply is typed mid-turn, which Claude
// reads between two waits. Any other session is typed the reply at its prompt, as an answer in
// Backlog would not start an idle session's next turn.
export function approvalRoute(status, run) {
  if (status === "working") {
    const question = gateQuestion(run);
    if (question) return { via: "backlog", args: { notificationId: question, choiceIds: ["approve"] } };
    if (gateHeldUntil(run) || gateDismissed(run)) return { via: "chat", text: heldApproval(run), midTurn: true };
  }
  return { via: "chat", text: APPROVAL, midTurn: false };
}

// Claude's own boxes (a question, a menu) end on one of these footers; typed text would land in the
// box, not the prompt. A copy of backlog-chat's boxUp (main.js): change both together.
const BOX_FOOTER = /\b(Esc to (cancel|exit|close|go back)|Enter to (continue|confirm|select|submit))\b/i;

// Whether Approve may type into the session now: null when it may, else { why, box } — box when
// Claude asks in one of its boxes (the gate asked with a question box), which the person answers in
// the session. status: the herdr agent's status; screen: `hc read` of its terminal, null unread;
// midTurn: whether the session may be typed into while it works (approvalRoute).
export function approveBlocker(status, screen, midTurn = false) {
  if (status === undefined || status === null) return { why: "the session is not running in herdr", box: false };
  // Blocked is mid-turn too (a permission prompt), as every other mod reads it.
  if ((status === "working" && !midTurn) || status === "blocked") return { why: "the session is still working", box: false };
  if (screen === null || screen === undefined) return { why: "the session's terminal could not be read", box: false };
  const tail = String(screen).replace(/\r/g, "").trim().split("\n").slice(-4).join("\n");
  if (BOX_FOOTER.test(tail)) return { why: "the session asks in a question box: answer it there", box: true };
  return null;
}

// How long a callout reads "Approval sent" before Approve can be pressed again.
export const APPROVAL_SHOWN_MS = 30_000;
