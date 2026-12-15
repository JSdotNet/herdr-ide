// What backlog-changes adds to Power Tools Git Diff, without herdr: which session the pane follows,
// which repository it is, what a click on a line can note, the notes a session has, and the words
// Send to session types into it. main.js draws it; changes.test.mjs holds it.

// The menu's selected session (plugins/backlog-herdr/README.md, "The menu column"):
// { terminal, tab, from }, written by Shaping, Agents and Projects.
export const SELECTED = "backlog.selectedSession";
// The notes this window saved to Backlog, kept so the pane can list them and send each one:
// [{ id, terminal, repository, path, line, side, body, at, sent }].
export const NOTES = "backlog-changes.notes";
// The most notes kept in that list; the oldest go first. Backlog keeps every one regardless.
export const KEEP = 200;

const labelsOf = (t) => (t && typeof t.labels === "object" && t.labels) || {};

// The session the selection names: its terminal, its folder (the live cwd of the pane that shows
// it, else what herdr's terminal row says), and the Claude transcript and Backlog entry its labels
// carry. Null when nothing is selected or the terminal is gone.
export function sessionOf(selected, panes, terminals) {
  const address = selected?.terminal;
  if (!address) return null;
  const terminal = (terminals ?? []).find((t) => t?.address === address) ?? null;
  const pane = (panes ?? []).find((p) => p?.terminal === address && p.cwd) ?? null;
  const cwd = pane?.cwd ?? terminal?.cwd ?? null;
  if (!terminal && !pane) return null;
  const labels = labelsOf(terminal);
  return {
    terminal: address,
    tab: selected.tab ?? pane?.tab ?? null,
    cwd,
    claudeSession: labels["claude.session"] ?? null,
    entry: labels["backlog.entry"] ?? null,
  };
}

// `owner/name` from a git remote's URL — https, ssh or scp-like, with or without `.git` — or null.
export function repositoryOf(remote) {
  const text = String(remote ?? "").trim();
  const m = /^(?:[a-z+]+:\/\/)?(?:[^@/]+@)?[^/:]+[:/]((?:[^/]+\/)*?)([^/]+)\/([^/]+?)(?:\.git)?\/?$/i.exec(text);
  return m ? `${m[2]}/${m[3]}` : null;
}

// The lines a click on a row of the diff can note: a removed line on its old side, an added or
// unchanged line on its new side; in a split row, each side that has one. Each is
// { side, line, text }.
export function choicesOf(row, split) {
  const out = [];
  if (!row) return out;
  if (split) {
    if (row.left?.kind === "-") out.push({ side: "old", line: row.left.n, text: row.left.text ?? "" });
    if (row.right && (row.right.kind === "+" || row.right.kind === " ")) out.push({ side: "new", line: row.right.n, text: row.right.text ?? "" });
  } else if (row.kind === "-") out.push({ side: "old", line: row.old, text: row.text ?? "" });
  else if (row.kind === "+" || row.kind === " ") out.push({ side: "new", line: row.next, text: row.text ?? "" });
  return out.filter((c) => Number.isInteger(c.line) && c.line > 0);
}

// The /change-notes body for one note.
export function requestOf(session, repository, path, choice, body) {
  return {
    repository,
    path,
    line: choice.line,
    side: choice.side,
    excerpt: choice.text,
    body,
    session: session?.claudeSession ?? null,
    entry: session?.entry ?? null,
  };
}

// The list entry for a note Backlog saved (the route's answer).
export function noteOf(saved, session, at) {
  return {
    id: saved.note.id,
    terminal: session.terminal,
    repository: saved.repository,
    path: saved.chapterPath,
    line: saved.line,
    side: saved.side,
    body: saved.note.body,
    at,
    sent: false,
  };
}

// The list with `note` added, newest last, at most KEEP long.
export function added(notes, note) {
  const list = [...(Array.isArray(notes) ? notes : []), note];
  return list.slice(Math.max(0, list.length - KEEP));
}

// The list with the note `id` marked sent.
export function markedSent(notes, id) {
  return (Array.isArray(notes) ? notes : []).map((n) => (n.id === id ? { ...n, sent: true } : n));
}

// The notes left on one session, oldest first.
export function notesFor(notes, terminal) {
  return (Array.isArray(notes) ? notes : []).filter((n) => n.terminal === terminal);
}

// What Send to session types into the session: where the note is, never the note itself, so the
// session reads it from Backlog with list_annotations and resolves it there.
export function deliveryText(note) {
  const where = `${note.path} line ${note.line}${note.side === "old" ? " (a removed line)" : ""}`;
  return `A review note on ${where} waits in Backlog. Read it with list_annotations, repository "${note.repository}" `
    + `and chapterPath "${note.path}" (note ${note.id}); act on it, then mark it handled with resolve_annotation.`;
}

// The footer's count.
export function countText(n) {
  return n === 1 ? "1 note · picked up through Backlog annotations" : `${n} notes · picked up through Backlog annotations`;
}

// Which terminal the pane follows: the menu's pick while it names a live terminal, else the
// focused tab's agent. A copy of backlog-session's (session.js), since a mod imports only its own
// folder.
export function followedAddress(selected, focusedAgent, liveAddresses) {
  // A question picked in Notifications with no live terminal (backlog-notify's review.js
  // selection()): nothing to follow, never the focused agent.
  if (selected?.from === "notifications" && !selected.terminal) return null;
  const picked = selected?.terminal ?? null;
  if (picked && liveAddresses.has(picked)) return picked;
  return focusedAgent ?? null;
}

// The session the pane follows (followedAddress), as sessionOf reads it; the pick's tab only when
// the pick is what is followed.
export function followedSession(selected, focusedAgent, panes, terminals) {
  const live = new Set((terminals ?? []).filter((t) => t?.state !== "dead" && t?.state !== "exited").map((t) => t?.address));
  const address = followedAddress(selected, focusedAgent, live);
  if (!address) return null;
  return sessionOf({ terminal: address, tab: selected?.terminal === address ? selected.tab ?? null : null }, panes, terminals);
}

// A folder as Windows writes it: Git Bash's `/d/x` is `D:/x`, backslashes are forward slashes,
// and a trailing slash goes (a drive root keeps its own). Null for nothing.
export function normalisePath(cwd) {
  let text = String(cwd ?? "").trim().replace(/\\/g, "/");
  if (!text) return null;
  const drive = /^\/([a-z])(?=\/|$)/i.exec(text);
  if (drive) text = `${drive[1].toUpperCase()}:${text.slice(2) || "/"}`;
  if (text.length > 1 && !/^[A-Z]:\/$/i.test(text)) text = text.replace(/\/+$/, "");
  return text;
}

// The session's current folder, before git names its top level: the latest main-thread cwd of its
// transcript (the session moves into a flow's worktree), else the cwd its ~/.claude/sessions file
// records, else the folder herdr reports for its pane.
export function worktreeOf({ transcriptCwd, sessionCwd, paneCwd } = {}) {
  return normalisePath(transcriptCwd) ?? normalisePath(sessionCwd) ?? normalisePath(paneCwd);
}

// The cwd of the last main-thread line in a transcript's tail: a sub-agent's line, a line cut off
// at the start of the tail, and a line with no cwd say nothing.
export function latestCwd(text) {
  const lines = String(text ?? "").split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const raw = lines[i].trim();
    if (!raw) continue;
    let line;
    try { line = JSON.parse(raw); } catch { continue; }
    if (line && typeof line === "object" && !line.isSidechain && typeof line.cwd === "string" && line.cwd) return line.cwd;
  }
  return null;
}

// The cwd ~/.claude/sessions/<pid>.json records for the transcript, from those files parsed.
export function sessionCwd(files, sessionId) {
  if (!sessionId) return null;
  const file = (files ?? []).find((f) => f?.sessionId === sessionId && typeof f.cwd === "string");
  return file?.cwd ?? null;
}

// The ref the branch is compared with: the pull request's base on origin, else origin's HEAD,
// else origin/main — the first that `exists` (it resolves to a commit). Null when none does.
export function baseRefOf({ prBase = null, originHead = null, fallback = "refs/remotes/origin/main", exists = () => true } = {}) {
  const candidates = [prBase ? `refs/remotes/origin/${prBase}` : null, originHead, fallback].filter(Boolean);
  return candidates.find((ref) => exists(ref)) ?? null;
}

// The committed part's source for upstream's branch review: the checked-out branch against its
// base, from their merge base. None on a detached HEAD, on the base branch itself, or with no base.
export function branchSource({ head, base }) {
  if (!head || !base) return null;
  if (base.replace(/^refs\/remotes\/[^/]+\//, "") === head) return null;
  return { kind: "branch", branch: `refs/heads/${head}`, base };
}

// The files `git status --porcelain=v1 -z --no-renames` lists: one entry each; a rename or copy
// (should one still be listed) carries its old name as an extra field, not counted.
export function countStatus(stdout) {
  const fields = String(stdout ?? "").split("\0");
  let n = 0;
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i];
    if (f.length < 4) continue;
    n++;
    if (f[0] === "R" || f[0] === "C") i++;
  }
  return n;
}

// The parts the pane switches between, each with its file count: what is not committed, and the
// branch against its base when it has one (`branch` null: on the base or detached). The
// uncommitted part shows first unless it is empty and there is a branch part.
export function partsOf({ work, branch, base }) {
  const parts = [{ kind: "work", count: work, label: `Uncommitted · ${work}` }];
  if (branch !== null && branch !== undefined && base) {
    parts.push({ kind: "branch", count: branch, label: `Branch vs ${base.replace(/^refs\/remotes\//, "")} · ${branch}` });
  }
  return { parts, preferred: work === 0 && parts.length > 1 ? "branch" : "work" };
}

// Whether the Changes tab has content for the followed checkout (partsOf's answer): uncommitted
// files, or files on the branch against its base. Null before the checkout is read.
export function hasContent(parts) {
  if (!parts) return null;
  return (parts.parts ?? []).some((p) => p.count > 0);
}
