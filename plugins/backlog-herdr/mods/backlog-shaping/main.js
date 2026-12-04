// The Shaping part of the menu column (layouts/backlog.json, design artboard MenuShaping): one row
// per session whose title starts ARTIFACT, DESIGN, RESEARCH, PLAN or +PLAN, and per final-check run
// (CHECK), with its prefix, title and herdr state, ordered needs you, working, idle, done and
// within a state by last activity (./shaping.js). The header counts the sessions that need you and
// such a row carries the badge, from herdr's blocked state and `backlog.needsYou`. A click focuses
// the session's tab and selects it in the menu.
//
// Everything comes from herdr's live data (agents(), terminals(), spaces()), which re-renders the
// mod on a change. The menu's three mods share only the selected session, as
// `backlog.selectedSession`.

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, run, setShared, shared, spaces, terminals, theme } from "herdr";
import { rowsFrom } from "./shaping.js";

// The session selected in the menu, shared by Shaping, Agents and Projects.
export const SELECTED = "backlog.selectedSession";
// The questions Backlog holds for the person, published by the top bar (backlog-topbar).
const NEEDS_YOU = "backlog.needsYou";
const DOT = { needs: "blocked", working: "working", idle: "idle", done: "done" };

function tabsById() {
  const map = new Map();
  for (const s of spaces()) for (const t of s.tabs ?? []) map.set(t.id, t);
  return map;
}

export default class Shaping extends View {
  init(_props, _cx) {}

  rows() {
    return rowsFrom({ agents: agents(), terminals: terminals(), tabs: tabsById(), waiting: shared(NEEDS_YOU) });
  }

  open(row) {
    setShared(SELECTED, { terminal: row.address, tab: row.tab ?? null, from: "shaping" });
    run("agent.focus", { terminal: row.address });
  }

  row(t, row, selected) {
    return h_flex()
      .id(`shaping-${row.address}`)
      .h(30)
      .px(8)
      .gap(8)
      .items_center()
      .rounded(6)
      .when(selected, (el) => el.bg(t.selected))
      .hover((s) => s.bg(selected ? t.selected : t.hover))
      .on_click(() => this.open(row))
      .child(div().w(8).h(8).rounded(4).flex_none().bg(t[DOT[row.state]] ?? t.unknown))
      .child(div().w(58).flex_none().text_size(10).font_bold().text_color(t.accent).child(row.prefix))
      .child(div().flex_1().truncate().child(row.title))
      .when(row.state === "needs", (el) => el.child(div().w(8).h(8).rounded(4).flex_none().bg(t.blocked).border(2).border_color(t.chrome)));
  }

  render(_cx) {
    const t = theme();
    const rows = this.rows();
    const selected = shared(SELECTED)?.terminal ?? null;
    const needs = rows.filter((r) => r.state === "needs").length;
    return v_flex()
      .id("backlog-shaping")
      .size_full()
      .px(4)
      .py(4)
      .gap(2)
      .bg(t.chrome)
      .text_size(13)
      .text_color(t.foreground)
      .child(h_flex().px(8).py(4).gap(8).items_center()
        .child(div().flex_1().text_size(11).font_semibold().text_color(t.muted).child("1 · SHAPING"))
        .when(needs > 0, (el) => el.child(div().min_w(18).h(18).px(5).rounded(9).bg(t.blocked).text_color(t.background)
          .text_size(11).font_semibold().items_center().justify_center().flex().child(String(needs)))))
      .child(v_flex().id("shaping-rows").flex_1().min_h(0).gap(2).overflow_y_scrollbar()
        .when(rows.length === 0, (el) => el.child(div().px(8).py(4).text_size(11).text_color(t.muted)
          .child("No shaping sessions. Start a tab named ARTIFACT, DESIGN, RESEARCH or PLAN.")))
        .children(rows.map((r) => this.row(t, r, r.address === selected))));
  }
}
