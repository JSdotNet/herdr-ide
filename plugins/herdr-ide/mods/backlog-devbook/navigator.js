// The Devbook tab's navigator (design artboard Navigator): the areas, the delivery-state
// toggles and the chapter tree under them, as plain rows main.js draws. Pure functions, no herdr
// import, so node --test reads it.
//
// The tree comes in devbookOf's shape, from the worktree or the default
// branch, and each chapter's delivery — chapterDelivery's { state, counts } — in a Map by path; a
// chapter with none (not read yet) is never counted and never hidden.

import { ORDER, STATES } from "./delivery-state.js";
import { joinedChange } from "./change-lines.js";
import { chapterMatches, chapterName, groupOf, searchWords } from "./devbook.js";
import { folderKeyOf } from "./devbook-source.js";

// The areas, in the order the area menu lists them (design artboard Compact). One is always picked
// and only its chapters are read: there is no area of everything. Architecture is .devbook/architecture/,
// or .devbook/arc42/ under its older name, its decision records, C4 chapters and quality chapter
// among the rest. Quality is a view, not a list: the proof per boundary (./quality-proof.js).
export const AREAS = Object.freeze([
  { key: "domain", label: "Domain" },
  { key: "arc42", label: "Architecture" },
  { key: "quality", label: "Quality", view: true },
  { key: "tech", label: "Tech" },
  { key: "design", label: "Design" },
  { key: "ai", label: "AI" },
].map(Object.freeze));
// The area picked while nothing says otherwise.
export const DEFAULT_AREA = "domain";
// Whether an area key draws a view in place of a chapter list.
export const isViewArea = (key) => AREAS.some((a) => a.key === key && a.view);
// The views an area's list opens with, each drawn in place of the list: C4 the workspace.
export const VIEWS = Object.freeze([
  { key: "c4", label: "C4", area: "arc42" },
].map(Object.freeze));
// What the body shows by name: the view when one is open, else the area.
export const placeLabel = (area, view = null) => (VIEWS.find((v) => v.key === view) ?? AREAS.find((a) => a.key === area))?.label ?? area;

// The desktop's DevbookAreaIcon glyphs, one per area: Lucide's boxes, landmark, activity,
// cpu, palette and sparkles outlines, each an area-<key>.svg beside this file, stroked in
// currentColor so the area menu's ink draws it.
export const AREA_GLYPHS = Object.freeze({ domain: "boxes", arc42: "landmark", quality: "activity", tech: "cpu", design: "palette", ai: "sparkles" });
// The edge a glyph is drawn at beside an area and a top folder, px.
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

// The area a chapter belongs to, its devbook folder; null for a path in none.
export function areaOf(path) {
  const folder = folderKeyOf(rest(path)[0]);
  return AREAS.some((a) => a.key === folder && !a.view) ? folder : null;
}

// How many chapters each area holds, from the paths alone: { domain: n, … }.
export function areaCounts(paths) {
  const counts = Object.fromEntries(AREAS.filter((a) => !a.view).map((a) => [a.key, 0]));
  for (const path of paths ?? []) {
    const area = areaOf(path);
    if (area) counts[area]++;
  }
  return counts;
}

// The area a session opens on: that of its first related chapter in one, else Domain.
export function areaFor(relatedPaths) {
  for (const path of relatedPaths ?? []) {
    const area = areaOf(path);
    if (area) return area;
  }
  return DEFAULT_AREA;
}

// The session's related rows ([{ path, … }]) under the picked area: `rows` those in it, in order,
// and `elsewhere` how many each other area holds, [{ label, count }] in the menu's order.
export function relatedIn(related, area) {
  const rows = (related ?? []).filter((r) => areaOf(r.path) === area);
  const counts = areaCounts((related ?? []).map((r) => r.path));
  const elsewhere = AREAS.filter((a) => a.key !== area && counts[a.key] > 0).map((a) => ({ label: a.label, count: counts[a.key] }));
  return { rows, elsewhere };
}

// A domain file's part: the first dotted word of its name (domain.task.invariants → Invariants).
const PARTS = { context: "Context", domain: "Domain", model: "Model", invariants: "Invariants", features: "Features", requirements: "Requirements", scenarios: "Scenarios", dependencies: "Dependencies" };
const TAGS = { context: "CTX", dependencies: "CTX", domain: "DOM", model: "MOD", invariants: "INV", features: "FEAT", requirements: "REQ", scenarios: "SCN" };
// The parts of a context the Behaviour view reads as one graph (./behaviour.js), so one row stands
// for their files. The row's own tag.
export const BEHAVIOUR_PARTS = Object.freeze(["features", "requirements", "scenarios"]);
const BEHAVIOUR_TAG = "BEH";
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
  if (area !== "arc42") return "";
  const folder = rest(path).length > 2 ? rest(path)[1] : null;
  if (folder === "adr") return "ADR";
  if (folder === "c4") return "C4";
  return /^10-quality/i.test(fileOf(path)) ? "QS" : "ARC";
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

// Whether a chapter is one the Behaviour row of its context stands for: a features, requirements or
// scenarios file straight under domain/<context>/.
export function isBehaviourFile(path) {
  const parts = rest(path);
  return parts[0] === "domain" && parts.length === 3 && BEHAVIOUR_PARTS.includes(domainPartOf(path).part);
}

// A context's behaviour chapters among `paths`: its features files, then its requirements, then its
// scenarios, each kind by path.
export const behaviourFilesOf = (paths, context) => BEHAVIOUR_PARTS.flatMap((part) => paths
  .filter((p) => isBehaviourFile(p) && rest(p)[1] === context && domainPartOf(p).part === part).sort());

// The domain folder's chapters as nodes: one per context, then per aggregate, each listing its
// parts in PART_ORDER; a context's behaviour files, split ones too, are its one Behaviour node. An
// aggregate spelt in the plural (model.goals) joins the singular one a domain.<name> file names
// (domain.goal).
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
  for (const [context, all] of contexts) {
    if (!context) {
      nodes.push(...all.map((c) => leaf(c)));
      continue;
    }
    const behaviour = all.filter((c) => isBehaviourFile(c.path));
    const list = all.filter((c) => !behaviour.includes(c));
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
        ...(behaviour.length ? [{ key: `${key}#behaviour`, label: "Behaviour", behaviour: context, context: titled(context), files: behaviour.map((c) => leaf(c)) }] : []),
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

// A subfolder's name in the tree where its own is not the word readers use.
const FOLDER_LABELS = { adr: "ADR", "adr/guidelines": "ADR guidelines", c4: "C4 chapters", tdr: "TDR" };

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
  return [...top, ...[...groups].map(([g, list]) => ({ key: `${contextPath}/${g}`, label: FOLDER_LABELS[g] ?? g, children: list }))];
}

// The navigator for one moment: { areas, states, rows }.
// - areas: each menu item with its chapter count and `selected`: `counts` ({ key: n }, areaCounts')
//   when given and no search is typed — a worktree's tree holds the picked area alone — else the
//   tree's, search applied, state toggles not;
// - states: each toggle with its count (search and area applied) and `on`;
// - areas also carry `glyph`, the area's glyph asset or null (areaGlyphOf);
// - rows: the tree flattened, [{ key, depth, label, group, glyph, open, path, tag, status, notes, bar,
//   mine }], `bar` { built, building, total } on a requirement or invariant row, and on a closed
//   group that holds any; `notes` on a closed group is the sum under it; `mine` on a chapter
//   related to the session and on each group holding one; a context's Behaviour row has no `path`
//   but `behaviour`, the context's folder, and `context`, its name; it sums its files' bar, notes and `mine`;
// - areas and rows also carry `change`, "added", "changed" or null: what the session's branch did to
//   the chapter, or to those the group or area holds, whatever the search and toggles hide of an area;
// - the area's views come first, as rows with `view` its key: a search keeps those its words name,
//   the state toggles never hide one, and `only` hides them all.
// `tree` is devbookOf-shaped; `delivery` a Map path → chapterDelivery; `area` an
// AREAS key; `off` the states toggled off; `collapsed` the group keys the reader closed;
// `related` a Set of the session's related chapter paths, and `only` keeps those alone, every group
// held open, as a search does; `changes` is a Map path → "added" | "changed", and `c4Change` the
// C4 view's own, its sources being no chapters.
export function navigatorOf(tree, { delivery = new Map(), query = "", area = DEFAULT_AREA, counts = null, off = new Set(), collapsed = new Set(), related = null, only = false, changes = new Map(), c4Change = null } = {}) {
  const words = searchWords(query);
  const mine = (path) => Boolean(related?.has(path));
  const narrowed = only && related !== null;
  // A behaviour file is found by its row's name too.
  const named = (c) => (isBehaviourFile(c.path) ? { ...c, name: `${c.name} behaviour` } : c);
  const matches = (c) => chapterMatches(named(c), words) && (!narrowed || mine(c.path));
  const folders = (tree?.contexts ?? []).map((f) => ({
    context: f.context ?? {},
    chapters: (f.chapters ?? []).map((c) => ({ path: c.path, name: chapterName(c.path), notes: c.openNotes ?? 0, status: c.status ?? null })).filter(matches),
  }));
  const all = folders.flatMap((f) => f.chapters);
  const inArea = (c) => areaOf(c.path) === area;

  // A search counts only what the tree holds: with `counts` given that is the picked area alone.
  const countOf = (a) => {
    if (a.view) return null;
    if (counts && !words.length) return counts[a.key] ?? 0;
    if (counts && a.key !== area) return null;
    return all.filter((c) => areaOf(c.path) === a.key).length;
  };
  const areaChange = (key) => joinedChange([...[...changes].filter(([p]) => areaOf(p) === key).map(([, c]) => c), key === "arc42" ? c4Change : null]);
  const areas = AREAS.map((a) => ({ ...a, glyph: areaGlyphOf(a.key), count: countOf(a), selected: a.key === area, change: areaChange(a.key) }));
  const counted = all.filter(inArea).reduce((n, c) => addUnits(n, unitsOf(delivery.get(c.path))), zero());
  const states = ORDER.map((s) => ({ key: s, label: STATES[s].label, count: counted[s], on: !off.has(s) }));

  // Nodes per folder, only the chapters in the area, each leaf with what of it the toggles leave.
  const keep = (c) => inArea(c) && shownOf(delivery.get(c.path), off).shown;
  const tops = [];
  for (const f of folders) {
    const chapters = f.chapters.filter(keep);
    if (chapters.length === 0) {
      if (!words.length && f.context.key === area && !f.chapters.length && f.context.available === false) {
        tops.push({ key: f.context.key, label: f.context.displayName ?? f.context.key, message: f.context.message ?? "Not readable now.", children: [] });
      }
      continue;
    }
    const base = f.context.path;
    tops.push(...(f.context.key === "domain" ? domainNodes(chapters, base) : folderNodes(chapters, base)));
  }

  const views = narrowed ? [] : VIEWS.filter((v) => v.area === area && words.every((w) => v.label.toLowerCase().includes(w)));
  const rows = views.map((v) => ({ key: `view:${v.key}`, depth: 0, label: v.label, group: false, view: v.key, change: v.key === "c4" ? c4Change : null }));
  // What a node stands for: a group's nodes, the Behaviour row's files.
  const under = (n) => n.children ?? n.files;
  const unitsUnder = (n) => (under(n) ? under(n).reduce((u, c) => addUnits(u, unitsUnder(c)), zero()) : ruled(n) ? rulesShown(delivery.get(n.path), off) ?? zero() : zero());
  const notesUnder = (n) => (under(n) ? sum(under(n).map(notesUnder)) : n.notes ?? 0);
  const mineUnder = (n) => (under(n) ? under(n).some(mineUnder) : mine(n.path));
  const changeUnder = (n) => (under(n) ? joinedChange(under(n).map(changeUnder)) : changes.get(n.path) ?? null);
  const ruled = (n) => ["REQ", "INV"].includes(kindTagOf(n.path));
  const barOf = (u) => (u && u.total > 0 ? { built: u.built, building: u.building, total: u.total } : null);
  const walk = (n, depth) => {
    if (n.children) {
      const open = words.length > 0 || narrowed || !collapsed.has(n.key);
      rows.push({ key: n.key, depth, label: n.label, group: true, glyph: null, open, message: n.message ?? null, notes: open ? 0 : notesUnder(n), bar: open ? null : barOf(unitsUnder(n)), mine: mineUnder(n), change: changeUnder(n) });
      if (open) for (const c of n.children) walk(c, depth + 1);
      return;
    }
    if (n.files) {
      rows.push({ key: n.key, depth, label: n.label, group: false, behaviour: n.behaviour, context: n.context, path: null, tag: BEHAVIOUR_TAG, status: null, notes: notesUnder(n), bar: barOf(unitsUnder(n)), mine: mineUnder(n), change: changeUnder(n) });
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
      change: changeUnder(n),
    });
  };
  for (const n of tops) walk(n, 0);
  return { areas, states, rows };
}
