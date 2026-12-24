// A Mermaid flowchart read for the Devbook tab's Diagram card: its nodes, the subgraph each sits
// in and its links, and the graph ./diagram-layout.js lays out from them. Pure functions, no herdr
// import, so node --test reads it.
//
// The layout runs top to bottom whatever direction the block names, and has no nested frames: a
// node names its innermost subgraph over its title instead. Node shapes and styling are not drawn.

const HEADER = /^(?:flowchart|graph)\b[^\S\n]*(?:TB|TD|BT|RL|LR|[<>^v])?(?![\w-])/;
// Statements that hold no node or link. `end` closes a subgraph and is read before these.
const SKIP = /^(?:direction\s+(?:TB|TD|BT|RL|LR)\s*$|(?:classDef|class|style|linkStyle|click)\s|accTitle\b|accDescr\b)/;
// A node's id: a lone - or = inside it is its own, one that starts a link is not.
const ID = /^(?:[\p{L}\p{N}_.#/$!*+\\'?%]|-(?![-.])|=(?!=))+/u;
// Each shape's opening and the endings it may have, a longer opening before its own prefix.
const SHAPES = [
  ["(((", [")))"]], ["((", ["))"]], ["([", ["])"]], ["[(", [")]"]], ["[[", ["]]"]], ["[/", ["/]", "\\]"]], ["[\\", ["\\]", "/]"]],
  ["{{", ["}}"]], ["[", ["]"]], ["(", [")"]], ["{", ["}"]], [">", ["]"]],
];
// A whole link, and the opening and closing halves of one with its words written between them.
const LINK = /^(?:([<xo])?(--+[->xo]|==+[=>xo]|-\.+-[>xo]?)|(~~~+))/;
const LINK_OPEN = /^([<xo])?(--|==|-\.)/;
const LINK_CLOSE = { "--": /--+[->xo]/, "==": /==+[=>xo]/, "-.": /\.+-[>xo]?/ };

const ENTITIES = { quot: '"', amp: "&", lt: "<", gt: ">", nbsp: " " };
// A label as the lines it is written in: its quotes, Markdown marks and tags dropped, a <br> or a
// written \n a line break.
function linesOf(raw) {
  return String(raw ?? "").trim().replace(/^"([\s\S]*)"$/, "$1").replace(/^`([\s\S]*)`$/, "$1")
    .replace(/<br\s*\/?>|\\n/gi, "\n").replace(/<\/?[a-z][^>]*>/gi, "").replace(/\*\*/g, "")
    .replace(/[&#](quot|amp|lt|gt|nbsp);/g, (_, name) => ENTITIES[name])
    .replace(/&?#(\d{1,6});/g, (_, code) => String.fromCodePoint(Number(code)))
    .split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
}
const flat = (raw) => linesOf(raw).join(" ");

// A node's or link's attributes, `@{ … }`, a } inside quotes left in them.
const ATTRIBUTES = /^@\{(?:"[^"]*"|[^"}])*\}/;
// Whether a statement read so far stops inside a shape's or a link's unquoted words.
function insideWords(s) {
  const bare = s.replace(/"[^"]*"/g, "");
  const count = (re) => (bare.match(re) ?? []).length;
  return count(/[[({]/g) > count(/[\])}]/g) || count(/\|/g) % 2 === 1;
}

// The source's statements, one per line or `;`. A quoted label and `@{ … }` may run over several
// lines; any other quote ends with its line. Front matter, comments and the header are left out.
function statementsOf(source) {
  const text = String(source ?? "").replace(/\r\n?/g, "\n").replace(/^\s*---[^\S\n]*\n[\s\S]*?\n[^\S\n]*---[^\S\n]*(?=\n)/, "")
    .replace(/^[^\S\n]*%%.*$/gm, "").replace(/^[^\S\n]*accDescr\s*\{[^}]*\}/gm, "").trimStart().replace(HEADER, "");
  const out = [];
  let from = 0;
  for (let i = 0; i <= text.length; i++) {
    if (text[i] === '"') {
      const close = text.indexOf('"', i + 1);
      const eol = text.indexOf("\n", i);
      const opensLabel = /[[({|/\\>][^\S\n]*$/.test(text.slice(from, i));
      if (close > 0 && (eol < 0 || close < eol || opensLabel)) i = close;
      continue;
    }
    if (text[i] === "@" && text[i + 1] === "{") {
      i += (ATTRIBUTES.exec(text.slice(i))?.[0].length ?? 1) - 1;
      continue;
    }
    if (i < text.length && text[i] !== "\n" && (text[i] !== ";" || insideWords(text.slice(from, i)))) continue;
    const s = text.slice(from, i).trim();
    if (s) out.push(s);
    from = i + 1;
  }
  return out;
}

// A shape's label at the start of `s`: { label, length }, null when no shape is written there.
function shapeAt(s) {
  if (s.startsWith("@{")) {
    const all = ATTRIBUTES.exec(s)?.[0];
    if (!all) return null;
    const m = /\blabel\s*:\s*("[^"]*"|[^,}\n]+)/.exec(all);
    return { label: m ? m[1] : null, length: all.length };
  }
  for (const [open, closes] of SHAPES) {
    if (!s.startsWith(open)) continue;
    const quoted = /^\s*"[^"]*"\s*/.exec(s.slice(open.length));
    const from = open.length + (quoted ? quoted[0].length : 0);
    const ends = closes.map((c) => ({ c, at: quoted ? (s.startsWith(c, from) ? from : -1) : s.indexOf(c, from) })).filter((e) => e.at >= 0);
    if (!ends.length) continue;
    const { c, at } = ends.reduce((a, b) => (b.at < a.at ? b : a));
    return { label: s.slice(open.length, at), length: at + c.length };
  }
  return null;
}

// The link at the start of `s`: { id, line, head, label, length }, `id` its own (`e1@-->`), empty
// without one, `line` solid, dotted, thick or hidden, `head` end, both or none; null when none is written there.
function linkAt(s) {
  const name = /^([\w-]+)@(?=[-=<~xo])/.exec(s)?.[1] ?? "";
  const at = name ? name.length + 1 : 0;
  const rest = s.slice(at);
  const lineOf = (mark) => (mark.startsWith("==") ? "thick" : mark.startsWith("-.") ? "dotted" : "solid");
  const headOf = (start, end) => (/[>xo]$/.test(end) ? (start ? "both" : "end") : "none");
  const whole = LINK.exec(rest);
  if (whole) {
    if (whole[3]) return { id: name, line: "hidden", head: "none", label: "", length: at + whole[0].length };
    const pipe = /^\s*\|("[^"]*"|[^|]*)\|/.exec(rest.slice(whole[0].length));
    return { id: name, line: lineOf(whole[2]), head: headOf(whole[1], whole[2]), label: pipe ? flat(pipe[1]) : "", length: at + whole[0].length + (pipe?.[0].length ?? 0) };
  }
  const open = LINK_OPEN.exec(rest);
  if (!open) return null;
  const words = rest.slice(open[0].length);
  const close = LINK_CLOSE[open[2]].exec(words);
  if (!close || !words.slice(0, close.index).trim()) return null;
  return { id: name, line: lineOf(open[2]), head: headOf(open[1], close[0]), label: flat(words.slice(0, close.index)), length: at + open[0].length + close.index + close[0].length };
}

// A flowchart's nodes, in the order they are first named, and its links numbered from 1:
// { nodes: [{ id, label, lines, group, frame }], links: [{ n, from, to, label, line, head, text }],
// skipped }. `lines` is the label as written, line by line, and `label` those on one; `group` the
// label of the innermost subgraph the node is in, null outside one; `frame` true for a subgraph a
// link names as its end; `text` the link as one comparable line; `skipped` the statements that
// could not be read whole.
export function parseFlowchart(source) {
  const nodes = new Map();
  const frames = new Map(); // subgraph id → { lines, group }
  const links = [];
  const linkIds = new Set();
  const skipped = [];
  const stack = [];
  const add = (id, label) => {
    if (!nodes.has(id)) nodes.set(id, { id, lines: [id], group: null, frame: false });
    const node = nodes.get(id);
    if (label != null) node.lines = linesOf(label).length ? linesOf(label) : [id];
    node.group ??= stack.at(-1) ?? null;
    return id;
  };
  for (const statement of statementsOf(source)) {
    if (statement === "end") {
      stack.pop();
      continue;
    }
    if (SKIP.test(statement)) continue;
    const attributed = /^([\w-]+)@\{/.exec(statement);
    if (attributed && linkIds.has(attributed[1])) continue;
    const sub = /^subgraph\b\s*([\s\S]*)$/.exec(statement);
    if (sub) {
      const id = ID.exec(sub[1])?.[0] ?? "";
      const shape = id ? shapeAt(sub[1].slice(id.length).trimStart()) : null;
      const lines = linesOf(shape?.label ?? sub[1]);
      frames.set(shape ? id : flat(sub[1]), { lines, group: stack.at(-1) ?? null });
      stack.push(lines.join(" ") || null);
      continue;
    }
    let rest = statement;
    let before = null; // the nodes left of the link being read
    let link = null;
    while (rest) {
      const side = [];
      for (;;) {
        const id = ID.exec(rest)?.[0];
        if (!id) break;
        rest = rest.slice(id.length);
        let label = null;
        for (let shape = shapeAt(rest); shape; shape = shapeAt(rest)) {
          label = shape.label ?? label;
          rest = rest.slice(shape.length);
        }
        rest = rest.replace(/^:::[\w-]+/, "").trimStart();
        side.push(add(id, label));
        if (!rest.startsWith("&")) break;
        rest = rest.slice(1).trimStart();
      }
      if (!side.length) break;
      if (link && link.line !== "hidden") {
        for (const from of before) {
          for (const to of side) {
            links.push({ n: links.length + 1, from, to, label: link.label, line: link.line, head: link.head, text: [from, link.line, link.head, to, link.label].join(" | ") });
          }
        }
      }
      before = side;
      link = rest ? linkAt(rest) : null;
      if (!link) break;
      if (link.id) linkIds.add(link.id);
      rest = rest.slice(link.length).trimStart();
      if (!rest) rest = " "; // a link with no far end is not read whole
    }
    if (rest) skipped.push(statement);
  }
  for (const node of nodes.values()) {
    const frame = frames.get(node.id);
    if (frame) Object.assign(node, { lines: frame.lines.length ? frame.lines : [node.id], group: frame.group, frame: true });
    node.label = node.lines.join(" ");
  }
  return { nodes: [...nodes.values()], links, skipped };
}

// The largest flowchart laid out: the layout runs while the pane renders, and past this it would
// hold the window for seconds.
const MAX_NODES = 200;
const MAX_LINKS = 300;
// Why a flowchart is shown as its source rather than drawn, in words for the card; null when it is
// drawn. One not read whole is not drawn, since the drawing would leave parts out unsaid.
export function notDrawn(flow) {
  const n = flow.skipped.length;
  if (n) return `Not drawn: ${n} ${n === 1 ? "statement" : "statements"} could not be read.`;
  if (!flow.nodes.length) return "Not drawn: it holds no node.";
  if (flow.nodes.length > MAX_NODES || flow.links.length > MAX_LINKS) return `Not drawn: too large, with ${flow.nodes.length} nodes and ${flow.links.length} links.`;
  return null;
}

// The most characters a box's line holds at the layout's widest box.
const WRAP = 38;
function wrap(line) {
  const out = [""];
  for (const word of line.split(" ")) {
    const next = out.at(-1) ? `${out.at(-1)} ${word}` : word;
    if (next.length <= WRAP || !out.at(-1)) out[out.length - 1] = next;
    else out.push(word);
  }
  return out;
}

// The graph ./diagram-layout.js lays out for a flowchart: a box per node, its label's first line
// the title and the rest its body, under its subgraph's name; a subgraph a link names a dashed
// box; a connector per link. A node a changed link enters is drawn teal. `clip` shortens a link's
// words where they are drawn.
export function flowGraph(flow, { changed = new Set(), clip = (s) => s } = {}) {
  const teal = new Set((flow?.links ?? []).filter((l) => changed.has(l.n)).map((l) => l.to));
  const nodes = (flow?.nodes ?? []).map((n) => {
    const [title, ...lines] = n.lines.flatMap(wrap);
    return { id: n.id, title, lines: lines.length ? lines : undefined, stereotype: n.group ?? undefined, border: teal.has(n.id) ? "teal" : n.frame ? "dashed" : undefined };
  });
  const edges = (flow?.links ?? []).map((l) => ({
    id: `l${l.n}`, from: l.from, to: l.to, label: l.label ? clip(l.label) : undefined,
    arrow: l.head !== "none", both: l.head === "both", dashed: l.line === "dotted",
  }));
  return { nodes, edges, root: null };
}
