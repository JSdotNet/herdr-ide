// The open chapter notes the Devbook tab counts, from the notes kept on this computer
// (./change-notes.js): per chapter for the tree, and per section for the orange count badge the
// reading pane draws on each section heading that has any (design artboard Alignment, row Notes).
// Pure functions, no herdr import, so node --test reads them; main.js reads the notes and draws
// what they answer.

import { kindOf } from "./change-notes.js";
import { canonicalPath } from "./delivery-state.js";
import { sectionHeadings } from "./devbook.js";
import { plainText } from "./requirement-view.js";

// A heading's text size in the reading pane, by its level: the Markdown view's own steps.
export const HEADING_SIZES = Object.freeze({ 1: 22, 2: 18, 3: 15, 4: 14, 5: 13, 6: 13 });

// The open chapter notes on this repository's devbook, left from any of its worktrees: `repository`
// is owner/name, null for a worktree with no GitHub remote, whose own notes are then the ones left
// in `worktree`.
export function openChapterNotes(notes, { repository = null, worktree = null } = {}) {
  const here = String(worktree ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
  return (Array.isArray(notes) ? notes : []).filter((n) => kindOf(n) === "chapter" && n.state !== "resolved"
    && typeof n.path === "string" && (repository ? n.repository === repository : Boolean(here) && n.worktree === here));
}

const key = (path) => canonicalPath(path).toLowerCase();

// The open notes per chapter, a section's and the chapter's own alike: Map path → count, the path in
// its canonical spelling, lower case (chapterNoteCount reads it).
export function chapterNoteCounts(notes) {
  const counts = new Map();
  for (const n of notes ?? []) counts.set(key(n.path), (counts.get(key(n.path)) ?? 0) + 1);
  return counts;
}

// A chapter's open notes from chapterNoteCounts' Map.
export const chapterNoteCount = (counts, path) => counts?.get(key(path)) ?? 0;

// The open notes per section: Map slug → count, from openChapterNotes' list. `paths` are the
// chapter's spellings, so a note left at any of them counts. A note on the chapter as a whole, a
// resolved one, or one on another chapter counts for no section.
export function sectionNoteCounts(notes, paths = []) {
  const own = new Set(paths.filter(Boolean).map(key));
  const counts = new Map();
  for (const n of Array.isArray(notes) ? notes : []) {
    if (kindOf(n) !== "chapter" || n.state === "resolved" || typeof n.path !== "string" || !own.has(key(n.path))) continue;
    const slug = String(n.section ?? "").trim().toLowerCase();
    if (slug) counts.set(slug, (counts.get(slug) ?? 0) + 1);
  }
  return counts;
}

// The body split at each heading that has open notes, so the pane can draw that heading with its
// badge: [{ heading, start, end }], `heading` null for the run above the first such heading, else
// { level, text, slug, notes } (`text` without its inline Markdown); `start` and `end` the offsets
// in the body of the Markdown under it — the heading's own line, or a setext heading's two, left
// out, since the pane draws it. A run with no words and no heading is left out. null when no heading
// in the body has a note, so the body stays one Markdown view.
export function notedRuns(body, counts) {
  const text = String(body ?? "");
  if (!(counts instanceof Map) || counts.size === 0) return null;
  const noted = sectionHeadings(text).filter((h) => (counts.get(h.slug.toLowerCase()) ?? 0) > 0);
  if (noted.length === 0) return null;
  const runs = [];
  let current = { heading: null, start: 0 };
  for (const h of noted) {
    // An ATX heading starts at its own line; a setext heading at the line over its underline.
    const atx = /^\s{0,3}#/.test(text.slice(h.at));
    const start = atx ? h.at : text.lastIndexOf("\n", Math.max(0, h.at - 2)) + 1;
    const lineEnd = text.indexOf("\n", h.at);
    const end = lineEnd < 0 ? text.length : lineEnd + 1;
    if (current.heading || text.slice(current.start, start).trim()) runs.push({ ...current, end: start });
    current = { heading: { level: h.level, text: plainText(h.text.replace(/\s#+\s*$/, "")), slug: h.slug, notes: counts.get(h.slug.toLowerCase()) }, start: end };
  }
  runs.push({ ...current, end: text.length });
  return runs;
}
