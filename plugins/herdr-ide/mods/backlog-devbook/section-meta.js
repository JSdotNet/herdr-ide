// The `meta` blocks under a chapter's headings, read for the reading pane: each is drawn as a row
// of its fields in place of its source, wherever the pane draws a chapter's Markdown (main.js
// words). Pure functions, no herdr import, so node --test reads them; main.js draws what they
// answer.

import { anchorOf, folderOf, parseMetaBody, statusOf } from "./devbook-source.js";
import { canonicalPath, chapterKey } from "./delivery-state.js";
import { chapterLabel, listOf } from "./reading-header.js";

const NO_FENCE = /^[^`~]*$/;
const FENCE = /^\s*(`{3,}|~{3,})/;
const META_OPEN = /^\s*```meta\s*$/;

// Every closed meta fence of a Markdown text, one shown inside another fence left out: [{ start,
// end, meta }], `start` and `end` the string indexes its lines run over, the last newline with them.
export function metaFencesOf(markdown) {
  const text = String(markdown ?? "");
  const found = [];
  let at = 0;
  let fence = null; // the marker of any other open fence
  let open = null; // the open meta fence: { start, lines }
  for (const line of text.split("\n")) {
    const next = Math.min(at + line.length + 1, text.length);
    const marker = NO_FENCE.test(line) ? null : FENCE.exec(line);
    if (open) {
      if (line.trim() === "```") {
        found.push({ start: open.start, end: next, meta: parseMetaBody(open.lines) });
        open = null;
      } else open.lines.push(line.replace(/\r$/, ""));
    } else if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = null;
    } else if (META_OPEN.test(line)) open = { start: at, lines: [] };
    else if (marker) fence = marker[1];
    at = next;
  }
  return found;
}

// A reference as its chapter address: what `feeds` writes after the anchor (": agreed spec") off.
const addressOf = (raw) => raw.replace(/(#[^:\s]+):\s.*$/, "$1");
const isChapter = (raw) => /\.md(#|$)/i.test(raw) && folderOf(addressOf(raw).split("#")[0]) !== null;

// The fields whose values are too long to spell out: the row counts them, the tooltip lists them.
const COUNTED = new Set(["tests"]);

// One meta block's fields, in the order it writes them, empty ones left out:
// - status: the `rating` or `status`, { word, tone, modifier } as devbook-source.js's statusOf
//   answers it, null without one;
// - facts: each other field's words, { key, value, tooltip };
// - links: each field that names chapters, { key, chips } — a chip { label, tooltip, target, here },
//   `target` the chapter's canonical lower-case path, which the pane looks up when it draws, and
//   `here` when it names a section of `path` itself, whose label is then that section's heading.
// `headings` are the chapter's own.
export function metaRowOf(meta, { path, headings = [] } = {}) {
  const folder = folderOf(path)?.key ?? null;
  const self = canonicalPath(path).toLowerCase();
  const row = { status: null, facts: [], links: [] };
  for (const [key, value] of Object.entries(meta ?? {})) {
    const values = listOf(value);
    if (values.length === 0) continue;
    if (!row.status && (key === "rating" || key === "status")) {
      row.status = statusOf(folder, values[0]);
      continue;
    }
    const references = values.filter(isChapter);
    const words = values.filter((v) => !isChapter(v));
    if (references.length) {
      row.links.push({
        key,
        chips: references.map((raw) => {
          const address = addressOf(raw);
          const { path: chapter, anchor } = chapterKey(address);
          const target = chapter.toLowerCase();
          const here = target === self;
          const label = here && anchor
            ? `§ ${headings.find((h) => h.slug === anchorOf(anchor))?.text ?? anchor}`
            : chapterLabel(address.split("#")[0], anchor);
          return { label, tooltip: raw, target, here };
        }),
      });
    }
    if (words.length) row.facts.push({ key, value: COUNTED.has(key) ? String(words.length) : words.join(", "), tooltip: words.join("\n") });
  }
  return row;
}

// Every meta block of a chapter as the pane draws it: [{ start, end, row }], metaFencesOf's offsets
// and metaRowOf's row. `headings` are the chapter's, from its model.
export function sectionMetaOf(path, markdown, headings = []) {
  return metaFencesOf(markdown).map(({ start, end, meta }) => ({ start, end, row: metaRowOf(meta, { path, headings }) }));
}

// A run of the chapter's text split at the meta blocks in it, in order: { kind: "text", start, end }
// or { kind: "meta", start, end, row }, the offsets the chapter's; a run with no words and a
// block with no field are left out, the block's source too.
// null when it holds no meta block, so the run stays one Markdown view.
export function metaRunsOf(text, offset, blocks) {
  const stop = offset + text.length;
  const mine = blocks.filter((b) => b.start >= offset && b.end <= stop);
  if (mine.length === 0) return null;
  const runs = [];
  const words = (start, end) => {
    if (text.slice(start - offset, end - offset).trim()) runs.push({ kind: "text", start, end });
  };
  let at = offset;
  for (const b of mine) {
    words(at, b.start);
    if (b.row.status || b.row.facts.length || b.row.links.length) runs.push({ kind: "meta", ...b });
    at = b.end;
  }
  words(at, stop);
  return runs;
}
