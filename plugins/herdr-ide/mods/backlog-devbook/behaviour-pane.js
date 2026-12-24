// The Devbook tab's Behaviour view drawn: a bounded context's features, requirements and journeys as
// one graph behind a Features / Requirements / Journeys switch, each node unfolding in place, each
// requirement with how far its proof reached and each journey with its last run. behaviour.js reads
// and joins; this file reads the files and the runs, and draws the lines rowsOf answers. main.js
// holds the state and says what a press does.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { colors, fontWeight, state as ink } from "./backlog-theme.js";
import { ROOTS, behaviourOf, behaviourWork, countsOf, foldedIds, parseRun, rungCounts, runFileOf } from "./behaviour.js";
import { evidenceOf, pill, readLevel, small } from "./quality-proof-pane.js";
import { rowsByAddress } from "./quality-proof.js";
import { withLine } from "./change-line-view.js";
import { RELATED_COLOUR } from "./session-list.js";

const READS = 8;
const rowsOfTrace = new WeakMap(); // trace → its rows by address, for every context
// How many lines are drawn at once: a context unfolded whole holds thousands, and herdr stops a
// render that takes too long.
export const LINES = 120;

// The marks' inks: how far a requirement's proof reached, and how a journey or part last ran.
const MARK_INK = Object.freeze({
  proven: ink.done, passed: ink.done, linked: ink.idle, "unit only": ink.needsYou, failed: colors.errorText, "no test": colors.errorText,
  stale: ink.needsYou, "never run": ink.idle,
});

// Reads a context's graph: { graph, files }. `paths` its behaviour chapters; `read(path)` a chapter's
// text, null when it is not there; `readCommitted(file)` a run.json kept beside its scenarios file,
// null when there is none; `inSlices` main.js's, so no script turn runs long.
export async function readBehaviour({ root, paths, read, readCommitted, readText, exec, inSlices }) {
  const inBatches = async (items, work) => {
    const out = [];
    for (let i = 0; i < items.length; i += READS) out.push(...(await Promise.all(items.slice(i, i + READS).map(work))));
    return out;
  };
  const [texts, evidence, testingLevel] = await Promise.all([
    inBatches(paths, async (path) => ({ path, markdown: await Promise.resolve(read(path)).catch(() => null) })),
    evidenceOf(root, exec),
    readLevel(root, readText),
  ]);
  const parsed = await inSlices(texts.filter((f) => typeof f.markdown === "string"), (f) => behaviourWork(f.path, f.markdown));
  await inSlices(parsed.flatMap((p) => p.work), (step) => step());
  const files = parsed.map((p) => p.file).filter(Boolean);
  if (paths.length && !files.length) throw new Error("This context's features, requirements and scenarios files could not be read.");
  // The evidence branch's run of a journey first, then the one committed beside its scenarios file.
  const runs = new Map();
  await inBatches(files.flatMap((f) => f.journeys ?? []), async (journey) => {
    const file = runFileOf(journey);
    const published = parseRun(await evidence.run(file));
    const run = published ?? parseRun(await Promise.resolve(readCommitted(file)).catch(() => null));
    if (run) runs.set(journey.key, { run, commit: published ? evidence.commit : null });
  });
  const { trace } = evidence;
  if (trace && !rowsOfTrace.has(trace)) await inSlices([trace], () => rowsOfTrace.set(trace, rowsByAddress(trace)));
  const [graph] = await inSlices([null], () => behaviourOf({ files, trace, testingLevel, runs, rows: rowsOfTrace.get(trace) }));
  return graph;
}

// The view for `state` { context, label, root, unfolded, rung, from, graph, problem }, `rows` rowsOf's
// answer for it, null before the graph is read, drawn LINES at a time from `from`; `files` its
// chapters [{ path, name, notes, mine }]. `on` handles a press: set(patch), toggle(id), openFile(path),
// openRule(path, anchor), show(root, ids), which scrolls to the last id. The controls stay over the
// lines, which alone scroll, by `scroll`.
export function behaviourPane(t, state, rows, files, on, scroll) {
  const pane = v_flex().id(`behaviour-${state.context}`).flex_1().min_h(0).gap(10).px(14).pt(12);
  pane.child(div().text_size(16).font_weight(fontWeight.semibold).child(`${state.label} · Behaviour`)).child(fileChips(t, files, on));
  if (state.problem) pane.child(div().text_size(12).text_color(colors.errorText).child(state.problem));
  const graph = state.graph;
  if (!graph) return state.problem ? pane : pane.child(small("Reading the features, requirements and journeys…", t.muted));

  const { root, unfolded, rung } = state;
  const counts = countsOf(graph);
  const roots = h_flex().id("behaviour-roots").flex_1().min_w(0).gap(4).items_center();
  for (const r of ROOTS) roots.child(choice(t, `behaviour-root-${r.key}`, `${r.label} ${counts[r.key]}`, r.key === root, (cx) => on.set({ root: r.key }, cx)));
  const folded = foldedIds(rows);
  pane.child(h_flex().gap(6).items_center().child(roots)
    .when(folded.length > 0, (el) => el.child(action(t, "behaviour-unfold", "Unfold one level", true, (cx) => on.set({ unfolded: new Set([...unfolded, ...folded]), from: 0 }, cx))))
    .when(rows.some((r) => r.open), (el) => el.child(action(t, "behaviour-fold", "Fold all", true, (cx) => on.set({ unfolded: new Set(), from: 0 }, cx)))));
  pane.child(div().id("behaviour-source").text_size(11).text_color(t.muted).child(graph.sourceLine));

  if (root === "requirements" && counts.requirements > 0) {
    const chips = h_flex().id("behaviour-rungs").flex_wrap().gap(4).child(choice(t, "behaviour-rung-all", "All", rung === null, (cx) => on.set({ rung: null }, cx)));
    for (const r of rungCounts(graph)) chips.child(choice(t, `behaviour-rung-${r.rung}`, `${r.rung} ${r.count}`, rung === r.rung, (cx) => on.set({ rung: rung === r.rung ? null : r.rung }, cx)));
    pane.child(chips);
  }
  if (rows.length === 0) return pane.child(emptyRoot(t, state, counts, on));

  const list = v_flex().id(`behaviour-lines-${state.context}`).flex_1().min_h(0).gap(1).pb(14).overflow_y_scrollbar().mode("always").track_scroll(scroll);
  // Folding can leave fewer lines than the page shown starts at.
  const from = Math.min(state.from, Math.floor((rows.length - 1) / LINES) * LINES);
  for (const row of rows.slice(from, from + LINES)) list.child(line(t, row, on));
  pane.child(list);
  if (rows.length <= LINES) return pane;
  return pane.child(h_flex().id("behaviour-pages").flex_none().gap(8).pb(10).items_center()
    .child(action(t, "behaviour-previous", "Previous", from > 0, (cx) => on.set({ from: from - LINES }, cx)))
    .child(action(t, "behaviour-next", "Next", from + LINES < rows.length, (cx) => on.set({ from: from + LINES }, cx)))
    .child(small(`Lines ${from + 1}–${Math.min(from + LINES, rows.length)} of ${rows.length}`, t.muted)));
}

function emptyRoot(t, state, counts, on) {
  const text = state.root === "journeys" ? `No journeys in ${state.label} yet.`
    : state.root === "features" ? `No features in ${state.label} yet.`
      : counts.requirements > 0 ? "No requirement holds this mark now." : `No requirements in ${state.label} yet.`;
  return h_flex().gap(8).items_center().child(div().text_size(12).text_color(t.muted).child(text))
    .when(state.root !== "requirements" && counts.requirements > 0, (el) => el
      .child(action(t, "behaviour-to-requirements", "Show the requirements", true, (cx) => on.set({ root: "requirements" }, cx))));
}

// The files the graph is read from, each opening as its chapter, with its open notes.
function fileChips(t, files, on) {
  const row = h_flex().id("behaviour-files").flex_wrap().gap(6);
  for (const f of files) {
    row.child(withLine(h_flex().id(`behaviour-file-${f.path}`), `behaviour-file-${f.path}`, f.change).gap(5).px(8).h(22).items_center().rounded(4).border(1).border_color(t.border).text_size(11).text_color(t.muted)
      .cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(`Open ${f.path}`)
      .on_click((_e, cx) => on.openFile(f.path, cx))
      .when(f.mine, (el) => el.child(div().size(7).flex_none().rounded_full().bg(RELATED_COLOUR)))
      .child(f.name)
      .when(f.notes > 0, (el) => el.child(div().text_color(ink.needsYou).child(`${f.notes} note${f.notes === 1 ? "" : "s"}`))));
  }
  return row;
}

const choice = (t, id, label, picked, onPick) => div().id(id).flex_none().px(8).h(22).flex().items_center().rounded(4).text_size(12)
  .when(picked, (el) => el.bg(t.selected).text_color(t.foreground))
  .when(!picked, (el) => el.cursor_pointer().text_color(t.muted).hover((s) => s.bg(t.hover)).on_click((_e, cx) => onPick(cx)))
  .child(label);

const action = (t, id, label, enabled, onPress) => div().id(id).flex_none().px(8).h(22).flex().items_center().rounded(4).border(1).border_color(t.strong)
  .text_size(11).text_color(t.muted)
  .when(!enabled, (el) => el.opacity(0.5))
  .when(enabled, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => onPress(cx)))
  .child(label);

const mark = (id, label, slug) => pill(id, label, MARK_INK[slug] ?? ink.idle);
const requirementMark = (id, m) => mark(id, [m.level, m.rung].filter(Boolean).join(" · "), m.rung);

// One line of the graph, indented by its depth.
function line(t, row, on) {
  const indent = 4 + row.depth * 16;
  if (row.open !== undefined) return node(t, row, indent, on);
  const box = () => v_flex().id(`behaviour-${row.id}`).pl(indent + 18).pr(8).py(2).gap(3).text_size(12);
  const text = (value, colour = t.muted) => div().w_full().min_w(0).text_color(colour).child(value);
  const link = (id, label, tooltip, onPress) => div().id(id).w_full().min_w(0).cursor_pointer().text_color(colors.textLink).hover((s) => s.text_color(t.foreground))
    .tooltip(tooltip).on_click((_e, cx) => onPress(cx)).child(label);
  switch (row.kind) {
    case "caption":
      return div().id(`behaviour-${row.id}`).pt(8).pb(2).px(4).text_size(11).font_weight(fontWeight.semibold).text_color(t.muted).child(row.text);
    case "note":
      return box().child(text(row.text, ink.needsYou));
    case "steps":
      return box().children(row.steps.map((s) => h_flex().gap(5).items_start()
        .when(Boolean(s.keyword), (el) => el.child(div().flex_none().font_weight(fontWeight.bold).text_color(colors.primary).child(s.keyword)))
        .child(div().flex_1().min_w(0).text_color(t.muted).child(s.text))));
    case "shots":
      return box().children(row.shots.map((s) => text(`Screenshot: ${s.caption || s.label}`, t.dim)));
    case "proof":
      return box().child(h_flex().gap(8).items_center()
        .child(link(`behaviour-link-${row.id}`, `Proved by ${row.proof.journeyTitle}, part ${row.proof.number}: ${row.proof.title}`, "Show this part of the journey",
          (cx) => on.show("journeys", [row.proof.journey, `${row.proof.journey}/${row.proof.key.split("#")[1]}`], cx)).flex_1())
        .child(mark(`behaviour-proof-state-${row.id}`, row.proof.state, row.proof.state)));
    case "proves":
      return box().child(text("Proves")).children(row.proves.map((p, i) => link(`behaviour-link-${row.id}-${i}`, `${p.case} · ${p.shall}`, "Show this requirement",
        (cx) => on.show("requirements", [`requirements/${p.requirement}`], cx))));
    case "walks":
      return box().child(link(`behaviour-link-${row.id}`, `Walked by ${row.journey.title}`, "Show this journey", (cx) => on.show("journeys", [row.journey.key], cx)));
    case "source":
      return box().child(link(`behaviour-link-${row.id}`, `Open in ${row.path.split("/").at(-1)}`, row.path, (cx) => on.openRule(row.path, row.anchor, cx)));
    default:
      return box().child(text(row.text));
  }
}

// A node: its chevron, title and mark; folded, a feature's or journey's one-line summary under it.
function node(t, row, indent, on) {
  const id = `behaviour-${row.id}`;
  const parts = {
    feature: () => {
      const f = row.feature;
      return { title: f.title, summary: f.summary, marks: [f.subFeatures > 0 ? small(`${f.subFeatures} sub-feature${f.subFeatures === 1 ? "" : "s"}`, t.muted) : null, row.weakest ? mark(`${id}-mark`, row.weakest.label, row.weakest.rung) : null] };
    },
    requirement: () => ({ title: row.requirement.shall, marks: [requirementMark(`${id}-mark`, row.requirement.mark)] }),
    case: () => ({ title: row.case.title, marks: [mark(`${id}-mark`, row.case.result, row.case.result)] }),
    journey: () => ({ title: row.journey.title, summary: row.journey.summary, marks: [mark(`${id}-mark`, row.journey.label, row.journey.state)] }),
    part: () => ({ title: `${row.part.number}. ${row.part.title}`, marks: [mark(`${id}-mark`, row.part.state, row.part.state)] }),
  }[row.kind]();
  const top = row.kind === "feature" || row.kind === "journey";
  // A folded requirement keeps its line to one row; unfolded, its whole sentence shows.
  const title = div().flex_1().min_w(0).text_color(t.foreground).when(top, (el) => el.font_weight(fontWeight.medium)).when(!row.open, (el) => el.truncate()).child(parts.title);
  return v_flex().id(id).gap(2).pl(indent).pr(8).py(4).rounded(4).cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(parts.title)
    .on_click((_e, cx) => on.toggle(row.id, cx))
    .child(h_flex().gap(8).items_center()
      .child(div().w(10).flex_none().child(svg(`mods/backlog-devbook/chevron-${row.open ? "down" : "right"}.svg`).size(10)))
      .child(title)
      .children(parts.marks.filter(Boolean)))
    .when(Boolean(parts.summary) && !row.open, (el) => el.child(div().pl(18).min_w(0).truncate().text_size(12).text_color(t.muted).child(parts.summary)));
}
