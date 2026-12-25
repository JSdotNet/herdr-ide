// A delivery run as ./runs.js reads it from the run files, read the same way wherever a mod reads one:
// which run belongs to a session, and whether its Personal Validation waits on the person. The
// Delivery tab (./delivery.js), the Projects menu (backlog-projects) and the chat (backlog-chat) each carry this file — a
// mod imports only from its own folder — held equal by tests/shared-copies.test.mjs; edit it here
// and copy it to mods/backlog-projects/run-state.js and mods/backlog-chat/run-state.js.

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The Claude session a terminal runs, from the label backlog-agents puts on the terminals it starts.
export function labelledSession(terminal) {
  const id = terminal?.labels?.["claude.session"];
  return typeof id === "string" && GUID.test(id) ? id.toLowerCase() : null;
}

// A worktree path as the delivery surface files runs under it: a Windows drive path with
// backslashes (git spells D:\a\b as D:/a/b; the folder key is taken from the backslashed path).
export function worktreeKey(path) {
  const p = String(path ?? "").trim().replace(/[\\/]+$/, "");
  return /^[A-Za-z]:[\\/]/.test(p) ? p.replace(/\//g, "\\") : p;
}

// Whether a run is still under way.
export const isOpen = (run) => run?.inProgress === true;

// Whether a run names the session (a lower-cased transcript id) among its sessionIds.
export const namesSession = (run, sessionId) => (run?.sessionIds ?? []).some((id) => String(id).toLowerCase() === sessionId);

// The run to show of a worktree's runs (newest first, as ./runs.js lists them): the newest one that
// names the session, else the newest still open, else the newest.
export function pickRun(runs, sessionId) {
  const list = Array.isArray(runs) ? runs : [];
  if (sessionId) {
    const own = list.filter((r) => namesSession(r, sessionId));
    if (own.length) return own.find(isOpen) ?? own[0];
  }
  return list.find(isOpen) ?? list[0] ?? null;
}

// Whether a stage is Personal Validation, the flow's human gate.
export const isValidation = (stage) => /personal\s*validation/i.test(String(stage?.name ?? ""));

// Whether a run has ended: done or cancelled.
export const hasEnded = (run) => ["done", "cancelled"].includes(String(run?.status ?? "").toLowerCase());

const decided = (run) => ["approved", "rejected"].includes(String(run?.approval?.decision ?? "").toLowerCase());
const approved = (run) => String(run?.approval?.decision ?? "").toLowerCase() === "approved";

// Whether a pull request is an open draft into a plan's integration branch (`plan/…`). In branch
// landing, execute-plan marks it ready and merges it itself once its checks pass, so a Personal
// Validation parked on it waits on the run; the closing pull request is the person's gate.
// Reads `gh`'s draft as `draft` or `isDraft`, its base as `base`.
export function landsOnPlanBranch(pr) {
  const open = String(pr?.state ?? "").toUpperCase() === "OPEN";
  const draft = pr?.draft === true || pr?.isDraft === true;
  return open && draft && String(pr?.base ?? "").startsWith("plan/");
}

// The open question Backlog asks the person at a run's Personal Validation (a notification id), or
// null: none is open, or the run no longer waits on it.
export const gateQuestion = (run) => (isOpen(run) && awaitsValidation(run) ? run.validation?.question ?? null : null);

// Whether the person dismissed that question: nothing was decided, so the run still waits on them.
export const gateDismissed = (run) => isOpen(run) && awaitsValidation(run) && run.validation?.dismissed === true;

// Until when Backlog holds a run's Personal Validation for the repository's project manager before
// it asks the person (local ADR 0094 §17), as an ISO time; null when it holds nothing. A time gone by
// means the question is still to be asked.
export const gateHeldUntil = (run) => (isOpen(run) && awaitsValidation(run) ? run.validation?.heldUntil ?? null : null);

// Whether a run's draft lands without the person: into a plan's integration branch, and Backlog has
// not asked the person at its gate. A run under way whose question is open or dismissed waits for them.
export const landsItself = (run, pr) => landsOnPlanBranch(pr) && !gateQuestion(run) && !gateDismissed(run);

// Whether Personal Validation waits on the person: its stage is under way or parked, or the run
// recorded a pending decision and every stage before it is done or skipped — and nobody has
// decided, and the run has not ended. A pending decision alone is not enough: a run can record one
// long before it reaches the gate. A Revise is recorded as rejected, so a stage under way again
// after one still waits.
export function awaitsValidation(run) {
  if (!run || hasEnded(run)) return false;
  const list = run.stages ?? [];
  const at = list.findIndex(isValidation);
  if (at < 0) return false;
  const stage = list[at];
  if (stage.status === "in_progress" && !approved(run)) return true;
  if (decided(run)) return false;
  if (stage.status === "blocked") return true;
  if (stage.status === "skipped" || String(run.approval?.decision ?? "").toLowerCase() !== "pending") return false;
  return list.slice(0, at).every((s) => s.status === "done" || s.status === "skipped");
}
