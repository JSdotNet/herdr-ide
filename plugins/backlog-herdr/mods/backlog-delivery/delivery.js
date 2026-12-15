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
      finished: meta.finished === true, sessionId: null, address: null,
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

// Whether the Delivery tab has content for the followed session: a run of its worktree (list_runs'
// runs) that names the session — not merely the newest run there — or the run a question names.
// Null before list_runs answers.
export function hasContent(runs, sessionId, runId = null) {
  if (!Array.isArray(runs)) return null;
  const id = sessionId ? String(sessionId).toLowerCase() : null;
  return runs.some((r) => (id && names(r, id)) || (runId != null && r?.id === runId));
}
