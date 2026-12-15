// The open notes on a chapter's sections, for the orange count badge the reading pane draws on
// each section heading that has any (design artboard Alignment, row Notes) — the badge the tree
// row already carries for the whole chapter. Pure functions, no herdr import, so node --test reads
// them; main.js asks devbook_list_notes and draws what they answer.

import { canonicalPath } from "./delivery-state.js";
import { sectionHeadings } from "./devbook.js";
import { plainText } from "./requirement-view.js";

// A heading's text size in the reading pane, by its level: the Markdown view's own steps.
export const HEADING_SIZES = Object.freeze({ 1: 22, 2: 18, 3: 15, 4: 14, 5: 13, 6: 13 });

// The open notes per section: Map slug → count, from devbook_list_notes' `notes` at a chapter.
// `paths` are the chapter's spellings — its path here and, for a chapter the branch renamed, its
// path on the default branch — so a note filed at either counts. A note on the chapter as a whole
// (no anchor), a resolved one, or one on another chapter counts for no section.
export function sectionNoteCounts(notes, paths = []) {
  const own = new Set(paths.filter(Boolean).map((p) => canonicalPath(p).toLowerCase()));
  const counts = new Map();
  for (const n of Array.isArray(notes) ? notes : []) {
    if (n?.status !== "open" || typeof n.address !== "string") continue;
    const hash = n.address.indexOf("#");
    if (hash < 0 || !own.has(canonicalPath(n.address.slice(0, hash)).toLowerCase())) continue;
    const slug = n.address.slice(hash + 1).trim().toLowerCase();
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
