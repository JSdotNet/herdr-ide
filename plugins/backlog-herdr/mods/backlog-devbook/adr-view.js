// The Devbook tab's view of a decision or debt record (design artboard Adr): a file under
// .devbook/arc42/adr/ or .devbook/arc42/tdr/ reads as its number tile, a status track
// Proposed → Decided → Built → Superseded, the amendment that lands with its code, its Decision
// subsections as numbered rows, its Context's first paragraph and what it TOUCHES. Pure functions,
// no herdr import, so node --test reads them; adr-artboard.js draws what they answer.

import { canonicalPath, chapterKey } from "./delivery-state.js";
import { headingsOf } from "./devbook-source.js";
import { areaOf, domainPartOf, kindTagOf } from "./navigator.js";

// The track's steps, in order.
export const STEPS = Object.freeze(["Proposed", "Decided", "Built", "Superseded"]);

const norm = (path) => String(path ?? "").replace(/\\/g, "/");

// What kind of record a path is: { tag: "ADR" | "TDR", subject: "decision" | "debt", number,
// scope: "Local" | "Org" }, or null for any other chapter — a README, an index, a file with no
// number. An org record sits under adr/guidelines/; both folders number from 0001.
export function recordOf(path) {
  const m = /^(?:\.\/)?\.devbook\/arc42\/(adr|tdr)\/(?:(guidelines)\/)?(\d{3,})-[^/]*\.md$/i.exec(norm(path));
  if (!m) return null;
  const adr = m[1].toLowerCase() === "adr";
  return Object.freeze({
    tag: adr ? "ADR" : "TDR",
    subject: adr ? "decision" : "debt",
    number: m[3],
    scope: m[2] ? "Org" : "Local",
  });
}

// The title without its "ADR 0072:" or "TDR 0002 —" prefix.
export function bareTitle(title) {
  return String(title ?? "").replace(/^\s*(?:ADR|TDR)\s*\d+\s*[:\-—–]\s*/i, "").trim();
}

// The lines of one `## <name>` section — its heading excluded, up to the next heading at its level
// or above — with the meta block under its heading taken out. [] when the chapter has none.
// `start` is the heading's line number, `end` the index of the line the section stops before.
function sectionLines(markdown, name) {
  const lines = String(markdown ?? "").split(/\r?\n/);
  const headings = headingsOf(markdown);
  const at = headings.findIndex((h) => h.level === 2 && h.text.trim().toLowerCase() === name.toLowerCase());
  if (at < 0) return { lines: [], start: -1, end: -1 };
  const start = headings[at].line;
  const next = headings.slice(at + 1).find((h) => h.level <= 2);
  const end = next ? next.line - 1 : lines.length;
  return { lines: withoutMeta(lines.slice(start, end)), start, end };
}

// Lines with every fenced meta block taken out.
function withoutMeta(lines) {
  const out = [];
  let inMeta = false;
  for (const line of lines) {
    if (!inMeta && line.trim() === "```meta") inMeta = true;
    else if (inMeta && line.trim() === "```") inMeta = false;
    else if (!inMeta) out.push(line);
  }
  return out;
}

const plain = (text) => String(text ?? "").replace(/\*\*|__|`/g, "").replace(/\s+/g, " ").trim();
const sentencesOf = (text) => plain(text).split(/(?<=[.!?])\s+(?=[A-Z0-9*_`([])/).filter(Boolean);
const unique = (list) => [...new Set(list)];

// A "built" or "merged" that is not negated or still to come: "not built", "not yet built",
// "to be built", "will be merged" and "built on <something>" do not count.
function saysBuilt(text) {
  for (const m of text.matchAll(/\b(built|merged)\b/gi)) {
    const before = text.slice(Math.max(0, m.index - 16), m.index);
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 4);
    if (/\b(?:not|never|to\s+be|will\s+be|be|being)\s+(?:yet\s+)?$/i.test(before)) continue;
    if (/^\s+on\b/i.test(after)) continue;
    return true;
  }
  return false;
}

// The lines before the first `##` heading, the title and its meta block left out: an org record
// under adr/guidelines/ says there where it came from, and has no Status section.
function leadLines(markdown) {
  const lines = String(markdown ?? "").split(/\r?\n/);
  const headings = headingsOf(markdown);
  const title = headings.find((h) => h.level === 1);
  const next = headings.find((h) => h.level >= 2 && (!title || h.line > title.line));
  return withoutMeta(lines.slice(title ? title.line : 0, next ? next.line - 1 : lines.length));
}

// What the Status section says: { word, built, successor, amendment, pullRequests, plans }. Its
// blockquotes are dated amendments — history — so word, built and the amendment read only the
// rest; the successor, the pull requests and the plans read both. A record with no Status section reads its lead instead.
// - word: its first word, lower case ("accepted", "identified", "in-progress", …), null when empty;
// - built: it says built or merged, not negated or still to come;
// - successor: the number of the record that supersedes this one as a whole — a sentence that
//   opens with "Superseded by" (a date may sit between: "Superseded, 2026-11-19, by"), or says
//   this record or decision is; a part superseded is not;
// - amendment: the sentence that says an amendment lands with its code, else null;
// - pullRequests: the numbers after "PR", "PRs" or "pull request", in order;
// - plans: the plans it names, as `+tag` or a `plan/<tag>` branch, each once.
export function statusFacts(markdown) {
  const status = sectionLines(markdown, "Status");
  const all = status.start >= 0 ? status.lines : leadLines(markdown);
  const text = all.filter((l) => !/^\s*>/.test(l)).join("\n");
  const flat = plain(text);
  const everything = plain(all.map((l) => l.replace(/^\s*>\s?/, "")).join("\n"));
  const sentences = sentencesOf(text);
  // A record superseded says so in a dated blockquote as often as in its own words.
  const quoted = sentencesOf(everything);
  const opening = /^[^A-Za-z]*([A-Za-z][A-Za-z-]*)(?:\s+(progress)\b)?/.exec(flat);
  const word = opening ? (opening[2] && /^in$/i.test(opening[1]) ? "in-progress" : opening[1].toLowerCase()) : null;
  let successor = null;
  for (const s of quoted) {
    const m = /^(.*?)\bsuperseded\b(?:\s*,[^,]{1,40},)?\s+by\b(.*)$/i.exec(s);
    if (!m) continue;
    if (!/^\W*(?:(?:this|the)\s+(?:record|decision)(?:\s+as\s+a\s+whole)?\s+(?:is|was|has\s+been)\s+|it\s+(?:is|was|has\s+been)\s+)?$/i.test(m[1])) continue;
    successor = /(\d{3,})/.exec(m[2])?.[1] ?? null;
    if (successor) break;
  }
  const amendment = sentences.find((s) => /\bamend/i.test(s) && /\blands?\s+with\s+(?:its|the)\s+code\b/i.test(s)) ?? null;
  const pullRequests = [];
  for (const m of everything.matchAll(/\b(?:PRs?|pull\s+requests?)\s+((?:#\d+(?:\s*,\s*(?:and\s+)?|\s+and\s+|\s*&\s*)?)+)/gi)) {
    for (const n of m[1].matchAll(/#(\d+)/g)) pullRequests.push(n[1]);
  }
  const plans = [];
  for (const m of everything.matchAll(/(?:^|[\s(])\+([a-z][a-z0-9-]*[a-z0-9])/gi)) plans.push(m[1].toLowerCase());
  for (const m of everything.matchAll(/\bplan\/([a-z][a-z0-9-]*[a-z0-9])/gi)) plans.push(m[1].toLowerCase());
  return { word, built: saysBuilt(flat), successor, amendment, pullRequests: unique(pullRequests), plans: unique(plans) };
}

// The step the workflow state the tool keeps puts a record on (DevbookStatus.SubjectTone's words):
// a decision proposed or unset → Proposed, decided → Decided, declined → Proposed; a debt
// identified or unset → Proposed, planned or in progress → Decided, resolved → Built. null for a
// word it does not know.
const STATE_STEP = {
  decision: { "": 0, proposed: 0, decided: 1, declined: 0 },
  debt: { "": 0, identified: 0, planned: 1, "in-progress": 1, resolved: 2 },
};
// The Status section's own first word, for a record the tool keeps no state on.
// An org record's lead opens "Inherited from the organization's ADR …": decided there.
const WORD_STEP = { proposed: 0, draft: 0, identified: 0, accepted: 1, decided: 1, inherited: 1, planned: 1, "in-progress": 1, resolved: 2, declined: 0, rejected: 0 };

// The status track: { steps: [{ label, phase: "done" | "now" | "off" }], current, declined, from }.
// Superseded when the Status section names a successor, Built when it says built or merged, else
// the workflow state the tool keeps (`state`, devbook_get_state's answer; null when it keeps none
// or could not be asked), else the Status section's first word, else Proposed. `from` says which.
export function trackOf(record, facts, state = null) {
  const subject = record?.subject ?? "decision";
  const kept = typeof state === "string" ? state.trim().toLowerCase() : null;
  let current;
  let from;
  if (facts?.successor) [current, from] = [3, "status"];
  else if (facts?.built) [current, from] = [2, "status"];
  else if (kept && STATE_STEP[subject]?.[kept] !== undefined) [current, from] = [STATE_STEP[subject][kept], "state"];
  else if (facts?.word && WORD_STEP[facts.word] !== undefined) [current, from] = [WORD_STEP[facts.word], "status"];
  else [current, from] = [0, "none"];
  const declined = kept === "declined" || (!kept && (facts?.word === "declined" || facts?.word === "rejected"));
  return {
    current,
    from,
    declined,
    steps: STEPS.map((label, i) => ({ label, phase: i < current ? "done" : i === current ? "now" : "off" })),
  };
}

// The `### n. Title` subsections of `## Decision`, each { n, title, anchor, text }; a subsection
// with no number takes its place in the list.
function decisionsOf(markdown) {
  const { start, end } = sectionLines(markdown, "Decision");
  if (start < 0) return [];
  const lines = String(markdown ?? "").split(/\r?\n/);
  const subs = headingsOf(markdown).filter((h) => h.line > start && h.line <= end && h.level === 3);
  return subs.map((h, i) => {
    const m = /^(\d+)[.)]?\s+(.*)$/.exec(h.text);
    const stop = subs[i + 1] ? subs[i + 1].line - 1 : end;
    const body = withoutMeta(lines.slice(h.line, stop)).join("\n");
    return { n: m ? m[1] : String(i + 1), title: (m ? m[2] : h.text).trim(), anchor: h.slug, text: plain(body) };
  });
}

// The Decision rows: [{ n, title, anchor, mark }]. `mark` is "amending" when this session's branch
// changes the subsection — the file is `changed` and the subsection's text differs from `base`, the
// file at the merge base (null when the branch adds it, undefined when that could not be read,
// which marks none) — else "built" once the record is Built or Superseded, else "planned".
export function decisionRowsOf(markdown, { base, changed = false, current = 0 } = {}) {
  if (base === undefined) changed = false;
  const was = base === null || base === undefined ? null : new Map(decisionsOf(base).map((d) => [d.anchor, d.text]));
  const settled = current >= 2 ? "built" : "planned";
  return decisionsOf(markdown).map(({ n, title, anchor, text }) => ({
    n,
    title,
    anchor,
    mark: changed && (was === null || was.get(anchor) !== text) ? "amending" : settled,
  }));
}

// The Context section's first paragraph, as Markdown — a debt record's "The debt" when it has no
// Context; "" when it has neither.
export function contextLeadOf(markdown) {
  const context = sectionLines(markdown, "Context");
  const lines = context.start >= 0 ? context.lines : sectionLines(markdown, "The debt").lines;
  const first = lines.findIndex((l) => l.trim());
  if (first < 0) return "";
  const stop = lines.findIndex((l, i) => i > first && !l.trim());
  return lines.slice(first, stop < 0 ? lines.length : stop).join("\n").trim();
}

const listOf = (value) => (Array.isArray(value) ? value : typeof value === "string" && value.trim() ? [value.trim()] : [])
  .map((v) => String(v).trim()).filter(Boolean);
const titled = (word) => String(word).replace(/[-_.]+/g, " ").replace(/^./, (c) => c.toUpperCase());

// A domain reference's label: its kind tag, its aggregate (else its context), then the heading
// it points at — "REQ Task › Plans view".
function domainLabel(path, anchor, model) {
  const tag = kindTagOf(path);
  const { aggregate } = domainPartOf(path);
  const context = norm(path).split("/")[2] ?? "";
  const owner = titled(aggregate ?? context);
  const heading = anchor ? model?.headings?.find((h) => h.slug === anchor)?.text?.replace(/^Requirement:\s*/i, "") ?? titled(anchor) : null;
  return [tag, [owner, heading].filter(Boolean).join(" › ")].filter(Boolean).join(" ");
}

// built/total of a domain reference from its file's delivery (delivery-state.js's chapterDelivery):
// the section it points at, the rule it names, else the whole file. null when nothing is counted.
function countsOf(delivery, anchor) {
  if (!delivery) return null;
  let counts = delivery.counts;
  if (anchor) {
    const section = delivery.sections?.find((s) => s.anchor === anchor);
    const rule = delivery.rules?.find((r) => r.anchor === anchor);
    counts = section?.counts ?? (rule ? { built: rule.state === "built" ? 1 : 0, total: 1 } : null);
  }
  return counts && counts.total > 0 ? { built: counts.built, total: counts.total } : null;
}

// A canonical path (.arc42/…, as delivery-state.js spells it) back under .devbook/.
const underDevbook = (canonical) => (canonical.startsWith(".devbook/") ? canonical : `.devbook/${canonical.replace(/^\./, "")}`);

// A record's number chip: { number, label, path, title }, path null when the tree has no such file.
function numberChip(m, raw) {
  const path = m?.path ?? underDevbook(canonicalPath(raw));
  const record = recordOf(path);
  const label = record ? (record.scope === "Org" ? `G${record.number}` : record.number) : path.split("/").at(-1);
  return { number: record?.number ?? null, label, path: m?.path ?? null, title: m?.title ?? path };
}

// What the record TOUCHES:
// - c4: its `c4` elements, drawn in the accent; c4Touches: its `c4-touches`, drawn plain;
// - chapters: each domain chapter its `related` names, [{ key, label, path, anchor, counts }],
//   counts the built/total of what it points at, null when nothing there is counted;
// - buildsOn: each decision record its `related` names; citedBy: each decision record whose
//   `related` names this one — both [{ number, label, path, title }], in number order.
// `models` are the tree's chapter models; `delivery` a Map from path to chapterDelivery.
export function touchesOf(model, { models = [], delivery = new Map() } = {}) {
  const meta = model?.meta ?? {};
  const self = canonicalPath(model?.path ?? "").toLowerCase();
  const byPath = new Map(models.map((m) => [canonicalPath(m.path).toLowerCase(), m]));
  const chapters = [];
  const buildsOn = [];
  const seen = new Set();
  for (const raw of listOf(meta.related)) {
    const { path, anchor } = chapterKey(raw);
    const lower = path.toLowerCase();
    const m = byPath.get(lower) ?? null;
    const full = m?.path ?? underDevbook(path);
    const key = `${lower}#${anchor}`;
    if (seen.has(key) || lower === self) continue;
    seen.add(key);
    if (recordOf(full)) {
      buildsOn.push(numberChip(m, raw));
      continue;
    }
    if (areaOf(full) !== "domain") continue;
    chapters.push({
      key, label: domainLabel(full, anchor, m), path: m?.path ?? null, anchor,
      counts: countsOf(delivery.get(m?.path ?? ""), anchor),
    });
  }
  const citedBy = models
    .filter((m) => recordOf(m.path) && canonicalPath(m.path).toLowerCase() !== self)
    .filter((m) => listOf(m.meta?.related).some((r) => canonicalPath(r).toLowerCase() === self))
    .map((m) => numberChip(m, m.path));
  const byNumber = (a, b) => String(a.label).localeCompare(String(b.label));
  const once = (list) => list.filter((c, i) => list.findIndex((o) => o.label === c.label) === i);
  return {
    c4: listOf(meta.c4),
    c4Touches: listOf(meta["c4-touches"]),
    chapters,
    buildsOn: once(buildsOn).sort(byNumber),
    citedBy: once(citedBy).sort(byNumber),
  };
}

// The line under the track: the record's date, Local or Org, any declined mark, the plans and the
// pull requests its Status section names, as [{ kind, text, number? }] in that order.
export function trackLineOf(record, model, facts, track) {
  const parts = [];
  const date = typeof model?.meta?.date === "string" ? model.meta.date.trim() : "";
  if (date) parts.push({ kind: "date", text: `${record?.subject === "debt" ? "Recorded" : track.current >= 1 ? "Decided" : "Proposed"} ${date}` });
  parts.push({ kind: "scope", text: record?.scope ?? "Local" });
  if (track.declined) parts.push({ kind: "declined", text: "Declined" });
  for (const plan of facts?.plans ?? []) parts.push({ kind: "plan", text: `+${plan}` });
  for (const pr of facts?.pullRequests ?? []) parts.push({ kind: "pr", text: `PR #${pr}`, number: pr });
  return parts;
}
