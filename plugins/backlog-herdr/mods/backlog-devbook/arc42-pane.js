// The Devbook tab's arc42 view drawn (design artboard Arc42): the 01–12 strip above the header,
// then the breadcrumb, the "In this chapter" list, and the body — Markdown, a card per C4 view
// with "Open view", and the module chips. arc42-view.js reads the chapter; this file only draws
// it. An arc42 / Markdown switch reads the chapter as text again; a selection takes a note in
// either.

import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { badge, colors, fontWeight } from "./backlog-theme.js";
import { RELATED_COLOUR } from "./session-list.js";
import { arc42NumberOf, blocksOf, breadcrumbOf, contextsOf, sectionsOf, stripOf } from "./arc42-view.js";
import { bodyStart } from "./reading-header.js";
import { openC4View } from "./c4-open.js";
import { diagramRuns } from "./diagram-block-view.js";

// The tab's paths: the worktree's chapter models, else the app tree's paths.
// Every chapter path: the worktree's whole list (main.js's `paths`, read with the picked area's
// chapters alone), else the tree's.
export const pathsOf = (tab) => tab.paths ?? (tab.local ? tab.local.map((m) => m.path) : (tab.chapters?.contexts ?? []).flatMap((f) => (f.chapters ?? []).map((c) => c.path)));
const relatedOf = (tab) => (tab.related?.rows ?? []).map((r) => r.path);

// The chapter's sections and blocks, read again only when the chapter, the tree, the session's
// related list or the picked section changed.
function readingOf(tab, s) {
  const markdown = tab.open.markdown;
  const inputs = [markdown, tab.local, tab.chapters, tab.related, s.anchor];
  if (!s.inputs || s.inputs.some((x, i) => x !== inputs[i])) {
    const sections = sectionsOf(markdown);
    const picked = sections.find((x) => x.anchor === s.anchor) ?? null;
    if (!picked) s.anchor = null;
    const blocks = blocksOf(markdown, {
      start: bodyStart(markdown),
      anchor: picked?.anchor ?? null,
      contexts: contextsOf(pathsOf(tab)),
      related: relatedOf(tab),
    });
    s.reading = { sections, picked, blocks };
    s.inputs = [markdown, tab.local, tab.chapters, tab.related, s.anchor];
  }
  return s.reading;
}

// The tab's state for the chapter shown: { path, anchor, asText }, kept while it stays open.
function stateOf(tab, path) {
  if (!arc42NumberOf(path) || tab.open?.path !== path || tab.open.markdown === null) return null;
  if (tab.arc42View?.path !== path) tab.arc42View = { path, anchor: null, asText: false };
  return tab.arc42View;
}

// The twelve cells above the header of a numbered arc42 chapter; null for any other chapter.
export function arc42Strip(tab, t, path) {
  if (!stateOf(tab, path)) return null;
  const strip = h_flex().id("arc42-strip").gap(3);
  for (const c of stripOf(path, { paths: pathsOf(tab), related: relatedOf(tab) })) {
    const line = c.open ? colors.primary : c.mine ? RELATED_COLOUR : t.border;
    strip.child(div().id(`arc42-cell-${c.n}`).flex_1().min_w(0).h(28).flex().items_center().justify_center().rounded(4)
      .border(1).border_color(line).text_size(11)
      .bg(c.open ? colors.primary : colors.backgroundAlt)
      .text_color(c.open ? colors.textInverse : c.path ? colors.textSecondary : colors.textDisabled)
      .font_weight(c.open ? fontWeight.semibold : fontWeight.normal)
      .tooltip(c.path ? `${c.n} ${c.title}${c.mine ? " · this session" : ""}` : `${c.n} ${c.title} · not in this devbook`)
      .when(Boolean(c.path) && !c.open, (el) => el.cursor_pointer().hover((x) => x.bg(t.hover)).on_click((_e, cx) => tab.openChapter(c.path, cx)))
      .child(c.n));
  }
  return strip;
}

// The switch under the header: the arc42 view, or its Markdown; null for any other chapter.
export function arc42Switch(tab, t, path) {
  const s = stateOf(tab, path);
  if (!s) return null;
  const option = (label, on, asText) => div().id(`arc42-as-${asText ? "text" : "view"}`).px(8).h(22).flex().items_center().rounded(4).text_size(12)
    .when(on, (el) => el.bg(t.selected).text_color(t.foreground))
    .when(!on, (el) => el.cursor_pointer().text_color(t.muted).hover((x) => x.bg(t.hover))
      .on_click((_e, cx) => { s.asText = asText; tab.selection = null; cx.notify(); }))
    .child(label);
  return h_flex().id("arc42-switch").gap(4).items_center()
    .child(option("arc42", !s.asText, false))
    .child(option("Markdown", s.asText, true));
}

// The body of a numbered arc42 chapter; null when the chapter is any other or the reader switched
// to its Markdown.
// `diagrams` ({ base }, the chapter's merge-base copy) draws its sequence, state and class diagrams.
export function arc42Body(tab, t, path, diagrams = null) {
  const s = stateOf(tab, path);
  if (!s || s.asText) return null;
  const { sections, picked, blocks } = readingOf(tab, s);
  const pick = (anchor, cx) => { s.anchor = s.anchor === anchor ? null : anchor; tab.selection = null; cx.notify(); };
  const crumb = breadcrumbOf(path, tab.open.model?.title, picked);
  const body = v_flex().id(`arc42-view-${path}`).gap(12)
    .child(h_flex().id("arc42-breadcrumb").gap(6).items_center().text_size(11).text_color(t.muted)
      .child(div().id("arc42-crumb-chapter").when(Boolean(picked), (el) => el.cursor_pointer().hover((x) => x.text_color(t.foreground))
        .on_click((_e, cx) => pick(s.anchor, cx))).child(crumb.chapter))
      .when(Boolean(picked), (el) => el.child("›").child(div().font_weight(fontWeight.semibold).text_color(t.foreground).child(crumb.section))));
  if (sections.length) body.child(contents(t, sections, picked, pick, tab.open.sectionNotes));
  blocks.forEach((b, i) => {
    if (b.kind === "markdown") body.child(markdownBlock(tab, t, path, b, diagrams));
    else if (b.kind === "c4") body.child(viewCard(tab, t, b, i));
    else body.child(moduleChips(tab, t, b, i));
  });
  return body;
}

// "In this chapter": each `##` and `###`, the picked one selected, C4 beside one holding a view,
// and the orange count of a section's open notes (`notes`, section-notes.js's Map slug → count).
function contents(t, sections, picked, onPick, notes = null) {
  const list = v_flex().id("arc42-contents").gap(2).pt(8).border_t(1).border_color(t.border)
    .child(div().pb(4).text_size(11).font_weight(fontWeight.semibold).text_color(t.muted).child("IN THIS CHAPTER"));
  sections.forEach((x, i) => {
    const on = picked === x;
    list.child(h_flex().id(`arc42-section-${i}-${x.anchor}`).gap(8).h(26).pr(6).pl(x.level === 2 ? 8 : 22).items_center().rounded(4).cursor_pointer()
      .when(on, (el) => el.bg(t.selected))
      .when(!on, (el) => el.hover((y) => y.bg(t.hover)))
      .on_click((_e, cx) => onPick(x.anchor, cx))
      .child(div().flex_1().min_w(0).truncate().when(x.level === 2, (el) => el.font_weight(fontWeight.semibold)).child(x.name))
      .when(x.views.length > 0, (el) => el.child(div().flex_none().text_size(11).text_color(colors.textDisabled)
        .tooltip(x.views.map((v) => v.title).join(", ")).child("C4")))
      .when((notes?.get(String(x.anchor).toLowerCase()) ?? 0) > 0, (el) => el.child(badge(div()).flex_none()
        .child(String(notes.get(String(x.anchor).toLowerCase()))))));
  });
  return list;
}

// A Markdown block, selectable: its range is the block's, `offset` where it starts in the chapter.
// A sequence, state or class diagram in it is drawn in place of its source (./diagram-block-view.js).
function markdownBlock(tab, t, path, b, diagrams) {
  const drawn = diagrams ? diagramRuns(tab, t, { path, text: b.text, offset: b.offset, base: diagrams.base }) : null;
  if (drawn) return drawn;
  let view = tab.body(t, path, b.text, b.offset, true);
  const sel = tab.selection;
  if (sel?.path === path && sel.offset === b.offset && sel.range) view = view.highlight_range(sel.range.start, sel.range.end, t.selection);
  return view;
}

// The card an image line becomes: C4, the view's title, and "Open view".
function viewCard(tab, t, b, i) {
  return h_flex().id(`arc42-c4-${i}-${b.view}`).gap(10).px(12).py(10).items_center().rounded(6).border(1).border_dashed().border_color(colors.border)
    .child(div().flex_none().text_size(10).font_weight(fontWeight.semibold).text_color(colors.textDisabled).child("C4"))
    .child(h_flex().flex_1().min_w(0).gap(4)
      .child(div().min_w(0).truncate().child(b.title))
      .child(div().flex_none().text_color(colors.textDisabled).child("· embedded view")))
    .child(div().id(`arc42-open-${i}-${b.view}`).flex_none().text_size(11).text_color(colors.primary).cursor_pointer()
      .hover((x) => x.text_color(colors.primaryLight)).tooltip(`Open the C4 view ${b.view}`)
      .on_click((_e, cx) => openC4View(tab, b.view, cx))
      .child("Open view →"));
}

// The modules a section lists, each a chip that opens its context's context.md; one the session
// relates to in teal.
function moduleChips(tab, t, b, i) {
  const row = h_flex().flex_wrap().gap(6);
  for (const c of b.chips) {
    const ink = c.mine ? RELATED_COLOUR : t.foreground;
    row.child(div().id(`arc42-module-${i}-${c.key}`).px(8).py(2).rounded(4).border(1).text_size(12)
      .border_color(c.mine ? RELATED_COLOUR : colors.border).text_color(ink)
      .cursor_pointer().hover((x) => x.bg(t.hover)).tooltip(c.path)
      .on_click((_e, cx) => tab.openChapter(c.path, cx))
      .child(`${c.label} →`));
  }
  return v_flex().id(`arc42-modules-${i}`).gap(6)
    .child(div().text_size(11).font_weight(fontWeight.semibold).text_color(t.muted).child("MODULES · DESCRIBED IN THEIR CONTEXT"))
    .child(row);
}
