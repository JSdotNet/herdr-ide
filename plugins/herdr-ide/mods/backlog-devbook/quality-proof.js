// The Devbook tab's Quality area, read the way the desktop app's Quality tab reads it
// (Backlog.Modules.Devbook/Quality, DevbookQualityReading.cs, DevbookTraceTable.cs): per boundary —
// Architecture first, then each bounded context — the claims that block the repository's next
// testing level, a stacked bar per kind by highest linked level, the shape the levels make, the
// testing-level ladder, and the claims grouped under the first flag that blocks each. Pure
// functions, no herdr or gpui import, so node --test reads them; quality-proof-pane.js draws what
// they answer and reads trace.json off evidence/main.
//
// The API, each export documented where it is defined:
//   parseTrace(text) → table | null           one trace.json, as DevbookTraceTable.Parse reads it
//   pickTrace(tables) → table | null          the default branch's latest run among several
//   traceFilesOf(lsTree) → [path]             the trace.json files a `git ls-tree -r` lists
//   runFoldersOf(lsTree), pickRunFolder(manifests)   the journey runs to read without a trace
//   ruleDocumentsOf(lsFiles) → [path]         the chapter files claims are read from
//   configuredTestingLevel(configText) → n    policy testing.level of .devbook/config.json
//   proofReadingOf({ trace, chapters, contexts, testingLevel }) → reading
//       { boundaries, testingLevel, trace, traced, rows, sourceLine, opening }
//   proofReadingInSlices(input, inSlices) → Promise<reading>   the same, a document at a time
//   withContexts(reading, contexts) → reading                  its boundaries for other contexts
//   proofReadDue(held, root, now, stuckMs), beginProofRead(held, root, now, stuckMs)
//   boundariesOf(claims, testingLevel, contexts), boundaryOf(key, label, claims, testingLevel)
//   ladderOf(boundary, testingLevel), shapeOf(boundary), headlineOf(boundary)
//   proofMarkOf(row), flagLabel(flag), flagsShown(flags)
// A claim: { address, path, anchor, title, kind, boundary, folder, linkedLevels, expectedLevels,
// flags: [{ flag, severity, blocks }], rung, traced, row, levels, isLinked, segment, isBelowLevel }.
// `path` and `anchor` are what a click opens: the chapter as the tab lists it, at that heading.

import { canonicalPath } from "./delivery-state.js";
import { anchorOf, headingsOf, sectionLinesOf } from "./devbook-source.js";

// ---------------------------------------------------------------------------------------------
// Levels (DevbookQualityLevels.cs)

export const LOWEST = 1;
export const HIGHEST = 4;

// Devbook's BLOCKS_FROM, verbatim and in its order (.devbook/_tools/devbook-meta/trace.mjs): the
// testing level from which each flag fails the check. trace.json carries a flag's severity, not
// its level, so it is copied here as the desktop app copies it.
export const BLOCKS_FROM = Object.freeze([
  ["no test linked", 2], ["wrong level", 2], ["linked test missing", 2], ["skipped", 2], ["failed", 2],
  ["name drift", 3], ["no run", 3], ["stale run", 3],
  ["vacuous", 4], ["miswired", 4], ["inconclusive", 4],
].map(([flag, level]) => Object.freeze({ flag, level })));

export const TEST_LEVELS = Object.freeze(["unit", "seam", "integration", "e2e"]);
export const QUALITY_LEVELS = Object.freeze(["count", "bench"]);
export const E2E = "e2e";
export const COUNT_OR_BENCH = "count/bench";
export const NO_TEST = "no test";
// The segments a claim counts in by its highest linked level, lowest first; a measurement ranks
// above any test.
export const SEGMENT_LEVELS = Object.freeze(["unit", "seam", "integration", "e2e", COUNT_OR_BENCH]);
export const KINDS = Object.freeze(["requirement", "invariant", "quality"]);
const LEVEL_NAMES = Object.freeze(["Foundation", "Traceable", "Reviewable", "Guarded"]);

const lower = (s) => String(s ?? "").toLowerCase();
const same = (a, b) => lower(a) === lower(b);

// The flag's place in BLOCKS_FROM, which breaks ties between flags of one level; null when unlisted.
export function flagOrder(flag) {
  const i = BLOCKS_FROM.findIndex((e) => same(e.flag, flag));
  return i < 0 ? null : i;
}

// The testing level the flag blocks from; null for a flag devbook does not list, which blocks nothing.
export function blocksFrom(flag) {
  const i = flagOrder(flag);
  return i === null ? null : BLOCKS_FROM[i].level;
}

// The name of a testing level: 1 Foundation, 2 Traceable, 3 Reviewable, 4 Guarded.
export function levelName(level) {
  if (!Number.isInteger(level) || level < LOWEST || level > HIGHEST) throw new RangeError("A testing level runs from 1 to 4.");
  return LEVEL_NAMES[level - 1];
}

// A testing level held to the ladder.
export const clampLevel = (level) => Math.min(HIGHEST, Math.max(LOWEST, Number.isFinite(Number(level)) ? Math.trunc(Number(level)) : LOWEST));

// The levels a claim of the folder and kind is expected at (devbook's metadata.mjs).
export function expectedLevels(folder, kind) {
  const f = lower(folder);
  if (f === "domain" && kind === "requirement") return ["seam", "integration", "e2e"];
  if (f === "domain" && kind === "invariant") return ["unit"];
  if (f === "design" && kind === "requirement") return ["e2e"];
  if (f === "arc42" && kind === "quality") return [...QUALITY_LEVELS];
  return [];
}

// The levels devbook's check holds a claim to: none for a quality scenario.
export const checkExpected = (folder, kind) => (kind === "quality" ? [] : expectedLevels(folder, kind));

// The kind a row's or chapter's `type` names; null for any other type, which is no claim.
export function kindOf(type) {
  const k = lower(type);
  return KINDS.includes(k) ? k : null;
}

// "error" when the flag blocks at or below the testing level, else "warning".
export function severity(flag, testingLevel) {
  const from = blocksFrom(flag);
  return from !== null && from <= testingLevel ? "error" : "warning";
}

const flagOf = (flag, sev) => ({ flag, severity: sev, blocks: same(sev, "error") });

// The flags a claim raises from its chapter alone (DevbookQualityLevels.CheckFlags): `no test
// linked` when held to a level with no link and no journey, `wrong level` when its links reach
// none of its levels — a journey counting as e2e — then `carried` flags; each with the severity
// the testing level gives it.
export function checkFlags(linkLevels, journeyCount, expected, testingLevel, carried = []) {
  const flags = [];
  const known = linkLevels.filter(isKnownLevel);
  if (expected.length > 0 && linkLevels.length === 0 && journeyCount === 0) flags.push("no test linked");
  if (expected.length > 0 && known.length > 0) {
    const reached = journeyCount > 0 ? [...known, E2E] : known;
    if (!reached.some((l) => expected.some((e) => same(e, l)))) flags.push("wrong level");
  }
  for (const f of carried ?? []) if (!flags.some((x) => same(x, f))) flags.push(f);
  return flags.map((f) => flagOf(f, severity(f, testingLevel)));
}

// The rank of a level among SEGMENT_LEVELS — count and bench share count/bench's; null when unknown.
export function rank(level) {
  const l = lower(level);
  if (QUALITY_LEVELS.includes(l)) return SEGMENT_LEVELS.length - 1;
  const i = TEST_LEVELS.indexOf(l);
  return i < 0 ? null : i;
}

export const isKnownLevel = (level) => rank(level) !== null;

// ---------------------------------------------------------------------------------------------
// The trace (DevbookTraceTable.cs)

export const RUNGS = Object.freeze(["unlinked", "linked", "ran", "passed", "proven"]);

const text = (o, k) => (typeof o?.[k] === "string" ? o[k] : null);
const texts = (o, k) => (Array.isArray(o?.[k]) ? o[k].filter((x) => typeof x === "string") : []);

// A run's time; one with a time of day and no offset is read as UTC, as the desktop app reads it.
function timeOf(at) {
  if (!at) return null;
  const s = /T\d/.test(at) && !/([zZ]|[+-]\d\d:?\d\d)$/.test(at) ? `${at}Z` : at;
  const ms = Date.parse(s);
  return Number.isNaN(ms) ? null : new Date(ms);
}

// One trace.json: { branch, commit, shortCommit, ranAt (Date | null), testingLevel, rows: [{ chapter,
// kind, expected, linked, result, proof, flags }] }. null for anything not a version-1 table with a
// rows array; a row with no chapter is skipped, a bare-string flag is a warning.
export function parseTrace(json) {
  if (typeof json !== "string" || !json.trim()) return null;
  let root;
  try { root = JSON.parse(json); } catch { return null; }
  if (!root || typeof root !== "object" || Array.isArray(root)) return null;
  if (root.version !== 1 || !Array.isArray(root.rows)) return null;
  const rows = [];
  for (const r of root.rows) {
    if (!r || typeof r !== "object" || !text(r, "chapter")) continue;
    const flags = (Array.isArray(r.flags) ? r.flags : []).map((f) =>
      typeof f === "string" ? flagOf(f, "warning")
        : f && typeof f === "object" && text(f, "flag") ? flagOf(f.flag, text(f, "severity") ?? "warning") : null).filter(Boolean);
    rows.push({ chapter: r.chapter, kind: text(r, "kind"), expected: texts(r, "expected"), linked: texts(r, "linked"), result: text(r, "result"), proof: text(r, "proof"), flags });
  }
  const commit = text(root, "commit");
  const ranAt = timeOf(text(root, "ranAt"));
  return {
    branch: text(root, "branch"),
    commit,
    shortCommit: commit && commit.length > 7 ? commit.slice(0, 7) : commit,
    ranAt,
    testingLevel: typeof root.testingLevel === "number" ? Math.trunc(root.testingLevel) : 1,
    rows,
    evidenceRef: null,
  };
}

// The table DevbookTraceStore reads among several: one naming main or master wins, else one naming
// no branch — another branch's table is never the default branch's proof — then the latest run.
export function pickTrace(tables) {
  const all = (tables ?? []).filter(Boolean);
  const main = all.filter((t) => ["main", "master"].includes(lower(t.branch)));
  const pool = main.length ? main : all.filter((t) => !String(t.branch ?? "").trim());
  return pool.reduce((best, t) => (best === null || (t.ranAt?.getTime() ?? -Infinity) > (best.ranAt?.getTime() ?? -Infinity) ? t : best), null);
}

// The trace.json files a `git ls-tree -r --name-only <ref>` lists, any folder (one per run).
export const traceFilesOf = (lsTree) => String(lsTree ?? "").split(/\r?\n/).map((l) => l.trim())
  .filter((l) => l && /(^|\/)trace\.json$/i.test(l));

// The run folders a `git ls-tree -r --name-only <ref>` lists that hold journey runs.
export const runFoldersOf = (lsTree) => [...new Set(String(lsTree ?? "").split(/\r?\n/)
  .map((l) => /^([^/]+)\/journeys\/.+\/run\.json$/.exec(l.trim())?.[1]).filter(Boolean))];

// The folder whose journey runs to read when no trace says: pickTrace's choice over `manifests`,
// [{ folder, text }] with each folder's manifest.json. { folder, commit }, or null without one.
export function pickRunFolder(manifests) {
  const picked = pickTrace((manifests ?? []).map(({ folder, text }) => {
    let said = null;
    try { said = JSON.parse(text); } catch { /* A folder without a readable manifest still holds its runs. */ }
    const ranAt = new Date(said?.ranAt ?? NaN);
    return { folder, branch: said?.branch ?? null, ranAt: Number.isNaN(ranAt.getTime()) ? null : ranAt, commit: String(said?.commit ?? folder).slice(0, 7) };
  }));
  return picked && { folder: picked.folder, commit: picked.commit };
}

// How far a row's proof reached (DevbookTraceRow.Rung): a skipped test did not run.
export function rungOf(row) {
  const linked = (row?.linked ?? []).length > 0;
  if (row?.result === "passed") return same(row.proof, "PROVEN") ? "proven" : "passed";
  if (row?.result === "skipped") return linked ? "linked" : "unlinked";
  if (row?.result != null) return "ran";
  return linked ? "linked" : "unlinked";
}

// ---------------------------------------------------------------------------------------------
// Claims (DevbookQualityClaim.cs, DevbookQualityReading.ClaimsOf, DevbookProof.For)

export const ARCHITECTURE = Object.freeze({ key: "architecture", label: "Architecture" });
export const QUALITY_CHAPTER = "10-quality-requirements.md";

// A chapter path's devbook folder and parts, whichever spelling — .devbook/<f>/, .<f>/, <f>/.
function partsOf(path) {
  const parts = canonicalPath(path).split("/");
  if (parts[0]?.startsWith(".")) parts[0] = parts[0].slice(1);
  return parts;
}

// The boundary a chapter's claims belong to: { folder, boundary } — Architecture for arc42's
// quality chapter, a domain requirements file or invariants subpage its context's folder name —
// or null for any other file, whose claims the tab does not count.
export function boundaryOfPath(path) {
  const parts = partsOf(path);
  const name = lower(parts.at(-1));
  if (parts[0] === "arc42" && parts.length === 2 && name === QUALITY_CHAPTER) return { folder: "arc42", boundary: ARCHITECTURE.key };
  if (parts[0] === "domain" && parts.length >= 3 && name.endsWith(".md") && (name.startsWith("requirements") || name.endsWith("invariants.md"))) {
    return { folder: "domain", boundary: parts[1] };
  }
  return null;
}

// The files `git ls-files` lists that claims are read from: the rule documents above.
export const ruleDocumentsOf = (lsFiles) => String(lsFiles ?? "").split(/\r?\n/).map((l) => l.trim())
  .filter((l) => l && boundaryOfPath(l) !== null);

// A claim with what DevbookQualityClaim derives from its values.
export function claimOf({ address, path, anchor, title, kind, boundary, folder = null, linkedLevels = [], expectedLevels: expected = [], flags = [], rung = "linked", traced = false, row = null }) {
  const levels = [...new Set(linkedLevels.filter(isKnownLevel).map(lower))].sort((a, b) => rank(a) - rank(b));
  const highest = levels.length ? Math.max(...levels.map(rank)) : null;
  const expectedRanks = expected.map(rank).filter((r) => r !== null);
  const lowest = expectedRanks.length ? Math.min(...expectedRanks) : null;
  return {
    address: address ?? `${canonicalPath(path)}#${anchor}`,
    path, anchor, title, kind, boundary, folder,
    linkedLevels, expectedLevels: expected,
    flags: flags.map((f) => (typeof f === "string" ? flagOf(f, "warning") : { ...f, blocks: same(f.severity, "error") })),
    rung, traced, row,
    levels,
    isLinked: levels.length > 0,
    segment: highest === null ? NO_TEST : SEGMENT_LEVELS[highest],
    isBelowLevel: highest !== null && lowest !== null && highest < lowest,
  };
}

// The heading without its kind's prefix: "Requirement: Guest pays" reads "Guest pays".
export function headingTitle(title) {
  const t = String(title ?? "");
  const colon = t.indexOf(":");
  return colon > 0 && ["Requirement", "Invariant"].includes(t.slice(0, colon)) ? t.slice(colon + 1).trim() : t;
}

// A title from an anchor alone, for a traced claim whose chapter text was not read:
// "requirement-guest-pays" reads "Guest pays".
export function titleOfAnchor(anchor) {
  const words = String(anchor ?? "").replace(/^(requirement|invariant)-/i, "").replace(/-/g, " ").trim();
  return words ? words[0].toUpperCase() + words.slice(1) : String(anchor ?? "");
}

const testLevelOf = (link) => {
  const s = String(link ?? "").trim();
  const colon = s.indexOf(":");
  return colon > 0 ? s.slice(0, colon).trim().toLowerCase() : "";
};

// How many journeys the section's `Proved by:` lines name, outside fences.
function journeyCount(lines) {
  let fence = null;
  let n = 0;
  for (const line of lines) {
    const m = /^\s*(`{3,}|~{3,})/.exec(line);
    if (fence !== null) { if (m && m[1][0] === fence[0] && m[1].length >= fence.length) fence = null; continue; }
    if (m) { fence = m[1]; continue; }
    const p = /^\s*(?:[-*]\s+)?(?:\*\*)?Proved by:(?:\*\*)?\s*(.+)$/i.exec(line);
    if (p) n += p[1].split(",").map((s) => s.trim()).filter(Boolean).length;
  }
  return n;
}

// The trace's rule rows by `path#anchor`, the path canonical and lower-cased.
export function rowsByAddress(trace) {
  const rows = new Map();
  for (const row of trace?.rows ?? []) {
    if (!kindOf(row.kind)) continue;
    const hash = row.chapter.indexOf("#");
    if (hash <= 0) continue;
    const key = `${lower(canonicalPath(row.chapter))}#${lower(row.chapter.slice(hash + 1).trim())}`;
    if (!rows.has(key)) rows.set(key, row);
  }
  return rows;
}

// A traced claim from its row.
function tracedClaim(row, { path, anchor, title, boundary, folder }) {
  const kind = kindOf(row.kind);
  return claimOf({
    path, anchor, title, kind, boundary, folder,
    linkedLevels: row.linked,
    expectedLevels: row.expected.length ? row.expected : expectedLevels(folder, kind),
    flags: row.flags, rung: rungOf(row), traced: true, row,
  });
}

// The claims of one chapter file, in chapter order, each with the trace row that speaks for it
// (DevbookQualityReading.ClaimsOf): a heading whose own meta names a requirement or an invariant,
// a level-2 heading of arc42's quality chapter whose tests reach a count or a bench, or any
// heading a rule row speaks for. Without a row its links' levels — a journey as e2e — and the
// check's flags, rung no past linked. [] for a file that is no rule document.
export function claimsOfChapter(path, markdown, { trace = null, testingLevel = 1, rows = rowsByAddress(trace) } = {}) {
  const where = boundaryOfPath(path);
  if (!where) return [];
  const { folder, boundary } = where;
  const lines = String(markdown ?? "").split(/\r?\n/);
  const headings = headingsOf(markdown);
  const claims = [];
  headings.forEach((h, i) => {
    const anchor = anchorOf(h.text);
    if (!anchor) return;
    const row = rows.get(`${lower(canonicalPath(path))}#${anchor}`) ?? null;
    const title = headingTitle(h.text);
    if (row) { claims.push(tracedClaim(row, { path, anchor, title, boundary, folder })); return; }
    const tests = Array.isArray(h.meta?.tests) ? h.meta.tests : typeof h.meta?.tests === "string" && h.meta.tests.trim() ? [h.meta.tests] : [];
    const linkLevels = tests.map(testLevelOf);
    const quality = folder === "arc42" && h.level === 2 && linkLevels.some((l) => QUALITY_LEVELS.includes(l));
    const kind = quality ? "quality" : ["requirement", "invariant"].includes(lower(h.meta?.type)) ? lower(h.meta.type) : null;
    if (!kind) return;
    const journeys = journeyCount(sectionLinesOf(lines, headings, i).lines);
    const linked = journeys > 0 ? [...linkLevels, E2E] : linkLevels;
    claims.push(claimOf({
      path, anchor, title, kind, boundary, folder,
      linkedLevels: linked,
      expectedLevels: expectedLevels(folder, kind),
      flags: checkFlags(linkLevels, journeys, checkExpected(folder, kind), testingLevel),
      rung: linked.some(isKnownLevel) ? "linked" : "unlinked",
      traced: false,
    }));
  });
  return claims;
}

// The claims the trace alone speaks for, in its row order, skipping `paths` (lower-cased canonical
// chapter paths whose text was read): a rule row of a rule document, titled from its anchor.
export function claimsOfTrace(trace, skip = new Set()) {
  const claims = [];
  const seen = new Set();
  for (const row of trace?.rows ?? []) {
    if (!kindOf(row.kind)) continue;
    const hash = row.chapter.indexOf("#");
    if (hash <= 0) continue;
    const path = row.chapter.slice(0, hash).trim();
    const anchor = lower(row.chapter.slice(hash + 1).trim());
    const where = boundaryOfPath(path);
    const key = `${lower(canonicalPath(path))}#${anchor}`;
    if (!where || skip.has(lower(canonicalPath(path))) || seen.has(key)) continue;
    seen.add(key);
    claims.push(tracedClaim(row, { path, anchor, title: titleOfAnchor(anchor), ...where }));
  }
  return claims;
}

// ---------------------------------------------------------------------------------------------
// Boundaries (DevbookQuality.cs, DevbookQualityBoundary.cs, DevbookQualityKindLevels.cs)

export const NOTHING_BLOCKS = "nothing blocks";

// One boundary read against the testing level: { key, label, claims, testingLevel, nextLevel,
// blockingCount, blocks(claim), firstBlocking(claim), groups, kindLevels }.
export function boundaryOf(key, label, claims, testingLevel) {
  const level = clampLevel(testingLevel);
  const nextLevel = Math.min(level + 1, HIGHEST);
  // The table position of the claim's first flag that blocks the next level; the table is in
  // level order, so the lowest position is the lowest level.
  const firstBlocking = (claim) => {
    const orders = claim.flags.map((f) => flagOrder(f.flag)).filter((o) => o !== null && BLOCKS_FROM[o].level <= nextLevel);
    return orders.length ? Math.min(...orders) : null;
  };
  const blocks = (claim) => firstBlocking(claim) !== null;

  // The claims under the first flag that blocks each, groups in table order, then the claims
  // nothing blocks; chapter order inside a group, an empty group left out.
  const byOrder = new Map();
  const rest = [];
  for (const c of claims) {
    const o = firstBlocking(c);
    if (o === null) rest.push(c);
    else { if (!byOrder.has(o)) byOrder.set(o, []); byOrder.get(o).push(c); }
  }
  const groups = [...byOrder].sort((a, b) => a[0] - b[0])
    .map(([o, list]) => ({ flag: BLOCKS_FROM[o].flag, blocksFrom: BLOCKS_FROM[o].level, label: BLOCKS_FROM[o].flag, claims: list }));
  if (rest.length) groups.push({ flag: null, blocksFrom: null, label: NOTHING_BLOCKS, claims: rest });

  // One stacked bar per kind with a claim: its claims by highest linked level, lowest first, then
  // those with no test; a segment with no claim left out.
  const kindLevels = [];
  for (const kind of KINDS) {
    const of = claims.filter((c) => c.kind === kind);
    if (!of.length) continue;
    const segments = [];
    for (const lvl of [...SEGMENT_LEVELS, NO_TEST]) {
      const at = of.filter((c) => c.segment === lvl);
      if (!at.length) continue;
      const noTest = lvl === NO_TEST;
      segments.push({ level: lvl, count: at.length, belowLevel: !noTest && at.some((c) => c.isBelowLevel), noTest });
    }
    const sum = (pick) => segments.filter(pick).reduce((n, s) => n + s.count, 0);
    kindLevels.push({ kind, segments, total: sum(() => true), belowLevelCount: sum((s) => s.belowLevel), noTestCount: sum((s) => s.noTest) });
  }

  return { key, label, claims, testingLevel: level, nextLevel, blockingCount: claims.filter(blocks).length, blocks, firstBlocking, groups, kindLevels };
}

const contextEntry = (c) => (typeof c === "string" ? { key: c, label: c } : { key: c.key, label: c.label ?? c.key });

// Architecture first, listed even with no claim, then each bounded context in the order given —
// `contexts` names (strings) or { key, label }, key the folder name under domain/ — then any
// context a claim names that the list does not, by name. Each keeps its claims' order.
export function boundariesOf(claims, testingLevel, contexts = []) {
  const by = (key) => claims.filter((c) => same(c.boundary, key));
  const list = [];
  const seen = new Set([ARCHITECTURE.key]);
  for (const c of (contexts ?? []).map(contextEntry)) {
    if (!c.key || seen.has(lower(c.key))) continue;
    seen.add(lower(c.key));
    list.push(c);
  }
  const extra = [...new Set(claims.map((c) => c.boundary).filter((b) => b && !seen.has(lower(b))))].sort((a, b) => a.localeCompare(b));
  for (const key of extra) { seen.add(lower(key)); list.push({ key, label: key }); }
  return [boundaryOf(ARCHITECTURE.key, ARCHITECTURE.label, by(ARCHITECTURE.key), testingLevel), ...list.map((c) => boundaryOf(c.key, c.label, by(c.key), testingLevel))];
}

// ---------------------------------------------------------------------------------------------
// Ladder and shape (DevbookQualityLadder.cs, DevbookQualityShape.cs)

// The four levels: [{ level, name, state: reached | current | next | ahead, blockers: [{ flag,
// blocksFrom, count }], claimCount }]; a level at or below the current one lists no blocker.
export function ladderOf(boundary, testingLevel) {
  const current = clampLevel(testingLevel);
  const steps = [];
  for (let level = LOWEST; level <= HIGHEST; level++) {
    const state = level < current ? "reached" : level === current ? "current" : level === current + 1 ? "next" : "ahead";
    if (level <= current) { steps.push({ level, name: levelName(level), state, blockers: [], claimCount: 0 }); continue; }
    const blockers = BLOCKS_FROM.filter((e) => e.level <= level)
      .map((e) => ({ flag: e.flag, blocksFrom: e.level, count: boundary.claims.filter((c) => c.flags.some((f) => same(f.flag, e.flag))).length }))
      .filter((b) => b.count > 0);
    const claimCount = boundary.claims.filter((c) => c.flags.some((f) => { const from = blocksFrom(f.flag); return from !== null && from <= level; })).length;
    steps.push({ level, name: levelName(level), state, blockers, claimCount });
  }
  return steps;
}

export const ICE_CREAM_CONE_SHARE = 0.5;
export const REPEAT_PROOF_SHARE = 0.25;

export const SHAPES = Object.freeze({
  "unit-only": Object.freeze({ kind: "unit-only", name: "unit-only", explanation: "Requirements are proved by one type alone, so nothing reaches the product's surface." }),
  "ice-cream-cone": Object.freeze({ kind: "ice-cream-cone", name: "ice-cream cone", explanation: "Mostly e2e: the suite is slow, and a red run does not say which rule broke." }),
  hourglass: Object.freeze({ kind: "hourglass", name: "hourglass", explanation: "Units and e2e but no seam into the app, so requirements are proved only in the browser." }),
  "repeat-proof": Object.freeze({ kind: "repeat-proof", name: "repeat proof", explanation: "The same rule is proved at several levels: keep the lowest." }),
  none: Object.freeze({ kind: "none", name: "no shape found", explanation: "The linked levels make none of the known shapes." }),
});

// The boundary's shape over its linked claims, first match wins: unit-only, ice-cream cone (e2e
// the highest of more than half), hourglass (unit and e2e, no seam), repeat proof (a quarter or
// more at several levels), else none; a boundary with no linked claim has none.
export function shapeOf(boundary) {
  const linked = boundary.claims.filter((c) => c.isLinked);
  if (!linked.length) return SHAPES.none;
  const reaches = (l) => linked.some((c) => c.levels.includes(l));
  if (linked.every((c) => c.levels.length === 1 && c.levels[0] === "unit")) return SHAPES["unit-only"];
  if (linked.filter((c) => c.segment === E2E).length > ICE_CREAM_CONE_SHARE * linked.length) return SHAPES["ice-cream-cone"];
  if (reaches("unit") && reaches(E2E) && !reaches("seam")) return SHAPES.hourglass;
  if (linked.filter((c) => c.levels.length > 1).length >= REPEAT_PROOF_SHARE * linked.length) return SHAPES["repeat-proof"];
  return SHAPES.none;
}

// ---------------------------------------------------------------------------------------------
// Words (DevbookQualityBoundaryPage.razor, DevbookProofMark.razor, DevbookProofFlags.razor)

// "2 claims block L2 Traceable", and at Guarded ", the repository's level".
export function headlineOf(boundary) {
  const n = boundary.blockingCount;
  const level = `L${boundary.nextLevel} ${levelName(boundary.nextLevel)}`;
  const verb = n === 1 ? "claim blocks" : "claims block";
  return boundary.nextLevel === boundary.testingLevel ? `${n} ${verb} ${level}, the repository's level` : `${n} ${verb} ${level}`;
}

export const DEFAULT_REF = "evidence/main";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// "6 Dec 2026", in local time as the desktop app writes it.
export const runDate = (d) => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;

// Where the proof was read from (DevbookQualityReading.SourceLine).
export function sourceLineOf(trace, testingLevel) {
  if (!trace) return `No trace on ${DEFAULT_REF} · ran, passed and proven show once a run publishes one · testing level ${testingLevel}`;
  return `Proof from ${trace.evidenceRef ?? DEFAULT_REF} · trace of ${trace.shortCommit ?? "an unnamed commit"}`
    + (trace.ranAt ? `, run ${runDate(trace.ranAt)}` : "")
    + ` · testing level ${testingLevel}`;
}

// A flag as a Quality row tags it: "L2 · no test linked"; an unlisted flag untagged.
export function flagLabel(flag) {
  const from = blocksFrom(flag.flag ?? flag);
  return from === null ? String(flag.flag ?? flag) : `L${from} · ${flag.flag ?? flag}`;
}

// The flags as a row draws them: the blocking ones first, order kept otherwise.
export const flagsShown = (flags) => [...flags.filter((f) => f.blocks), ...flags.filter((f) => !f.blocks)];

const LADDER = ["linked", "ran", "passed", "proven"];

// A traced claim's proof mark: { rung, slug, words: [{ word, reached }] } — slug skipped for a
// skipped test, failed for a test that ran and did not pass, else the rung.
export function proofMarkOf(row) {
  const rung = rungOf(row);
  const slug = same(row?.result, "skipped") ? "skipped" : rung === "ran" ? "failed" : rung;
  const at = RUNGS.indexOf(rung);
  return { rung, slug, words: LADDER.map((word) => ({ word, reached: RUNGS.indexOf(word) <= at })) };
}

// ---------------------------------------------------------------------------------------------
// The reading (DevbookQualityReading.Read)

// The policy testing.level a .devbook/config.json sets — "testing.level" or testing: { level } —
// else 1.
export function configuredTestingLevel(config) {
  if (typeof config !== "string" || !config.trim()) return LOWEST;
  let json;
  try { json = JSON.parse(config.replace(/^\s*\/\/.*$/gm, "").replace(/,\s*([}\]])/g, "$1")); } catch { return LOWEST; }
  const policy = json?.policy;
  if (!policy || typeof policy !== "object") return LOWEST;
  if (Number.isInteger(policy["testing.level"])) return policy["testing.level"];
  if (Number.isInteger(policy.testing?.level)) return policy.testing.level;
  return LOWEST;
}

// The whole Quality reading: { boundaries, testingLevel, trace, traced, rows (Map address → row),
// sourceLine, opening }. `trace` parseTrace's table or null; `chapters` [{ path, markdown }], the
// rule documents read — each claim titled by its heading, and with no trace still listed with its
// links and the check's flags; a rule row whose file was not read is a claim of its own, titled
// from its anchor. `contexts` the bounded contexts in menu order. `testingLevel` is the trace's,
// else the one given (configuredTestingLevel). `opening` is the key of the boundary the area opens
// on: the first with a claim, else Architecture.
export function proofReadingOf(input = {}) {
  const { documents, claimsOf, finish } = readingParts(input);
  return finish(documents.map(claimsOf));
}

// proofReadingOf's answer with each document's claims read through `inSlices(items, work)`, which
// resolves to work's answers in order and may hand the turn back between two items: herdr stops a
// script turn that runs too long, and every rule document of a large devbook in one turn is that.
export async function proofReadingInSlices(input, inSlices) {
  const { documents, claimsOf, finish } = readingParts(input);
  const lists = await inSlices(documents, claimsOf);
  const [reading] = await inSlices([lists], finish);
  return reading;
}

function readingParts({ trace = null, chapters = [], contexts = [], testingLevel = LOWEST } = {}) {
  const level = clampLevel(trace?.testingLevel ?? testingLevel);
  const rows = rowsByAddress(trace);
  const isArchitecture = (c) => boundaryOfPath(c.path).boundary === ARCHITECTURE.key;
  const known = chapters.filter((c) => boundaryOfPath(c.path));
  return {
    // Architecture's chapter first, then the contexts' files in the order given.
    documents: [...known.filter(isArchitecture), ...known.filter((c) => !isArchitecture(c))],
    claimsOf: (c) => claimsOfChapter(c.path, c.markdown, { trace, testingLevel: level, rows }),
    finish(lists) {
      const read = new Set(known.map((c) => lower(canonicalPath(c.path))));
      const claims = [...lists.flat(), ...claimsOfTrace(trace, read)];
      return {
        ...boundariesPart(claims, level, contexts),
        testingLevel: level,
        trace,
        traced: Boolean(trace),
        rows: new Map(claims.filter((c) => c.row).map((c) => [c.address, c.row])),
        sourceLine: sourceLineOf(trace, level),
      };
    },
  };
}

function boundariesPart(claims, level, contexts) {
  const boundaries = boundariesOf(claims, level, contexts);
  return { boundaries, opening: (boundaries.find((b) => b.claims.length > 0) ?? boundaries[0]).key };
}

// A reading's boundaries listed for `contexts`, from the claims it already holds.
export function withContexts(reading, contexts) {
  return { ...reading, ...boundariesPart(reading.boundaries.flatMap((b) => b.claims), reading.testingLevel, contexts) };
}

// ---------------------------------------------------------------------------------------------
// The read's state: { root, reading, selected, reason, pickOpen, loadingSince }

// A read herdr stopped never settles, not even its catch, so its age is the only sign of it.
const isStuck = (held, now, stuckMs) => Boolean(held?.loadingSince) && now - held.loadingSince >= stuckMs;

// Whether the proof of `root` has to be read without the reader asking: none was begun, or the one
// begun was stopped mid-way.
export const proofReadDue = (held, root, now, stuckMs) => held?.root !== root || isStuck(held, now, stuckMs);

// The state a read of `root` begins with, what `held` shows of the same root kept; null while one is
// under way. The read may write its answer only while the state still carries its `loadingSince`.
export function beginProofRead(held, root, now, stuckMs) {
  const same = held?.root === root ? held : null;
  const stuck = isStuck(same, now, stuckMs);
  if (same?.loadingSince && !stuck) return null;
  return {
    root,
    reading: same?.reading ?? null,
    selected: same?.selected ?? null,
    reason: stuck ? "The last read was stopped before it finished. Reading the claims and their proof again…" : null,
    pickOpen: false,
    loadingSince: now,
  };
}
