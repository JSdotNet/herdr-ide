// The C4 reading view's model (design artboard C4): the Structurizr DSL the repository keeps —
// `workspace.dsl` of the architecture folder and the files it `!include`s, the generated ones under
// `c4/generated/` among them — read into elements, relationships and views; the graph each level
// draws, its focused element's boundary dashed around its children; each element's delivery state;
// and the chapters that document it. Pure functions, no herdr import, so node --test reads it;
// ./c4-artboard.js reads the files and draws what these answer.
//
//   parseWorkspace(files, entry)  { elements: Map(id → element), relationships, views }
//   c4Diagram(model, level, focus, { states })  { scope, diagram, edges, empty }
//   elementStates(model, { codePaths, existing, changed })  Map(id → built | building | planned)
//   documentedBy(id, chapters)  the chapter paths whose `c4` names the element
//   codeViewOf(model, id)  the generated image view that draws the element's code, its Mermaid path
//
// An element is { id, kind, name, description, technology, tags, parent }: `id` the hierarchical
// identifier (`backlog.desktop.work`), `kind` person, softwareSystem, container or component.

import { LAYOUT, boxWidth, layoutGraph } from "./diagram-layout.js";
import { boundsOf, boxHeight } from "./diagram.js";

// Where a repository keeps the workspace, today's folder name first, then its older one.
export const WORKSPACES = Object.freeze([".devbook/architecture/workspace.dsl", ".devbook/arc42/workspace.dsl"]);

// The level switch, in its order; ./c4-code.js draws Code.
export const LEVELS = Object.freeze([
  Object.freeze({ key: "context", label: "Context", noun: "context" }),
  Object.freeze({ key: "containers", label: "Containers", noun: "containers" }),
  Object.freeze({ key: "components", label: "Components", noun: "components" }),
  Object.freeze({ key: "code", label: "Code", noun: "code" }),
]);

const ELEMENT_KINDS = new Set(["person", "softwareSystem", "container", "component"]);
// The strings each element keyword takes after its name and description.
const STRINGS = { person: ["tags"], softwareSystem: ["tags"], container: ["technology", "tags"], component: ["technology", "tags"] };
const VIEW_KINDS = new Set(["systemContext", "container", "component", "dynamic", "deployment", "image", "systemLandscape", "filtered", "custom"]);
// The level a structural view opens at.
const VIEW_LEVELS = { systemContext: "context", systemLandscape: "context", container: "containers", component: "components", image: "code" };

const slash = (p) => String(p ?? "").replace(/\\/g, "/");
const dirOf = (p) => slash(p).split("/").slice(0, -1).join("/");
const listOf = (value) => (Array.isArray(value) ? value : typeof value === "string" && value.trim() ? [value.trim()] : [])
  .map((v) => String(v).trim()).filter(Boolean);

// A path joined to a folder, `.` and `..` resolved.
export function joinPath(dir, rel) {
  const out = [];
  for (const part of [...slash(dir).split("/"), ...slash(rel).split("/")]) {
    if (!part || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return out.join("/");
}

// A line's tokens: quoted strings (escapes kept as the character), braces, and bare words.
export function tokensOf(line) {
  const out = [];
  const re = /"((?:[^"\\]|\\.)*)"|([{}])|([^\s"{}]+)/g;
  let m;
  while ((m = re.exec(line))) {
    if (m[1] !== undefined) out.push({ s: m[1].replace(/\\(.)/g, "$1") });
    else if (m[2]) out.push({ b: m[2] });
    else out.push({ w: m[3] });
  }
  return out;
}

// Where `/*` first opens outside a quoted string at or after `from`, -1 when it does not.
function commentAt(line, from = 0) {
  let quoted = false;
  for (let i = from; i < line.length - 1; i++) {
    const c = line[i];
    if (quoted && c === "\\") { i++; continue; }
    if (c === "\"") quoted = !quoted;
    else if (!quoted && c === "/" && line[i + 1] === "*") return i;
  }
  return -1;
}

// The DSL's lines with `/* … */`, `//` and `#` comments taken out; a block comment may follow a
// string on its line, and one line may hold several.
function linesOf(text) {
  const out = [];
  let block = false;
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    let line = raw;
    if (block) {
      const end = line.indexOf("*/");
      if (end === -1) continue;
      line = line.slice(end + 2);
      block = false;
    }
    for (let open = commentAt(line); open !== -1; open = commentAt(line, open)) {
      const close = line.indexOf("*/", open + 2);
      if (close === -1) { block = true; line = line.slice(0, open); break; }
      line = line.slice(0, open) + line.slice(close + 2);
    }
    const t = line.trim();
    if (!t || t.startsWith("#") || t.startsWith("//")) continue;
    out.push(line);
  }
  return out;
}

// The paths a DSL file includes, relative to the repository root, in order.
export function includesOf(text, path) {
  const out = [];
  for (const line of linesOf(text)) {
    const tokens = tokensOf(line);
    if (tokens[0]?.w === "!include" && tokens[1]) out.push(joinPath(dirOf(path), tokens[1].w ?? tokens[1].s));
  }
  return out;
}

// The workspace read: `files` maps a repository-relative path to its text, the entry's includes
// among them (one missing is skipped). Deployment environments are skipped; groups add nothing to
// an identifier, as `!identifiers hierarchical` reads them.
export function parseWorkspace(files, entry = null) {
  const text = (p) => (files instanceof Map ? files.get(p) : files?.[p]);
  entry ??= WORKSPACES.find((p) => typeof text(p) === "string") ?? WORKSPACES[0];
  const elements = new Map();
  const relationships = [];
  const views = [];
  const stack = [];
  const top = () => stack.at(-1) ?? null;
  const owner = () => [...stack].reverse().find((f) => f.kind === "element")?.id ?? null;
  const resolve = (ref) => {
    if (!ref) return null;
    if (elements.has(ref)) return ref;
    const at = owner();
    if (ref === "this") return at;
    // A name relative to the element whose block it is in, then to each one above it.
    for (let p = at; p; p = elements.get(p)?.parent ?? null) if (elements.has(`${p}.${ref}`)) return `${p}.${ref}`;
    return ref;
  };
  const seen = new Set();

  const read = (path) => {
    if (seen.has(path)) return;
    seen.add(path);
    for (const line of linesOf(text(path))) {
      const tokens = tokensOf(line);
      if (tokens.length === 0) continue;
      const opens = tokens.at(-1)?.b === "{";
      const frame = top();
      if (frame?.kind === "skip") {
        for (const t of tokens) if (t.b === "{") stack.push({ kind: "skip" }); else if (t.b === "}") stack.pop();
        continue;
      }
      if (tokens.length === 1 && tokens[0].b === "}") { stack.pop(); continue; }
      const [a, b] = tokens;
      if (a.w === "!include") {
        if (b) read(joinPath(dirOf(path), b.w ?? b.s));
        continue;
      }
      if (a.w?.startsWith("!") && a.w !== "!element") continue;
      const strings = tokens.filter((t) => t.s !== undefined).map((t) => t.s);

      if (frame?.kind === "views" && VIEW_KINDS.has(a.w)) {
        const scope = b?.w ?? null;
        let key = null;
        let title = null;
        if (a.w === "image") key = tokens[2]?.w ?? tokens[2]?.s ?? null;
        else if (a.w === "deployment") { key = strings[1] ?? null; title = strings[2] ?? null; } else { key = strings[0] ?? null; title = strings[1] ?? null; }
        const view = { kind: a.w, scope, key, title, exclude: [], excludeRelationships: [] };
        if (key) views.push(view);
        if (opens) stack.push({ kind: "view", view });
        continue;
      }
      if (frame?.kind === "view") {
        if (a.w === "title" && strings[0]) frame.view.title = strings[0];
        if (a.w === "exclude") {
          const refs = tokens.slice(1).map((t) => t.w ?? t.s).filter(Boolean);
          // `exclude a -> b` drops a relationship, `*` either end; otherwise each word is an element.
          if (refs.length === 3 && refs[1] === "->") frame.view.excludeRelationships.push({ from: refs[0], to: refs[2] });
          else frame.view.exclude.push(...refs);
        }
        // An image view's generated Mermaid, relative to the file that names it.
        if (a.w === "mermaid" && (strings[0] ?? b?.w)) frame.view.source = joinPath(dirOf(path), strings[0] ?? b.w);
        if (opens) stack.push({ kind: "skip" });
        continue;
      }
      if (a.w === "!element" && b) {
        if (opens) stack.push({ kind: "element", id: resolve(b.w ?? b.s) });
        continue;
      }
      // name = keyword "Name" "Description" …
      if (b?.w === "=" && ELEMENT_KINDS.has(tokens[2]?.w)) {
        const kind = tokens[2].w;
        const parent = owner();
        const id = parent ? `${parent}.${a.w}` : a.w;
        const [name = a.w, description = "", ...rest] = strings;
        const extra = Object.fromEntries(STRINGS[kind].map((k, i) => [k, rest[i] ?? ""]));
        elements.set(id, {
          id, kind, name, description, technology: extra.technology ?? "",
          tags: String(extra.tags ?? "").split(",").map((x) => x.trim()).filter(Boolean), parent, order: elements.size,
        });
        if (opens) stack.push({ kind: "element", id });
        continue;
      }
      // a -> b "Description" "Technology"
      if (b?.w === "->" && tokens[2]?.w) {
        relationships.push({ from: resolve(a.w), to: resolve(tokens[2].w), description: strings[0] ?? "", technology: strings[1] ?? "" });
        // A relationship's own block (its tags, its properties) adds nothing here.
        if (opens) stack.push({ kind: "skip" });
        continue;
      }
      // -> b "Description" inside an element's block: the element is the source.
      if (a.w === "->" && b?.w && owner()) {
        relationships.push({ from: owner(), to: resolve(b.w), description: strings[0] ?? "", technology: strings[1] ?? "" });
        if (opens) stack.push({ kind: "skip" });
        continue;
      }
      if (frame?.kind === "element") {
        const el = elements.get(frame.id);
        if (el && a.w === "tags") el.tags.push(...strings.flatMap((s) => s.split(",").map((x) => x.trim())).filter(Boolean));
        if (el && a.w === "description" && strings[0]) el.description = strings[0];
        if (el && a.w === "technology" && strings[0]) el.technology = strings[0];
      }
      if (!opens) continue;
      if (a.w === "workspace" || a.w === "model") stack.push({ kind: a.w });
      else if (a.w === "views") stack.push({ kind: "views" });
      else if (a.w === "group") stack.push({ kind: "group" });
      else stack.push({ kind: "skip" });
    }
  };
  read(slash(entry));
  return {
    elements,
    relationships: relationships.filter((r) => elements.has(r.from) && elements.has(r.to)),
    views,
  };
}

const childrenOf = (model, id) => [...model.elements.values()].filter((e) => e.parent === id).sort((x, y) => x.order - y.order);

// Each ancestor of an element, itself first.
function lineOf(model, id) {
  const out = [];
  for (let at = id; at && model.elements.has(at); at = model.elements.get(at).parent) out.push(at);
  return out;
}

const isExternal = (e) => e?.tags?.some((t) => t.toLowerCase() === "external") ?? false;

// The software system a level is drawn for: the focus's own when it has containers, else the
// first that has.
export function systemOf(model, focus) {
  const top = lineOf(model, focus).at(-1);
  const has = (id) => model.elements.get(id)?.kind === "softwareSystem" && childrenOf(model, id).length > 0;
  if (top && has(top)) return top;
  return [...model.elements.values()].sort((x, y) => x.order - y.order).find((e) => has(e.id))?.id ?? top ?? null;
}

// The containers of a system that hold components, in their order.
export function containersWithComponents(model, system) {
  return childrenOf(model, system).filter((c) => c.kind === "container" && childrenOf(model, c.id).length > 0).map((c) => c.id);
}

// The element a level draws inside its boundary: the system for Context and Containers, for
// Components the focus's container (else the system's first that holds components), for Code the
// focus itself.
export function scopeOf(model, level, focus) {
  if (level === "code") return focus ?? null;
  const system = systemOf(model, focus);
  if (level !== "components") return system;
  const own = lineOf(model, focus).find((id) => model.elements.get(id)?.kind === "container");
  if (own) return own;
  return containersWithComponents(model, system)[0] ?? childrenOf(model, system).find((c) => c.kind === "container")?.id ?? null;
}

// The level an element opens at: a component at Components, a container at Containers, anything
// else at Context.
export function levelOf(model, id) {
  const kind = model.elements.get(id)?.kind;
  return kind === "component" ? "components" : kind === "container" ? "containers" : "context";
}

// The generated code view of an element: the image view scoped to it that names a Mermaid
// source (`c4/generated/code.dsl`), null when it has none.
export const codeViewOf = (model, id) => model.views.find((v) => v.kind === "image" && v.scope === id && v.source) ?? null;

// Where a view's key opens: { level, focus } for a structural view, null for a dynamic or
// deployment view and for a key the workspace does not define.
export function viewTarget(model, key) {
  const k = String(key ?? "").toLowerCase();
  const view = model.views.find((v) => String(v.key).toLowerCase() === k);
  const level = view ? VIEW_LEVELS[view.kind] : null;
  if (!level || !view.scope || !model.elements.has(view.scope)) return null;
  return { level, focus: view.scope, view };
}

const KIND_WORDS = { person: "Person", softwareSystem: "Software System", container: "Container", component: "Component" };

// A box's stereotype line: [Container: ASP.NET Core], [Software System], [Person].
export function stereotypeOf(e) {
  const word = KIND_WORDS[e.kind] ?? e.kind;
  return e.technology ? `[${word}: ${e.technology}]` : `[${word}]`;
}

// A text cut to `n` characters with an ellipsis.
export const clip = (text, n) => {
  const s = String(text ?? "").replace(/\s+/g, " ").trim();
  return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s;
};

// A description wrapped into at most `max` lines of about `width` characters, the last one clipped.
export function wrapLines(text, width = 38, max = 3) {
  const words = String(text ?? "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines = [];
  let line = "";
  for (const w of words) {
    if (line && (line + " " + w).length > width) {
      lines.push(line);
      line = w;
      if (lines.length === max) break;
    } else line = line ? `${line} ${w}` : w;
  }
  if (lines.length < max && line) lines.push(line);
  if (lines.length === max && words.join(" ").length > lines.join(" ").length) lines[max - 1] = clip(`${lines[max - 1]} …`, width);
  return lines;
}

// The boundary box's id, and the element a box id stands for.
export const BOUNDARY = "boundary:";
export const elementOfBox = (id) => (String(id).startsWith(BOUNDARY) ? String(id).slice(BOUNDARY.length) : String(id));

// Space inside a boundary around its children, and the height of its label.
const PAD = 16;
const LABEL = 30;

// The view kinds that define each level the diagram draws.
const LEVEL_VIEWS = { context: ["systemContext"], containers: ["container"], components: ["component"] };

// The workspace's view of a level at a scope — `component backlog.desktop …` for Components of
// the desktop container — null when it defines none.
export const levelViewOf = (model, level, scope) =>
  model.views.find((v) => (LEVEL_VIEWS[level] ?? []).includes(v.kind) && v.scope === scope) ?? null;

// What the level's view excludes: `dropped(id)` for an element it names or one inside it (never
// the scope or what holds it), `droppedRelationship(r)` for a relationship an `exclude a -> b`
// names, `*` for either end.
export function exclusionsOf(model, level, scope) {
  const view = levelViewOf(model, level, scope);
  const keep = new Set(lineOf(model, scope));
  const named = (ref) => {
    if (model.elements.has(ref)) return ref;
    for (let p = scope; p; p = model.elements.get(p)?.parent ?? null) if (model.elements.has(`${p}.${ref}`)) return `${p}.${ref}`;
    return ref;
  };
  const excluded = new Set((view?.exclude ?? []).map(named).filter((id) => model.elements.has(id) && !keep.has(id)));
  const pairs = (view?.excludeRelationships ?? []).map((p) => ({ from: p.from === "*" ? "*" : named(p.from), to: p.to === "*" ? "*" : named(p.to) }));
  const ends = (end, id) => end === "*" || lineOf(model, id).includes(end);
  return {
    view,
    dropped: (id) => excluded.size > 0 && lineOf(model, id).some((x) => excluded.has(x)),
    droppedRelationship: (r) => pairs.some((p) => ends(p.from, r.from) && ends(p.to, r.to)),
  };
}

// The graph and the diagram one level draws: { scope, diagram, edges, empty }. Context draws the
// system and the people and systems it relates to; Containers the system's containers inside its
// dashed boundary with the people and systems around it; Components the focused container's
// components inside its boundary with the containers, people and systems around them. A
// relationship is lifted to the element each end is drawn as, and the ones between the same two
// boxes become one connector, `(+n)` after its label. `edges` maps a connector id to the
// relationships it stands for. `empty` names why nothing is drawn; Code is ./c4-code.js's. The
// workspace's view of the level at its scope (levelViewOf) applies its `exclude` list: an excluded
// element, what lies inside it, and every relationship that touches either are left out.
export function c4Diagram(model, level, focus, { states = new Map(), labelChars = 34 } = {}) {
  const scope = scopeOf(model, level, focus);
  const empty = (why) => ({ scope, diagram: { boxes: [], connectors: [], tags: [] }, edges: new Map(), empty: why });
  if (!scope) return empty("no-scope");
  const system = systemOf(model, focus);
  const { dropped, droppedRelationship } = exclusionsOf(model, level, scope);
  const inner = level === "context" ? [scope] : childrenOf(model, scope).map((e) => e.id).filter((id) => !dropped(id));
  if (inner.length === 0) return empty("no-children");
  const innerSet = new Set(inner);

  // The element each end of a relationship is drawn as at this level.
  const lift = (id) => {
    const line = lineOf(model, id);
    if (level === "context") return line.at(-1);
    const i = line.indexOf(scope);
    if (i > 0) return line[i - 1];
    if (i === 0) return scope;
    if (level === "components") {
      const j = line.indexOf(system);
      if (j > 0) return line[j - 1];
    }
    return line.at(-1);
  };

  const pairs = new Map();
  for (const r of model.relationships) {
    if (dropped(r.from) || dropped(r.to) || droppedRelationship(r)) continue;
    const a = lift(r.from);
    const b = lift(r.to);
    if (!a || !b || a === b || a === scope && level !== "context" || b === scope && level !== "context") continue;
    if (!innerSet.has(a) && !innerSet.has(b)) continue;
    const id = `${a}->${b}`;
    if (!pairs.has(id)) pairs.set(id, { id, from: a, to: b, relationships: [] });
    pairs.get(id).relationships.push(r);
  }
  const outer = [...new Set([...pairs.values()].flatMap((p) => [p.from, p.to]).filter((id) => !innerSet.has(id)))]
    .sort((x, y) => model.elements.get(x).order - model.elements.get(y).order);

  const nodeOf = (id) => {
    const e = model.elements.get(id);
    const state = states.get(id) ?? null;
    return {
      id, title: e.name, stereotype: stereotypeOf(e), lines: wrapLines(e.description),
      ...(state ? { state } : {}),
      ...(!state && id === focus ? { border: "accent" } : {}),
    };
  };
  const edgeOf = (p, from = p.from, to = p.to) => {
    const first = p.relationships[0];
    const more = p.relationships.length - 1;
    const label = first.description ? `${clip(first.description, labelChars)}${more > 0 ? ` (+${more})` : ""}` : more > 0 ? `${more + 1} relationships` : "";
    return { id: p.id, from, to, ...(label ? { label } : {}) };
  };
  const edges = new Map([...pairs.values()].map((p) => [p.id, p.relationships]));

  if (level === "context") {
    const diagram = layoutGraph({ nodes: [nodeOf(scope), ...outer.map(nodeOf)], edges: [...pairs.values()].map((p) => edgeOf(p)) });
    return { scope, diagram: strip(diagram), edges, empty: null };
  }

  // The children laid out first; then the boundary as one box among the elements around it, the
  // connectors to a child ending at the boundary; then the children moved into it.
  const innerPairs = [...pairs.values()].filter((p) => innerSet.has(p.from) && innerSet.has(p.to));
  const inside = layoutInside(inner.map(nodeOf), innerPairs.map((p) => edgeOf(p)));
  const bounds = boundsOf(inside) ?? { x: 0, y: 0, w: 0, h: 0 };
  const e = model.elements.get(scope);
  const boundaryId = `${BOUNDARY}${scope}`;
  const boundary = { id: boundaryId, title: `${e.name}`, stereotype: stereotypeOf(e), border: "dashed", w: bounds.w + 2 * PAD, h: bounds.h + 2 * PAD + LABEL };
  const crossing = new Map();
  for (const p of pairs.values()) {
    if (innerSet.has(p.from) && innerSet.has(p.to)) continue;
    const from = innerSet.has(p.from) ? boundaryId : p.from;
    const to = innerSet.has(p.to) ? boundaryId : p.to;
    const key = `${from}->${to}`;
    if (!crossing.has(key)) crossing.set(key, { id: key, from, to, relationships: [...p.relationships] });
    else crossing.get(key).relationships.push(...p.relationships);
  }
  const around = layoutGraph({
    nodes: [{ id: boundaryId, title: boundary.title, w: boundary.w, h: boundary.h }, ...outer.map(nodeOf)],
    edges: [...crossing.values()].map((p) => edgeOf(p, p.from, p.to)),
    root: outer.length ? null : boundaryId,
  });
  for (const p of crossing.values()) edges.set(p.id, p.relationships);
  const placed = around.boxes.find((x) => x.id === boundaryId);
  const dx = placed.x + PAD - bounds.x;
  const dy = placed.y + PAD + LABEL - bounds.y;
  const move = ([x, y]) => [x + dx, y + dy];
  const boxes = [
    { ...boundary, x: placed.x, y: placed.y, h: placed.h ?? boundary.h, lines: [] },
    ...around.boxes.filter((x) => x.id !== boundaryId),
    ...inside.boxes.map((x) => ({ ...x, x: x.x + dx, y: x.y + dy })),
  ];
  const connectors = [
    ...around.connectors,
    ...inside.connectors.map((c) => ({ ...c, from: move(c.from), to: move(c.to), via: (c.via ?? []).map(move), ...(c.labelAt ? { labelAt: move(c.labelAt) } : {}) })),
  ];
  return { scope, diagram: { boxes, connectors, tags: [] }, edges, empty: null };
}

// The children inside a boundary: the ones a relationship joins laid out as a graph, then the
// ones no relationship inside joins in rows under it, so a container whose components mostly
// talk outward is not one long rank. A row holds at least GRID, more for many children (about
// √(2n), so the block runs wider than tall) or to span the graph above it (columnsOf). The graph's
// connectors run on tracks INNER_TRACK px apart, half the layout's own, since a container's
// components are often joined many to many.
export const GRID = 4;
export const INNER_TRACK = 5;
export function columnsOf(count, boxW, graphW = 0) {
  const step = boxW + LAYOUT.nodeGap;
  const square = Math.ceil(Math.sqrt(count * 2));
  const under = Math.floor((graphW + LAYOUT.nodeGap) / step);
  return Math.max(1, Math.min(count, Math.max(GRID, square, under)));
}
export function layoutInside(nodes, edges) {
  const joined = new Set(edges.filter((e) => e.from !== e.to).flatMap((e) => [e.from, e.to]));
  const alone = nodes.filter((n) => !joined.has(n.id));
  const options = { trackGap: INNER_TRACK };
  if (alone.length <= 1) return strip(layoutGraph({ nodes, edges }, options));
  const graph = alone.length === nodes.length ? { boxes: [], connectors: [], tags: [] } : strip(layoutGraph({ nodes: nodes.filter((n) => joined.has(n.id)), edges }, options));
  const above = boundsOf(graph);
  const top = graph.boxes.length ? (above?.y ?? 0) + (above?.h ?? 0) + LAYOUT.rankGap : LAYOUT.margin;
  const w = Math.max(...alone.map((n) => boxWidth(n)));
  const columns = columnsOf(alone.length, w, above?.w ?? 0);
  const boxes = [];
  let y = top;
  for (let i = 0; i < alone.length; i += columns) {
    const row = alone.slice(i, i + columns);
    row.forEach((n, j) => boxes.push({ ...n, x: LAYOUT.margin + j * (w + LAYOUT.nodeGap), y, w }));
    y += Math.max(...row.map((n) => boxHeight({ ...n, w }))) + LAYOUT.nodeGap;
  }
  return { boxes: [...graph.boxes, ...boxes], connectors: graph.connectors, tags: [] };
}

// The diagram alone, without the layout's ranks.
const strip = ({ boxes, connectors, tags }) => ({ boxes, connectors, tags: tags ?? [] });

// The code paths of each element: the `code` of every chapter, or chapter section, whose `c4`
// names it — an external element, and a person, take none. `chapters` are devbook-source.js's
// chapter models.
export function codePathsOf(model, chapters = []) {
  const out = new Map();
  for (const ch of chapters ?? []) {
    const metas = [ch?.meta, ...(ch?.headings ?? []).map((h) => h.meta)].filter(Boolean);
    for (const meta of metas) {
      const code = listOf(meta.code).map((p) => slash(p).replace(/\/+$/, ""));
      if (code.length === 0) continue;
      for (const id of listOf(meta.c4)) {
        const e = model.elements.get(id);
        if (!e || e.kind === "person" || isExternal(e)) continue;
        if (!out.has(id)) out.set(id, new Set());
        for (const p of code) out.get(id).add(p);
      }
    }
  }
  return new Map([...out].map(([id, s]) => [id, [...s]]));
}

// Whether a file lies under a path, or is it.
const under = (file, path) => {
  const f = slash(file);
  return f === path || f.startsWith(`${path}/`);
};

// Each element's delivery state on the C4 artboard's scale:
// - an element with code paths is building when the session's branch changes a file under one,
//   built when one exists in the worktree, else planned;
// - one with none takes its children's: building when one is, built when one is, planned when
//   every child that has a state is planned;
// - with neither, planned when its description says it is not built, else no state.
// `existing` is the set of the worktree's files (or any set whose members a code path is, or is a
// folder of); `changed` the branch's changed files.
export function elementStates(model, { codePaths = new Map(), existing = [], changed = [] } = {}) {
  const files = [...existing].map(slash);
  const changes = [...changed].map(slash);
  const states = new Map();
  const memo = new Map();
  const stateOf = (id) => {
    if (memo.has(id)) return memo.get(id);
    memo.set(id, null);
    let s = null;
    const paths = codePaths.get(id) ?? [];
    if (paths.length) {
      if (paths.some((p) => changes.some((f) => under(f, p)))) s = "building";
      else if (paths.some((p) => files.some((f) => under(f, p)))) s = "built";
      else s = "planned";
    } else {
      const kids = childrenOf(model, id).map((c) => stateOf(c.id)).filter(Boolean);
      if (kids.includes("building")) s = "building";
      else if (kids.includes("built")) s = "built";
      else if (kids.length) s = "planned";
      else if (/\bnot built\b/i.test(model.elements.get(id)?.description ?? "")) s = "planned";
    }
    memo.set(id, s);
    return s;
  };
  for (const id of model.elements.keys()) {
    const s = stateOf(id);
    if (s) states.set(id, s);
  }
  return states;
}

// Every code path the model's elements take, for one `git ls-files` over them.
export const allCodePaths = (codePaths) => [...new Set([...codePaths.values()].flat())].sort();

// The chapters whose `c4` names the element, the file's own or a section's, each once: arc42's
// C4 chapters first, then arc42, the domain, and the decision records, then by path.
export function documentedBy(id, chapters = []) {
  const rank = (p) => (/\/(architecture|arc42)\/c4\//.test(p) ? 0 : /\/(architecture|arc42)\/(adr|tdr)\//.test(p) ? 3 : /\/(architecture|arc42)\//.test(p) ? 1 : 2);
  const out = [];
  for (const ch of chapters ?? []) {
    const metas = [ch?.meta, ...(ch?.headings ?? []).map((h) => h.meta)].filter(Boolean);
    if (metas.some((m) => listOf(m.c4).includes(id))) out.push(slash(ch.path));
  }
  return [...new Set(out)].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}
