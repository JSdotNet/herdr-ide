// A note for a session, without herdr and without node: what a note may hold, the changes the stored
// list takes, which notes a session has, and the line Send to session types. Two kinds share the
// list: a note on a line of the session's uncommitted diff, left in the Changes tab, and a note on a
// devbook chapter or one of its sections, left in the Devbook tab. The panes and the editors import
// it, and so does change-notes.mjs, the script that writes the list; change-notes.test.mjs holds it.
// backlog-devbook carries a copy, byte for byte (tests/shared-copies.test.mjs).
//
//   change-notes.json  [{ id, kind?, repository, worktree, branch, head, path, side, line, section?,
//                         heading?, quote, body, terminal, session, entry, createdAt, sentAt,
//                         state: "open" | "resolved", resolvedAt }]
//
// A line note has no `kind`, as every note kept before chapter notes, `side` "old" | "new" and a
// `line`; `quote` is the line's text. A chapter note has `kind: "chapter"`, `side` and `line` null,
// `section` the heading's slug and `heading` its text, both null for the chapter as a whole, and
// `quote` the words it was left on. `head` is the commit the worktree was at, `session` the Claude
// transcript; repository, branch, head, quote, terminal, session, entry, sentAt and resolvedAt may
// be null.

// Published when a note is saved or sent, so the pane reads the file at once: a time.
export const NOTES_CHANGED = "backlog-changes.notesChanged";
// The longest note, in characters: a review remark, not a pasted file.
export const MAX_BODY = 8000;
// The longest quoted line kept; a longer one is cut.
export const MAX_QUOTE = 400;
// The most resolved notes kept. Open ones all stay.
export const KEEP_RESOLVED = 200;

const SCRIPT = "mods/backlog-changes/change-notes.mjs";
const slashed = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
const orNull = (v) => (v === undefined || v === null || v === "" ? null : String(v));
const listOf = (notes) => (Array.isArray(notes) ? notes : []);
// A control character or a line separator would break the one line Send to session types.
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;

// Where the notes are kept: herdr's app home, outside every repository.
export const notesFile = (appHome) => `${slashed(appHome)}/backlog/change-notes.json`;

// Whether `path` names a file inside a repository: forward slashes, no blank, `.` or `..` segment, no
// backslash, drive letter or control character.
export const isInside = (path) => typeof path === "string" && !CONTROL.test(path) && !path.includes("\\") && !/^[a-z]:/i.test(path)
  && path.split("/").every((part) => part.trim() !== "" && part !== "." && part !== "..");

// A note's words as they are kept, or an Error saying what is wrong with them.
export function bodyOf(text) {
  const body = String(text ?? "").replace(/\r\n/g, "\n").trim();
  if (!body) throw new Error("A note has words.");
  if (body.length > MAX_BODY) throw new Error(`A note is at most ${MAX_BODY} characters; this one has ${body.length}.`);
  return body;
}

// A note's kind: "chapter", else "line".
export const kindOf = (note) => (note?.kind === "chapter" ? "chapter" : "line");

const oneLine = (text) => String(text ?? "").replace(/\s+/g, " ").trim();
// A heading's slug, as the Devbook tab makes it: letters, digits, '_' and '-'.
const SLUG = /^[\p{L}\p{N}_-]+$/u;

// Where a note is: a line's { side, line }, or a chapter's { kind, section, heading, side, line }.
function placeOf(given) {
  const kind = given.kind ?? "line";
  if (kind === "line") {
    const { line, side } = given;
    if (!Number.isInteger(line) || line < 1) throw new Error("A line number starts at 1.");
    if (side !== "old" && side !== "new") throw new Error(`A side is new or old, not '${side}'.`);
    return { side, line };
  }
  if (kind !== "chapter") throw new Error(`A note's kind is line or chapter, not '${kind}'.`);
  const section = orNull(given.section);
  if (section !== null && !SLUG.test(section)) throw new Error(`A section is a heading's slug: letters, digits, '_' and '-', not '${section}'.`);
  return { kind, section, heading: section === null ? null : oneLine(given.heading) || null, side: null, line: null };
}

// A new open note from what the editor gave, checked.
export function noteFrom(given, id, at) {
  if (!orNull(given.worktree)) throw new Error("A note names the worktree it is on.");
  if (!isInside(given.path)) throw new Error("A note's file is a path inside the repository, with forward slashes and no '..'.");
  const { kind, ...place } = placeOf(given);
  const quote = kind ? oneLine(given.quote) : String(given.quote ?? "").replace(/[\r\n]+/g, " ").trimEnd();
  return {
    id,
    ...(kind ? { kind } : {}),
    repository: orNull(given.repository),
    worktree: slashed(given.worktree),
    branch: orNull(given.branch),
    head: orNull(given.head),
    path: given.path, ...place,
    quote: quote.length > MAX_QUOTE ? `${quote.slice(0, MAX_QUOTE)}…` : quote || null,
    body: bodyOf(given.body),
    terminal: orNull(given.terminal),
    session: orNull(given.session),
    entry: orNull(given.entry),
    createdAt: at, sentAt: null, state: "open", resolvedAt: null,
  };
}

// The list with `note` added, newest last, keeping the KEEP_RESOLVED resolved notes resolved last.
export function withNote(notes, note) {
  const kept = new Set(notes.filter((n) => n?.state === "resolved").sort((a, b) => b.resolvedAt - a.resolvedAt).slice(0, KEEP_RESOLVED));
  return [...notes.filter((n) => n?.state !== "resolved" || kept.has(n)), note];
}

// The note `id`, or an Error saying it is not kept here.
export function noteOf(notes, id) {
  const note = notes.find((n) => n?.id === id);
  if (!note) throw new Error(`No note ${id} is kept here.`);
  return note;
}

const changed = (notes, id, change) => {
  const note = noteOf(notes, id);
  return notes.map((n) => (n === note ? { ...n, ...change } : n));
};
// The list with the note `id` sent, or resolved; a resolved note keeps the time it was first resolved.
export const withSent = (notes, id, at) => changed(notes, id, { sentAt: at });
export const withResolved = (notes, id, at) => changed(notes, id, { state: "resolved", resolvedAt: noteOf(notes, id).resolvedAt ?? at });

// The notes of `kind` of the session shown: the ones left on its transcript, or on its terminal in
// this worktree (a resumed session gets a new transcript; a terminal's address can be another
// session's after a restart). Open ones first, oldest first; then the resolved, the last resolved
// first.
export function notesFor(notes, session, kind = "line") {
  if (!session?.terminal) return [];
  const mine = listOf(notes).filter((n) => kindOf(n) === kind && ((n?.session && n.session === session.claudeSession)
    || (n?.terminal === session.terminal && n.worktree === slashed(session.root))));
  return [
    ...mine.filter((n) => n.state !== "resolved"),
    ...mine.filter((n) => n.state === "resolved").sort((a, b) => b.resolvedAt - a.resolvedAt),
  ];
}

// The script's arguments that save a note: `choice` is choicesOf's { side, line, text }, `head` the
// pane's { branch, commit } when the diff was read.
export function addArgs({ session, path, choice, body, head }) {
  return argsFrom({ session, head, body, path, line: choice.line, side: choice.side, quote: choice.text });
}

// The script's arguments that save a note on a chapter: on the section whose heading's slug is
// `section` and text `heading`, or on the chapter as a whole when `section` is null; `quote` the
// words selected.
export function chapterArgs({ session, path, section, heading, quote, body, head }) {
  return argsFrom({ session, head, body, kind: "chapter", path, section, heading: section ? heading : null, quote });
}

function argsFrom({ session, head, body, ...place }) {
  const given = {
    repository: session.repository, worktree: session.root, branch: head?.branch, head: head?.commit,
    ...place, body: bodyOf(body),
    terminal: session.terminal, session: session.claudeSession, entry: session.entry,
  };
  return ["add", ...Object.entries(given).flatMap(([name, value]) => (orNull(value) === null ? [] : [`--${name}`, String(value)]))];
}

export const scriptOf = (appHome) => `${slashed(appHome)}/${SCRIPT}`;

// A path quoted so bash, zsh and PowerShell all read it as written: double quotes, or single ones
// around what double quotes would expand. No one quoting holds a path with both in all three.
function quoted(path) {
  if (!/[$`"]/.test(path)) return `"${path}"`;
  if (path.includes("'")) throw new Error(`herdr's app home ${path} cannot be quoted for every shell.`);
  return `'${path}'`;
}
const commandOf = (verb, id, appHome) => `\`node ${quoted(scriptOf(appHome))} ${verb} --id ${id} --app-home ${quoted(slashed(appHome))}\``;

// What Send to session types into the session: where the note is and the commands that read and
// resolve it, never the note's own words.
export function deliveryText(note, appHome) {
  const where = kindOf(note) === "chapter"
    ? `${note.path}${note.section ? `#${note.section}` : ""}`
    : `${note.path} line ${note.line}${note.side === "old" ? " (a removed line)" : ""}`;
  return `A review note waits on ${where}: note ${note.id}. Read it with ${commandOf("read", note.id, appHome)}, `
    + `act on it, then mark it handled with ${commandOf("resolve", note.id, appHome)}.`;
}

// The footer's count.
export function countText(notes) {
  const resolved = notes.filter((n) => n.state === "resolved").length;
  return `${notes.length} ${notes.length === 1 ? "note" : "notes"}${resolved ? `, ${resolved} resolved` : ""} · kept on this computer`;
}
