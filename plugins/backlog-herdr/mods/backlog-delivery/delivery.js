// What the Delivery tab shows, without herdr: which of a worktree's delivery runs belongs to the
// followed session, and how that run's stages read — done, waiting or to do — and whether its
// Personal Validation waits on the person. main.js reads Backlog and draws; delivery.test.mjs holds
// this.

// The session selected in the menu, shared by Shaping, Agents and Projects:
// { terminal, tab, from }.
export const SELECTED = "backlog.selectedSession";

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Which terminal the tab follows: the menu's pick while it names a live terminal, else the
// focused tab's agent.
export function followedAddress(selected, focusedAgent, liveAddresses) {
  // A question picked in Notifications with no live terminal (backlog-notify's review.js
  // selection()): nothing to follow, never the focused agent.
  if (selected?.from === "notifications" && !selected.terminal) return null;
  const picked = selected?.terminal ?? null;
  if (picked && liveAddresses.has(picked)) return picked;
  return focusedAgent ?? null;
}

// The Claude session a terminal runs, from the label backlog-agents puts on the terminals it starts.
export function labelledSession(terminal) {
  const id = terminal?.labels?.["claude.session"];
  return typeof id === "string" && GUID.test(id) ? id.toLowerCase() : null;
}

// A worktree path as the delivery surface files runs under it: a Windows drive path with
// backslashes (list_runs finds nothing for D:/a/b, git's spelling of D:\a\b).
export function worktreeKey(path) {
  const p = String(path ?? "").trim().replace(/[\\/]+$/, "");
  return /^[A-Za-z]:[\\/]/.test(p) ? p.replace(/\//g, "\\") : p;
}

const open = (run) => run?.inProgress === true;
const names = (run, sessionId) => (run?.sessionIds ?? []).some((id) => String(id).toLowerCase() === sessionId);

// The run to show of a worktree's runs (newest first, as list_runs answers): the newest one that
// names the session, else the newest still open, else the newest.
export function pickRun(runs, sessionId) {
  const list = Array.isArray(runs) ? runs : [];
  if (sessionId) {
    const own = list.filter((r) => names(r, sessionId));
    if (own.length) return own.find(open) ?? own[0];
  }
  return list.find(open) ?? list[0] ?? null;
}

const isValidation = (stage) => /personal\s*validation/i.test(String(stage?.name ?? ""));
const decided = (run) => ["approved", "rejected"].includes(String(run?.approval?.decision ?? "").toLowerCase());
const approved = (run) => String(run?.approval?.decision ?? "").toLowerCase() === "approved";
const ended = (run) => ["done", "cancelled"].includes(String(run?.status ?? "").toLowerCase());

// Whether Personal Validation waits on the person: its stage is under way or parked, or the run
// recorded a pending decision before it — and nobody has decided, and the run has not ended. A
// Revise is recorded as rejected, so a stage under way again after one still waits.
export function awaitsValidation(run) {
  if (!run || ended(run)) return false;
  const stage = (run.stages ?? []).find(isValidation);
  if (!stage) return false;
  if (stage.status === "in_progress" && !approved(run)) return true;
  if (decided(run)) return false;
  if (stage.status === "blocked") return true;
  return String(run.approval?.decision ?? "").toLowerCase() === "pending" && stage.status !== "skipped";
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

// Whether the Delivery tab has content for the followed session: a run of its worktree (list_runs'
// runs) that names the session — not merely the newest run there — or the run a question names.
// Null before list_runs answers.
export function hasContent(runs, sessionId, runId = null) {
  if (!Array.isArray(runs)) return null;
  const id = sessionId ? String(sessionId).toLowerCase() : null;
  return runs.some((r) => (id && names(r, id)) || (runId != null && r?.id === runId));
}
