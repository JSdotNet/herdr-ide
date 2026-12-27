// The Devbook tab's Quality area drawn for one boundary (design artboard Quality, the desktop app's
// DevbookQualityBoundaryPage.razor), laid out for a pane about 560 px wide: the source line, the
// headline, the testing-level ladder, a bar per kind of claim by highest linked level with its
// legend, the shape, then the claims grouped under the first flag that blocks each, one two-line
// row a claim. quality-proof.js reads; this file draws, and reads trace.json off evidence/main.
// main.js draws the boundary picker above it and opens a claim's chapter when one is pressed.

import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { colors, fontWeight, state as ink } from "./backlog-theme.js";
import {
  ARCHITECTURE, DEFAULT_REF, NO_TEST, configuredTestingLevel, flagLabel, flagsShown, headlineOf, ladderOf, parseTrace,
  pickRunFolder, pickTrace, proofMarkOf, proofReadingInSlices, ruleDocumentsOf, runFoldersOf, shapeOf, traceFilesOf,
} from "./quality-proof.js";

// The refs tried, in order: the remote's evidence branch, then a local one.
const REFS = ["origin/evidence/main", DEFAULT_REF];
const kept = new Map(); // root|sha → { trace, folder, commit, runs }, a commit's
const runTexts = new Map(); // root|sha|file → a run.json's text

const git = (exec, root, args) => exec("git", ["-C", root, ...args], { timeout: 30_000 }).catch(() => null);
const ok = (out) => out?.code === 0 ? String(out.stdout ?? "") : null;

// What the Quality area reads of a git checkout: { trace, ref, reason, chapters, testingLevel }.
// `trace` is the default branch's latest trace.json on evidence/main (origin's, else the local
// branch), or null with `reason` saying why. `exec` is herdr's. With `readText` (herdr's
// readTextFile) it also reads the rule documents — the domain requirements and invariants files
// and arc42's quality chapter — as `chapters` [{ path, markdown }], so claims carry their headings
// and still list without a trace, and `.devbook/config.json`'s testing level for when no trace
// names one. Hand the answer to proofReading.
export async function readProof(root, exec, { readText = null } = {}) {
  if (!root) return { trace: null, ref: null, reason: "No git checkout to read evidence from.", chapters: [], testingLevel: 1 };
  const [found, chapters, testingLevel] = await Promise.all([readTrace(root, exec), readChapters(root, exec, readText), readLevel(root, readText)]);
  return { ...found, chapters, testingLevel };
}

async function readTrace(root, exec) {
  for (const ref of REFS) {
    const sha = ok(await git(exec, root, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]))?.trim();
    if (!sha) continue;
    const key = `${root}|${sha}`;
    const reasonOf = (trace) => (trace ? null : `${DEFAULT_REF} holds no trace.json this tab can read.`);
    if (kept.has(key)) return { ...kept.get(key), sha, ref, reason: reasonOf(kept.get(key).trace) };
    const listing = ok(await git(exec, root, ["-c", "core.quotePath=false", "ls-tree", "-r", "--name-only", sha]));
    const files = traceFilesOf(listing);
    const tables = await Promise.all(files.map(async (f) => parseTrace(ok(await git(exec, root, ["show", `${sha}:${f}`])) ?? "")));
    const trace = pickTrace(tables);
    if (trace) trace.evidenceRef = DEFAULT_REF;
    // The picked trace's folder: the journey runs published with it are under its journeys/. Runs
    // published without a readable trace are still the evidence, off the newest folder of them.
    const traced = trace ? files[tables.indexOf(trace)].split("/").slice(0, -1).join("/") : null;
    const picked = trace ? { folder: traced, commit: traced.slice(0, 7) }
      : pickRunFolder(await Promise.all(runFoldersOf(listing).map(async (f) => ({ folder: f, text: ok(await git(exec, root, ["show", `${sha}:${f}/manifest.json`])) }))));
    const { folder, commit } = picked ?? { folder: null, commit: null };
    const runs = new Set(folder ? String(listing ?? "").split(/\r?\n/).filter((f) => f.startsWith(`${folder}/journeys/`) && f.endsWith("/run.json")) : []);
    kept.set(key, { trace, folder, commit, runs });
    return { trace, folder, commit, runs, sha, ref, reason: reasonOf(trace) };
  }
  return { trace: null, folder: null, commit: null, runs: new Set(), sha: null, ref: null, reason: `No ${DEFAULT_REF} branch here: fetch it, or no run has published one.` };
}

// What the Behaviour view (./behaviour-pane.js) reads of the evidence branch: the same trace,
// run(file) → the text of the run.json published for that repository path, null when none was, and
// `commit`, the short sha those runs are of.
export async function evidenceOf(root, exec) {
  if (!root) return { trace: null, commit: null, run: async () => null };
  const { trace, folder, commit, runs, sha } = await readTrace(root, exec);
  return {
    trace, commit,
    run: async (file) => {
      const path = `${folder}/journeys/${file}`;
      if (!runs.has(path)) return null;
      const key = `${root}|${sha}|${path}`;
      if (!runTexts.has(key)) {
        const text = ok(await git(exec, root, ["show", `${sha}:${path}`]));
        if (text === null) return null;
        runTexts.set(key, text);
      }
      return runTexts.get(key);
    },
  };
}

async function readChapters(root, exec, readText) {
  if (!readText) return [];
  const paths = ruleDocumentsOf(ok(await git(exec, root, ["ls-files", "--", ".devbook/domain", ".devbook/architecture", ".devbook/arc42"])));
  const read = await Promise.all(paths.map(async (path) => ({ path, markdown: await readText(`${root}/${path}`).catch(() => null) })));
  return read.filter((c) => typeof c.markdown === "string");
}

// The repository's testing level, for when no trace names one.
export async function readLevel(root, readText) {
  if (!root || !readText) return 1;
  return configuredTestingLevel(await readText(`${root}/.devbook/config.json`).catch(() => null));
}

// The tones. The design's settled, live and quiet ladder tags are the done, working and idle state
// inks; the fault tone is the error text, the alert tone needs-you. The five level segments take
// the state inks and the brand: no token is a level scale of its own, so these are the nearest.
const TONE = Object.freeze({ fault: colors.errorText, alert: ink.needsYou, settled: ink.done, live: ink.working, quiet: ink.idle });
const SEGMENT_INK = Object.freeze({ unit: ink.idle, seam: ink.working, integration: colors.primary, e2e: ink.done, "count/bench": colors.secondary, [NO_TEST]: TONE.fault });
const LADDER_INK = Object.freeze({ reached: TONE.settled, current: TONE.settled, next: TONE.live, ahead: TONE.quiet });
const MARK_INK = Object.freeze({ proven: TONE.settled, passed: TONE.settled, linked: TONE.quiet, skipped: TONE.alert, failed: TONE.fault, unlinked: TONE.fault });
const KIND_PLURAL = Object.freeze({ requirement: "Requirements", invariant: "Invariants", quality: "Quality scenarios" });
const BAR_WIDTH = 480;

export const small = (text, colour = colors.textSecondary) => div().text_size(11).text_color(colour).child(text);
// A pill: the label in its tone, outlined in it.
export const pill = (id, text, colour) => div().id(id).flex_none().px(6).h(18).flex().items_center().rounded(9).border(1).border_color(colour)
  .text_size(11).text_color(colour).child(text);

// The pane for the picked boundary: `state` { reading, selected } — `reading` proofReadingOf's
// answer, `selected` a boundary key (the reading's `opening` when null or unknown). A claim's title
// and its "Proof →" call `onOpenClaim(claim, cx)`; open claim.path at claim.anchor. Put it in a
// flex column of bounded height: it fills it and scrolls, its scrollbar shown.
export function proofPane(t, state, { onOpenClaim = null } = {}) {
  const pane = v_flex().id("quality-proof").flex_1().min_h(0).gap(14).p(16).overflow_y_scrollbar().mode("always");
  const reading = state?.reading ?? null;
  if (!reading) return pane.child(small(state?.reason ?? "Reading the claims and their proof…", t.muted));
  const boundary = reading.boundaries.find((b) => b.key === state.selected) ?? reading.boundaries.find((b) => b.key === reading.opening) ?? reading.boundaries[0];
  pane.child(div().id("quality-proof-source").text_size(11).text_color(colors.textDisabled).child(reading.sourceLine));
  if (!reading.traced && state?.reason) pane.child(small(state.reason, colors.textDisabled));
  pane.child(div().id("quality-proof-headline").text_size(16).font_weight(fontWeight.semibold).text_color(t.foreground).child(headlineOf(boundary)));
  if (boundary.claims.length === 0) {
    return pane.child(v_flex().id("quality-proof-empty").gap(4).px(12).py(10).rounded(8).bg(colors.backgroundAlt)
      .child(div().font_weight(fontWeight.medium).child(`No claim in ${boundary.label}`))
      .child(small(boundary.key === ARCHITECTURE.key
        ? "arc42's quality chapter holds no quality scenario with a measurement linked."
        : "This context's requirements and invariants files hold no rule chapter.", t.muted)));
  }
  pane.child(ladder(t, boundary, reading.testingLevel));
  for (const bar of boundary.kindLevels) pane.child(kindBar(t, bar));
  const shape = shapeOf(boundary);
  pane.child(v_flex().id("quality-proof-shape").gap(3).px(12).py(8).rounded(8).border(1).border_color(colors.border)
    .child(div().font_weight(fontWeight.medium).child(`Shape: ${shape.name}`))
    .child(small(shape.explanation, t.muted)));
  for (const group of boundary.groups) pane.child(groupOf(t, reading, group, onOpenClaim));
  return pane;
}

// The ladder: four steps side by side, each its level, name and state tag, and above the current
// level what blocks it.
function ladder(t, boundary, testingLevel) {
  const row = h_flex().id("quality-proof-ladder").gap(6).items_start();
  for (const step of ladderOf(boundary, testingLevel)) {
    const colour = LADDER_INK[step.state];
    const ahead = step.state === "next" || step.state === "ahead";
    const blockers = step.blockers.length ? `blocked by ${step.blockers.map((b) => `${b.flag} (${b.count})`).join(", ")}` : ahead ? "nothing blocks it here" : null;
    row.child(v_flex().id(`quality-proof-ladder-${step.level}`).flex_1().min_w(0).gap(4).px(8).py(6).rounded(6).border(1)
      .border_color(step.state === "next" ? colour : colors.border)
      .when(step.state === "current", (el) => el.bg(colors.backgroundAlt))
      .tooltip(step.claimCount ? `${step.claimCount} claim${step.claimCount === 1 ? "" : "s"} block L${step.level}` : `L${step.level} ${step.name}`)
      .child(div().text_size(12).font_weight(fontWeight.semibold).text_color(step.state === "ahead" ? t.muted : t.foreground).child(`L${step.level} ${step.name}`))
      .child(h_flex().gap(4).items_center()
        .child(div().size(7).flex_none().rounded_full().bg(colour))
        .child(small(step.state, colour)))
      .when(Boolean(blockers), (el) => el.child(small(blockers, step.blockers.length ? colors.textSecondary : t.muted))));
  }
  return v_flex().gap(6).child(small("TESTING LEVEL", colors.textSecondary)).child(row);
}

// A segment's px widths: each at least 4 px, the rest shared by count.
function widths(segments, total) {
  const sum = segments.reduce((n, s) => n + s.count, 0) || 1;
  return segments.map((s) => Math.max(4, Math.round((s.count / sum) * total)));
}

// A hatched segment: stripes of its ink over the track, the design's below-level mark.
function hatched(width, colour) {
  const box = h_flex().w(width).h_full().flex_none().overflow_hidden().bg(colors.backgroundRaised);
  for (let x = 0; x < width; x += 4) box.child(div().w(Math.min(2, width - x)).h_full().flex_none().bg(colour)).child(div().w(2).h_full().flex_none());
  return box;
}

// One kind's bar by highest linked level — below-level segments hatched, no test in the fault
// tone — and its legend.
function kindBar(t, bar) {
  const w = widths(bar.segments, BAR_WIDTH);
  const track = h_flex().w(BAR_WIDTH).max_w_full().h(10).rounded(5).overflow_hidden().bg(colors.backgroundRaised);
  const legend = h_flex().flex_wrap().gap(12).text_size(11).text_color(t.muted);
  bar.segments.forEach((s, i) => {
    const colour = SEGMENT_INK[s.level] ?? TONE.quiet;
    track.child(s.belowLevel ? hatched(w[i], colour) : div().w(w[i]).h_full().flex_none().bg(colour));
    legend.child(h_flex().gap(4).items_center()
      .child(s.belowLevel ? hatched(8, colour).h(8).rounded(2) : div().size(8).flex_none().rounded(2).bg(colour))
      .child(div().font_weight(fontWeight.semibold).text_color(colour).child(String(s.count)))
      .child(s.noTest ? NO_TEST : s.belowLevel ? `${s.level} · below its level` : s.level));
  });
  return v_flex().id(`quality-proof-kind-${bar.kind}`).gap(6)
    .child(h_flex().gap(8).items_center()
      .child(div().flex_1().min_w(0).text_size(12).font_weight(fontWeight.medium).child(`${KIND_PLURAL[bar.kind]} by highest linked level`))
      .child(small(String(bar.total), t.muted)))
    .child(track)
    .child(legend);
}

// A group: "L2 · skipped  14", or "Nothing blocks the next level", then its rows.
function groupOf(t, reading, group, onOpenClaim) {
  const id = group.flag ?? "none";
  const list = v_flex().id(`quality-proof-group-${id}`).gap(2).pt(8).border_t(1).border_color(colors.backgroundRaised)
    .child(h_flex().gap(8).items_center().pb(2)
      .child(div().flex_1().min_w(0).text_size(12).font_weight(fontWeight.semibold)
        .text_color(group.flag ? TONE.fault : colors.textSecondary)
        .child(group.blocksFrom ? `L${group.blocksFrom} · ${group.label}` : "Nothing blocks the next level"))
      .child(div().flex_none().px(6).rounded(9).bg(colors.backgroundRaised).text_size(11).text_color(t.muted).child(String(group.claims.length))));
  for (const claim of group.claims) list.child(claimRow(t, reading, claim, onOpenClaim, id));
  return list;
}

// One claim on two lines: its kind tag, its title and "Proof →"; then its level chips (or no
// test), below its level, how far its proof reached, and its flags tagged with their level.
function claimRow(t, reading, claim, onOpenClaim, groupId) {
  const key = `${groupId}-${claim.address}`;
  const open = (el) => (onOpenClaim ? el.cursor_pointer().on_click((_e, cx) => onOpenClaim(claim, cx)) : el);
  const first = h_flex().gap(8).items_center()
    .child(pill(`quality-proof-kind-${key}`, claim.kind, TONE.quiet))
    .child(open(div().id(`quality-proof-title-${key}`).flex_1().min_w(0).truncate().text_size(13).text_color(t.foreground)
      .hover((s) => s.text_color(colors.textLink)).tooltip(`Open ${claim.path} at this heading, with its proof`).child(claim.title)))
    .child(open(div().id(`quality-proof-open-${key}`).flex_none().text_size(11).text_color(t.muted)
      .hover((s) => s.text_color(colors.textLink)).tooltip("Proof on the chapter").child("Proof →")));

  const second = h_flex().gap(4).flex_wrap().items_center().pl(2);
  if (claim.levels.length === 0) second.child(pill(`quality-proof-level-${key}-none`, NO_TEST, TONE.fault));
  for (const level of claim.levels) second.child(pill(`quality-proof-level-${key}-${level}`, level, SEGMENT_INK[level === "count" || level === "bench" ? "count/bench" : level] ?? TONE.quiet));
  if (claim.isBelowLevel) second.child(pill(`quality-proof-below-${key}`, "below its level", TONE.alert));
  second.child(proofMark(t, reading, claim, key));
  flagsShown(claim.flags).forEach((f, i) => second.child(pill(`quality-proof-flag-${key}-${i}`, flagLabel(f), f.blocks ? TONE.fault : TONE.alert)
    .tooltip(f.blocks ? `${f.flag}: blocks the check at this testing level` : `${f.flag}: warns at this testing level`)));

  return v_flex().id(`quality-proof-claim-${key}`).gap(4).px(8).py(6).rounded(6).hover((s) => s.bg(t.hover)).child(first).child(second);
}

// The proof mark: a traced claim's ladder, linked · ran · passed · proven, the rungs past it
// dimmed; an untraced one says only linked or no test.
function proofMark(t, reading, claim, key) {
  const row = reading.rows.get(claim.address) ?? claim.row;
  if (!row) {
    return pill(`quality-proof-mark-${key}`, claim.isLinked ? "linked" : NO_TEST, claim.isLinked ? TONE.quiet : TONE.fault)
      .tooltip("No trace speaks for this claim: ran, passed and proven show once a run traces it");
  }
  const mark = proofMarkOf(row);
  const colour = MARK_INK[mark.slug] ?? TONE.quiet;
  const box = h_flex().id(`quality-proof-mark-${key}`).flex_none().gap(3).px(6).h(18).items_center().rounded(9).border(1).border_color(colour).text_size(11)
    .tooltip(`Linked ${row.linked.length ? row.linked.join(" · ") : "nothing"}; result ${row.result ?? "none"}; proof ${row.proof ?? "none"}.`);
  mark.words.forEach((w, i) => {
    if (i > 0) box.child(div().text_color(colors.textDisabled).child("·"));
    box.child(div().text_color(w.reached ? colour : colors.textDisabled).child(w.word));
  });
  return box;
}

// For main.js: the reading of what readProof answered, a document at a time through its
// `inSlices(items, work)`; withContexts lists the tab's bounded contexts in it.
export const proofReading = (answer, inSlices) => proofReadingInSlices({ trace: answer?.trace ?? null, chapters: answer?.chapters ?? [], testingLevel: answer?.testingLevel ?? 1 }, inSlices);
