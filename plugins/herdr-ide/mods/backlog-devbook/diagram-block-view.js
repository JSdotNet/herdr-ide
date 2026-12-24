// A chapter's Mermaid sequence, state and class diagrams and flowcharts drawn in place of their source (design artboard
// Diagram). The body is split at each drawn block (./diagram-blocks.js): the words between stay
// selectable Markdown, and each block becomes a card with three tabs — Diagram, Steps · n and
// Mermaid source. A sequence diagram is drawn here: lane headers, dashed lifelines, numbered
// messages with their heads (a self-message as a hook), labels above, and Step through, which
// lights one message at a time. A state diagram is laid out by ./diagram-layout.js and drawn on
// ./diagram-view.js's surface, and so is a class diagram outside a `type: model` chapter, as the
// Model artboard draws its own (Relations · n in place of Steps; a model chapter's class block stays
// source, its artboard drawing it) and a flowchart (Links · n), read by ./flowchart.js. A step the session's branch changes is drawn in teal. Under the
// body, DIAGRAMS IN THIS CONTEXT lists every diagram block in the chapters of the same context;
// a row opens that block's view — the card alone, with the way back to the whole chapter.
//
//   diagramBody(view, t, { path, body, offset, base, facts })  // null when no block is drawn
//   diagramRuns(view, t, { path, text, offset, base })         // one arc42 block, null likewise
//   withDiagramContext(view, t, el, { path, facts })           // el with the context list under it
//   readDiagramFacts({ root, paths, path, markdown, inSlices }) // the context's diagram blocks

import { PathBuilder, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { readTextFile, run } from "herdr";
import { colors, fontWeight, fonts, state as stateTones } from "./backlog-theme.js";
import { METRICS, MIN_ZOOM, SURFACE, TOOLS_FULL, boundsOf } from "./diagram.js";
import { layoutGraph } from "./diagram-layout.js";
import { DiagramSurface } from "./diagram-view.js";
import { SEQUENCE, changedSteps, classGraph, clip, contextDiagrams, contextOf, diagramBlocksOf, drawsBlock, hasOwnView, parseSequence, parseState, segmentsOf, sequenceLayout, stateGraph, stepsOf } from "./diagram-blocks.js";
import { flowGraph, notDrawn, parseFlowchart } from "./flowchart.js";
import { withGutterLine, withLine } from "./change-line-view.js";
import { isModelChapter } from "./model-view.js";

// Whether the chapter open in the tab at `path` is a model chapter, whose class blocks its Model
// artboard draws, so they stay source here.
const modelOpen = (view, path) => view.open?.path === path && isModelChapter(view.open?.model);

// The ink of a step: plain, changed on the session's branch, and the one Step through lights.
const INK = Object.freeze({ line: colors.textSecondary, text: colors.textPrimary, teal: stateTones.working, on: colors.primary });
// The height the drawing area of a card is held to; a taller or wider sequence scrolls inside it.
const MAX_H = 470;
// The foot strip under a sequence, where Step through and Open full size sit.
const FOOT = 34;
// How long the context's chapters are kept before they are read again.
const FACTS_MS = 30_000;
const held = new Map(); // root|context → { at, files }

// The diagram blocks in the chapters of `path`'s context: [{ path, index, kind, tag, name, where,
// drawn }]. With a worktree each chapter of the context `paths` lists is read from the disk; without
// one only the open chapter's own blocks are known. `inSlices` main.js's, so no script turn runs long.
export async function readDiagramFacts({ root, paths = [], path, markdown, inSlices }) {
  const context = contextOf(path);
  if (!root || !context) return contextDiagrams([{ path, markdown }], path);
  const key = `${root}|${context}`;
  let kept = held.get(key);
  if (!kept || Date.now() - kept.at > FACTS_MS) {
    const mine = paths.filter((p) => p.startsWith(context) && p.toLowerCase().endsWith(".md"));
    const files = await Promise.all(mine.map(async (p) => ({ path: p, markdown: await readTextFile(`${root}/${p}`).catch(() => "") })));
    kept = { at: Date.now(), files };
    held.set(key, kept);
  }
  // The open chapter as read now, not as kept.
  const files = kept.files.some((f) => f.path === path) ? kept.files.map((f) => (f.path === path ? { path, markdown } : f)) : [...kept.files, { path, markdown }];
  return (await inSlices(files, (f) => contextDiagrams([f], path))).flat();
}

// What a card keeps between renders: its tab, the step lit and its graph's surface.
function cardState(view, key) {
  view.diagramCards ??= new Map();
  if (!view.diagramCards.has(key)) view.diagramCards.set(key, { tab: "diagram", step: null, surface: null });
  return view.diagramCards.get(key);
}

const label = (text) => div().text_size(11).font_weight(fontWeight.semibold).text_color(colors.textSecondary).child(text);

function tabs(t, id, s, count, steps = "Steps") {
  const tab = (key, text) => {
    const on = s.tab === key;
    return div().id(`${id}-tab-${key}`).px(10).py(6).text_size(12).cursor_pointer()
      .border_b(2).border_color(on ? colors.primary : "#00000000")
      .text_color(on ? t.foreground : colors.textSecondary)
      .when(on, (e) => e.font_weight(fontWeight.medium))
      .when(!on, (e) => e.hover((st) => st.text_color(t.foreground)))
      .on_click((_e, cx) => { s.tab = key; cx.notify(); })
      .child(text);
  };
  return h_flex().id(`${id}-tabs`).gap(4).border_b(1).border_color(SURFACE.border)
    .child(tab("diagram", "Diagram"))
    .child(tab("steps", `${steps} · ${count}`))
    .child(tab("source", "Mermaid source"));
}

function control(id, text, tooltip, onClick) {
  return div().id(id).px(8).py(3).rounded(4).border(1).border_color(colors.border).bg(colors.background)
    .text_size(11).text_color(colors.textSecondary).whitespace_nowrap().cursor_pointer()
    .hover((st) => st.bg(colors.backgroundRaised)).tooltip(tooltip)
    .on_click((_e, cx) => onClick(cx)).child(text);
}

// The ink of message n: lit while Step through stands on it, teal when the branch changes it.
const inkOf = (m, s) => (s.step === m.n ? INK.on : m.teal ? INK.teal : INK.line);

// The arrow head at (x, y) pointing along dir (1 right, -1 left), as a closed triangle.
function head(b, x, y, dir) {
  const { length, half } = METRICS.arrow;
  b.add_polygon([[x + 0.5, y + 0.5], [x - dir * length + 0.5, y - half + 0.5], [x - dir * length + 0.5, y + half + 0.5]], true);
}

// A sequence diagram's drawing: the headers and lifelines, each message's line, head and label.
function sequenceDrawing(id, layout, s) {
  const canvas = div().relative().w(layout.width).h(layout.height).flex_none();
  for (const l of layout.lanes) {
    canvas.child(div().absolute().left(l.cx).top(layout.lifeline.top).w(1).h(Math.max(0, layout.lifeline.bottom - layout.lifeline.top))
      .border_l(1).border_dashed().border_color(SURFACE.divider));
    canvas.child(div().id(`${id}-lane-${l.id}`).absolute().left(l.x).top(SEQUENCE.margin).w(l.w).h(SEQUENCE.headerH)
      .flex().items_center().justify_center().rounded(6).border(1).border_color(SURFACE.divider).bg(SURFACE.box)
      .text_size(11).font_weight(fontWeight.semibold).text_color(SURFACE.title).truncate().tooltip(l.actor ? `${l.name} (actor)` : l.name)
      .child(l.name));
  }
  // The heads, one filled path per ink.
  const byInk = new Map();
  for (const m of layout.messages) {
    const ink = inkOf(m, s);
    const dim = s.step !== null && s.step !== m.n;
    const line = (el) => (m.dashed ? el.border_dashed() : el);
    if (m.self) {
      const { hookW, hookH } = SEQUENCE;
      canvas.child(line(div().absolute().left(m.x1).top(m.y).w(hookW).h(hookH).border_t(1).border_r(1).border_b(1).border_color(ink))
        .when(dim, (e) => e.opacity(0.35)));
    } else {
      const x = Math.min(m.x1, m.x2);
      canvas.child(line(div().absolute().left(x).top(m.y).w(Math.abs(m.x2 - m.x1)).h(1).border_t(1).border_color(ink))
        .when(dim, (e) => e.opacity(0.35)));
    }
    if (m.head !== "none" && !dim) {
      if (!byInk.has(ink)) byInk.set(ink, []);
      byInk.get(ink).push(m);
    }
    canvas.child(div().id(`${id}-msg-${m.n}`).absolute().left(m.label.x).top(m.label.y).w(m.label.w).h(METRICS.label.line)
      .flex().items_center().when(!m.self, (e) => e.justify_center()).gap(4)
      .text_size(METRICS.label.size).whitespace_nowrap().bg(SURFACE.bg).tooltip(m.label.full || `Message ${m.n}`)
      .when(dim, (e) => e.opacity(0.35))
      .child(div().font_weight(fontWeight.semibold).text_color(ink).child(String(m.n)))
      .when(Boolean(m.label.words), (e) => e.child(div().text_color(m.teal || s.step === m.n ? ink : INK.text).child(m.label.words))));
  }
  for (const [ink, list] of byInk) {
    const b = PathBuilder.fill();
    for (const m of list) {
      if (m.self) head(b, m.x1, m.y + SEQUENCE.hookH, -1);
      else head(b, m.x2, m.y, m.dir);
    }
    canvas.child(window.paint_path(b.build(), ink).absolute().top(0).left(0).size_full());
  }
  return canvas;
}

function sequencePanel(id, block, s, changed) {
  const layout = sequenceLayout(parseSequence(block.source), { changed });
  const count = layout.messages.length;
  const foot = h_flex().gap(4).items_center().justify_end().px(10).h(FOOT).flex_none();
  if (s.step === null) {
    if (count) foot.child(control(`${id}-step`, "Step through ▸", "Light one message at a time", (cx) => { s.step = 1; cx.notify(); }));
  } else {
    foot.child(control(`${id}-prev`, "◂", "The message before", (cx) => { s.step = Math.max(1, s.step - 1); cx.notify(); }))
      .child(div().px(4).text_size(11).text_color(colors.textSecondary).child(`${s.step} / ${count}`))
      .child(control(`${id}-next`, "▸", "The next message", (cx) => { s.step = Math.min(count, s.step + 1); cx.notify(); }))
      .child(control(`${id}-stop`, "Done", "Show every message", (cx) => { s.step = null; cx.notify(); }));
  }
  foot.child(control(`${id}-full`, "Open full size", "Show the Tool panes full screen", () => run(TOOLS_FULL)));
  const h = Math.min(MAX_H, layout.height);
  return v_flex().id(`${id}-panel`).w_full().flex_none().rounded(8).border(1).border_color(SURFACE.border).bg(SURFACE.bg).font_family(fonts.base)
    .child(div().id(`${id}-scroll`).w_full().h(h).overflow_scrollbar().child(sequenceDrawing(id, layout, s)))
    .child(foot);
}

// The graph a block is laid out from, for each kind drawn on the diagram surface. A class diagram
// outside a model chapter is the Model artboard's; it draws no changed step.
const GRAPHS = {
  state: (source, changed) => stateGraph(parseState(source), { changed }),
  flow: (source, changed) => flowGraph(parseFlowchart(source), { changed, clip }),
  class: (source) => classGraph(source),
};

// The widest flowchart drawn, px at 100%: past it even the smallest zoom shows only a part.
const MAX_W = 900 / MIN_ZOOM;

// What is read of a block, kept by its text, so the chapter shown and its next reading each find
// theirs; the oldest goes past MAX_KEPT.
const MAX_KEPT = 200;
const stepsRead = new Map(); // kind|source → { base, changed, count }
const layouts = new Map(); // kind|source|changed steps → { why, drawn }
function keep(map, key, value, most = MAX_KEPT) {
  map.delete(key);
  map.set(key, value);
  if (map.size > most) map.delete(map.keys().next().value);
  return value;
}

// Every Mermaid block of a chapter, or of its merge-base copy.
const chapterBlocks = new Map(); // markdown → diagramBlocksOf's answer
const blocksOfChapter = (markdown) => chapterBlocks.get(markdown) ?? keep(chapterBlocks, markdown, diagramBlocksOf(markdown), 4);

// The blocks in `text`, the open chapter's from `offset`, their offsets `text`'s own: taken from the
// chapter's, so a render reads no text again.
function blocksIn(view, text, offset) {
  const markdown = view.open?.markdown;
  if (typeof markdown !== "string" || !markdown.startsWith(text, offset)) return diagramBlocksOf(text);
  return blocksOfChapter(markdown).filter((b) => b.start >= offset && b.end <= offset + text.length)
    .map((b) => ({ ...b, start: b.start - offset, end: b.end - offset }));
}

// The steps the branch changes against `base`, and how many the block has.
function readSteps(block, base) {
  const key = `${block.kind}|${block.source}`;
  const held = stepsRead.get(key);
  return held && held.base === base ? held : keep(stepsRead, key, { base, changed: changedSteps(block, base, base ? blocksOfChapter(base) : null), count: stepsOf(block).length });
}

// A block's graph laid out, or `why` it is not drawn.
function layoutOf(block, changed) {
  const key = `${block.kind}|${block.source}|${[...changed].join(",")}`;
  const held = layouts.get(key);
  if (held) return held;
  const why = block.kind === "flow" ? notDrawn(parseFlowchart(block.source)) : null;
  const drawn = why ? null : layoutGraph(GRAPHS[block.kind](block.source, changed));
  const wide = block.kind === "flow" && !why && boundsOf(drawn).w > MAX_W;
  return keep(layouts, key, { why: wide ? "Not drawn: too wide to show." : why, drawn });
}

// Reads a chapter's drawn blocks ahead of the render that first shows them, each comparison and each
// layout on a script turn of its own: herdr stops a render that lays out several. `model` is the
// chapter's, `base` its merge-base copy, and `pause()` ends a turn.
export async function readyDiagrams(model, markdown, base, pause) {
  if (hasOwnView(model.path)) return;
  if (base) {
    blocksOfChapter(base);
    await pause();
  }
  for (const block of blocksOfChapter(markdown).filter((b) => drawsBlock(b.kind, { model: isModelChapter(model) }))) {
    await pause();
    const { changed } = readSteps(block, base);
    if (block.kind === "sequence") continue;
    await pause();
    layoutOf(block, changed);
  }
  await pause();
}

function graphPanel(t, id, block, s, changed) {
  s.surface ??= new DiagramSurface(`${id}-surface`);
  const { why, drawn } = layoutOf(block, changed);
  if (why) return v_flex().gap(6).child(div().text_size(11).text_color(colors.textSecondary).child(why)).child(sourcePanel(id, block));
  // Tall enough for the whole graph at 100% and the surface's controls, up to MAX_H.
  const h = Math.min(MAX_H, Math.max(220, Math.ceil((boundsOf(drawn)?.h ?? 0) + 32 + FOOT)));
  return s.surface.render(t, drawn, { height: h });
}

// What a kind's steps are called on their tab.
const STEP_WORDS = { class: "Relations", flow: "Links" };

function stepsPanel(t, id, block, s, changed, fresh) {
  const list = v_flex().id(`${id}-steps`).gap(1);
  for (const st of stepsOf(block)) {
    const teal = changed.has(st.n);
    const on = s.step === st.n;
    const ink = on ? INK.on : teal ? INK.teal : colors.textSecondary;
    list.child(withLine(h_flex().id(`${id}-step-${st.n}`), `${id}-step-${st.n}`, teal ? fresh ? "added" : "changed" : null).gap(10).px(8).py(4).items_start().rounded(4)
      .when(on, (e) => e.bg(t.selected))
      .when(block.kind === "sequence", (e) => e.cursor_pointer().hover((x) => x.bg(t.hover))
        .tooltip("Light this message in the diagram").on_click((_e, cx) => { s.step = st.n; s.tab = "diagram"; cx.notify(); }))
      .child(div().w(22).flex_none().text_size(12).font_weight(fontWeight.semibold).text_color(ink).child(String(st.n)))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().text_size(11).text_color(ink).child(`${st.from} → ${st.to}`))
        .when(Boolean(st.label), (e) => e.child(div().text_size(12).text_color(teal || on ? ink : t.foreground).child(st.label)))));
  }
  return list;
}

function sourcePanel(id, block) {
  return div().id(`${id}-source`).w_full().rounded(6).border(1).border_color(SURFACE.border).bg(SURFACE.bg).p(10)
    .font_family(fonts.mono).text_size(11).text_color(colors.textSecondary).overflow_x_scrollbar()
    .child(v_flex().children(block.source.split(/\r?\n/).map((l) => div().whitespace_nowrap().child(l || " "))));
}

// One block's card: the tabs, then the drawing, the steps or the source.
// `at` is where the block starts in the chapter, which names the card whatever text it was found in.
function card(view, t, path, block, base, at) {
  const id = `diagram-${path}@${at}`;
  const s = cardState(view, `${path}@${at}`);
  const { changed, count } = readSteps(block, base);
  const shown = s.tab === "steps" ? stepsPanel(t, id, block, s, changed, base === null)
    : s.tab === "source" ? sourcePanel(id, block)
      : block.kind === "sequence" ? sequencePanel(id, block, s, changed) : graphPanel(t, id, block, s, changed);
  const line = view.open?.path === path ? view.changeAt(at, at + 1) : null;
  return withGutterLine(v_flex().id(id), id, line).gap(8).w_full().child(tabs(t, id, s, count, STEP_WORDS[block.kind])).child(shown);
}

// DIAGRAMS IN THIS CONTEXT: each block's kind, name and chapter; a drawn one opens its view, any
// other its chapter.
function contextList(view, t, path, facts) {
  if (!Array.isArray(facts) || facts.length === 0) return null;
  const focus = view.diagramFocus;
  const rows = v_flex().id("diagram-context-rows").gap(1);
  for (const d of facts) {
    const on = focus?.path === d.path && focus?.index === d.index && d.path === path;
    rows.child(h_flex().id(`diagram-context-${d.path}-${d.index}`).gap(10).h(28).px(6).items_center().rounded(4).cursor_pointer()
      .when(on, (e) => e.bg(t.selected))
      .when(!on, (e) => e.hover((x) => x.bg(t.hover)))
      .tooltip(d.drawn ? `Open this diagram (${d.path})` : `Open ${d.path}`)
      .on_click((_e, cx) => {
        view.diagramFocus = d.drawn ? { path: d.path, index: d.index } : null;
        if (d.path === view.open?.path) cx.notify();
        else view.openChapter(d.path, cx);
      })
      .child(div().w(38).flex_none().text_size(10).font_weight(fontWeight.semibold).text_color(colors.textDisabled).child(d.tag))
      .child(div().flex_1().min_w(0).truncate().child(d.name))
      .child(div().flex_none().text_size(11).text_color(colors.textDisabled).child(d.where)));
  }
  return v_flex().id("diagram-context").gap(4).pt(10).border_t(1).border_color(colors.backgroundRaised)
    .child(label("DIAGRAMS IN THIS CONTEXT"))
    .child(rows);
}

// A run of a chapter's Markdown with its drawn kinds of block drawn; null when it has none.
// `text` starts at `offset` in the chapter; each run of words between the blocks is a selectable
// block of its own (main.js's words with `block` true), so a note still lands at its words. The
// arc42 view hands each of its Markdown blocks here; diagramBody hands the whole body.
export function diagramRuns(view, t, { path, text, offset, base }) {
  const blocks = blocksIn(view, text, offset);
  const model = modelOpen(view, path);
  if (!blocks.some((b) => drawsBlock(b.kind, { model }))) return null;
  const pane = v_flex().id(`diagram-runs-${path}@${offset}`).gap(12).w_full();
  for (const seg of segmentsOf(text, blocks, { model })) {
    if (seg.kind === "diagram") {
      pane.child(card(view, t, path, seg.block, base, offset + seg.block.start));
      continue;
    }
    pane.child(view.words(t, path, text.slice(seg.start, seg.end), offset + seg.start, true));
  }
  return pane;
}

// An element with DIAGRAMS IN THIS CONTEXT under it, when the chapter draws a diagram.
export function withDiagramContext(view, t, el, { path, facts }) {
  const list = contextList(view, t, path, facts);
  return list ? el.child(list) : el;
}

// The body with its drawn kinds of block drawn and DIAGRAMS IN THIS CONTEXT under it; null
// when it has none, so main.js keeps its Markdown. `body` is the chapter's text below its header,
// `offset` where it starts in the file, `base` the merge-base copy (undefined when the branch does
// not change the chapter, null when it is new or could not be read) and `facts` what
// readDiagramFacts answered. While a block is opened from the context list it is shown alone.
export function diagramBody(view, t, { path, body, offset, base, facts }) {
  const blocks = blocksIn(view, body, offset);
  const model = modelOpen(view, path);
  if (!blocks.some((b) => drawsBlock(b.kind, { model }))) return null;
  const focus = view.diagramFocus?.path === path ? blocks.find((b) => b.index === view.diagramFocus.index && drawsBlock(b.kind, { model })) : null;
  let pane;
  if (focus) {
    pane = v_flex().id(`diagram-focus-${path}`).gap(12).w_full()
      .child(h_flex().gap(8).items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(colors.textSecondary).child(focus.section?.text ?? "Diagram"))
        .child(control(`diagram-whole-${path}`, "Whole chapter", "Show the chapter this diagram is in", (cx) => { view.diagramFocus = null; cx.notify(); })))
      .child(card(view, t, path, focus, base, offset + focus.start));
  } else {
    pane = diagramRuns(view, t, { path, text: body, offset, base });
  }
  return withDiagramContext(view, t, pane, { path, facts });
}
