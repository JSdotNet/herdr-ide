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
