// A chapter's Mermaid blocks, read for the Devbook tab's diagram views (design artboard Diagram):
// where each block sits, its kind, the participants and messages of a sequence diagram and the
// states and transitions of a state diagram, the links of a flowchart, where each step of a sequence is drawn, the steps the
// session's branch changes, and every diagram block in the same context's chapters. Pure functions,
// no herdr import, so node --test reads it; ./diagram-block-view.js draws what they answer.
//
// A sequence diagram is drawn here; a state diagram is handed to ./diagram-layout.js as a graph and
// drawn on ./diagram-view.js's surface, and so is a class diagram, read and turned into a graph by
// the Model artboard's own ./model-view.js, and a flowchart, read by ./flowchart.js.

import { METRICS, textWidth } from "./diagram.js";
import { chapterOf, headingsOf } from "./devbook-source.js";
import { chapterName } from "./devbook.js";
import { parseFlowchart } from "./flowchart.js";
import { isModelChapter, modelGraphOf, parseClassDiagram, relationLabel } from "./model-view.js";

// The first word of a block and the kind it names, with the short tag a list row carries.
const KINDS = [
  [/^sequenceDiagram\b/, "sequence", "SEQ"],
  [/^stateDiagram(-v2)?\b/, "state", "STATE"],
  [/^classDiagram(-v2)?\b/, "class", "CLASS"],
  [/^(flowchart|graph)\b/, "flow", "FLOW"],
  [/^erDiagram\b/, "er", "ER"],
];
// The kinds the tab draws natively; any other block stays its Markdown.
export const DRAWN = Object.freeze(new Set(["sequence", "state", "class", "flow"]));

// Whether a block of `kind` is drawn in a chapter: a drawn kind, except a class diagram in a
// `type: model` chapter (`model` true), whose Model artboard draws it already.
export const drawsBlock = (kind, { model = false } = {}) => DRAWN.has(kind) && !(model && kind === "class");

// Whether a chapter model opens as the Model artboard, its own meta saying `type: model`.
const modelOf = (path, markdown) => isModelChapter(chapterOf(path, markdown));

const OPEN = /^ {0,3}(`{3,}|~{3,})\s*mermaid\b/i;
const CLOSE = /^ {0,3}(`{3,}|~{3,})\s*$/;
const ANY_FENCE = /^ {0,3}(`{3,}|~{3,})/;

// A block's kind from its first word that is not a comment or front matter: { kind, tag }.
export function kindOf(source) {
  const lines = String(source ?? "").split(/\r?\n/);
  const first = lines.findIndex((l) => l.trim());
  const close = first >= 0 && lines[first].trim() === "---" ? lines.findIndex((l, i) => i > first && l.trim() === "---") : -1;
  for (const raw of close < 0 ? lines : lines.slice(close + 1)) {
    const line = raw.trim();
    if (!line || line.startsWith("%%")) continue;
    for (const [re, kind, tag] of KINDS) if (re.test(line)) return { kind, tag };
    return { kind: "other", tag: "MMD" };
  }
  return { kind: "other", tag: "MMD" };
}

// Every ```mermaid block of a Markdown text, in order: { index, kind, tag, start, end, source,
// line, section }. `start` and `end` are offsets in the text — the opening fence's first character
// and just past the closing fence's line — `line` the 1-based line of its first source line, and
// `section` the heading it sits under ({ slug, text }), null above the first. A block never closed
// runs to the end of the text. A mermaid fence inside another fence is not a block.
export function diagramBlocksOf(markdown) {
  const text = String(markdown ?? "");
  const headings = headingsOf(text);
  const blocks = [];
  let pos = 0;
  let lineNo = 0;
  let open = null; // { fence, start, line, body: [] }
  let other = null; // the fence of a non-mermaid block being skipped
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.replace(/\r$/, "");
    lineNo = i + 1;
    const lineStart = pos;
    pos += raw.length + (i < lines.length - 1 ? 1 : 0);
    if (other) {
      const m = CLOSE.exec(line);
      if (m && m[1][0] === other[0] && m[1].length >= other.length) other = null;
      continue;
    }
    if (open) {
      const m = CLOSE.exec(line);
      if (m && m[1][0] === open.fence[0] && m[1].length >= open.fence.length) {
        blocks.push(finish(open, pos, headings, blocks.length));
        open = null;
      } else {
        open.body.push(line);
      }
      continue;
    }
    const m = OPEN.exec(line);
    if (m) {
      open = { fence: m[1], start: lineStart, line: lineNo + 1, body: [] };
      continue;
    }
    const f = ANY_FENCE.exec(line);
    if (f) other = f[1];
  }
  if (open) blocks.push(finish(open, text.length, headings, blocks.length));
  return blocks;
}

function finish(open, end, headings, index) {
  const source = open.body.join("\n");
  const above = headings.filter((h) => h.line < open.line).at(-1) ?? null;
  return { index, ...kindOf(source), start: open.start, end, source, line: open.line, section: above ? { slug: above.slug, text: above.text } : null };
}

const unquote = (s) => String(s ?? "").trim().replace(/^"(.*)"$/, "$1").trim();
// A Mermaid label's line breaks, `<br>` or `<br/>`, read as spaces.
const flat = (s) => String(s ?? "").replace(/<br\s*\/?>/gi, " ").replace(/\s+/g, " ").trim();

// The statements of a sequence diagram that are not messages, participants or blank: fragments,
// notes, activations, boxes and numbering. The drawing leaves them out; the source tab keeps them.
const SEQUENCE_SKIP = /^(%%|autonumber\b|note\b|loop\b|alt\b|else\b|opt\b|par\b|and\b|critical\b|option\b|break\b|rect\b|end\b|activate\b|deactivate\b|box\b|create\b|destroy\b|links?\b|title\b|accTitle\b|accDescr\b)/i;
const PARTICIPANT = /^(participant|actor)\s+(.+?)(?:\s+as\s+(.+))?$/i;
// From, arrow, activation mark, to, then the label after a colon.
const MESSAGE = /^(.+?)\s*(<<-->>|<<->>|-->>|->>|-->|->|--x|-x|--\)|-\))\s*([+-]?)\s*([^:]+?)\s*(?::(.*))?$/;

// A sequence diagram's participants, in the order they are declared or first used, and its
// messages numbered from 1: { participants: [{ id, name, actor }], messages: [{ n, from, to, label,
// dashed, head, self, line, text }] }. `head` is arrow (->>, and <<->> both ways), none (->),
// cross (-x) or open (-)),
// `line` the message's 0-based line in the source and `text` that line trimmed.
export function parseSequence(source) {
  const participants = [];
  const byId = new Map();
  const add = (id, name = id, actor = false) => {
    const key = unquote(id);
    if (!key) return null;
    if (!byId.has(key)) {
      const p = { id: key, name: flat(unquote(name)) || key, actor };
      byId.set(key, p);
      participants.push(p);
    } else if (name !== id) {
      byId.get(key).name = flat(unquote(name)) || key;
    }
    return byId.get(key);
  };
  const messages = [];
  const lines = String(source ?? "").split(/\r?\n/);
  let started = false;
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    if (!started) {
      if (line.startsWith("%%")) return;
      started = true;
      if (/^sequenceDiagram\b/.test(line)) return;
    }
    const p = PARTICIPANT.exec(line);
    if (p) {
      add(p[2], p[3] ?? p[2], p[1].toLowerCase() === "actor");
      return;
    }
    if (SEQUENCE_SKIP.test(line)) return;
    const m = MESSAGE.exec(line);
    if (!m) return;
    const from = add(m[1]);
    const to = add(m[4]);
    if (!from || !to) return;
    const arrow = m[2].replace(/^<</, "");
    const head = arrow.endsWith(">>") ? "arrow" : arrow.endsWith("x") ? "cross" : arrow.endsWith(")") ? "open" : "none";
    messages.push({ n: messages.length + 1, from: from.id, to: to.id, label: flat(m[5] ?? ""), dashed: arrow.startsWith("--"), head, self: from.id === to.id, line: i, text: line });
  });
  return { participants, messages };
}

const START = "[*]start";
const END = "[*]end";
const TRANSITION = /^(.+?)\s*-->\s*(.+?)\s*(?::(.*))?$/;
const STATE_SKIP = /^(%%|direction\b|note\b|end note\b|classDef\b|class\b|style\b|accTitle\b|accDescr\b|title\b|--$|\})/i;
const stateId = (s) => unquote(String(s ?? "").replace(/:::[\w-]+$/, "").replace(/<<\w+>>$/, ""));

// A state diagram's states, in the order they appear, and its transitions numbered from 1:
// { states: [{ id, label, lines, kind }], transitions: [{ n, from, to, label, line, text }] }. A
// `[*]` a transition leaves from is the one start, one it enters the one end, whatever composite
// state it is written in; a composite state's braces are read through, its inner states drawn
// beside the others. `state "Label" as Id` names a state, `Id : words` adds a line to its box.
export function parseState(source) {
  const states = [];
  const byId = new Map();
  const add = (id, label = null) => {
    const key = stateId(id);
    if (!key) return null;
    const kind = key === START ? "start" : key === END ? "end" : "state";
    if (!byId.has(key)) {
      const s = { id: key, label: kind === "start" ? "Start" : kind === "end" ? "End" : key, lines: [], kind };
      byId.set(key, s);
      states.push(s);
    }
    if (label) byId.get(key).label = flat(unquote(label));
    return byId.get(key);
  };
  const transitions = [];
  let started = false;
  let note = false;
  String(source ?? "").split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    if (!started) {
      if (line.startsWith("%%")) return;
      started = true;
      if (/^stateDiagram(-v2)?\b/.test(line)) return;
    }
    if (note) {
      if (/^end note\b/i.test(line)) note = false;
      return;
    }
    if (/^note\b/i.test(line) && !line.includes(":")) {
      note = true;
      return;
    }
    if (STATE_SKIP.test(line)) return;
    const named = /^state\s+"([^"]*)"\s+as\s+(\S+?)\s*\{?$/i.exec(line);
    if (named) {
      add(named[2], named[1]);
      return;
    }
    const plain = /^state\s+(\S+?)(\s*<<\w+>>)?\s*\{?$/i.exec(line);
    if (plain) {
      add(plain[1]);
      return;
    }
    const t = TRANSITION.exec(line);
    if (t) {
      const from = add(t[1].trim() === "[*]" ? START : t[1]);
      const to = add(t[2].trim() === "[*]" ? END : t[2]);
      if (!from || !to) return;
      transitions.push({ n: transitions.length + 1, from: from.id, to: to.id, label: flat(t[3] ?? ""), line: i, text: line });
      return;
    }
    const described = /^([^:\s]+)\s*:\s*(.+)$/.exec(line);
    if (described) {
      const s = add(described[1]);
      if (s) s.lines.push(flat(described[2]));
    }
  });
  return { states, transitions };
}

// The graph ./diagram-layout.js lays out for a state diagram: a node per state (Start and End as
// small dashed boxes), an edge per transition with its label, Start forced to the top rank. A
// state a changed transition enters, or leaves when it enters End, is drawn teal.
export function stateGraph(parsed, { changed = new Set() } = {}) {
  const teal = new Set();
  for (const t of parsed?.transitions ?? []) {
    if (!changed.has(t.n)) continue;
    teal.add(t.to === END ? t.from : t.to);
  }
  const nodes = (parsed?.states ?? []).map((s) => (s.kind === "state"
    ? { id: s.id, title: s.label, lines: s.lines.length ? s.lines : undefined, border: teal.has(s.id) ? "teal" : undefined }
    : { id: s.id, title: s.label, border: "dashed", w: 64 }));
  const edges = (parsed?.transitions ?? []).map((t) => ({ id: `t${t.n}`, from: t.from, to: t.to, label: t.label ? `${t.n}  ${clip(t.label, LABEL_CHARS)}` : String(t.n) }));
  const root = (parsed?.states ?? []).some((s) => s.id === START) ? START : null;
  return { nodes, edges, root };
}

// A label longer than this many characters is cut with an ellipsis where it is drawn; the Steps
// tab keeps it whole.
export const LABEL_CHARS = 44;
export function clip(text, max = LABEL_CHARS) {
  const s = String(text ?? "");
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

// Where a sequence diagram is drawn, px at 100%.
export const SEQUENCE = Object.freeze({
  margin: 16,
  headerH: 28,
  headerPad: 10,
  minHeader: 88,
  maxHeader: 160,
  minGap: 120,
  labelPad: 16,
  firstGap: 34,
  row: 42,
  hookW: 26,
  hookH: 14,
  tail: 20,
});

// A sequence diagram laid out: the lane headers across the top, a dashed lifeline under each, and
// each message on its own row, numbered, its label above its line — a self-message as a hook to the
// lane's right with its label beside it. `changed` holds the numbers of the messages the branch
// changes, drawn teal. Answers { width, height, lanes: [{ id, name, actor, x, w, cx }], lifeline:
// { top, bottom }, messages: [{ n, from, to, x1, x2, y, self, dir, dashed, head, teal, label: { x,
// y, w, text, words, full } }] }: `text` the number and the cut words, `words` the cut words
// alone, `full` the label whole; x1 the sender's lifeline, x2 the receiver's, dir 1 when it runs right.
export function sequenceLayout(seq, { changed = new Set() } = {}) {
  const s = SEQUENCE;
  const label = METRICS.label;
  const parts = seq?.participants ?? [];
  const msgs = seq?.messages ?? [];
  const index = new Map(parts.map((p, i) => [p.id, i]));
  const headerW = parts.map((p) => Math.min(s.maxHeader, Math.max(s.minHeader, Math.ceil(textWidth(p.name, 11) + 2 * s.headerPad + 2))));
  const labelW = (m) => Math.ceil(textWidth(`${m.n}  ${clip(m.label)}`, label.size)) + 2 * label.padX;
  // Each gap between neighbouring lanes is wide enough for both headers, for every label of a
  // message across it (a long one shared between the gaps it spans) and for a hook and its label.
  const gaps = parts.slice(1).map((_, i) => Math.max(s.minGap, (headerW[i] + headerW[i + 1]) / 2 + 24));
  let tailRoom = headerW.length ? headerW.at(-1) / 2 : 0;
  for (const m of msgs) {
    const a = index.get(m.from);
    const b = index.get(m.to);
    if (m.self) {
      const need = s.hookW + 6 + labelW(m) + 8;
      if (a < gaps.length) gaps[a] = Math.max(gaps[a], need);
      else tailRoom = Math.max(tailRoom, need);
      continue;
    }
    const lo = Math.min(a, b);
    const span = Math.abs(b - a);
    const each = (labelW(m) + s.labelPad) / span;
    for (let g = lo; g < lo + span; g++) gaps[g] = Math.max(gaps[g], each);
  }
  const lanes = [];
  let cx = s.margin + (headerW[0] ?? 0) / 2;
  parts.forEach((p, i) => {
    if (i > 0) cx += gaps[i - 1];
    lanes.push({ id: p.id, name: p.name, actor: p.actor, x: cx - headerW[i] / 2, w: headerW[i], cx });
  });
  const top = s.margin + s.headerH;
  let y = top + s.firstGap;
  const messages = msgs.map((m) => {
    const a = lanes[index.get(m.from)];
    const b = lanes[index.get(m.to)];
    const w = labelW(m);
    const text = `${m.n}  ${clip(m.label)}`.trim();
    let out;
    if (m.self) {
      out = { x1: a.cx, x2: a.cx, y, dir: 1, label: { x: a.cx + s.hookW + 6, y: y - label.line / 2 + s.hookH / 2, w, text, words: clip(m.label), full: m.label } };
      y += s.row + s.hookH;
    } else {
      const dir = b.cx >= a.cx ? 1 : -1;
      const mid = (a.cx + b.cx) / 2;
      out = { x1: a.cx, x2: b.cx, y, dir, label: { x: mid - w / 2, y: y - label.line - 3, w, text, words: clip(m.label), full: m.label } };
      y += s.row;
    }
    return { n: m.n, from: m.from, to: m.to, self: m.self, dashed: m.dashed, head: m.head, teal: changed.has(m.n), ...out };
  });
  const bottom = y - s.row + s.tail + (msgs.length ? 0 : s.row);
  const right = Math.max(
    lanes.length ? lanes.at(-1).cx + tailRoom : 0,
    ...lanes.map((l) => l.x + l.w),
    ...messages.map((m) => m.label.x + m.label.w),
  );
  return { width: Math.ceil(right + s.margin), height: Math.ceil(bottom + s.margin), lanes, lifeline: { top, bottom }, messages };
}

// The graph ./diagram-layout.js lays out for a class diagram outside a model chapter: the Model
// artboard's (model-view.js's modelGraphOf) — the root in the accent, entities, value objects in
// teal, another context's types dashed, enums as dashed tags.
export const classGraph = (source) => modelGraphOf(parseClassDiagram(source));

// A class relation as one comparable line: its ends, kind, cardinalities and words. A relation the
// merge-base copy has with the same line is not changed, however it was spaced or which side the
// arrow was written on.
const relationText = (r) => [r.from, r.kind, r.to, r.fromCard ?? "", r.toCard ?? "", r.label ?? ""].join(" | ");

// The steps of a drawn block, as the Steps tab lists them: { n, from, to, label, line, text } with
// the participants', states' and nodes' names, a sequence's messages, a state diagram's transitions,
// a flowchart's links (`line` null, `text` as parseFlowchart gives it) or a class diagram's
// relations (its words led by the far end's cardinality, else the relation's kind;
// `line` null, `text` the relation as one comparable line).
export function stepsOf(block) {
  if (block?.kind === "class") {
    return parseClassDiagram(block.source).relations.map((r, i) => ({ n: i + 1, from: r.from, to: r.to, label: relationLabel(r) ?? r.kind, line: null, text: relationText(r) }));
  }
  if (block?.kind === "flow") {
    const flow = parseFlowchart(block.source);
    const name = new Map(flow.nodes.map((n) => [n.id, n.label]));
    return flow.links.map((l) => ({ n: l.n, from: name.get(l.from), to: name.get(l.to), label: l.label, line: null, text: l.text }));
  }
  if (block?.kind === "sequence") {
    const seq = parseSequence(block.source);
    const name = new Map(seq.participants.map((p) => [p.id, p.name]));
    return seq.messages.map((m) => ({ n: m.n, from: name.get(m.from), to: name.get(m.to), label: m.label, line: m.line, text: m.text }));
  }
  if (block?.kind === "state") {
    const st = parseState(block.source);
    const name = new Map(st.states.map((s) => [s.id, s.label]));
    return st.transitions.map((t) => ({ n: t.n, from: name.get(t.from), to: name.get(t.to), label: t.label, line: t.line, text: t.text }));
  }
  return [];
}

const normal = (line) => String(line ?? "").trim().replace(/\s+/g, " ");

// The numbers of a block's steps the session's branch changes: none when `base` is undefined (the
// branch does not change the chapter), every one when it is null (a chapter new on the branch, or
// one whose merge-base copy could not be read), else each step that no block of the same kind in
// the merge-base copy has: the same source line for a message or transition, the same ends, kind,
// cardinalities and words for a class relation, the same ends, line, heads and words for a link.
export function changedSteps(block, base, blocks = null) {
  const steps = stepsOf(block);
  if (base === undefined) return new Set();
  if (base === null) return new Set(steps.map((s) => s.n));
  const before = new Set();
  for (const b of blocks ?? diagramBlocksOf(base)) {
    if (b.kind !== block.kind) continue;
    for (const s of stepsOf(b)) before.add(normal(s.text));
  }
  return new Set(steps.filter((s) => !before.has(normal(s.text))).map((s) => s.n));
}

// The chapters a chapter shares a context with: the same bounded context under domain/, else the
// same devbook folder. Answers the folder's path with a trailing slash.
export function contextOf(path) {
  const parts = String(path ?? "").replace(/\\/g, "/").split("/");
  const at = parts[0] === ".devbook" ? 1 : 0;
  const folder = parts[at];
  if (!folder) return "";
  const deep = folder === "domain" && parts.length > at + 2;
  return `${parts.slice(0, at + (deep ? 2 : 1)).join("/")}/`;
}

// The chapters whose body has a view of its own — a decision or debt record (the Adr artboard)
// and arc42's quality chapter — where a block stays its source.
export const hasOwnView = (path) => /(^|\/)(architecture|arc42)\/(adr|tdr)\//i.test(String(path ?? "")) || /(^|\/)(architecture|arc42)\/10-quality[^/]*\.md$/i.test(String(path ?? ""));

// Whether a text holds a block the tab draws; `model` when it is a model chapter's (drawsBlock).
export const hasDrawnBlock = (markdown, { model = false } = {}) => diagramBlocksOf(markdown).some((b) => drawsBlock(b.kind, { model }));

// Every diagram block in the chapters of `path`'s context, in the order `files` lists them:
// [{ path, index, kind, tag, name, where, drawn }]. `files` are [{ path, markdown }]; the name is
// the heading the block sits under, else its chapter's name, and `where` its chapter's name.
// `drawn` when the tab draws it: a sequence, state, class or flowchart block outside a chapter with a view of
// its own — a class block in a model chapter is its Model artboard's, so its row opens the chapter.
export function contextDiagrams(files, path) {
  const context = contextOf(path);
  if (!context) return [];
  const out = [];
  for (const f of files ?? []) {
    if (!String(f?.path ?? "").startsWith(context)) continue;
    const where = chapterName(f.path);
    const model = modelOf(f.path, f.markdown);
    for (const b of diagramBlocksOf(f.markdown)) {
      out.push({ path: f.path, index: b.index, kind: b.kind, tag: b.tag, name: b.section?.text ?? where, where, drawn: drawsBlock(b.kind, { model }) && !hasOwnView(f.path) });
    }
  }
  return out;
}

// The body split at its drawn blocks: [{ kind: "text", start, end } | { kind: "diagram", block }],
// offsets in the body, an empty text run between two blocks left out; `model` when it is a model
// chapter's, whose class blocks stay text (drawsBlock).
export function segmentsOf(body, blocks = diagramBlocksOf(body), { model = false } = {}) {
  const out = [];
  let at = 0;
  for (const b of blocks.filter((x) => drawsBlock(x.kind, { model }))) {
    if (String(body).slice(at, b.start).trim()) out.push({ kind: "text", start: at, end: b.start });
    out.push({ kind: "diagram", block: b });
    at = b.end;
  }
  if (String(body).slice(at).trim()) out.push({ kind: "text", start: at, end: String(body).length });
  return out;
}
