// The Devbook tab's reading pane frame (design artboards Adr and Arc42): the header every chapter
// opens with — its path, kind tag and title, then the chip row of its status, its sync verdict, the
// session's reasons and its open notes — and the LINKS row at its foot. Pure functions, no herdr
// import, so node --test reads them; main.js draws what they answer.

import { verdictTones } from "./backlog-theme.js";
import { canonicalPath, chapterKey } from "./delivery-state.js";
import { chapterName } from "./devbook.js";
import { statusOf } from "./devbook-source.js";
import { areaOf, kindTagOf } from "./navigator.js";

// The verdicts the header draws a badge for, each with its tone; unresolved draws none.
export const VERDICTS = Object.freeze(Object.fromEntries(
  Object.entries(verdictTones).map(([key, tone]) => [key, Object.freeze({ key, label: key, ...tone })]),
));

// The more serious verdict wins when a chapter's sections disagree.
const RANK = ["conflict", "code-ahead", "spec-ahead", "aligned"];

// The verdict a chapter's badge shows, from the verdicts recorded on it (delivery-state.js's
// verdictsIn): the file's own — at "" or its title's anchor — when it has one, else the most
// serious of its sections'. null when none of them is one VERDICTS draws.
export function chapterVerdict(verdicts = [], titleAnchor = null) {
  const known = (verdicts ?? []).filter((v) => v && VERDICTS[v.verdict]);
  const own = known.filter((v) => v.anchor === "" || (titleAnchor && v.anchor === titleAnchor));
  const pool = own.length ? own : known;
  if (pool.length === 0) return null;
  const best = pool.reduce((a, b) => (RANK.indexOf(b.verdict) < RANK.indexOf(a.verdict) ? b : a));
  return VERDICTS[best.verdict];
}

// The backlog:// link that opens a surface in the installed app (local ADR 0098 §10), spelt as
// SurfaceLink.Protocol spells it: backlog://window/<surface>?<key>=<value>&…, each escaped, the
// pairs in the order given and an empty value left out. The Herdr mods grant may not call
// open_window, and the link needs no grant: the app's protocol handler opens it.
export function backlogLinkOf(surface, query = []) {
  const pairs = query.filter(([, v]) => v !== null && v !== undefined && String(v) !== "");
  const tail = pairs.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join("&");
  return `backlog://window/${encodeURIComponent(surface)}${tail ? `?${tail}` : ""}`;
}

const FENCE_OPEN =/^\s*```meta\s*$/;

// Where the body starts in a chapter's Markdown: after the level-1 title and the `meta` block
// under it, which the header draws, when the file opens with them; 0 otherwise. A string index,
// so a selection in the body adds it back before noteSection reads the whole chapter.
export function bodyStart(markdown) {
  const text = String(markdown ?? "");
  const lines = text.split("\n");
  let at = 0;
  let i = 0;
  const skipBlank = () => {
    while (i < lines.length && !lines[i].trim()) at += lines[i++].length + 1;
  };
  skipBlank();
  if (i >= lines.length || !/^#\s+\S/.test(lines[i])) return 0;
  at += lines[i++].length + 1;
  const afterTitle = at;
  skipBlank();
  if (i < lines.length && FENCE_OPEN.test(lines[i])) {
    let j = i + 1;
    let end = at + lines[i].length + 1;
    while (j < lines.length && lines[j].trim() !== "```") end += lines[j++].length + 1;
    if (j >= lines.length) return Math.min(afterTitle, text.length);
    at = end + lines[j].length + 1;
    i = j + 1;
  } else {
    at = afterTitle;
  }
  return Math.min(at, text.length);
}

// A meta value as a list of its words: a list's entries, a string alone, [] for none.
export const listOf = (value) => (Array.isArray(value) ? value : typeof value === "string" && value.trim() ? [value.trim()] : [])
  .map((v) => String(v).trim()).filter(Boolean);

// A record's number from its file name: 0072-the-tasks… → 0072.
const numberOf = (path) => /^(\d{3,})-/.exec(String(path).split("/").at(-1) ?? "")?.[1] ?? null;

// A chip's label for a chapter: "ADR 0003" for a local decision record, "Guideline 0012" for an
// org one under adr/guidelines/ (both folders number from 0001), else its kind tag and name, and
// the section it points into.
export function chapterLabel(path, anchor = "") {
  if (kindTagOf(path) === "ADR" && numberOf(path)) {
    return /\/adr\/guidelines\//i.test(String(path).replace(/\\/g, "/")) ? `Guideline ${numberOf(path)}` : `ADR ${numberOf(path)}`;
  }
  const tag = kindTagOf(path);
  const name = chapterName(path);
  return [tag, anchor ? `${name} § ${anchor}` : name].filter(Boolean).join(" · ");
}

// The header: { path, tag, title, status } of one chapter's model (devbook-source.js's chapterOf),
// or of a path alone when the chapter has no model yet. The status is the title's `status`, or its
// `rating` in the folders that rate instead.
export function headerOf(path, model = null, status = null) {
  return {
    path,
    tag: kindTagOf(path) || String(model?.meta?.type ?? model?.folder ?? "").replace(/[^A-Za-z0-9]/g, "").slice(0, 4).toUpperCase(),
    title: model?.title ?? chapterName(path),
    status: model?.status ?? statusOf(model?.folder, model?.meta?.rating) ?? status ?? null,
  };
}

// The LINKS row of one chapter, in the order it draws them; each chip { key, kind, label, tooltip,
// path?, entryId? } — `path` the tree chapter it opens, null when the tree has none:
// - c4: each element its `c4` and `c4-touches` name, `element` the identifier; main.js opens the
//   C4 view at it (./c4-open.js), and `path` is still the first other chapter whose own `c4`
//   documents that element, a C4 view first;
// - adr: each decision record whose `related` names this chapter, the reverse scan;
// - related, dependsOn: its own `related` and `depends-on`, a decision it already lists not again;
// - entries: each entry whose Devbook references name it, a #brain: one never.
// `models` are the tree's chapter models; `entries` the open entries of the sessions in herdr,
// as their transcripts last read them ({ id, title, devbookReferences }).
export function linksOf(model, { models = [], entries = [] } = {}) {
  if (!model?.path) return [];
  const self = canonicalPath(model.path).toLowerCase();
  const byPath = new Map(models.map((m) => [canonicalPath(m.path).toLowerCase(), m]));
  const meta = model.meta ?? {};
  const chips = [];
  const seen = new Set();
  const push = (chip) => {
    if (seen.has(chip.key)) return;
    seen.add(chip.key);
    chips.push(chip);
  };

  const documenting = (element) => {
    const rank = (m) => (kindTagOf(m.path) === "C4" ? 0 : areaOf(m.path) === "arc42" && kindTagOf(m.path) !== "ADR" ? 1 : 2);
    return models
      .filter((m) => canonicalPath(m.path).toLowerCase() !== self && listOf(m.meta?.c4).includes(element))
      .sort((a, b) => rank(a) - rank(b) || a.path.localeCompare(b.path))[0]?.path ?? null;
  };
  for (const element of [...listOf(meta.c4), ...listOf(meta["c4-touches"])]) {
    const path = documenting(element);
    push({ key: `c4:${element}`, kind: "c4", element, label: `C4 · ${element}`, tooltip: `Open ${element} in the C4 view`, path });
  }

  const reference = (kind, raw) => {
    const { path, anchor } = chapterKey(raw);
    const known = byPath.get(path.toLowerCase())?.path ?? null;
    const shown = known ?? raw.split("#")[0];
    return { key: `ch:${(known ?? path).toLowerCase()}#${anchor}`, kind, label: chapterLabel(shown, anchor), tooltip: raw, path: known };
  };
  const own = [...listOf(meta.related).map((r) => reference("related", r)), ...listOf(meta["depends-on"]).map((r) => reference("dependsOn", r))];
  const ownFiles = new Set(own.map((c) => (c.path ?? "").toLowerCase()).filter(Boolean));

  for (const m of models) {
    if (kindTagOf(m.path) !== "ADR" || canonicalPath(m.path).toLowerCase() === self) continue;
    if (!listOf(m.meta?.related).some((r) => canonicalPath(r).toLowerCase() === self)) continue;
    if (ownFiles.has(m.path.toLowerCase())) continue;
    push({ key: `ch:${m.path.toLowerCase()}#`, kind: "adr", label: chapterLabel(m.path), tooltip: m.title ? `${m.path} — ${m.title}` : m.path, path: m.path });
  }
  for (const c of own) push(c);

  for (const e of entries ?? []) {
    if (!e?.id) continue;
    const refs = (e.devbookReferences ?? []).filter((r) => typeof r === "string" && !r.trim().startsWith("#brain:"));
    if (!refs.some((r) => canonicalPath(r).toLowerCase() === self)) continue;
    const title = String(e.title ?? e.id);
    push({ key: `entry:${String(e.id).toLowerCase()}`, kind: "entry", label: `Entry · ${title}`, tooltip: title, entryId: String(e.id) });
  }
  return chips;
}
