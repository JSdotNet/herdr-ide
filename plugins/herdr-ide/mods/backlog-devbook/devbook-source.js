// The Devbook tab's reading of a devbook from its Markdown, the way the desktop app reads it: the
// chapter model per file (folder, display name, the fenced `meta` block under each heading, the
// heading tree with its slugs) and the status words and tones of DevbookStatus.cs. No herdr
// import, so node --test reads it; main.js lists the files with git and reads them with
// readTextFile.

import { chapterName } from "./devbook.js";

// The devbook folders under .devbook/, in the order the tab draws them.
export const FOLDERS = Object.freeze([
  { key: "domain", label: "Domain" },
  { key: "arc42", label: "arc42" },
  { key: "tech", label: "Tech" },
  { key: "design", label: "Design" },
  { key: "ai", label: "AI" },
]);

// The folder key a devbook folder's name stands for. devbook 1.51.0 renamed .devbook/arc42/ to
// .devbook/architecture/; a repository may hold either, and both are the arc42 folder here.
export const folderKeyOf = (name) => (name === "architecture" ? "arc42" : name);

// The fields a meta block carries that the tab keeps; any other key is kept as written too.
export const META_FIELDS = Object.freeze(["type", "status", "tests", "related", "depends-on", "c4", "c4-touches", "code", "date"]);

// The devbook folder a repository-relative path is a chapter of, or null: a Markdown file under
// .devbook/<folder>/, never inside a folder whose name starts with "_" (_tools, _meta).
export function folderOf(path) {
  const parts = String(path).replace(/\\/g, "/").split("/");
  if (parts[0] !== ".devbook" || parts.length < 3 || !/\.md$/i.test(parts.at(-1))) return null;
  if (parts.slice(1, -1).some((p) => p.startsWith("_"))) return null;
  return FOLDERS.find((f) => f.key === folderKeyOf(parts[1])) ?? null;
}

// A heading's anchor: HeadingAnchor.Of, the generator's slugify. Lower case and trimmed; letters,
// numbers, "_" and "-" kept; each whitespace character turned into "-", runs not collapsed.
export function anchorOf(text) {
  let slug = "";
  for (const ch of String(text ?? "").toLowerCase().trim()) {
    if (/\s/u.test(ch)) slug += "-";
    else if (/[\p{L}\p{N}_-]/u.test(ch)) slug += ch;
  }
  return slug;
}

const FENCE = /^\s*(`{3,}|~{3,})/;
const HEADING = /^(#{1,6})\s+(.*)$/;

// One `key: value` per line; a value is null, a string, or — written [a, b] — a list of strings.
// A later key wins. parseMetaBody in the generator's metadata.mjs, as DevbookMarkdown ports it.
export function parseMetaBody(lines) {
  const meta = {};
  for (const line of lines) {
    if (!line.trim()) continue;
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    meta[line.slice(0, colon).trim()] = scalarOf(line.slice(colon + 1));
  }
  return meta;
}

function scalarOf(raw) {
  const value = raw.trim();
  if (value === "" || value === "null") return null;
  if (value.startsWith("[") && value.endsWith("]")) {
    const inner = value.slice(1, -1).trim();
    if (!inner) return [];
    return splitEntries(inner).map((e) => unquote(e.trim())).filter((e) => e.length > 0);
  }
  return unquote(value);
}

// A list split on its commas, except one inside an entry that opened with a quote.
function splitEntries(inner) {
  if (!/["']/.test(inner)) return inner.split(",");
  const entries = [];
  let current = "";
  let quote = null;
  for (const ch of inner) {
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      if (!current.trim()) quote = ch;
    } else if (ch === ",") {
      entries.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  entries.push(current);
  return entries;
}

function unquote(v) {
  return v.length >= 2 && ((v[0] === '"' && v.at(-1) === '"') || (v[0] === "'" && v.at(-1) === "'")) ? v.slice(1, -1) : v;
}

// Every heading in order, outside fences, each with the meta block that follows it past blank
// lines: [{ level, text, slug, line, meta }]. The generator's fence rule: any indentation, and a
// closing marker of the opener's character, at least as long, may carry text after it.
export function headingsOf(markdown) {
  const lines = String(markdown ?? "").split(/\r?\n/);
  const headings = [];
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const marker = FENCE.exec(lines[i]);
    if (fence !== null) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = null;
      continue;
    }
    if (marker) {
      fence = marker[1];
      continue;
    }
    const h = HEADING.exec(lines[i]);
    if (!h) continue;
    const text = h[2].trim();
    let j = i + 1;
    while (j < lines.length && !lines[j].trim()) j++;
    let meta = null;
    if (j < lines.length && lines[j].trim() === "```meta") {
      const body = [];
      for (let k = j + 1; k < lines.length && lines[k].trim() !== "```"; k++) body.push(lines[k]);
      meta = parseMetaBody(body);
    }
    headings.push({ level: h[1].length, text, slug: anchorOf(text), line: i + 1, meta });
  }
  return headings;
}

// Lines with every fenced block taken out — by headingsOf's fence rule, a meta block included — a
// fence's lines becoming "" so line numbers hold.
export function unfenced(lines) {
  let fence = null;
  return lines.map((line) => {
    const marker = FENCE.exec(line);
    if (fence !== null) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = null;
      return "";
    }
    if (marker) {
      fence = marker[1];
      return "";
    }
    return line;
  });
}

// Where the section under headings[index] lies, its heading excluded: { start, end }, the line
// indexes it runs over — from the line under the heading up to the next heading at its level or
// above, else the end of `total` lines. null when there is no such heading.
export function sectionSpan(headings, index, total) {
  const h = headings[index];
  if (!h) return null;
  const next = headings.slice(index + 1).find((x) => x.level <= h.level);
  return { start: h.line, end: next ? next.line - 1 : total };
}

// The lines of the section under headings[index] in a chapter's lines, by sectionSpan:
// { lines, start, end }, unfiltered. { lines: [], start: -1, end: -1 } when there is no such heading.
export function sectionLinesOf(lines, headings, index) {
  const span = sectionSpan(headings, index, lines.length);
  return span ? { lines: lines.slice(span.start, span.end), ...span } : { lines: [], start: -1, end: -1 };
}

// The headings as a tree: each one's children are the deeper headings under it.
export function headingTree(headings) {
  const roots = [];
  const stack = [];
  for (const h of headings) {
    const node = { ...h, children: [] };
    while (stack.length && stack.at(-1).level >= h.level) stack.pop();
    (stack.length ? stack.at(-1).children : roots).push(node);
    stack.push(node);
  }
  return roots;
}

// One chapter's model: { path, folder, name, title, meta, status, headings, tree }. `meta` is the
// first level-1 heading's block, the file's own, as the generator reads it.
export function chapterOf(path, markdown) {
  const folder = folderOf(path);
  const headings = headingsOf(markdown);
  const top = headings.find((h) => h.level === 1) ?? null;
  const meta = top?.meta ?? null;
  return {
    path,
    folder: folder?.key ?? null,
    name: chapterName(path),
    title: top?.text ?? null,
    meta,
    status: statusOf(folder?.key, meta?.status),
    headings,
    tree: headingTree(headings),
  };
}

// The tones of DevbookStatus.cs, and the status badge modifier each wears in the desktop app.
export const TONES = Object.freeze({
  unknown: "",
  provisional: "draft",
  planned: "ready",
  active: "active",
  complete: "done",
  attention: "blocked",
  retired: "archived",
});

// Each folder's status words and their tones: DevbookStatus.Values, RecognisedOnly and Tone.
const STANDING = { draft: "provisional", proposed: "planned", active: "active", deprecated: "retired" };
const LADDER = { candidate: "planned", trial: "provisional", adopted: "active", hold: "attention", retired: "retired" };
export const STATUS = Object.freeze({
  arc42: STANDING,
  domain: { ...STANDING, approved: "planned", accepted: "complete" },
  design: { draft: "provisional", active: "active", deprecated: "retired" },
  tech: LADDER,
  ai: LADDER,
});

// The states the tool keeps for a decision, debt or proposal record: DevbookStatus.SubjectTone.
// "" is a record nobody has set a state on.
export const SUBJECT = Object.freeze({
  decision: { "": "provisional", proposed: "provisional", decided: "complete", declined: "retired" },
  debt: { "": "provisional", identified: "provisional", planned: "active", "in-progress": "active", resolved: "complete" },
  proposal: { "": "provisional", draft: "provisional", approved: "active", accepted: "complete" },
});

const toneWord = (word, tone) => ({ word, tone, modifier: TONES[tone] });

// A chapter's status in its folder: { word, tone, modifier }, null when it states none. A word the
// folder does not know keeps its spelling and takes the unknown tone, never a guess.
export function statusOf(folder, status) {
  const word = typeof status === "string" ? status.trim().toLowerCase() : "";
  if (!word) return null;
  return toneWord(word, STATUS[folder]?.[word] ?? "unknown");
}

// A decision, debt or proposal record's state, as statusOf answers it; unset is provisional.
export function subjectStatusOf(kind, state) {
  const word = typeof state === "string" ? state.trim().toLowerCase() : "";
  const tone = SUBJECT[String(kind ?? "").trim().toLowerCase()]?.[word] ?? "unknown";
  return toneWord(word, tone);
}

// The paths `git ls-files` printed that are chapters, sorted as git sorts them.
export function chapterPaths(lsFilesOutput) {
  return String(lsFilesOutput ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((p) => p && folderOf(p))
    .sort();
}

// The devbook as the tab's tree reads it: one context per folder that has a chapter, each chapter
// with its status and its open notes, the context's path the folder as the repository names it, `notesOf(path)` its count (./section-notes.js chapterNoteCount).
export function devbookOf(chapters, notesOf = () => 0) {
  const contexts = [];
  for (const f of FOLDERS) {
    const mine = chapters.filter((c) => c.folder === f.key);
    if (mine.length === 0) continue;
    contexts.push({
      context: { key: f.key, displayName: f.label, path: mine[0].path.split("/").slice(0, 2).join("/"), available: true },
      chapters: mine.map((c) => ({ path: c.path, openNotes: notesOf(c.path), status: c.status })),
    });
  }
  return { contexts };
}
