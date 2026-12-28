// The Devbook tab's delivery state: one of four states for every requirement, invariant and
// chapter, on the one colour scale every view of the tab draws. Pure functions, no herdr import,
// so node --test reads it; main.js hands in what it read (the chapter's Markdown, the sync
// verdicts file, the open sessions' entries, the branch's changed files).
//
// | State    | Rule                                                                         |
// | Built    | a requirement's meta lists tests; an invariant's Enforced at names a place   |
// | Building | an open session's entry references it, or the branch changes its file             |
// | Planned  | neither                                                                      |
// | Drift    | its latest sync verdict is code-ahead, spec-ahead or conflict                 |
//
// Drift outranks the rest — the spec and the code disagree whatever else holds — and Built
// outranks Building, so a chapter's bar reads built, then building, out of its total.

import { delivery } from "./backlog-theme.js";
import { FOLDERS, headingsOf } from "./devbook-source.js";

export const STATES = Object.freeze({
  built: Object.freeze({ key: "built", label: "Built", colour: delivery.built }),
  building: Object.freeze({ key: "building", label: "Building", colour: delivery.building }),
  planned: Object.freeze({ key: "planned", label: "Planned", colour: delivery.planned }),
  drift: Object.freeze({ key: "drift", label: "Drift", colour: delivery.drift }),
});

// The order the states are listed and filtered in.
export const ORDER = Object.freeze(["built", "building", "planned", "drift"]);

// The sync verdicts that are drift; aligned and unresolved are not.
export const DRIFT_VERDICTS = Object.freeze(["code-ahead", "spec-ahead", "conflict"]);

// Each folder's spellings DevbookChapterKey.FolderPrefixes gives a repository that has not moved
// one, longest first: .devbook/<f>, devbook/<f>, then the bare <f>; .<f> is already canonical. The
// architecture folder is keyed as arc42, its older name, so a key holds across the rename.
const PREFIXES = [...FOLDERS.map(({ key }) => ({ name: key, key })), { name: "architecture", key: "arc42" }]
  .flatMap(({ name, key }) => [`.devbook/${name}`, `devbook/${name}`, name].map((prefix) => ({ prefix, key })))
  .sort((a, b) => b.prefix.length - a.prefix.length);

// A chapter path as DevbookChapterKey.Canonical spells it in a repository that has not moved a
// folder: forward slashes, no anchor, no leading "./" or "/", .agent/ folded into .agents/, a path
// already under a legacy root folder (.<folder>/) kept, and any other spelling of a devbook folder
// keyed under that legacy root — the spelling sync-verdicts.json stores. Kept per spelling: a render
// asks for every chapter's and every reference's, more than herdr lets one script turn work out.
export function canonicalPath(path) {
  const known = CANONICAL.get(path);
  if (known !== undefined) return known;
  const canonical = canonicalOf(path);
  if (CANONICAL.size >= 10_000) CANONICAL.clear();
  CANONICAL.set(path, canonical);
  return canonical;
}

const CANONICAL = new Map();

function canonicalOf(path) {
  let p = String(path ?? "").replace(/\\/g, "/").trim();
  const hash = p.indexOf("#");
  if (hash >= 0) p = p.slice(0, hash).trim();
  while (p.startsWith("./")) p = p.slice(2);
  p = p.replace(/^\/+/, "");
  if (/^\.agent\//i.test(p)) p = `.agents/${p.slice(".agent/".length)}`;
  const lower = p.toLowerCase();
  if (FOLDERS.some(({ key }) => lower.startsWith(`.${key}/`) && lower.length > key.length + 2)) return p;
  for (const { prefix, key } of PREFIXES) {
    if (lower.length > prefix.length + 1 && lower.startsWith(`${prefix}/`)) return `.${key}/${p.slice(prefix.length + 1)}`;
  }
  return p;
}

// A reference or chapter id, `path#anchor`, split the way DevbookSyncChapters.Split splits it:
// the canonical file and the anchor, trimmed and lower-cased ("" for the file itself).
export function chapterKey(reference) {
  const text = String(reference ?? "");
  const hash = text.indexOf("#");
  return { path: canonicalPath(text), anchor: hash < 0 ? "" : text.slice(hash + 1).trim().toLowerCase() };
}

const keyOf = (path, anchor) => `${canonicalPath(path).toLowerCase()}#${String(anchor ?? "").toLowerCase()}`;

// The latest verdict per chapter for one repository, from the text of
// <home>/backlog/sync-verdicts.json as DevbookSyncVerdictStore writes it: a Map from
// `path#anchor` (lower-cased) to { path, anchor, verdict, evidence, recordedAt, drift }. A missing
// or unreadable file, or another repository's rows, give nothing — a verdict is a decoration, and
// a chapter reads without it.
export function verdictsOf(text, repository) {
  const latest = new Map();
  const repo = String(repository ?? "").trim().toLowerCase();
  if (!text || !repo) return latest;
  let rows;
  try {
    rows = JSON.parse(text);
  } catch {
    return latest;
  }
  if (!Array.isArray(rows)) return latest;
  for (const row of rows) {
    if (!row || String(row.repository ?? "").trim().toLowerCase() !== repo) continue;
    const path = canonicalPath(row.chapterPath);
    if (!path) continue;
    const anchor = String(row.anchor ?? "").trim().toLowerCase();
    const verdict = typeof row.verdict === "string" ? row.verdict.trim().toLowerCase() : null;
    const recordedAt = Date.parse(row.recordedAt ?? "") || 0;
    const key = keyOf(path, anchor);
    const held = latest.get(key);
    if (held && held.recordedAt > recordedAt) continue;
    latest.set(key, { path, anchor, verdict, evidence: row.evidence ?? null, recordedAt, drift: DRIFT_VERDICTS.includes(verdict) });
  }
  return latest;
}

const CLOSED = new Set(["done", "archived"]);

// Whether an entry is still worked on, by the status its session last read; one never read is.
export const isOpenEntry = (entry) => !CLOSED.has(String(entry?.status ?? "").trim().toLowerCase());

// What the tab knows about the work in flight, for stateOf and chapterDelivery to ask:
// - verdicts: verdictsOf's Map;
// - entries: the entries of the sessions open in herdr (./session-list.js entryOf), { status,
//   devbookReferences }; only an open one counts, and a #brain: reference never does;
// - changedFiles: the paths the session's branch changes (git diff --name-only against its base).
export function deliveryContext({ verdicts = new Map(), entries = [], changedFiles = [] } = {}) {
  const referenced = new Set();
  for (const entry of entries ?? []) {
    if (!entry || !isOpenEntry(entry)) continue;
    for (const reference of entry.devbookReferences ?? []) {
      if (typeof reference !== "string" || reference.trim().startsWith("#brain:")) continue;
      const { path, anchor } = chapterKey(reference);
      if (path) referenced.add(keyOf(path, anchor));
    }
  }
  const changed = new Set((changedFiles ?? []).map((p) => canonicalPath(p).toLowerCase()).filter(Boolean));
  return {
    verdict: (path, anchor = "") => verdicts.get(keyOf(path, anchor)) ?? null,
    verdictsIn: (path) => {
      const prefix = `${canonicalPath(path).toLowerCase()}#`;
      return [...verdicts].filter(([key]) => key.startsWith(prefix)).map(([, v]) => v);
    },
    referenced: (path, anchor = "") => referenced.has(keyOf(path, anchor)),
    changed: (path) => changed.has(canonicalPath(path).toLowerCase()),
  };
}

const REQUIREMENT = /^Requirement:\s*/i;
const INVARIANT = /^Invariant:\s*/i;
const ENFORCED_AT = /^\s*(?:[*_]{1,2})?Enforced at(?:[*_]{1,2})?\s*:\s*(?:[*_]{1,2})?\s*(.*?)\s*$/i;

// An Enforced at value with its backticks, emphasis and closing stop taken off; "open", or
// nothing, names no place.
export function enforcedPlace(value) {
  const place = String(value ?? "").replace(/[`*_]/g, "").replace(/\.$/, "").trim();
  return place && place.toLowerCase() !== "open" ? place : null;
}

const listOf = (value) => (Array.isArray(value) ? value : typeof value === "string" && value.trim() ? [value.trim()] : []);

// The requirements and invariants of one chapter's Markdown, in order:
// [{ kind, title, anchor, line, level, within, tests, enforcedAt, built }]. `within` is the
// anchors that hold the rule: "" for the file, then each heading over it, outermost first.
// `headings` is headingsOf's answer when the caller has it.
export function rulesOf(markdown, headings = headingsOf(markdown)) {
  const lines = String(markdown ?? "").split(/\r?\n/);
  const rules = [];
  const open = [];
  headings.forEach((h, i) => {
    while (open.length && open.at(-1).level >= h.level) open.pop();
    const within = ["", ...open.map((o) => o.slug)];
    open.push(h);
    const kind = REQUIREMENT.test(h.text) ? "requirement" : INVARIANT.test(h.text) ? "invariant" : null;
    if (!kind) return;
    const tests = listOf(h.meta?.tests);
    let enforcedAt = null;
    if (kind === "invariant") {
      const end = i + 1 < headings.length ? headings[i + 1].line - 1 : lines.length;
      for (let n = h.line; n < end; n++) {
        const m = ENFORCED_AT.exec(lines[n]);
        if (m) {
          enforcedAt = m[1];
          break;
        }
      }
    }
    const title = h.text.replace(kind === "requirement" ? REQUIREMENT : INVARIANT, "").trim();
    const built = kind === "requirement" ? tests.length > 0 : enforcedPlace(enforcedAt) !== null;
    rules.push({ kind, title, anchor: h.slug, line: h.line, level: h.level, within, tests, enforcedAt, built });
  });
  return rules;
}

// One requirement or invariant's state: Drift, then Built, then Building, else Planned. A
// reference names a rule when it names the rule, a heading over it, or its file.
export function stateOf(path, rule, context = deliveryContext()) {
  if (context.verdict(path, rule.anchor)?.drift) return "drift";
  if (rule.built) return "built";
  const named = [rule.anchor, ...(rule.within ?? [])].some((anchor) => context.referenced(path, anchor));
  if (named || context.changed(path)) return "building";
  return "planned";
}

// Counts per state of a list of states, with their total.
export function tally(states) {
  const counts = { built: 0, building: 0, planned: 0, drift: 0, total: 0 };
  for (const s of states) {
    if (!(s in STATES)) continue;
    counts[s]++;
    counts.total++;
  }
  return counts;
}

// The state a set of rules rolls up to: Drift when one drifts or the chapter's own verdict does,
// Built when all are built, Building when one is or the chapter itself is referenced or changed,
// else Planned. With no rules, the chapter's own drift, reference or change decides.
function rollUp(counts, { drift, building }) {
  if (drift || counts.drift > 0) return "drift";
  if (counts.total > 0 && counts.built === counts.total) return "built";
  if (building || counts.building > 0) return "building";
  return "planned";
}

// One chapter's delivery: { path, state, counts, rules, sections }. `rules` are rulesOf's with
// each one's state; `sections` are the headings that hold rules, each with the state and counts
// of the rules under it — the Requirements file's per-feature bars. `counts` is the chapter's
// built / building / total. `headings` is headingsOf's answer when the caller has it: parsing a
// large chapter again is most of what herdr lets a script turn run.
export function chapterDelivery(path, markdown, context = deliveryContext(), headings = headingsOf(markdown)) {
  const rules = rulesOf(markdown, headings).map((r) => ({ ...r, state: stateOf(path, r, context) }));
  const ruleAt = new Map(rules.map((r) => [r.line, r]));
  const sections = [];
  headings.forEach((h, i) => {
    if (REQUIREMENT.test(h.text) || INVARIANT.test(h.text)) return;
    // Only the headings under this one are looked at: a large chapter has hundreds.
    const under = [];
    for (let j = i + 1; j < headings.length && headings[j].level > h.level; j++) {
      const rule = ruleAt.get(headings[j].line);
      if (rule) under.push(rule);
    }
    if (under.length === 0) return;
    const counts = tally(under.map((r) => r.state));
    // A file's own verdict is drawn at its level-1 heading, as DevbookSyncAdornment draws it.
    const anchors = h.level === 1 ? [h.slug, ""] : [h.slug];
    const drift = anchors.some((a) => context.verdict(path, a)?.drift === true);
    sections.push({ anchor: h.slug, text: h.text, level: h.level, line: h.line, counts, state: rollUp(counts, { drift, building: false }) });
  });
  const counts = tally(rules.map((r) => r.state));
  const drift = context.verdictsIn(path).some((v) => v.drift);
  const building = context.changed(path) || headings.some((h) => context.referenced(path, h.slug)) || context.referenced(path, "");
  return { path, state: rollUp(counts, { drift, building }), counts, rules, sections };
}
