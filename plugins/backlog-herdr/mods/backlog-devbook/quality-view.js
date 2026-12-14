// The Devbook tab's view of arc42 chapter 10 (design artboard Quality): its quality-scenario table
// read as one card per row under the chapter's opening caveat. A card carries the scenario's id,
// quality attribute and target, a state — proved when something names the scenario, else unproved
// — the evidence that proves it, and the bullets under the table that open with its id. Pure
// functions, no herdr import, so node --test reads them; quality-artboard.js draws what they
// answer and reads the journeys and test references they are given.

import { state as stateInk } from "./backlog-theme.js";
import { canonicalPath } from "./delivery-state.js";
import { anchorOf, chapterOf, headingsOf } from "./devbook-source.js";
import { areaOf } from "./navigator.js";
import { plainText } from "./requirement-view.js";

// The two states a scenario can be in. The chapter holds nothing that would make a scenario
// partly proved, so there is no third.
export const STATES = Object.freeze({
  proved: Object.freeze({ label: "proved", colour: stateInk.done, meaning: "evidence names it" }),
  unproved: Object.freeze({ label: "unproved", colour: stateInk.idle, meaning: "nothing names it yet" }),
});

const SECTION = "quality-scenarios";
const norm = (path) => canonicalPath(path).toLowerCase();
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Whether some text names an id as a whole word: Q1 is not named by Q10 or Q1a.
const names = (text, id) => new RegExp(`(?<![A-Za-z0-9_-])${escape(id)}(?![A-Za-z0-9_-])`, "i").test(String(text ?? ""));
const listOf = (value) => (Array.isArray(value) ? value : typeof value === "string" && value.trim() ? [value.trim()] : [])
  .map((v) => String(v).trim()).filter(Boolean);

// Lines with every fenced block taken out, a meta block included; a fence's lines become "" so
// line numbers hold.
function unfenced(lines) {
  let fence = null;
  return lines.map((line) => {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line);
    if (fence) {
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

// The Quality Scenarios heading of a chapter model, null when it has none.
const sectionOf = (model) => model?.headings?.find((h) => h.level >= 2 && h.slug === SECTION) ?? null;

// Whether a chapter opens as the Quality artboard: arc42's quality chapter (10-quality…) with a
// Quality Scenarios section that holds a table.
export function isQualityChapter(model, markdown = null) {
  if (!model?.path || areaOf(model.path) !== "quality" || !sectionOf(model)) return false;
  return markdown === null || tableOf(sectionLines(markdown, model)).rows.length > 0;
}

// The chapter's opening caveat: the prose between the title (and its meta block) and the first
// section, as one line of plain words; "" when there is none.
export function caveatOf(markdown) {
  const lines = String(markdown ?? "").split(/\r?\n/);
  const headings = headingsOf(markdown);
  const title = headings.find((h) => h.level === 1);
  const next = headings.find((h) => h.level >= 2 && (!title || h.line > title.line));
  const body = unfenced(lines.slice(title ? title.line : 0, next ? next.line - 1 : lines.length));
  return plainText(body.join(" "));
}

// The lines of the Quality Scenarios section, its heading excluded, up to the next heading at its
// level or above, fenced blocks blanked.
function sectionLines(markdown, model) {
  const section = sectionOf(model);
  if (!section) return [];
  const lines = String(markdown ?? "").split(/\r?\n/);
  const next = model.headings.find((h) => h.line > section.line && h.level <= section.level);
  return unfenced(lines.slice(section.line, next ? next.line - 1 : lines.length));
}

// A table row's cells, the outer pipes dropped; an escaped pipe stays in its cell.
const cellsOf = (line) => line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "").split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, "|").trim());
const SEPARATOR = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;

// Which column holds what, from the header's words; the positions of Backlog's own table
// (#, Quality attribute, Scenario, Target) when a header names none of them. Each column is taken
// once, an exact name before a partial one: "Response measure" is the target, not "Response".
function columnsOf(header) {
  const words = header.map((h) => plainText(h).toLowerCase());
  const taken = new Set();
  const find = (...patterns) => {
    for (const pattern of patterns) {
      const at = words.findIndex((w, i) => !taken.has(i) && pattern.test(w));
      if (at >= 0) {
        taken.add(at);
        return at;
      }
    }
    return -1;
  };
  const id = find(/^(#|id|no\.?|nr\.?)$/);
  const target = find(/^(target|response measure|measure|metric)$/, /target|measure|metric/);
  const attribute = find(/^quality attribute$/, /attribute|characteristic|quality/);
  const scenario = find(/^scenario$/, /scenario|stimulus/);
  return {
    id: id >= 0 ? id : 0,
    attribute: attribute >= 0 ? attribute : 1,
    scenario: scenario >= 0 ? scenario : header.length > 3 ? 2 : -1,
    target: target >= 0 ? target : header.length - 1,
  };
}

// The section's first table: { rows: [{ id, attribute, scenario, target }], before, after } —
// `before` and `after` the section's lines around it.
function tableOf(lines) {
  const start = lines.findIndex((l, i) => /^\s*\|/.test(l) && SEPARATOR.test(lines[i + 1] ?? ""));
  if (start < 0) return { rows: [], before: lines, after: [] };
  let end = start + 2;
  while (end < lines.length && /^\s*\|/.test(lines[end])) end++;
  const col = columnsOf(cellsOf(lines[start]));
  const rows = lines.slice(start + 2, end).map(cellsOf).map((cells) => ({
    id: plainText(cells[col.id] ?? ""),
    attribute: plainText(cells[col.attribute] ?? ""),
    scenario: col.scenario >= 0 ? plainText(cells[col.scenario] ?? "") : "",
    target: plainText(cells[col.target] ?? ""),
  })).filter((r) => r.id);
  return { rows, before: lines.slice(0, start), after: lines.slice(end) };
}

// The bullets after the table that open with a scenario's id in bold — `- **Q9:** …` — each joined
// with its continuation lines: { notes: Map id → [text], rest: the other lines }.
function notesOf(lines, ids) {
  const notes = new Map(ids.map((id) => [id, []]));
  const rest = [];
  let open = null;
  for (const line of lines) {
    const bullet = /^\s*[-*+]\s+(?:\*\*|__)([^*_]+?):?(?:\*\*|__):?\s*(.*)$/.exec(line);
    const id = bullet ? ids.find((i) => i.toLowerCase() === bullet[1].trim().toLowerCase()) : null;
    if (id) {
      open = { id, text: bullet[2].trim() };
      notes.get(id).push(open);
      continue;
    }
    if (open && line.trim() && /^\s+/.test(line) && !/^\s*[-*+]\s/.test(line)) {
      open.text = `${open.text} ${line.trim()}`;
      continue;
    }
    open = null;
    rest.push(line);
  }
  return { notes: new Map([...notes].map(([id, list]) => [id, list.map((n) => plainText(n.text))])), rest };
}

// Lines as trimmed Markdown, blank runs folded to one.
const markdownOf = (lines) => lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();

// Whether a heading is a journey (`##`, `type: scenario`) whose `related` names the chapter.
export function journeyPointsAt(heading, chapterPath) {
  if (heading?.level !== 2 || String(heading.meta?.type ?? "").trim().toLowerCase() !== "scenario") return false;
  const chapter = norm(chapterPath);
  return listOf(heading.meta?.related).some((r) => norm(r) === chapter);
}

// The journeys that point at the quality chapter: each `##` of a scenarios file whose meta says
// `type: scenario` and whose `related` names the chapter, with its words — [{ path, anchor,
// title, text }]. `files` are [{ path, markdown }].
export function journeysOf(files, chapterPath) {
  const out = [];
  for (const { path, markdown } of files ?? []) {
    const lines = String(markdown ?? "").split(/\r?\n/);
    const headings = headingsOf(markdown);
    headings.forEach((h, i) => {
      if (!journeyPointsAt(h, chapterPath)) return;
      const next = headings.slice(i + 1).find((x) => x.level <= 2);
      const body = unfenced(lines.slice(h.line, next ? next.line - 1 : lines.length));
      out.push({ path, anchor: h.slug, title: h.text, text: [h.text, ...body].join("\n") });
    });
  }
  return out;
}

// The test references to the quality chapter: each line of `git grep -n` output that names the
// chapter's file (its name without `.md`), as [{ file, line, text }].
export function testReferencesOf(output, chapterPath) {
  const stem = String(chapterPath ?? "").split("/").at(-1).replace(/\.md$/i, "");
  if (!stem) return [];
  const out = [];
  for (const raw of String(output ?? "").split(/\r?\n/)) {
    const m = /^(.+?):(\d+):(.*)$/.exec(raw);
    if (!m || !m[3].toLowerCase().includes(stem.toLowerCase())) continue;
    out.push({ file: m[1], line: Number(m[2]), text: m[3].trim() });
  }
  return out;
}

// A tests entry without its `level:runner:` prefix: what the dim line shows.
const testTarget = (entry) => entry.replace(/^[a-z-]+:[a-z0-9-]+:/i, "");

// What proves one scenario, in order: the tests entries of the chapter, the section or a heading
// of its own that name it; the journeys that do; the test lines that do. [{ kind, text, … }].
function evidenceFor(id, { model, journeys, testRefs }) {
  const evidence = [];
  const own = (model?.headings ?? []).filter((h) => h.level >= 2 && names(h.text, id));
  const entries = [
    ...listOf(model?.meta?.tests).filter((e) => names(e, id)),
    ...listOf(sectionOf(model)?.meta?.tests).filter((e) => names(e, id)),
    ...own.flatMap((h) => listOf(h.meta?.tests)),
  ];
  for (const entry of [...new Set(entries)]) evidence.push({ kind: "tests", text: testTarget(entry) });
  for (const j of journeys ?? []) if (names(j.text, id)) evidence.push({ kind: "journey", text: j.title, path: j.path, anchor: j.anchor });
  for (const r of testRefs ?? []) if (names(r.text, id)) evidence.push({ kind: "test", text: `${r.file}:${r.line}`, path: r.file, line: r.line });
  return evidence;
}

// The Quality artboard's content: { caveat, cards, counts, before, after }.
// - caveat: the chapter's opening caveat, the banner;
// - cards: one per table row — { id, attribute, scenario, target, state, label, colour, evidence,
//   notes } — proved when the evidence holds anything;
// - counts: { proved, unproved };
// - before, after: the section's Markdown around the table, the scenario bullets taken out.
// `journeys` are journeysOf's answer and `testRefs` testReferencesOf's, both [] when not read.
export function qualityViewOf(model, markdown, { journeys = [], testRefs = [] } = {}) {
  const m = model ?? chapterOf("", markdown);
  const { rows, before, after } = tableOf(sectionLines(markdown, m));
  const { notes, rest } = notesOf(after, rows.map((r) => r.id));
  const cards = rows.map((r) => {
    const evidence = evidenceFor(r.id, { model: m, journeys, testRefs });
    const state = evidence.length ? "proved" : "unproved";
    return { ...r, anchor: anchorOf(r.id), state, label: STATES[state].label, colour: STATES[state].colour, evidence, notes: notes.get(r.id) ?? [] };
  });
  const proved = cards.filter((c) => c.state === "proved").length;
  return {
    caveat: caveatOf(markdown),
    cards,
    counts: { proved, unproved: cards.length - proved },
    before: markdownOf(before),
    after: markdownOf(rest),
  };
}
