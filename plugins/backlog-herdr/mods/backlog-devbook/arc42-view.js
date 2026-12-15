// The Devbook tab's arc42 view (design artboard Arc42): a numbered arc42 chapter,
// `.devbook/arc42/NN-*.md`, read with its place among the twelve and its sections. Pure functions,
// no herdr import, so node --test reads them; arc42-pane.js draws what they answer.
//
// - the strip: twelve cells 01–12, the open chapter's filled in the accent, one the session
//   relates to outlined teal, each opening its chapter;
// - the breadcrumb and the "In this chapter" list: the `##` and `###` sections, those holding a
//   C4 view marked;
// - the body in blocks: Markdown, a card for each `![…](c4:<view>)` image line, and the module
//   chips under a section that lists the repository's own modules, each opening its
//   `domain/<context>/context.md` (devbook migration 046 moved the modules' descriptions there).

import { canonicalPath } from "./delivery-state.js";
import { headingsOf } from "./devbook-source.js";

// arc42's twelve chapters, in their template's words, for a cell whose chapter is missing.
export const ARC42_TITLES = Object.freeze([
  "Introduction and goals", "Constraints", "Context and scope", "Solution strategy",
  "Building block view", "Runtime view", "Deployment view", "Crosscutting concepts",
  "Architecture decisions", "Quality requirements", "Risks and technical debt", "Glossary",
]);

// Each under .devbook/, or under a legacy root folder (.arc42/, .domain/) a repository that has
// not moved its devbook still keeps.
const NUMBERED = /^\.(?:devbook\/)?arc42\/(\d{2})-[^/]+\.md$/i;
const C4_DIR = /^\.(?:devbook\/)?arc42\/c4\/(?:.+\/)?([^/]+)\.md$/i;
const CONTEXT = /^\.(?:devbook\/)?domain\/([^/]+)\/context\.md$/i;
// An image line whose target is a C4 view: ![Component Diagram — Desktop App](c4:components-desktop).
export const C4_IMAGE = /^\s*!\[([^\]]*)\]\(c4:([^)\s]+)\)\s*$/;
const FENCE = /^\s*(`{3,}|~{3,})/;
const MODULE = /\bBacklog\.Modules\.([A-Za-z][A-Za-z0-9]*)/g;
const DOMAIN_PATH = /\bdomain\/([a-z0-9][a-z0-9-]*)\//g;

const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const listOf = (value) => (Array.isArray(value) ? value : typeof value === "string" && value.trim() ? [value.trim()] : [])
  .map((v) => String(v).trim()).filter(Boolean);
const slash = (p) => String(p ?? "").replace(/\\/g, "/");

// The chapter's number, 1–12, when the path is a numbered arc42 chapter; null otherwise — a record
// under adr/, a view under c4/ or a building block opens as any other chapter.
export function arc42NumberOf(path) {
  const m = NUMBERED.exec(slash(path));
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= 12 ? n : null;
}

// The twelve cells: { n: "05", number, title, path, open, mine }. `path` the tree's chapter for that
// number, null when the devbook has none; `mine` when a chapter of "This session" is it.
export function stripOf(path, { paths = [], related = [] } = {}) {
  const open = arc42NumberOf(path);
  const byNumber = new Map();
  for (const p of [...paths].sort()) {
    const n = arc42NumberOf(p);
    if (n && !byNumber.has(n)) byNumber.set(n, p);
  }
  const mine = new Set(related.map((r) => canonicalPath(r).toLowerCase()));
  return ARC42_TITLES.map((title, i) => {
    const number = i + 1;
    const at = byNumber.get(number) ?? null;
    return {
      n: String(number).padStart(2, "0"),
      number,
      title,
      path: at,
      open: number === open,
      mine: Boolean(at) && mine.has(canonicalPath(at).toLowerCase()),
    };
  });
}

// The line index each line of `text` starts at, and the lines themselves.
function linesOf(text) {
  const lines = String(text ?? "").split("\n");
  const starts = [];
  let at = 0;
  for (const line of lines) {
    starts.push(at);
    at += line.length + 1;
  }
  return { lines, starts };
}

// The lines a heading owns, outside fences: from under it to the next heading of any level.
function ownRange(headings, index, total) {
  const h = headings[index];
  return { from: h.line, to: index + 1 < headings.length ? headings[index + 1].line - 1 : total };
}

// Each C4 view an image line names in lines [from, to), outside fences: [{ view, title }].
function viewsIn(lines, from, to) {
  const views = [];
  let fence = null;
  for (let i = from; i < to; i++) {
    const marker = FENCE.exec(lines[i]);
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = null;
      continue;
    }
    if (marker) {
      fence = marker[1];
      continue;
    }
    const m = C4_IMAGE.exec(lines[i]);
    if (m) views.push({ view: m[2], title: m[1].trim() || m[2] });
  }
  return views;
}

// The `##` and `###` sections in order: { anchor, name, level, views } — `views` the C4 views an
// image line in its own lines names, which the list marks.
export function sectionsOf(markdown) {
  const { lines } = linesOf(markdown);
  const headings = headingsOf(markdown);
  const sections = [];
  headings.forEach((h, i) => {
    if (h.level < 2 || h.level > 3) return;
    const { from, to } = ownRange(headings, i, lines.length);
    sections.push({ anchor: h.slug, name: h.text, level: h.level, views: viewsIn(lines, from, to) });
  });
  return sections;
}

// The breadcrumb: the chapter as "05 Building Block View", then the picked section when there is
// one. The title's own leading number ("05. ") gives way to the strip's.
export function breadcrumbOf(path, title, section = null) {
  const number = arc42NumberOf(path);
  const n = number ? String(number).padStart(2, "0") : "";
  const name = String(title ?? "").replace(/^\s*\d+\.?\s*/, "").trim() || (number ? ARC42_TITLES[number - 1] : "");
  return { chapter: [n, name].filter(Boolean).join(" "), section: section?.name ?? null };
}

// The repository's own contexts: [{ key, path }], one per `.devbook/domain/<key>/context.md`.
export function contextsOf(paths = []) {
  const out = [];
  const seen = new Set();
  for (const p of paths) {
    const m = CONTEXT.exec(slash(p));
    if (!m || seen.has(m[1].toLowerCase())) continue;
    seen.add(m[1].toLowerCase());
    out.push({ key: m[1], path: slash(p) });
  }
  return out;
}

const titleOf = (key) => String(key).split("-").filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");

// The context a module name is, or null: its key with the dashes dropped, or one it begins
// (DevPc → dev-pc-management) when the name is four letters or more.
function contextNamed(name, contexts) {
  const n = norm(name);
  if (!n) return null;
  return contexts.find((c) => norm(c.key) === n)
    ?? (n.length >= 4 ? contexts.find((c) => norm(c.key).startsWith(n)) : null)
    ?? null;
}

// The repository's modules lines [from, to) name, in the order first named: [{ key, label, path,
// mine }]. A module is a `Backlog.Modules.<Name>` — in a diagram fence too — or a link into
// `domain/<context>/`; a heading's `meta` block is left out, since its `related` is no listing.
// Two or more are a listing; fewer answer none.
export function modulesIn(lines, from, to, contexts = [], related = []) {
  const found = new Map();
  const mine = new Set(related.map((r) => canonicalPath(r).toLowerCase()));
  const add = (context, label) => {
    if (!context || found.has(context.key)) return;
    found.set(context.key, { key: context.key, label, path: context.path, mine: mine.has(canonicalPath(context.path).toLowerCase()) });
  };
  let meta = false;
  for (let i = from; i < to; i++) {
    const line = lines[i];
    if (meta) {
      if (line.trim() === "```") meta = false;
      continue;
    }
    if (line.trim() === "```meta") {
      meta = true;
      continue;
    }
    for (const m of line.matchAll(MODULE)) {
      const c = contextNamed(m[1], contexts);
      add(c, m[1]);
    }
    for (const m of line.matchAll(DOMAIN_PATH)) {
      const c = contexts.find((x) => x.key.toLowerCase() === m[1].toLowerCase());
      add(c, titleOf(c?.key ?? ""));
    }
  }
  return found.size >= 2 ? [...found.values()] : [];
}

// The body the pane draws, as blocks in order: { kind: "markdown", text, offset } — `offset` where
// the text starts in the chapter, so a selection's range is added back to it — { kind: "c4", view,
// title, anchor } for an image line, and { kind: "modules", anchor, chips } after the lines of a
// `##` or `###` that lists modules, a deeper heading's lines counted with it. The whole chapter from `start` (where the header stops), or only
// the section `anchor` names, its subsections included.
export function blocksOf(markdown, { start = 0, anchor = null, contexts = [], related = [] } = {}) {
  const text = String(markdown ?? "");
  const { lines, starts } = linesOf(text);
  const headings = headingsOf(text);
  let from = starts.findIndex((s) => s >= start);
  if (from < 0) from = lines.length;
  let to = lines.length;
  const picked = anchor ? headings.findIndex((h) => h.level >= 2 && h.slug === anchor) : -1;
  if (picked >= 0) {
    from = headings[picked].line - 1;
    const next = headings.findIndex((h, i) => i > picked && h.level <= headings[picked].level);
    if (next >= 0) to = headings[next].line - 1;
  }
  const headingAt = new Map(headings.map((h, i) => [h.line - 1, i]));
  const blocks = [];
  let chunk = from;
  let current = null; // the heading whose own lines are being walked, as { anchor, from }
  const flush = (end) => {
    const body = text.slice(starts[chunk] ?? text.length, end < lines.length ? starts[end] : text.length);
    if (body.trim()) blocks.push({ kind: "markdown", text: body, offset: starts[chunk] ?? text.length });
  };
  const close = (end) => {
    const chips = modulesIn(lines, current?.from ?? from, end, contexts, related);
    if (chips.length) {
      flush(end);
      chunk = end;
      blocks.push({ kind: "modules", anchor: current?.anchor ?? "", chips });
    }
  };
  let fence = null;
  for (let i = from; i < to; i++) {
    const marker = FENCE.exec(lines[i]);
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = null;
      continue;
    }
    if (marker) {
      fence = marker[1];
      continue;
    }
    // A heading below ### is no section of the list: its lines count toward the one over it.
    if (headingAt.has(i) && headings[headingAt.get(i)].level <= 3) {
      close(i);
      current = { anchor: headings[headingAt.get(i)].slug, from: i };
      continue;
    }
    const m = C4_IMAGE.exec(lines[i]);
    if (m) {
      flush(i);
      blocks.push({ kind: "c4", view: m[2], title: m[1].trim() || m[2], anchor: current?.anchor ?? "" });
      chunk = i + 1;
    }
  }
  close(to);
  flush(to);
  return blocks;
}

// The chapter that documents a C4 view, for "Open view" until the C4 reading view lands: one under
// arc42/c4/ named for the view or whose own `c4` lists it; null when the devbook has none.
export function c4ChapterOf(view, models = []) {
  const key = String(view ?? "").toLowerCase();
  if (!key) return null;
  const views = models.filter((m) => C4_DIR.test(slash(m.path))).sort((a, b) => a.path.localeCompare(b.path));
  return views.find((m) => C4_DIR.exec(slash(m.path))[1].toLowerCase() === key)?.path
    ?? views.find((m) => listOf(m.meta?.c4).some((e) => e.toLowerCase() === key))?.path
    ?? null;
}
