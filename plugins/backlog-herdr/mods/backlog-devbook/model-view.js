// The Devbook tab's view of a domain model chapter (design artboard Model): a `type: model`
// chapter's Mermaid classDiagram read into classes and relations, laid out as a graph for the
// diagram surface; its `## Fields` groups with their field counts and how many of the invariants
// they link to are enforced; and the matching invariants page's invariants. Pure functions, no
// herdr import, so node --test reads them; model-artboard.js reads the invariants pages and draws
// what they answer on ./diagram-view.js through ./diagram-layout.js.

import { state as stateInk, colors } from "./backlog-theme.js";
import { rulesOf } from "./delivery-state.js";
import { headingsOf, sectionSpan, unfenced } from "./devbook-source.js";
import { plainText } from "./requirement-view.js";

// How many of a root's members its box lists before "+ N fields".
export const ROOT_MEMBERS = 4;

// The box edge each kind of class is drawn with: a root in the accent, an entity on a solid
// edge, a value object in teal, any other stereotype on a solid edge, and a class with none — a
// type another context owns — dashed. An enum is no box: it is a dashed tag.
export const KINDS = Object.freeze({
  root: Object.freeze({ border: "accent" }),
  entity: Object.freeze({ border: "solid" }),
  value: Object.freeze({ border: "teal" }),
  other: Object.freeze({ border: "solid" }),
  foreign: Object.freeze({ border: "dashed" }),
});

// The relation arrows a classDiagram writes, longest first, each read as { kind, reversed, twoWay }:
// `reversed` when the arrow's whole (or source) is its right-hand class; `twoWay` when both ends
// carry the same mark, so neither is the source. Inheritance puts the parent above the child.
const ARROWS = [
  ["<-->", "association", false, true], ["<..>", "dependency", false, true], ["*--*", "composition", false, true], ["o--o", "aggregation", false, true],
  ["<|--", "inheritance", false], ["--|>", "inheritance", true], ["<|..", "realization", false], ["..|>", "realization", true],
  ["*--", "composition", false], ["--*", "composition", true], ["o--", "aggregation", false], ["--o", "aggregation", true],
  ["-->", "association", false], ["<--", "association", true], ["..>", "dependency", false], ["<..", "dependency", true],
  ["--", "link", false], ["..", "dashed", false],
];
// A class name, its generic written between tildes and nested as List~List~int~~.
const NAME = "[A-Za-z_]\\w*(?:~[\\w., ~\\[\\]?]*~)?";
const RELATION_LEFT = new RegExp(`^(${NAME})\\s*(?:"([^"]*)")?\\s*$`);
const RELATION_RIGHT = new RegExp(`^\\s*(?:"([^"]*)")?\\s*(${NAME})\\s*(?::\\s*(.*))?$`);

// A relation line split at its arrow: [, left, leftCard, arrow, rightCard, right, label], or null.
// The arrow is found by plain string comparison, rightmost position first and the longest arrow
// at each, so the left class keeps the longest name it can (`Foo--Bar` is Foo, not Fo with o--).
function relationOf(line) {
  for (let i = line.length - 1; i > 0; i -= 1) {
    for (const [arrow] of ARROWS) {
      if (!line.startsWith(arrow, i)) continue;
      const l = RELATION_LEFT.exec(line.slice(0, i));
      const r = l && RELATION_RIGHT.exec(line.slice(i + arrow.length));
      if (r) return [line, l[1], l[2], arrow, r[1], r[2], r[3]];
    }
  }
  return null;
}
const CLASS_OPEN = new RegExp(`^class\\s+(${NAME})(?::::\\w+)?(?:\\s*\\[[^\\]]*\\])?\\s*(\\{)?\\s*(?:\\}\\s*)?$`);
const ANNOTATION = new RegExp(`^<<\\s*([^>]+?)\\s*>>\\s*(${NAME})?\\s*$`);
const MEMBER_LINE = new RegExp(`^(${NAME})\\s*:\\s*(.+)$`);

const idOf = (name) => String(name).replace(/~.*$/s, "");

// Tilde generics as angle brackets, nested ones included: List~List~int~~ is List<List<int>>. A
// tilde between a word and what opens one starts a generic; any other inside one ends it.
export function generic(text) {
  const s = String(text);
  let out = "";
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== "~") {
      out += s[i];
      continue;
    }
    if (/\w/.test(s[i - 1] ?? "") && /[\w[]/.test(s[i + 1] ?? "")) {
      depth++;
      out += "<";
    } else if (depth > 0) {
      depth--;
      out += ">";
    } else out += "~";
  }
  return out;
}

// A mermaid block's text without the `---` frontmatter it may open with (a title, a config).
function withoutFrontmatter(text) {
  const lines = String(text ?? "").split(/\r?\n/);
  const first = lines.findIndex((l) => l.trim());
  if (first < 0 || lines[first].trim() !== "---") return lines.join("\n");
  const close = lines.findIndex((l, i) => i > first && l.trim() === "---");
  return close < 0 ? lines.join("\n") : lines.slice(close + 1).join("\n");
}

// The kind a stereotype names; "foreign" for a class with none.
export function kindOf(stereotype) {
  const s = String(stereotype ?? "").trim().toLowerCase();
  if (!s) return "foreign";
  if (s === "aggregate root" || s === "aggregateroot" || s === "root") return "root";
  if (s === "entity") return "entity";
  if (s === "value object" || s === "valueobject" || s === "value") return "value";
  if (s === "enumeration" || s === "enum") return "enum";
  return "other";
}

// A member as the box shows it: a field `+Type name` as `name : Type`, generics in angle
// brackets; a method, an enum value or anything else as written, its visibility mark dropped.
export function memberText(raw) {
  const text = generic(String(raw ?? "").trim().replace(/^[+\-#~]\s*/, "")).replace(/[$*]$/, "").trim();
  if (!text || text.includes("(") || text.includes(":")) return text;
  // The name is the last word; the type all before it, one word once its generic is set aside, so
  // Map<K, List<V>> index reads index : Map<K, List<V>>.
  const cut = text.search(/\s\S+$/);
  if (cut < 0) return text;
  const type = text.slice(0, cut).trim();
  const name = text.slice(cut).trim();
  const open = type.indexOf("<");
  const bare = open < 0 ? type : type.slice(0, open) + type.slice(type.lastIndexOf(">") + 1);
  if (/\s/.test(bare)) return text;
  return `${name} : ${type}`;
}

// The text of a chapter's class diagram: the `mermaid` block under its Model diagram heading, else
// the first `mermaid` block that opens `classDiagram`; null when it has none.
export function classDiagramOf(markdown) {
  const lines = String(markdown ?? "").split(/\r?\n/);
  // The headings outside every fence, so a heading inside an example block is not one.
  const headings = headingsOf(markdown);
  const headingAt = (i) => headings.filter((h) => h.line <= i).at(-1)?.slug ?? null;
  const blocks = [];
  for (let i = 0; i < lines.length; i++) {
    // Every fenced block is read whole, so a mermaid fence inside another block is an example.
    const open = /^\s*(`{3,}|~{3,})\s*(\S*)/.exec(lines[i]);
    if (!open) continue;
    const body = [];
    let j = i + 1;
    for (; j < lines.length; j++) {
      const close = /^\s*(`{3,}|~{3,})\s*$/.exec(lines[j]);
      if (close && close[1][0] === open[1][0] && close[1].length >= open[1].length) break;
      body.push(lines[j]);
    }
    if (open[2].toLowerCase() === "mermaid") blocks.push({ heading: headingAt(i + 1), text: withoutFrontmatter(body.join("\n")) });
    i = j;
  }
  const isClass = (b) => /^\s*classDiagram\b/m.test(b.text.split("\n").find((l) => l.trim() && !l.trim().startsWith("%%")) ?? "");
  const classes = blocks.filter(isClass);
  return (classes.find((b) => b.heading === "model-diagram") ?? classes[0])?.text ?? null;
}

// A classDiagram's classes and relations: { classes: [{ id, stereotype, kind, members, declared }],
// relations: [{ from, to, kind, fromCard, toCard, label }] }, in the order written. `from` is the
// whole of a composition or aggregation, the source of an association or dependency, and the parent
// of an inheritance, whichever side the arrow was written on. A class only a relation names is
// added, undeclared, as another context's type.
export function parseClassDiagram(source) {
  const classes = new Map();
  const relations = [];
  const classOf = (name) => {
    const id = idOf(name);
    if (!classes.has(id)) classes.set(id, { id, stereotype: null, kind: "foreign", members: [], declared: false });
    return classes.get(id);
  };
  let open = null;
  for (const raw of withoutFrontmatter(source).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("%%") || /^classDiagram\b/.test(line) || /^direction\b/.test(line)) continue;
    if (open) {
      if (line === "}") { open = null; continue; }
      const a = ANNOTATION.exec(line);
      if (a && !a[2]) {
        open.stereotype = a[1];
        open.kind = kindOf(a[1]);
        continue;
      }
      open.members.push(line);
      continue;
    }
    const c = CLASS_OPEN.exec(line);
    if (c) {
      const cls = classOf(c[1]);
      cls.declared = true;
      if (c[2] && !/\}\s*$/.test(line)) open = cls;
      continue;
    }
    const a = ANNOTATION.exec(line);
    if (a && a[2]) {
      const cls = classOf(a[2]);
      cls.stereotype = a[1];
      cls.kind = kindOf(a[1]);
      continue;
    }
    const r = relationOf(line);
    if (r) {
      const [, left, leftCard, arrow, rightCard, right, label] = r;
      const [, kind, reversed, twoWay = false] = ARROWS.find(([x]) => x === arrow);
      classOf(left);
      classOf(right);
      const ends = reversed
        ? { from: idOf(right), to: idOf(left), fromCard: rightCard ?? null, toCard: leftCard ?? null }
        : { from: idOf(left), to: idOf(right), fromCard: leftCard ?? null, toCard: rightCard ?? null };
      relations.push({ ...ends, kind, label: label?.trim() || null, ...(twoWay ? { twoWay } : {}) });
      continue;
    }
    const m = MEMBER_LINE.exec(line);
    if (m) {
      const cls = classOf(m[1]);
      cls.declared = true;
      cls.members.push(m[2].trim());
    }
  }
  return { classes: [...classes.values()], relations };
}

// A relation's label as its connector shows it: the far end's cardinality, then its words.
export const relationLabel = (r) => [r.toCard, r.label].filter(Boolean).join("  ") || null;

// The graph ./diagram-layout.js lays out: every class but an enum as a box — each aggregate root
// in the accent with its first ROOT_MEMBERS members and "+ N fields" (then "+ N methods" for the
// operations among the rest), the first root forced to
// the top — every relation between two boxes as an edge labelled with its cardinality and words,
// an arrow on a one-way association or dependency only — the surface draws one head, so a two-way
// relation goes without — and each enum a dashed tag.
export function modelGraphOf(diagram) {
  const boxes = (diagram?.classes ?? []).filter((c) => c.kind !== "enum");
  const ids = new Set(boxes.map((c) => c.id));
  const nodes = boxes.map((c) => {
    const k = KINDS[c.kind] ?? KINDS.other;
    const node = { id: c.id, title: c.id, border: k.border };
    if (c.stereotype) node.stereotype = `«${c.stereotype}»`;
    if (c.kind === "root") {
      const shown = c.members.slice(0, ROOT_MEMBERS).map(memberText);
      const rest = c.members.slice(ROOT_MEMBERS);
      const methods = rest.filter((m) => m.includes("(")).length;
      const fields = rest.length - methods;
      const more = [];
      if (fields) more.push({ text: `+ ${fields} field${fields === 1 ? "" : "s"}`, muted: true });
      if (methods) more.push({ text: `+ ${methods} method${methods === 1 ? "" : "s"}`, muted: true });
      node.lines = [...shown, ...more];
    }
    return node;
  });
  const edges = (diagram?.relations ?? [])
    .filter((r) => ids.has(r.from) && ids.has(r.to))
    .map((r, i) => ({ id: `r${i}`, from: r.from, to: r.to, label: relationLabel(r), arrow: !r.twoWay && (r.kind === "association" || r.kind === "dependency") }));
  const root = boxes.find((c) => c.kind === "root")?.id ?? null;
  const tags = (diagram?.classes ?? []).filter((c) => c.kind === "enum").map((c) => c.id);
  return { nodes, edges, root, tags };
}

const dirOf = (path) => String(path).replace(/\\/g, "/").split("/").slice(0, -1).join("/");

// A link target resolved against the chapter's folder: `../x/y.md#a` from .devbook/domain/work/
// is .devbook/domain/x/y.md, anchor "a". Null for an absolute URL.
export function resolveLink(fromPath, href) {
  const raw = String(href ?? "").trim();
  if (!raw || /^[a-z][a-z0-9+.-]*:/i.test(raw)) return null;
  const [file, anchor = ""] = raw.split("#");
  if (!file) return { path: String(fromPath).replace(/\\/g, "/"), anchor };
  const parts = file.startsWith("/") ? [] : dirOf(fromPath).split("/").filter(Boolean);
  for (const p of file.replace(/^\//, "").split("/")) {
    if (p === "..") parts.pop();
    else if (p && p !== ".") parts.push(p);
  }
  return { path: parts.join("/"), anchor };
}

// The invariants page beside a model chapter: model.md → domain.invariants.md,
// model.<aggregate>.md → domain.<aggregate>.invariants.md, in the same folder.
export function invariantsPageOf(path) {
  const p = String(path).replace(/\\/g, "/");
  const m = /^(.*\/)?model(\.[^/]+)?\.md$/i.exec(p);
  return m ? `${m[1] ?? ""}domain${m[2] ?? ""}.invariants.md` : null;
}

const BULLET = /^\s*[-*+]\s+(.*)$/;
const LINK = /\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g;

// The field names a bullet defines: the backticked names before its " — ", or, with no " — ",
// the backticked name it opens with; none for a bullet that defines no field.
function fieldNamesOf(text) {
  const parts = text.split(/\s+[—–]\s+/);
  if (parts.length > 1) return [...parts[0].matchAll(/`([^`]+)`/g)].map((m) => m[1].trim()).filter(Boolean);
  const lead = /^`([^`]+)`/.exec(text);
  return lead ? [lead[1]] : [];
}

// The `## Fields` groups of a model chapter: [{ name, anchor, question, fields: [{ names, meaning }],
// rules: [{ path, anchor }] }], one per `###` under it. `question` is the group's first paragraph,
// `rules` every invariants page link its bullets carry, once each.
export function fieldGroupsOf(path, markdown) {
  const lines = String(markdown ?? "").split(/\r?\n/);
  const headings = headingsOf(markdown);
  const at = headings.findIndex((h) => h.level === 2 && h.slug === "fields");
  if (at < 0) return [];
  const groups = [];
  for (let i = at + 1; i < headings.length && headings[i].level > 2; i++) {
    const h = headings[i];
    if (h.level !== 3) continue;
    const { start, end } = sectionSpan(headings, i, lines.length);
    const fields = [];
    const rules = [];
    const seen = new Set();
    const prose = [];
    // A bullet is read once it ends, with the lines it wraps onto, so a `Rules:` link on a
    // continuation line counts.
    let bullet = null;
    const close = () => {
      if (bullet === null) return;
      const text = bullet;
      bullet = null;
      const names = fieldNamesOf(text);
      if (names.length) {
        const meaning = text.split(/\s+[—–]\s+/).slice(1).join(" — ");
        fields.push({ names, meaning: plainText(meaning.replace(/\s*Rules:.*$/s, "")) });
      }
      for (const [, , href] of text.matchAll(LINK)) {
        const target = resolveLink(path, href);
        if (!target || !/invariants\.md$/i.test(target.path) || !target.anchor) continue;
        const key = `${target.path}#${target.anchor}`;
        if (!seen.has(key)) { seen.add(key); rules.push(target); }
      }
    };
    for (const line of unfenced(lines.slice(start, end))) {
      const b = BULLET.exec(line);
      if (b) {
        close();
        bullet = b[1].trim();
      } else if (bullet !== null && line.trim() && !/^\s*#/.test(line)) bullet = `${bullet} ${line.trim()}`;
      else {
        close();
        if (!fields.length && !/^\s*#/.test(line)) prose.push(line);
      }
    }
    close();
    const question = plainText(prose.join("\n").trim().split(/\n\s*\n/)[0] ?? "");
    groups.push({ name: h.text, anchor: h.slug, question, fields, rules });
  }
  return groups;
}

// The invariants of an invariants page's Markdown: [{ title, anchor, within, enforcedAt, built,
// section }], `section` the nearest heading over it.
export function invariantsOf(markdown) {
  const headings = headingsOf(markdown);
  const bySlug = new Map(headings.map((h) => [h.slug, h.text]));
  return rulesOf(markdown).filter((r) => r.kind === "invariant").map((r) => ({
    title: r.title, anchor: r.anchor, within: r.within, enforcedAt: r.enforcedAt, built: r.built,
    section: bySlug.get(r.within.at(-1)) ?? null,
  }));
}

// The invariants a group's links name on the pages read (`pages`: Map path → invariantsOf):
// a link to an invariant names it, a link to a heading every invariant under it.
export function groupInvariants(group, pages) {
  const named = new Map();
  for (const { path, anchor } of group.rules ?? []) {
    const rules = pages.get(path) ?? [];
    for (const r of rules) {
      if (r.anchor === anchor || r.within.includes(anchor)) named.set(`${path}#${r.anchor}`, r);
    }
  }
  const rules = [...named.values()];
  const enforced = rules.filter((r) => r.built).length;
  return { total: rules.length, enforced, open: rules.length - enforced };
}

// A group's invariant tally as its row shows it: all enforced in green, any open in amber, none
// linked as a dim dash.
export function tallyLabel({ total, enforced, open }) {
  if (!total) return { text: "—", ink: colors.textDisabled };
  if (!open) return { text: `${enforced} enforced`, ink: stateInk.done };
  return { text: `${enforced}/${total} enforced · ${open} open`, ink: stateInk.needsYou };
}

// Whether a chapter opens as the Model artboard: its own meta says `type: model`.
export const isModelChapter = (model) => String(model?.meta?.type ?? "").trim().toLowerCase() === "model";

// Everything the Model artboard shows: { diagram, graph, groups, fieldCount, invariants }.
// `pages` are the invariants pages read, [{ path, markdown }], the matching one first; `invariants`
// is that page's: { path, rules, enforced, total } (path null when it was not read).
export function modelViewOf(path, markdown, { pages = [] } = {}) {
  const source = classDiagramOf(markdown);
  const diagram = source === null ? null : parseClassDiagram(source);
  const read = new Map((pages ?? []).filter((p) => p && p.markdown !== null && p.markdown !== undefined).map((p) => [p.path, invariantsOf(p.markdown)]));
  const groups = fieldGroupsOf(path, markdown).map((g) => ({ ...g, tally: groupInvariants(g, read) }));
  const matching = invariantsPageOf(path);
  const rules = matching && read.has(matching) ? read.get(matching) : null;
  return {
    diagram,
    graph: diagram ? modelGraphOf(diagram) : null,
    groups,
    fieldCount: groups.reduce((n, g) => n + g.fields.reduce((m, f) => m + f.names.length, 0), 0),
    invariants: {
      path: rules ? matching : null,
      rules: rules ?? [],
      total: rules?.length ?? 0,
      enforced: rules?.filter((r) => r.built).length ?? 0,
    },
  };
}

// The invariants pages a model chapter's view reads: the matching page, then each other page its
// Fields groups link to.
export function pagesToRead(path, markdown) {
  const out = [];
  const add = (p) => { if (p && !out.includes(p)) out.push(p); };
  add(invariantsPageOf(path));
  for (const g of fieldGroupsOf(path, markdown)) for (const r of g.rules) add(r.path);
  return out;
}
