// The Devbook tab's Requirement view drawn (design artboard Requirement): the stacked bar of
// built / building / planned with its counts and their meaning, one row per section with its
// session dot, bar and built/total, the picked section's rules with their state, and the picked
// rule's card. requirement-view.js reads the chapter; this file only draws it. A "Markdown"
// switch reads the chapter as text again, where a selection still takes a note.

import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { colors, delivery as tones, fontWeight } from "./backlog-theme.js";
import { ORDER, STATES } from "./delivery-state.js";
import { joinedChange } from "./change-lines.js";
import { withLine } from "./change-line-view.js";
import { RELATED_COLOUR } from "./session-list.js";
import { barWidths, pickedOf, ruleKindOf, ruleViewOf } from "./requirement-view.js";

// The tab's state for the chapter shown: { path, markdown, view, section, rule, asText }, read
// again when the chapter, its Markdown or what it is read against changed.
function stateOf(tab, path) {
  const open = tab.open;
  if (!open || open.path !== path || open.markdown === null || !ruleKindOf(open.model)) return null;
  const held = tab.requirementView?.path === path ? tab.requirementView : { path, section: null, rule: null, asText: false };
  const inputs = [open.markdown, tab.delivery, tab.entries, tab.related, tab.chapters, open.changedHere];
  if (!held.inputs || held.inputs.some((x, i) => x !== inputs[i])) {
    const session = tab.related ?? {};
    held.view = ruleViewOf(open.model, open.markdown, {
      delivery: tab.delivery?.get(path) ?? null,
      entries: [...(tab.entries?.repository === tab.repository ? tab.entries.list : []), ...(session.entry ? [session.entry] : [])],
      session: { entryId: session.entry?.id ?? null, references: session.entry?.devbookReferences ?? [], changed: (open.changedHere ?? []).map((h) => h.slug) },
      paths: (tab.chapters?.contexts ?? []).flatMap((f) => (f.chapters ?? []).map((c) => c.path)),
    });
    held.inputs = inputs;
  }
  tab.requirementView = held;
  return held;
}

// The switch above the body of a requirements or invariants chapter: the view, or its Markdown;
// null for any other chapter.
export function requirementSwitch(tab, t, path) {
  const s = stateOf(tab, path);
  if (!s?.view) return null;
  const option = (label, on, asText) => div().id(`requirement-as-${asText ? "text" : "view"}`).px(8).h(22).flex().items_center().rounded(4).text_size(12)
    .when(on, (el) => el.bg(t.selected).text_color(t.foreground))
    .when(!on, (el) => el.cursor_pointer().text_color(t.muted).hover((x) => x.bg(t.hover))
      .on_click((_e, cx) => { s.asText = asText; tab.selection = null; cx.notify(); }))
    .child(label);
  return h_flex().id("requirement-switch").gap(4).items_center()
    .child(option(s.view.kind === "invariant" ? "Invariants" : "Requirements", !s.asText, false))
    .child(option("Markdown", s.asText, true));
}

// The body of a requirements or invariants chapter in its view; null when the chapter is any
// other kind or the reader switched to its Markdown.
export function requirementBody(tab, t, path) {
  const s = stateOf(tab, path);
  if (!s?.view || s.asText) return null;
  const view = s.view;
  const { section, rule } = pickedOf(view, s);
  const noun = view.kind === "invariant" ? "invariant" : "requirement";
  const body = v_flex().id(`requirement-view-${path}`).gap(12)
    .child(div().text_size(12).text_color(t.muted).child(`${view.total} ${noun}${view.total === 1 ? "" : "s"}`))
    .child(stackedBar(t, view))
    .child(sectionRows(tab, t, view, section, (anchor, cx) => { s.section = anchor; s.rule = null; cx.notify(); }));
  if (!section) return body.child(div().text_size(12).text_color(t.muted).child(`This chapter lists no ${noun} yet.`));
  body.child(div().text_size(16).font_weight(fontWeight.medium).child(section.name))
    .child(ruleRows(tab, t, section, rule, (anchor, cx) => { s.section = section.anchor; s.rule = s.rule === anchor ? null : anchor; cx.notify(); }));
  if (rule) body.child(card(tab, t, rule));
  return body.child(div().text_size(11).text_color(colors.textDisabled).child(view.kind === "invariant"
    ? "Built = its Enforced at names a place. Building = an open entry references it, or the branch changes the file. Planned = neither."
    : "Built = the requirement's meta lists tests. Building = an open entry references it, or the branch changes the file. Planned = neither."));
}

// The 10 px bar of the chapter's states, then each count in its colour with what it means.
function stackedBar(t, view) {
  const width = 320;
  const w = barWidths(view.counts, width);
  const bar = h_flex().w(width).max_w_full().h(10).rounded(5).overflow_hidden().bg(tones.track);
  for (const k of ORDER) if (w[k] > 0) bar.child(div().h_full().w(w[k]).bg(tones[k]).when(k === "planned", (el) => el.opacity(0.45)));
  const legend = h_flex().flex_wrap().gap(14).text_size(12).text_color(t.muted);
  for (const k of ORDER) {
    if (k === "drift" && !view.counts.drift) continue;
    legend.child(h_flex().gap(4).items_center()
      .child(div().font_weight(fontWeight.semibold).text_color(tones[k]).child(String(view.counts[k])))
      .child(`${STATES[k].label.toLowerCase()} · ${view.meanings[k]}`));
  }
  return v_flex().id("requirement-bar").gap(6).child(bar).child(legend);
}

// One row per section: its name, the session dot when related, a 90 px bar and built/total.
function sectionRows(tab, t, view, picked, onPick) {
  const list = v_flex().id("requirement-sections").gap(2).py(6).border_t(1).border_b(1).border_color(t.border);
  for (const s of view.sections) {
    const on = picked?.anchor === s.anchor;
    const w = barWidths(s.counts, 90);
    const change = tab.sectionChange(s.anchor) ?? joinedChange(s.rules.map((r) => tab.sectionChange(r.anchor)));
    list.child(withLine(h_flex().id(`requirement-section-${s.anchor || "top"}`), `rules-${s.anchor || "top"}`, change).gap(10).h(26).px(6).items_center().rounded(4).cursor_pointer()
      .when(on, (el) => el.bg(t.selected))
      .when(!on, (el) => el.hover((x) => x.bg(t.hover)))
      .on_click((_e, cx) => onPick(s.anchor, cx))
      .child(div().flex_1().min_w(0).truncate().child(s.name))
      .when(s.mine, (el) => el.child(div().size(7).flex_none().rounded_full().bg(RELATED_COLOUR)))
      .child(h_flex().w(90).h(6).flex_none().rounded(3).overflow_hidden().bg(tones.track)
        .when(w.built > 0, (el) => el.child(div().h_full().w(w.built).bg(tones.built)))
        .when(w.building > 0, (el) => el.child(div().h_full().w(w.building).bg(tones.building))))
      .child(div().w(40).flex_none().flex().justify_end().text_size(11).text_color(t.muted).child(`${s.counts.built}/${s.counts.total}`)));
  }
  return list;
}

// The picked section's rules, each with its state square and word.
function ruleRows(tab, t, section, picked, onPick) {
  const list = v_flex().id(`requirement-rules-${section.anchor || "top"}`).gap(4);
  for (const r of section.rules) {
    const on = picked?.anchor === r.anchor;
    list.child(withLine(h_flex().id(`requirement-rule-${r.anchor}`), `rule-${r.anchor}`, tab.sectionChange(r.anchor)).gap(8).px(8).py(6).items_center().rounded(4).cursor_pointer()
      .when(on, (el) => el.bg(t.selected))
      .when(!on, (el) => el.hover((x) => x.bg(t.hover)))
      .tooltip(r.title)
      .on_click((_e, cx) => onPick(r.anchor, cx))
      .child(div().size(8).flex_none().rounded(2).bg(r.colour))
      .child(div().flex_1().min_w(0).truncate().text_color(r.state === "planned" ? t.muted : t.foreground).child(r.title))
      .child(div().flex_none().text_size(11).text_color(r.colour).child(r.stateLabel)));
  }
  return list;
}

// The picked rule's card: its title and state chip, its SHALL sentence (an invariant's statement
// and Enforced at line), its scenarios with the keywords in the accent, and its chips.
function card(tab, t, rule) {
  const prefix = rule.kind === "invariant" ? "Invariant" : "Requirement";
  const box = withLine(v_flex().id(`requirement-card-${rule.anchor}`), `card-${rule.anchor}`, tab.sectionChange(rule.anchor)).gap(8).px(14).py(12).rounded(8).bg(colors.backgroundAlt)
    .child(h_flex().gap(8).items_center()
      .child(div().flex_1().min_w(0).font_weight(fontWeight.medium).child(`${prefix}: ${rule.title}`))
      .child(div().flex_none().px(8).h(18).flex().items_center().rounded(9).border(1).border_color(rule.colour)
        .text_size(11).text_color(rule.colour).child(rule.stateLabel)));
  if (rule.statement) box.child(div().text_color(t.muted).child(rule.statement));
  if (rule.kind === "invariant") {
    box.child(h_flex().gap(6).text_size(12)
      .child(div().flex_none().font_weight(fontWeight.semibold).text_color(colors.primary).child("Enforced at"))
      .child(div().flex_1().min_w(0).text_color(rule.enforcedAt ? t.muted : t.dim).child(rule.enforcedAt ?? "not stated")));
  }
  for (const scenario of rule.scenarios) {
    const block = v_flex().gap(3).pt(8).border_t(1).border_color(t.border).text_size(12)
      .child(div().font_weight(fontWeight.semibold).text_color(t.muted).child(`Scenario: ${scenario.title}`));
    for (const step of scenario.steps) {
      block.child(h_flex().gap(5)
        .when(Boolean(step.keyword), (el) => el.child(div().flex_none().font_weight(fontWeight.bold).text_color(colors.primary).child(step.keyword)))
        .child(div().flex_1().min_w(0).text_color(t.muted).child(step.text)));
    }
    box.child(block);
  }
  const chips = h_flex().id(`requirement-chips-${rule.anchor}`).flex_wrap().gap(6).text_size(11);
  for (const c of rule.chips) {
    const live = Boolean(c.path || (c.entryId && tab.backlogInstalled));
    const ink = c.kind === "entry" ? tones.building : c.kind === "tests" ? (c.count ? tones.built : tones.planned) : t.muted;
    chips.child(div().id(`requirement-chip-${c.key}`).px(7).py(2).rounded(4).border(1).border_color(colors.border).text_color(ink)
      .tooltip(c.tooltip)
      .when(live, (el) => el.cursor_pointer().hover((x) => x.bg(t.hover)).on_click((_e, cx) => tab.follow(c, cx)))
      .child(c.label));
  }
  return box.child(chips);
}
