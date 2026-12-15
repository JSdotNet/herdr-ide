// The Devbook tab's navigator (design artboard Navigator): the area chips, the delivery-state
// toggles and the chapter tree under them, as plain rows main.js draws. Pure functions, no herdr
// import, so node --test reads it.
//
// The tree comes in list_knowledge_chapters' shape (devbookOf's from the worktree, or the app's),
// and each chapter's delivery — chapterDelivery's { state, counts } — in a Map by path; a chapter
// with none (the app's tree, which has no Markdown) is never counted and never hidden.

import { ORDER, STATES } from "./delivery-state.js";
import { chapterMatches, chapterName, groupOf, searchWords } from "./devbook.js";

// The area chips, in the order the row draws them. `of` says whether a chapter path is in it.
export const AREAS = Object.freeze([
  { key: "all", label: "All" },
  { key: "domain", label: "Domain" },
  { key: "arc42", label: "arc42" },
  { key: "adr", label: "ADR" },
  { key: "c4", label: "C4" },
  { key: "quality", label: "Quality" },
  { key: "tech", label: "Tech" },
  { key: "design", label: "Design" },
  { key: "ai", label: "AI" },
].map(Object.freeze));

// The desktop's DevbookAreaIcon glyphs, one per devbook folder: Lucide's boxes, landmark, cpu,
// palette and sparkles outlines, each an area-<key>.svg beside this file, stroked in currentColor
// so the chip's or the row's ink draws it. The arc42 sub-areas (ADR, C4, Quality) and All have none.
export const AREA_GLYPHS = Object.freeze({ domain: "boxes", arc42: "landmark", tech: "cpu", design: "palette", ai: "sparkles" });
// The edge a glyph is drawn at beside an area chip and a top folder, px.
export const GLYPH_SIZE = 14;

// The asset path of an area's glyph, as herdr's svg() takes it; null for a key with none.
export const areaGlyphOf = (key) => (Object.hasOwn(AREA_GLYPHS, key) ? `mods/backlog-devbook/area-${key}.svg` : null);

// A chapter path from its devbook folder on: .devbook/arc42/x.md, and a legacy root folder's
// .arc42/x.md, are both arc42/x.md.
const rest = (path) => {
  const parts = String(path ?? "").replace(/\\/g, "/").split("/");
  if (parts[0] === ".devbook") return parts.slice(1);
  return parts.length > 1 && /^\.\w/.test(parts[0]) ? [parts[0].slice(1), ...parts.slice(1)] : parts;
};
const fileOf = (path) => (rest(path).at(-1) ?? "").replace(/\.md$/i, "").toLowerCase();

// The one area a chapter belongs to: arc42 splits into its decision records (adr/), its C4 views
// (c4/), its quality chapter (10-quality…) and the rest; every other folder is its own area.
export function areaOf(path) {
  const [folder, sub] = rest(path);
  if (folder !== "arc42") return AREAS.some((a) => a.key === folder) ? folder : null;
  if (sub === "adr") return "adr";
  if (sub === "c4") return "c4";
  if (/^10-quality/i.test(fileOf(path))) return "quality";
  return "arc42";
}

// A domain file's part: the first dotted word of its name (domain.task.invariants → Invariants).
const PARTS = { context: "Context", domain: "Domain", model: "Model", invariants: "Invariants", features: "Features", requirements: "Requirements", scenarios: "Scenarios", dependencies: "Dependencies" };
const TAGS = { context: "CTX", dependencies: "CTX", domain: "DOM", model: "MOD", invariants: "INV", features: "FEAT", requirements: "REQ" };
// The order a context, and each aggregate in it, lists its parts; aggregates come before
// Dependencies.
const PART_ORDER = ["context", "domain", "model", "invariants", "features", "requirements", "scenarios"];

// A domain chapter's place in its context: { part, aggregate } — the aggregate null for a file of
// the whole context (domain.md, domain.invariants.md, context.md).
export function domainPartOf(path) {
  const words = fileOf(path).split(".");
  const invariants = words.length > 1 && words.at(-1) === "invariants";
  const part = invariants ? "invariants" : words[0];
  const aggregate = words.slice(1, invariants ? -1 : undefined).join(".") || null;
  return { part, aggregate };
}

// The short kind tag a row carries, "" for a chapter with none.
export function kindTagOf(path) {
  const area = areaOf(path);
  if (area === "domain") return TAGS[domainPartOf(path).part] ?? "";
  if (area === "adr") return "ADR";
  if (area === "c4") return "C4";
  if (area === "quality") return "QS";
  if (area === "arc42") return "ARC";
  return "";
}

const titled = (word) => String(word).replace(/[-_]+/g, " ").replace(/^./, (c) => c.toUpperCase());

// What the toggles count for a chapter, per state: each of its requirements and invariants, plus
// the chapter itself when its own state is one no rule of it carries — a verdict on the file or a
// section over the rules — or, with no rules, the chapter alone. null when its delivery is unknown.
export function unitsOf(delivery) {
  if (!delivery) return null;
  const units = delivery.counts?.total > 0 ? { ...delivery.counts } : { built: 0, building: 0, planned: 0, drift: 0, total: 0 };
  const own = delivery.state in STATES ? delivery.state : "planned";
  if (units[own] === 0) {
    units[own] = 1;
    units.total++;
  }
  return units;
}

// What of a chapter is left with some states toggled off: its units in the states still on, and
// whether it shows at all. A chapter of unknown delivery always shows.
export function shownOf(delivery, off = new Set()) {
  const units = unitsOf(delivery);
  if (!units) return { shown: true, units: null };
  const left = { built: 0, building: 0, planned: 0, drift: 0, total: 0 };
  for (const s of ORDER) {
    if (off.has(s)) continue;
    left[s] = units[s];
    left.total += units[s];
  }
  return { shown: left.total > 0, units: left };
}

// A chapter's requirements and invariants in the states still on — the bar's figures, which never
// count the chapter's own unit; null when its delivery is unknown.
export function rulesShown(delivery, off = new Set()) {
  if (!delivery) return null;
  const left = { built: 0, building: 0, planned: 0, drift: 0, total: 0 };
  for (const s of ORDER) {
    if (off.has(s)) continue;
    left[s] = delivery.counts?.[s] ?? 0;
    left.total += left[s];
  }
  return left;
}

const sum = (list) => list.reduce((n, x) => n + x, 0);
const addUnits = (a, b) => (b ? Object.fromEntries(Object.keys(a).map((k) => [k, a[k] + (b[k] ?? 0)])) : a);
const zero = () => ({ built: 0, building: 0, planned: 0, drift: 0, total: 0 });

// The domain folder's chapters as nodes: one per context, then per aggregate, each listing its
// parts in PART_ORDER. An aggregate spelt in the plural (features.goals) joins the singular one
// a domain.<name> file names (domain.goal).
function domainNodes(chapters, contextPath) {
  const contexts = new Map();
  for (const c of chapters) {
    const g = groupOf(c.path, contextPath);
    const [context, ...deeper] = g.split("/");
    if (!contexts.has(context)) contexts.set(context, []);
    // Each chapter's place in its context, worked out once.
    contexts.get(context).push({ ...c, deeper: deeper.join("/"), place: domainPartOf(c.path) });
  }
  const nodes = [];
  for (const [context, list] of contexts) {
    if (!context) {
      nodes.push(...list.map((c) => leaf(c)));
      continue;
    }
    const named = new Set(list.map((c) => c.place).filter((p) => p.part === "domain" && p.aggregate).map((p) => p.aggregate));
    const aggregateOf = (c) => {
      if (c.deeper) return null;
      const a = c.place.aggregate;
      if (!a || named.has(a) || !named.has(a.replace(/s$/, ""))) return a;
      return a.replace(/s$/, "");
    };
    const rank = (c) => {
      const i = PART_ORDER.indexOf(c.place.part);
      return i < 0 ? PART_ORDER.length : i;
    };
    const byRank = (a, b) => rank(a) - rank(b) || a.path.localeCompare(b.path);
    const own = list.filter((c) => !c.deeper && !aggregateOf(c) && c.place.part !== "dependencies").sort(byRank);
    const aggregates = new Map();
    for (const c of list) {
      const a = aggregateOf(c);
      if (!a) continue;
      if (!aggregates.has(a)) aggregates.set(a, []);
      aggregates.get(a).push(c);
    }
    const tail = list.filter((c) => !c.deeper && !aggregateOf(c) && c.place.part === "dependencies");
    const folders = new Map();
    for (const c of list.filter((c) => c.deeper)) {
      if (!folders.has(c.deeper)) folders.set(c.deeper, []);
      folders.get(c.deeper).push(c);
    }
    const key = `${contextPath}/${context}`;
    nodes.push({
      key,
      label: titled(context),
      children: [
        ...own.map((c) => leaf(c, PARTS[c.place.part])),
        ...[...aggregates].sort(([a], [b]) => a.localeCompare(b)).map(([a, parts]) => ({
          key: `${key}#${a}`,
          label: titled(a),
          children: parts.sort(byRank).map((c) => leaf(c, PARTS[c.place.part])),
        })),
        ...tail.map((c) => leaf(c, PARTS.dependencies)),
        ...[...folders].map(([name, files]) => ({ key: `${key}/${name}`, label: name, children: files.map((c) => leaf(c)) })),
      ],
    });
  }
  return nodes;
}

function leaf(c, label = null) {
  return { path: c.path, label: label ?? c.name ?? chapterName(c.path), notes: c.notes, status: c.status };
}

// Any other folder's chapters as nodes: the ones at its top, then a node per subfolder.
function folderNodes(chapters, contextPath) {
  const top = [];
  const groups = new Map();
  for (const c of chapters) {
    const g = groupOf(c.path, contextPath);
    if (!g) top.push(leaf(c));
    else {
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(leaf(c));
    }
  }
  return [...top, ...[...groups].map(([g, list]) => ({ key: `${contextPath}/${g}`, label: g, children: list }))];
}

// The navigator for one moment: { areas, states, rows, empty }.
// - areas: each chip with its chapter count (search applied, state toggles not) and `selected`;
// - states: each toggle with its count (search and area applied) and `on`;
// - areas also carry `glyph`, the area's glyph asset or null (areaGlyphOf);
// - rows: the tree flattened, [{ key, depth, label, group, glyph, open, path, tag, status, notes, bar,
//   mine }], `bar` { built, building, total } on a requirement or invariant row, and on a closed
//   group that holds any; `notes` on a closed group is the sum under it; `mine` on a chapter
//   related to the session and on each group holding one.
// `tree` is list_knowledge_chapters-shaped; `delivery` a Map path → chapterDelivery; `area` an
// AREAS key; `off` the states toggled off; `collapsed` the group keys the reader closed;
// `related` a Set of the session's related chapter paths, and `only` keeps those alone, every group
// held open, as a search does.
export function navigatorOf(tree, { delivery = new Map(), query = "", area = "all", off = new Set(), collapsed = new Set(), related = null, only = false } = {}) {
  const words = searchWords(query);
  const mine = (path) => Boolean(related?.has(path));
  const narrowed = only && related !== null;
  const matches = (c) => chapterMatches(c, words) && (!narrowed || mine(c.path));
  const folders = (tree?.contexts ?? []).map((f) => ({
    context: f.context ?? {},
    chapters: (f.chapters ?? []).map((c) => ({ path: c.path, name: chapterName(c.path), notes: c.openNotes ?? 0, status: c.status ?? null })).filter(matches),
  }));
  const all = folders.flatMap((f) => f.chapters);
  const inArea = (c) => area === "all" || areaOf(c.path) === area;

  const areas = AREAS.map((a) => ({ ...a, glyph: areaGlyphOf(a.key), count: all.filter((c) => a.key === "all" || areaOf(c.path) === a.key).length, selected: a.key === area }));
  const counted = all.filter(inArea).reduce((n, c) => addUnits(n, unitsOf(delivery.get(c.path))), zero());
  const states = ORDER.map((s) => ({ key: s, label: STATES[s].label, count: counted[s], on: !off.has(s) }));

  // Nodes per folder, only the chapters in the area, each leaf with what of it the toggles leave.
  const keep = (c) => inArea(c) && shownOf(delivery.get(c.path), off).shown;
  const tops = [];
  for (const f of folders) {
    const chapters = f.chapters.filter(keep);
    if (chapters.length === 0) {
      if (!words.length && area === "all" && !f.chapters.length && f.context.available === false) {
        tops.push({ key: f.context.key, label: f.context.displayName ?? f.context.key, message: f.context.message ?? "Not readable now.", children: [] });
      }
      continue;
    }
    // An arc42 area that is a subfolder lists that subfolder's chapters at the top.
    const base = area === "adr" || area === "c4" ? `${f.context.path}/${area}` : f.context.path;
    const nodes = f.context.key === "domain" ? domainNodes(chapters, base) : folderNodes(chapters, base);
    if (area === "all") tops.push({ key: f.context.key, label: f.context.displayName ?? f.context.key, children: nodes });
    else tops.push(...nodes);
  }

  const rows = [];
  const unitsUnder = (n) => (n.children ? n.children.reduce((u, c) => addUnits(u, unitsUnder(c)), zero()) : ruled(n) ? rulesShown(delivery.get(n.path), off) ?? zero() : zero());
  const notesUnder = (n) => (n.children ? sum(n.children.map(notesUnder)) : n.notes ?? 0);
  const mineUnder = (n) => (n.children ? n.children.some(mineUnder) : mine(n.path));
  const ruled = (n) => ["REQ", "INV"].includes(kindTagOf(n.path));
  const barOf = (u) => (u && u.total > 0 ? { built: u.built, building: u.building, total: u.total } : null);
  const walk = (n, depth) => {
    if (n.children) {
      const open = words.length > 0 || narrowed || !collapsed.has(n.key);
      // A devbook folder at the top of the whole tree wears its area's glyph.
      const glyph = depth === 0 && area === "all" ? areaGlyphOf(n.key) : null;
      rows.push({ key: n.key, depth, label: n.label, group: true, glyph, open, message: n.message ?? null, notes: open ? 0 : notesUnder(n), bar: open ? null : barOf(unitsUnder(n)), mine: mineUnder(n) });
      if (open) for (const c of n.children) walk(c, depth + 1);
      return;
    }
    rows.push({
      key: n.path,
      depth,
      label: n.label,
      group: false,
      path: n.path,
      tag: kindTagOf(n.path),
      status: n.status,
      notes: n.notes ?? 0,
      bar: ruled(n) ? barOf(rulesShown(delivery.get(n.path), off)) : null,
      mine: mine(n.path),
    });
  };
  for (const n of tops) walk(n, 0);
  return { areas, states, rows };
}
