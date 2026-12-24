// The Devbook tab's Behaviour view: one bounded context's features, requirements and journeys as
// one graph, read from any of three roots and unfolded a level at a time — the desktop app's
// Behaviour page (DomainBehaviourGraph.cs, .devbook/domain/devbook/features.md#behaviour-view).
// Feature → requirement by `related`, case → journey part by `Proved by:`, journey → feature by the
// journey's `related`. Pure functions, no herdr import, so node --test reads them;
// behaviour-pane.js reads the files and draws what they answer.
//
//   parseBehaviourFile(path, markdown) → one file's features, requirements or journeys;
//   behaviourWork the same in steps, for a script turn that must stay short
//   runFileOf(journey), parseRun(json)  a journey's run.json: where it is, and what it says
//   behaviourOf({ files, trace, runs }) → { groups, requirements, journeys, source, sourceLine }
//   rowsOf(graph, { root, unfolded, rung }) → the lines a root draws, folded nodes closed
//   foldedIds(rows), addressOf(...)     what "Unfold one level" opens, and where a link lands

import { canonicalPath } from "./delivery-state.js";
import { anchorOf, headingsOf } from "./devbook-source.js";
import { domainPartOf } from "./navigator.js";
import { DEFAULT_REF, headingTitle, rank, rowsByAddress, rungOf, runDate, sourceLineOf } from "./quality-proof.js";
import { ownLines, paragraphsOf, plainText, stepsOf } from "./requirement-view.js";

export const ROOTS = Object.freeze([
  { key: "features", label: "Features" },
  { key: "requirements", label: "Requirements" },
  { key: "journeys", label: "Journeys" },
].map(Object.freeze));

// How far a requirement's proof reached, weakest first.
export const RUNGS = Object.freeze(["no test", "failed", "unit only", "linked", "passed", "proven"]);

const REQUIREMENT_LEVELS = ["seam", "integration", "e2e"];
const lower = (s) => String(s ?? "").toLowerCase();
const collapse = (s) => String(s).replace(/\s+/g, " ").trim();
const listOf = (value) => (Array.isArray(value) ? value : value === null || value === undefined || value === "" ? [] : [value])
  .map((v) => String(v).trim()).filter(Boolean);

// ---------------------------------------------------------------------------------------------
// References

// A repository path with its `.` and `..` folded; null when it climbs out of the repository.
function folded(path) {
  const out = [];
  for (const part of path.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!out.length) return null;
      out.pop();
    } else out.push(part);
  }
  return out.join("/");
}

// The address a reference written in `from` names — "<path>#<anchor>", the anchor lower-cased, and
// "<path>#" for a whole file: a repository path (.devbook/…) as it is, any other from the file's
// folder. null when it names no Markdown file.
export function addressOf(from, reference) {
  const text = String(reference ?? "").trim().replace(/^`|`$/g, "").replace(/\\/g, "/");
  const hash = text.indexOf("#");
  const page = (hash < 0 ? text : text.slice(0, hash)).trim();
  if (!/\.md$/i.test(page)) return null;
  const rooted = /^\.[^./]/.test(page) && page.includes("/");
  const path = folded(rooted ? page : `${String(from).split("/").slice(0, -1).join("/")}/${page}`);
  return path === null ? null : `${path}#${hash < 0 ? "" : lower(text.slice(hash + 1).trim())}`;
}

// ---------------------------------------------------------------------------------------------
// Files

// One file of a context: { path, part, title, features | requirements | journeys }, part the kind
// its name says; null for a file the Behaviour view does not read.
export function parseBehaviourFile(path, markdown) {
  const { file, work } = behaviourWork(path, markdown);
  for (const step of work) step();
  return file;
}

// The same in steps: { file, work }, `file` whole once every function of `work` ran, in order. A
// large requirements file parsed at once is more than one script turn should run.
export function behaviourWork(path, markdown) {
  const { part } = domainPartOf(path);
  const text = String(markdown ?? "");
  const headings = headingsOf(text);
  const file = { path, part, title: headings.find((h) => h.level === 1)?.text ?? path.split("/").at(-1) };
  if (part === "features") return { file: { ...file, features: featuresOf(path, text, headings) }, work: [] };
  if (part === "scenarios") return { file: { ...file, journeys: journeysOf(path, text) }, work: [] };
  if (part !== "requirements") return { file: null, work: [] };
  const requirements = [];
  return { file: { ...file, requirements }, work: requirementWork(path, text, headings, requirements) };
}

const relatedOf = (path, h) => listOf(h.meta?.related).map((r) => addressOf(path, r)).filter(Boolean);

const LIST_ITEM = /^\s*[-*+]\s+/;

function featuresOf(path, text, headings) {
  const lines = text.split(/\r?\n/);
  return headings.map((h, i) => ({ h, i })).filter(({ h }) => lower(h.meta?.type) === "feature").map(({ h, i }) => {
    // Each list item is a paragraph of its own, so a list does not run on as one sentence.
    const lead = paragraphsOf(ownLines(lines, headings, i).map((l) => l.replace(/^\s*>\s?/, "")).flatMap((l) => (LIST_ITEM.test(l) ? ["", l.replace(LIST_ITEM, "• ")] : [l])));
    let subFeatures = 0;
    for (let j = i + 1; j < headings.length && headings[j].level > h.level; j++) if (lower(headings[j].meta?.type) === "sub-feature") subFeatures++;
    return { key: `${path}#${h.slug}`, path, anchor: h.slug, title: h.text, lead, summary: firstSentence(lead[0] ?? ""), subFeatures, related: relatedOf(path, h) };
  });
}

// A paragraph's first sentence: up to a full stop, question or exclamation mark a space follows.
const firstSentence = (text) => /^.*?[.!?](?=\s|$)/.exec(text)?.[0] ?? text;

const isRequirement = (h) => (h.meta?.type ? lower(h.meta.type) === "requirement" : /^Requirement:/i.test(h.text));
const PROVED_BY = /^\s*(?:[-*]\s+)?(?:\*\*)?Proved by:(?:\*\*)?\s*(\S.*?)\s*$/i;

// One function per requirement, each adding its own to `out`.
function requirementWork(path, text, headings, out) {
  const lines = text.split(/\r?\n/);
  const seen = new Set();
  return headings.map((h, i) => ({ h, i })).filter(({ h }) => {
    if (h.level < 2 || !isRequirement(h) || seen.has(h.slug)) return false;
    seen.add(h.slug);
    return true;
  }).map(({ h, i }) => () => {
    // The groups over it count as it does: a feature may name a group, and a group its feature.
    const names = [`${path}#${h.slug}`];
    const related = relatedOf(path, h);
    for (let j = i - 1, level = h.level; j >= 0 && level > 2; j--) {
      if (headings[j].level >= level) continue;
      level = headings[j].level;
      if (level < 2) break;
      names.push(`${path}#${headings[j].slug}`);
      related.push(...relatedOf(path, headings[j]));
    }
    const cases = [];
    for (let j = i + 1; j < headings.length && headings[j].level > h.level; j++) {
      if (!/^Scenario:/i.test(headings[j].text)) continue;
      const own = ownLines(lines, headings, j);
      const provedBy = own.map((l) => PROVED_BY.exec(l)?.[1]).filter(Boolean).flatMap((t) => t.split(",")).map((t) => addressOf(path, t)).filter(Boolean);
      cases.push({ title: headings[j].text.replace(/^Scenario:\s*/i, "").trim(), anchor: headings[j].slug, steps: stepsOf(own.filter((l) => !PROVED_BY.test(l))), provedBy });
    }
    const paragraphs = paragraphsOf(ownLines(lines, headings, i));
    const title = headingTitle(h.text);
    out.push({ key: names[0], path, anchor: h.slug, title, shall: paragraphs.find((p) => p.includes("SHALL")) ?? title, tests: listOf(h.meta?.tests), names, related, cases });
  });
}

const FENCE = /^\s*(`{3,}|~{3,})/;
const SHOT = /!\[([^\]]*)\]\(\s*<?shot:([^)\s>]*)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g;
const ITEM = /^( {0,3})(?:[-*+]|\d+[.)])\s+(.*)$/;
const KEYWORDS = ["Given", "When", "Then", "And"];
const maskCode = (line) => line.replace(/(`+)[^`]*?\1/g, (span) => " ".repeat(span.length));

// The journeys of a scenarios file, read as devbook's own parse.mjs reads them, so a journey signs
// here as it does there: each `##` typed `scenario`, its `###` parts, their steps and shot points.
function journeysOf(path, text) {
  const lines = text.split(/\r?\n/);
  const headings = new Map(headingsOf(text).map((h) => [h.line, h]));
  const journeys = [];
  let fence = null;
  let journey = null;
  let part = null;
  let step = null;
  let inList = false;
  let blank = false;
  lines.forEach((line, i) => {
    const marker = FENCE.exec(line);
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = null;
      return;
    }
    if (marker) { fence = marker[1]; return; }
    const h = headings.get(i + 1);
    if (h) {
      if (h.level === 2) {
        journey = { key: `${path}#${h.slug}`, path, slug: h.slug, title: h.text, typed: h.meta?.type === "scenario", meta: h.meta ?? {}, lead: [], entries: [], parts: [], related: relatedOf(path, h) };
        journeys.push(journey);
        part = null;
      } else if (h.level === 3 && journey) {
        part = { title: h.text, anchor: h.slug, steps: [], shots: [], entries: [] };
        journey.parts.push(part);
      }
      [inList, blank, step] = [false, false, null];
      return;
    }
    if (!line.trim()) { blank = true; return; }
    const item = ITEM.exec(line);
    let inStep = false;
    if (part && item && item[1].length <= 1) {
      const bold = /^\*\*([^*]+)\*\*\s*(.*)$/.exec(item[2]);
      const keyword = bold && KEYWORDS.includes(bold[1].trim()) ? bold[1].trim() : null;
      step = { keyword, text: collapse(keyword ? bold[2] : item[2]) };
      part.steps.push(step);
      part.entries.push({ step });
      inList = inStep = true;
    } else if (part && inList && (/^(?:\s{2,}\S|\t)/.test(line) || item || !blank)) {
      if (step) step.text = collapse(`${step.text} ${line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "")}`);
      inStep = true;
    } else {
      [inList, step] = [false, null];
    }
    blank = false;
    const shots = [...maskCode(line).matchAll(SHOT)];
    for (const m of shots) {
      const shot = { label: m[2], caption: m[1] };
      (part ?? journey)?.entries.push({ shot });
      part?.shots.push(shot);
      if (inStep && step) step.text = collapse(step.text.replace(collapse(m[0]), ""));
    }
    if (journey && !part && !shots.length) journey.lead.push(line);
  });
  return journeys.filter((j) => j.typed).map((j) => ({
    ...j,
    summary: firstSentence(plainText(j.lead.join(" "))),
    signature: signatureOf(j),
    parts: j.parts.map((p, n) => ({ ...p, number: n + 1, steps: p.steps.map((s) => ({ keyword: s.keyword, text: plainText(s.text) })) })),
  }));
}

// ---------------------------------------------------------------------------------------------
// Runs and signatures (devbook's signature.mjs)

// The text a journey signs over, as signature.mjs lays it out. `dataHash(name)` gives a data set's
// content hash.
export function canonicalText(journey, dataHash) {
  const m = journey.meta;
  const lines = [];
  const list = (key, values) => { if (values.length) lines.push(`${key}: ${values.map(collapse).join(", ")}`); };
  if (m.start) lines.push(`start: ${collapse(m.start)}`);
  list("actor", listOf(m.actor));
  list("data", listOf(m.data).map((name) => `${collapse(name)}@${dataHash(collapse(name))}`));
  lines.push(`profile: ${collapse(m.profile || "default")}`);
  list("flags", listOf(m.flags));
  list("settings", listOf(m.settings));
  const entry = (e) => (e.shot ? `shot: ${e.shot.label}` : `step: ${collapse(e.step.keyword ? `${e.step.keyword} ${e.step.text}` : e.step.text)}`);
  lines.push(...journey.entries.map(entry));
  for (const p of journey.parts) lines.push(`part: ${collapse(p.title)}`, ...p.entries.map(entry));
  return lines.join("\n");
}

// A journey's signature, null for one that imports data sets: their files are not read here, so no
// run can be held to it.
const signatureOf = (journey) => (listOf(journey.meta.data).length ? null : shortHash(canonicalText(journey)));

function utf8(text) {
  const bytes = [];
  for (const ch of text) {
    const c = ch.codePointAt(0);
    if (c < 0x80) bytes.push(c);
    else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else bytes.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return bytes;
}

// SHA-256's constants: the first 32 bits of the fractional part of a prime's square or cube root.
const PRIMES = [];
for (let n = 2; PRIMES.length < 64; n++) if (PRIMES.every((p) => n % p)) PRIMES.push(n);
const fraction = (x) => ((x - Math.floor(x)) * 0x100000000) | 0;
const K = PRIMES.map((p) => fraction(Math.cbrt(p)));
const START = PRIMES.slice(0, 8).map((p) => fraction(Math.sqrt(p)));

// The first 8 hex of a string's sha256. Written out: herdr's script runtime promises no hash.
export function shortHash(text) {
  const bytes = utf8(text);
  const bits = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(Math.floor(bits / 2 ** (8 * i)) & 255);
  const hash = [...START];
  const rot = (x, n) => (x >>> n) | (x << (32 - n));
  for (let at = 0; at < bytes.length; at += 64) {
    const w = [];
    for (let i = 0; i < 64; i++) {
      if (i < 16) {
        const b = at + i * 4;
        w[i] = (bytes[b] << 24) | (bytes[b + 1] << 16) | (bytes[b + 2] << 8) | bytes[b + 3];
      } else {
        const [x, y] = [w[i - 15], w[i - 2]];
        w[i] = (w[i - 16] + (rot(x, 7) ^ rot(x, 18) ^ (x >>> 3)) + w[i - 7] + (rot(y, 17) ^ rot(y, 19) ^ (y >>> 10))) | 0;
      }
    }
    let [a, b, c, d, e, f, g, h] = hash;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      [h, g, f, e, d, c, b, a] = [g, f, e, (d + t1) | 0, c, b, a, (t1 + t2) | 0];
    }
    [a, b, c, d, e, f, g, h].forEach((v, i) => { hash[i] = (hash[i] + v) | 0; });
  }
  return (hash[0] >>> 0).toString(16).padStart(8, "0");
}

// Where a journey's run is recorded: beside its scenarios file, in a folder of the file's name.
export const runFileOf = (journey) => `${journey.path.replace(/\.md$/i, "")}/${journey.slug}/run.json`;

// A run.json as devbook's reporter writes it (versions 2 and 3): { signature, ranAt (Date | null),
// parts: Map anchor → outcome }; null for anything else, which then reads as never run.
export function parseRun(json) {
  let root;
  try { root = JSON.parse(json); } catch { return null; }
  if (!root || typeof root !== "object" || ![2, 3].includes(root.version)) return null;
  const at = typeof root.ranAt === "string" ? new Date(root.ranAt) : null;
  const parts = (Array.isArray(root.parts) ? root.parts : []).filter((p) => p && typeof p === "object");
  return {
    signature: typeof root.signature === "string" ? lower(root.signature) : null,
    ranAt: at && !Number.isNaN(at.getTime()) ? at : null,
    parts: new Map(parts.map((p) => [lower(p.anchor ?? anchorOf(p.title)), p.outcome])),
  };
}

const isStale = (journey, run) => run.signature === null || run.signature !== journey.signature;

// A part's last run: "never run", "stale", "failed" or "passed".
function partState(journey, run, anchor) {
  if (!run) return "never run";
  if (isStale(journey, run)) return "stale";
  const outcome = run.parts.get(anchor);
  return outcome === "passed" || outcome === "failed" ? outcome : "never run";
}

// A journey's: passed only when every part it has passed.
function journeyState(journey, run) {
  if (!run) return "never run";
  if (isStale(journey, run)) return "stale";
  return journey.parts.length > 0 && journey.parts.every((p) => run.parts.get(p.anchor) === "passed") ? "passed" : "failed";
}

const shortDate = (d) => runDate(d).replace(/ \d+$/, "");

function runLabel(state, run, journey) {
  if (state === "never run") return state;
  const on = run.ranAt ? shortDate(run.ranAt) : null;
  if (state === "stale") return on ? `stale · ran ${on}` : "stale";
  const passed = journey.parts.filter((p) => run.parts.get(p.anchor) === "passed").length;
  return [state, on, `${passed}/${journey.parts.length}`].filter(Boolean).join(" · ");
}

// Why a stale journey's run does not prove its page.
function staleReason(journey, run) {
  if (journey.signature === null) return "This journey imports data sets, which this tab does not read, so it cannot tell whether the run still proves the page.";
  if (run.signature === null) return "This run predates page signatures, so it cannot prove the page as it reads now.";
  return `The page has changed since this run: its signature is ${journey.signature}, the run proved ${run.signature}.`;
}

// ---------------------------------------------------------------------------------------------
// The graph

// A context's Behaviour graph: { groups: [{ caption, features }], requirements, journeys, source,
// sourceLine }. `files` are parseBehaviourFile's answers; `trace` parseTrace's table or null;
// `runs` a Map journey key → { run, commit }, `commit` the short sha the evidence branch published it
// for, null for one read beside its scenarios file; `rows` rowsByAddress(trace), when the caller has it.
export function behaviourOf({ files = [], trace = null, testingLevel = 1, runs = new Map(), rows = rowsByAddress(trace) } = {}) {
  const read = files.filter(Boolean);
  const featureFiles = read.filter((f) => f.features);
  const features = featureFiles.flatMap((f) => f.features);
  const titles = new Map(features.map((f) => [f.key, f.title]));

  const journeys = read.flatMap((f) => f.journeys ?? []).map((j) => {
    const run = runs.get(j.key)?.run ?? null;
    const state = journeyState(j, run);
    return {
      key: j.key, path: j.path, title: j.title, summary: j.summary, state, label: runLabel(state, run, j),
      stale: state === "stale" ? staleReason(j, run) : null,
      features: [...new Set(j.related)].filter((r) => titles.has(r)).map((key) => ({ key, title: titles.get(key) })),
      parts: j.parts.map((p) => ({ number: p.number, title: p.title, anchor: p.anchor, steps: p.steps, shots: p.shots, state: partState(j, run, p.anchor), proves: [] })),
    };
  });
  const partAt = new Map(journeys.flatMap((j) => j.parts.map((part) => [`${j.path}#${part.anchor}`, { journey: j, part }])));

  // The feature a requirement belongs to: the first that names it, or that it or its group names.
  const requirements = read.flatMap((f) => f.requirements ?? []).map((r) => {
    const feature = features.find((f) => r.related.includes(f.key) || r.names.some((n) => f.related.includes(n)))?.key ?? null;
    const row = rows.get(`${lower(canonicalPath(r.path))}#${r.anchor}`) ?? null;
    return { ...proofOf(r, row, partAt), key: r.key, path: r.path, anchor: r.anchor, title: r.title, shall: r.shall, feature };
  });
  for (const r of requirements) {
    for (const c of r.cases) if (c.proof) partAt.get(c.proof.key).part.proves.push({ case: c.title, requirement: r.key, shall: r.shall, mark: r.mark });
  }

  const groups = featureFiles.map((file) => ({
    caption: featureFiles.length > 1 ? file.title === "Features" ? captionOf(file.path) : file.title : null,
    features: file.features.map((f) => ({
      key: f.key, path: f.path, title: f.title, summary: f.summary, lead: f.lead, subFeatures: f.subFeatures,
      requirements: requirements.filter((r) => r.feature === f.key),
      journeys: journeys.filter((j) => j.features.some((x) => x.key === f.key)).map((j) => ({ key: j.key, title: j.title })),
    })),
  }));
  return { groups, requirements, journeys, ...sourceOf(trace, testingLevel, runs) };
}

// A split file's caption when every one is titled by its kind: features.my-day.md reads "My day".
function captionOf(path) {
  const words = (domainPartOf(path).aggregate ?? "context").replace(/[-_]+/g, " ");
  return words[0].toUpperCase() + words.slice(1);
}

const levelOf = (link) => /^([a-z0-9]+):/i.exec(link)?.[1].toLowerCase() ?? "";
const letters = (text) => lower(text).replace(/[^\p{L}\p{N}]/gu, "");

// A requirement's links by the letters of the case each test is named for, the first of a name
// kept: "landinglate" → "seam · GoalsSeamTests.Landing_late".
function testsByCase(tests) {
  const byCase = new Map();
  for (const link of tests) {
    const parts = link.split(":");
    const names = (parts.length > 2 ? parts.slice(2).join(":") : link).split(".");
    const name = letters(names.at(-1));
    if (name && !byCase.has(name)) byCase.set(name, [parts.length > 2 ? parts[0].trim() : null, names.slice(-2).join(".")].filter(Boolean).join(" · "));
  }
  return byCase;
}

// A requirement's mark { rung, level }, its note and its cases.
function proofOf(r, row, partAt) {
  const proofs = r.cases.map((c) => c.provedBy.find((address) => partAt.has(address)) ?? null);
  const walked = proofs.some(Boolean);
  const linked = row?.linked.length ? row.linked.map(lower) : [...new Set(r.tests.map(levelOf).filter(Boolean))];
  const expected = row?.expected.length ? row.expected.map(lower) : REQUIREMENT_LEVELS;
  const unitOnly = !walked && linked.length > 0 && linked.every((l) => l === "unit") && !expected.includes("unit");
  const reached = row
    ? { proven: "proven", passed: "passed", ran: "failed", linked: "linked", unlinked: walked ? "linked" : "no test" }[rungOf(row)]
    : r.tests.length || walked ? "linked" : "no test";

  const tests = testsByCase(r.tests);
  const cases = r.cases.map((c, i) => {
    const at = proofs[i] ? partAt.get(proofs[i]) : null;
    return {
      title: c.title, steps: c.steps, test: tests.get(letters(c.title)) ?? null, result: caseResult(at?.part.state ?? null, reached, r.tests.length > 0),
      proof: at ? { key: proofs[i], journey: at.journey.key, journeyTitle: at.journey.title, number: at.part.number, title: at.part.title, state: at.part.state } : null,
    };
  });

  let rung = unitOnly && reached !== "no test" && reached !== "failed" ? "unit only" : reached;
  // A stale journey proves nothing about today's: its requirement stops at passed.
  if (rung === "proven" && cases.some((c) => c.proof?.state === "stale")) rung = "passed";
  const known = linked.filter((l) => rank(l) !== null).sort((a, b) => rank(b) - rank(a));
  return {
    mark: { rung, level: known[0] ?? (walked ? "e2e" : null) },
    note: row?.flags.length ? row.flags.map((f) => f.flag).join(" · ")
      : unitOnly ? "wrong level: linked at the unit level only, where a requirement is proved at a seam or above" : null,
    cases,
  };
}

// A case's own result: the part that walks it, else its requirement's. A requirement linked only
// because a journey walks another of its cases leaves this one with no test.
function caseResult(part, requirement, tested) {
  if (part === "passed") return requirement === "proven" ? "proven" : "passed";
  if (part === "stale") return ["passed", "proven"].includes(requirement) ? "passed" : "linked";
  if (part === "failed") return "failed";
  if (part) return "linked";
  if (requirement === "linked" && !tested) return "no test";
  return requirement === "proven" ? "passed" : requirement;
}

// Where the proof came from: { source: "evidence" | "committed" | "none", sourceLine }.
function sourceOf(trace, testingLevel, runs) {
  if (trace) return { source: "evidence", sourceLine: sourceLineOf(trace, trace.testingLevel ?? testingLevel) };
  const ran = [...runs.values()].filter((r) => r.run);
  if (!ran.length) return { source: "none", sourceLine: "No evidence yet · marks stop at linked" };
  const at = ran.map((r) => r.run.ranAt).filter(Boolean).sort((a, b) => b - a)[0];
  // Runs the evidence branch published without a readable trace are still its proof.
  if (ran.every((r) => r.commit)) return { source: "evidence", sourceLine: `Proof from ${DEFAULT_REF} · runs of ${ran[0].commit}${at ? `, run ${runDate(at)}` : ""} · no readable trace` };
  return { source: "committed", sourceLine: `Proof from the run committed beside scenarios.md${at ? ` (${runDate(at)})` : ""} · ${DEFAULT_REF} holds no trace` };
}

// ---------------------------------------------------------------------------------------------
// The lines a root draws

// The weakest mark a feature's requirements hold: { rung, label } — "4/4 proven", "1 failed" —
// or null when it has none.
export function weakestOf(requirements) {
  if (!requirements.length) return null;
  const rung = RUNGS.find((x) => requirements.some((r) => r.mark.rung === x));
  const n = requirements.filter((r) => r.mark.rung === rung).length;
  return { rung, label: rung === "proven" ? `${n}/${n} proven` : `${n} ${rung}` };
}

// How many nodes each root lists.
export const countsOf = (graph) => ({
  features: graph.groups.reduce((n, g) => n + g.features.length, 0),
  requirements: graph.requirements.length,
  journeys: graph.journeys.length,
});

// The marks the Requirements root filters by, each with its count; a mark none holds is left out.
export const rungCounts = (graph) => RUNGS.map((rung) => ({ rung, count: graph.requirements.filter((r) => r.mark.rung === rung).length })).filter((x) => x.count > 0);

// The lines of a root, top to bottom: [{ id, depth, kind, … }]. A node — kind feature, requirement,
// case, journey or part — carries `open`, and its own lines follow only when `unfolded` holds its
// id. The other kinds are what an open node holds: caption, text, note, steps, shots, proof, proves,
// walks (a feature's journey) and source (the chapter it is written in).
export function rowsOf(graph, { root = "features", unfolded = new Set(), rung = null } = {}) {
  const rows = [];
  const add = (row) => { rows.push(row); return row; };
  const node = (id, depth, kind, data, inside) => {
    const open = unfolded.has(id);
    add({ id, depth, kind, open, ...data });
    if (open) inside(depth + 1);
  };
  const steps = (id, depth, list) => { if (list.length) add({ id: `${id}/steps`, depth, kind: "steps", steps: list }); };

  const requirement = (parent, depth, r) => {
    const id = `${parent}/${r.key}`;
    node(id, depth, "requirement", { requirement: r }, (d) => {
      if (r.note) add({ id: `${id}/note`, depth: d, kind: "note", text: r.note });
      r.cases.forEach((c, n) => {
        const cid = `${id}/case-${n}`;
        node(cid, d, "case", { case: c }, (e) => {
          if (c.proof) add({ id: `${cid}/proof`, depth: e, kind: "proof", proof: c.proof });
          else steps(cid, e, c.steps);
          if (c.test) add({ id: `${cid}/test`, depth: e, kind: "text", text: c.test });
        });
      });
      add({ id: `${id}/source`, depth: d, kind: "source", path: r.path, anchor: r.anchor });
    });
  };

  if (root === "features") {
    graph.groups.forEach((g, n) => {
      if (g.caption && g.features.length) add({ id: `caption-${n}`, depth: 0, kind: "caption", text: g.caption });
      for (const f of g.features) {
        node(f.key, 0, "feature", { feature: f, weakest: weakestOf(f.requirements) }, (d) => {
          f.lead.forEach((text, i) => add({ id: `${f.key}/lead-${i}`, depth: d, kind: "text", text }));
          for (const r of f.requirements) requirement(f.key, d, r);
          for (const j of f.journeys) add({ id: `${f.key}/walks-${j.key}`, depth: d, kind: "walks", journey: j });
        });
      }
    });
  } else if (root === "requirements") {
    const kept = graph.requirements.filter((r) => rung === null || r.mark.rung === rung);
    const captions = [...graph.groups.flatMap((g) => g.features.map((f) => [f.key, f.title])), [null, "No feature"]];
    for (const [key, text] of captions) {
      const own = kept.filter((r) => r.feature === key);
      if (own.length) add({ id: `caption-${key}`, depth: 0, kind: "caption", text });
      for (const r of own) requirement("requirements", 0, r);
    }
  } else {
    for (const j of graph.journeys) {
      node(j.key, 0, "journey", { journey: j }, (d) => {
        if (j.stale) add({ id: `${j.key}/stale`, depth: d, kind: "note", text: `${j.stale} Its cases read passed at most until it runs again.` });
        for (const p of j.parts) {
          const id = `${j.key}/${p.anchor}`;
          node(id, d, "part", { part: p }, (e) => {
            steps(id, e, p.steps);
            if (p.shots.length) add({ id: `${id}/shots`, depth: e, kind: "shots", shots: p.shots });
            if (p.proves.length) add({ id: `${id}/proves`, depth: e, kind: "proves", proves: p.proves });
          });
        }
      });
    }
  }
  return rows;
}

// The nodes of some lines still folded: what "Unfold one level" opens.
export const foldedIds = (rows) => rows.filter((r) => r.open === false).map((r) => r.id);
