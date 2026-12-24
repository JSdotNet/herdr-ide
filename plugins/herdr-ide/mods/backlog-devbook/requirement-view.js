// The Devbook tab's Requirement view (design artboard Requirement): a requirements chapter, or an
// invariants one, read as built, building and planned instead of as Markdown. Pure functions, no
// herdr import, so node --test reads them; requirement-pane.js draws what they answer.
//
// - counts: the chapter's rules per delivery state, for the 10 px stacked bar and its legend;
// - sections: one per `##` heading that holds rules, each with its bar, `built/total`, the
//   session dot when the session relates to it, and its rules;
// - each rule: its title, state, SHALL sentence (an invariant's statement), its scenarios with
//   their Given / When / Then / And steps, its `Enforced at:` place, and the chips for the entry
//   building it, its linked tests and its feature.

import { STATES, canonicalPath, chapterDelivery, chapterKey, isOpenEntry, tally } from "./delivery-state.js";
import { headingsOf } from "./devbook-source.js";
import { chapterLabel } from "./reading-header.js";

// The `type` a chapter's own meta carries for each view.
export const RULE_TYPES = Object.freeze({ requirements: "requirement", invariants: "invariant" });

// The meaning under each count of the bar, per view.
export const MEANINGS = Object.freeze({
  requirement: Object.freeze({ built: "tests linked", building: "open entry or branch change", planned: "no tests yet", drift: "sync verdict disagrees" }),
  invariant: Object.freeze({ built: "enforced", building: "open entry or branch change", planned: "not enforced yet", drift: "sync verdict disagrees" }),
});

const SCENARIO = /^Scenario:\s*/i;
const STEP = /^\s*[-*+]\s+\*\*(Given|When|Then|And|But)\*\*\s*(.*)$/i;
const BULLET = /^\s*[-*+]\s+(.*)$/;
const ENFORCED = /^\s*(?:[*_]{1,2})?Enforced at(?:[*_]{1,2})?\s*:/i;

const listOf = (value) => (Array.isArray(value) ? value : typeof value === "string" && value.trim() ? [value.trim()] : [])
  .map((v) => String(v).trim()).filter(Boolean);

// The view a chapter opens as: "requirement" for a `type: requirements` chapter, "invariant" for
// a `type: invariants` one, null for any other — that one reads as Markdown.
export function ruleKindOf(model) {
  const type = String(model?.meta?.type ?? "").trim().toLowerCase();
  return RULE_TYPES[type] ?? null;
}

// Inline Markdown as the words it reads: a link's text, emphasis and code marks taken off; a
// code span's words kept as written.
export function plainText(markdown) {
  return String(markdown ?? "")
    .split(/(`[^`]*`)/)
    .map((part, i) => (i % 2 ? part.slice(1, -1) : part
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/(\*\*|__)(.+?)\1/g, "$2")
      .replace(/(^|[^\w*])[*_]([^*_\s][^*_]*?)[*_](?=[^\w*]|$)/g, "$1$2")))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

// The lines a heading owns: from under it to the next heading of any level, its meta block and
// any fenced block left out.
export function ownLines(lines, headings, index) {
  const h = headings[index];
  const end = index + 1 < headings.length ? headings[index + 1].line - 1 : lines.length;
  const out = [];
  let fence = null;
  for (let n = h.line; n < end; n++) {
    const line = lines[n];
    const marker = /^\s*(`{3,}|~{3,})/.exec(line);
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = null;
      continue;
    }
    if (marker) {
      fence = marker[1];
      continue;
    }
    out.push(line);
  }
  return out;
}

// The paragraphs of some lines, a blockquote and an `Enforced at:` line left out, each joined
// into one line of plain words.
export function paragraphsOf(lines) {
  const paragraphs = [];
  let current = [];
  const flush = () => {
    if (current.length) paragraphs.push(plainText(current.join(" ")));
    current = [];
  };
  for (const line of lines) {
    if (!line.trim() || /^\s*>/.test(line) || ENFORCED.test(line)) {
      flush();
      continue;
    }
    current.push(line.trim());
  }
  flush();
  return paragraphs.filter(Boolean);
}

// A scenario's steps: [{ keyword, text }], keyword the Given / When / Then / And / But a step
// opens with — as written, capitalised — or null for a line that opens with none.
export function stepsOf(lines) {
  const steps = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    const m = STEP.exec(line);
    if (m) {
      steps.push({ keyword: m[1][0].toUpperCase() + m[1].slice(1).toLowerCase(), text: plainText(m[2]) });
      continue;
    }
    const bullet = BULLET.exec(line);
    if (bullet) steps.push({ keyword: null, text: plainText(bullet[1]) });
    else if (steps.length) steps.at(-1).text = plainText(`${steps.at(-1).text} ${line}`);
    else steps.push({ keyword: null, text: plainText(line) });
  }
  return steps;
}

// The tree's chapter a reference names, or null; `known` maps a canonical lower-cased path to it.
const resolver = (paths) => {
  const known = new Map((paths ?? []).map((p) => [canonicalPath(p).toLowerCase(), p]));
  return (raw) => known.get(chapterKey(raw).path.toLowerCase()) ?? null;
};

// The words an anchor reads as: my-day → My day.
const anchorWords = (anchor) => {
  const words = String(anchor ?? "").replace(/-+/g, " ").trim();
  return words ? words[0].toUpperCase() + words.slice(1) : "";
};

// The chip for the chapter a rule belongs to: the first `related` of the rule or of the nearest
// heading over it that lists one — a features chapter first. "Feature · <name>" for a features
// chapter, else the chapter's label.
function featureChip(chain, resolve) {
  for (const h of chain) {
    const related = listOf(h.meta?.related);
    if (related.length === 0) continue;
    const raw = related.find((r) => /(^|\/)features\.[^/#]*\.md(#|$)/i.test(r)) ?? related[0];
    const { anchor } = chapterKey(raw);
    const path = resolve(raw);
    const isFeature = /(^|\/)features\.[^/#]*\.md(#|$)/i.test(raw);
    const label = isFeature
      ? `Feature · ${anchor ? anchorWords(anchor) : chapterLabel(path ?? raw.split("#")[0])}`
      : chapterLabel(path ?? raw.split("#")[0], anchor);
    return { key: `feature:${raw.toLowerCase()}`, kind: "feature", label, tooltip: raw, path };
  }
  return null;
}

// The entries whose Devbook references name a rule — the rule, a heading over it, or its file —
// as chips: each open session's, as the Building state counts them, and the session's own,
// marked; a #brain: reference never counts. `anchors` the rule's
// anchor and the anchors over it ("" the file).
function entryChips(path, anchors, entries, sessionEntryId) {
  const self = canonicalPath(path).toLowerCase();
  const chips = [];
  const seen = new Set();
  for (const e of entries ?? []) {
    if (!e?.id || seen.has(String(e.id).toLowerCase())) continue;
    const mine = Boolean(sessionEntryId) && String(e.id).toLowerCase() === String(sessionEntryId).toLowerCase();
    if (!isOpenEntry(e) && !mine) continue;
    const names = (e.devbookReferences ?? []).some((r) => {
      if (typeof r !== "string" || r.trim().startsWith("#brain:")) return false;
      const k = chapterKey(r);
      return k.path.toLowerCase() === self && anchors.includes(k.anchor);
    });
    if (!names) continue;
    seen.add(String(e.id).toLowerCase());
    const title = String(e.title ?? e.id);
    chips.push({
      key: `entry:${String(e.id).toLowerCase()}`, kind: "entry", entryId: String(e.id), mine,
      label: ["Entry", `“${title}”`, mine ? "· this session" : "· open session"].join(" "), tooltip: title,
    });
  }
  return chips;
}

// The tests chip: how many the rule's meta links, or that none is linked yet.
function testsChip(tests) {
  return {
    key: "tests", kind: "tests", count: tests.length,
    label: tests.length ? `Tests · ${tests.length} linked` : "Tests · none linked yet",
    tooltip: tests.length ? tests.join("\n") : "The rule's meta lists no tests: yet to be built.",
  };
}

const rulesRead = new WeakMap(); // a chapter's model → readyRules' answer

// What a rule chapter's text alone decides: { markdown, lines, headings, derived }, kept per model.
// main.js asks for it on a turn of its own when the chapter is read, since herdr stops a render that
// parses a large chapter; the view then only joins it with what changes around it.
export function readyRules(model, markdown) {
  const held = rulesRead.get(model);
  if (held?.markdown === markdown) return held;
  const text = String(markdown ?? "");
  const headings = model.headings ?? headingsOf(text);
  const read = { markdown, lines: text.split(/\r?\n/), headings, derived: chapterDelivery(model.path, text, undefined, headings) };
  rulesRead.set(model, read);
  return read;
}

// One chapter as the Requirement view reads it, or null when it is not a requirements or
// invariants chapter:
// { kind, total, counts, meanings, sections: [{ anchor, name, line, mine, counts, rules }] }
// with each rule { anchor, title, kind, state, stateLabel, colour, statement, scenarios,
// enforcedAt, tests, chips }.
// - model: devbook-source.js's chapterOf for the chapter;
// - delivery: its chapterDelivery from the tree read, whose states win by anchor; null derives
//   them from the Markdown alone (Built or Planned);
// - entries: the open sessions' entries and the session's own (./session-list.js entryOf);
// - session: { entryId, references, changed } — the session's entry id, its Devbook references
//   and the heading slugs the session's worktree changes in this chapter;
// - paths: the tree's chapter paths, so a feature chip opens its chapter.
export function ruleViewOf(model, markdown, { delivery = null, entries = [], session = {}, paths = [] } = {}) {
  const kind = ruleKindOf(model);
  if (!kind || !model?.path) return null;
  const path = model.path;
  const { lines, headings, derived } = readyRules(model, markdown);
  const known = new Map((delivery?.rules ?? []).map((r) => [r.anchor, r.state]));
  const resolve = resolver(paths);
  const self = canonicalPath(path).toLowerCase();
  const sessionAnchors = new Set((session.references ?? [])
    .filter((r) => typeof r === "string" && !r.trim().startsWith("#brain:"))
    .map((r) => chapterKey(r))
    .filter((k) => k.path.toLowerCase() === self && k.anchor)
    .map((k) => k.anchor));
  const changed = new Set(session.changed ?? []);

  const indexAt = new Map(headings.map((h, i) => [h.line, i]));
  const rules = derived.rules.filter((r) => r.kind === kind).map((r) => {
    const index = indexAt.get(r.line);
    const h = headings[index];
    const scenariosOf = () => {
      const scenarios = [];
      for (let j = index + 1; j < headings.length && headings[j].level > h.level; j++) {
        if (!SCENARIO.test(headings[j].text)) continue;
        scenarios.push({ title: headings[j].text.replace(SCENARIO, "").trim(), steps: stepsOf(ownLines(lines, headings, j)) });
      }
      return scenarios;
    };
    const chain = [h];
    for (let j = index - 1, level = h.level; j >= 0 && level > 1; j--) {
      if (headings[j].level < level) {
        chain.push(headings[j]);
        level = headings[j].level;
      }
    }
    const state = known.get(r.anchor) ?? r.state;
    const anchors = [r.anchor, ...chain.slice(1).map((x) => x.slug), ""];
    const chips = [
      ...entryChips(path, anchors, entries, session.entryId),
      testsChip(r.tests),
      featureChip(chain, resolve),
    ].filter(Boolean);
    // Only the picked rule's card shows its text: read then, since a large chapter's whole text is
    // more than one script turn works out.
    let statement = null;
    let scenarios = null;
    return {
      anchor: r.anchor, title: r.title, kind, line: r.line, state,
      stateLabel: STATES[state]?.label ?? state, colour: STATES[state]?.colour ?? STATES.planned.colour,
      get statement() { return (statement ??= paragraphsOf(ownLines(lines, headings, index)).join(" ")); },
      get scenarios() { return (scenarios ??= scenariosOf()); },
      enforcedAt: r.enforcedAt ? plainText(r.enforcedAt) : null,
      tests: r.tests, chips, anchors,
    };
  });

  // The sections: each `##` heading holding a rule; rules above every `##` go under the title.
  const sections = [];
  const tops = headings.map((h, i) => ({ h, i })).filter(({ h }) => h.level === 2);
  const lead = rules.filter((r) => !tops.some(({ h }) => h.line < r.line));
  const top = headings.find((h) => h.level === 1) ?? null;
  if (lead.length) sections.push({ heading: top ?? { slug: "", text: model.title ?? model.name ?? path, line: 0 }, end: tops[0]?.h.line ?? Infinity, rules: lead });
  tops.forEach(({ h }, n) => {
    const end = n + 1 < tops.length ? tops[n + 1].h.line : Infinity;
    const under = rules.filter((r) => r.line > h.line && r.line < end);
    if (under.length) sections.push({ heading: h, end, rules: under });
  });
  const changedIn = (from, to) => headings.some((h) => h.line >= from && h.line < to && changed.has(h.slug));

  return {
    kind,
    total: rules.length,
    counts: tally(rules.map((r) => r.state)),
    meanings: MEANINGS[kind],
    sections: sections.map(({ heading, end, rules: under }) => ({
      anchor: heading.slug, name: heading.text, line: heading.line,
      mine: sessionAnchors.has(heading.slug) || under.some((r) => r.anchors.some((a) => a && sessionAnchors.has(a))) || changedIn(heading.line, end),
      counts: tally(under.map((r) => r.state)),
      rules: under,
    })),
  };
}

// The section and rule a view shows: the ones picked while they still exist, else the first
// section the session relates to, else the first; the rule only when one was picked.
export function pickedOf(view, { section = null, rule = null } = {}) {
  if (!view || view.sections.length === 0) return { section: null, rule: null };
  // A rule picked with no section — a claim opened from Quality — opens the section holding it.
  const s = view.sections.find((x) => x.anchor === section)
    ?? (rule ? view.sections.find((x) => x.rules.some((r) => r.anchor === rule)) : null)
    ?? view.sections.find((x) => x.mine) ?? view.sections[0];
  const r = rule ? s.rules.find((x) => x.anchor === rule) ?? null : null;
  return { section: s, rule: r };
}

// The widths, in px, of a bar `width` wide drawing `counts` as built, building, planned and
// drift, in that order; rounded so they add up to the width.
export function barWidths(counts, width) {
  const total = counts?.total ?? 0;
  const keys = ["built", "building", "planned", "drift"];
  if (!total) return Object.fromEntries(keys.map((k) => [k, 0]));
  let at = 0;
  let sum = 0;
  const out = {};
  for (const k of keys) {
    sum += counts[k] ?? 0;
    const edge = Math.round((width * sum) / total);
    out[k] = edge - at;
    at = edge;
  }
  return out;
}
