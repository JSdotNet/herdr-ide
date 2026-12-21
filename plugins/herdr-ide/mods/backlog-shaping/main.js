// The Shaping part of the menu column (layouts/backlog.json, design artboard MenuShaping): one row
// per session whose title starts ARTIFACT, DESIGN, RESEARCH, PLAN or +PLAN, and per final-check run
// (CHECK), with its prefix, title and herdr state, ordered needs you, working, idle, done and
// within a state by last activity (./shaping.js). The header counts the sessions that need you and
// such a row carries the badge, from herdr's blocked state and `backlog.needsYou`. A click focuses
// the session's tab and selects it in the menu. A right-click opens backlog-sessions' session menu
// (no Move to Shaping here); a row marked unread there carries an accent dot until it is opened
// (`backlog.unread`).
//
// With no row the block shrinks to its header, giving Agents, Projects and Notifications the
// height, and takes its weight back when a row appears (`layout.resize`, ./shaping.js resizeFor):
// a tick compares the rows with the block's size in herdr's layout() and resizes only when the
// section empties or fills.
//
// Everything comes from herdr's live data (agents(), terminals(), spaces()), which re-renders the
// mod on a change. The menu's three mods share only the selected session, as
// `backlog.selectedSession`.

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, checking, layout, openOverlay, run, setShared, shared, spaces, terminals, theme } from "herdr";
import { UNREAD, markedRead, resizeFor, rowsFrom, unreadOf } from "./shaping.js";
import { badge, fonts, palette, row as rowStyle, sectionHeader } from "./backlog-theme.js";

// The session selected in the menu, shared by Shaping, Agents and Projects.
export const SELECTED = "backlog.selectedSession";
// The questions Backlog holds for the person, published by the top bar (backlog-topbar).
const NEEDS_YOU = "backlog.needsYou";
const DOT = { needs: "blocked", working: "working", idle: "idle", done: "done" };
// The mod whose popup is a row's right-click menu (props.menu), and its size: three items and a rule.
const SESSIONS = "backlog-sessions";
const MENU_W = 210;
const MENU_H = 3 * 31 + 19;
// This block's id in layouts/backlog.json, and how often the collapse rule looks at it.
const BLOCK = "backlog-shaping";
const SIZE_TICK_MS = 1000;

function tabsById() {
  const map = new Map();
  for (const s of spaces()) for (const t of s.tabs ?? []) map.set(t.id, t);
  return map;
}


// A session picked in the menu while the Session area shows New session (backlog-sessions) or the
// Notifications page (backlog-notify) or a pull request's page (backlog-reviews): the area turns to the chat, where the picked session is
// (backlog-area/buttons.js viewAfterPick).
// The views a pick leaves for the chat (backlog-area/buttons.js LEFT_ON_PICK).
const LEFT_ON_PICK = ["new", "question", "review"];
function showPicked() {
  const find = (node) => (node?.id === "views" ? node : (node?.children ?? []).map(find).find(Boolean));
  if (LEFT_ON_PICK.includes(find(layout())?.active)) run("layout.select", { stack: "views", child: "chat" });
}

export default class Shaping extends View {
  init(_props, cx) {
    // The size last asked for, so a layout() that has not caught up yet is not asked again.
    this.asked = null;
    if (checking()) return;
    cx.timer.every(SIZE_TICK_MS, () => this.fit());
  }

  // Collapse an empty section to its header, open it when a row appears.
  fit() {
    const find = (node) => (node?.id === BLOCK ? node : (node?.children ?? []).map(find).find(Boolean));
    const size = resizeFor(this.rows().length, find(layout())?.size);
    const key = size ? JSON.stringify(size) : null;
    if (key && key !== this.asked) run("layout.resize", { id: BLOCK, ...size });
    this.asked = key;
  }

  rows() {
    return rowsFrom({ agents: agents(), terminals: terminals(), tabs: tabsById(), waiting: shared(NEEDS_YOU) });
  }

  open(row) {
    setShared(SELECTED, { terminal: row.address, tab: row.tab ?? null, from: "shaping" });
    showPicked();
    const marks = markedRead(shared(UNREAD), row.address);
    if (marks) setShared(UNREAD, marks);
    run("agent.focus", { terminal: row.address });
  }

  // The session menu at the pointer, about the row's tab under its own name.
  menu(row) {
    const tab = row.tab ? tabsById().get(row.tab) : null;
    openOverlay({ mod: SESSIONS, kind: "popup", width: MENU_W, height: row.tab ? MENU_H : 41, props: {
      menu: { address: row.address, tab: row.tab ?? null, title: tab?.name || `${row.prefix}: ${row.title}`, from: "shaping" },
    } });
  }

  row(t, row, selected, unread) {
    return rowStyle(h_flex().id(`shaping-${row.address}`), { selected })
      .on_click(() => this.open(row))
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.menu(row); })
      .child(div().w(8).h(8).rounded(4).flex_none().bg(t[DOT[row.state]] ?? t.unknown))
      .child(div().w(58).flex_none().text_size(10).font_bold().text_color(t.accent).child(row.prefix))
      .child(div().flex_1().truncate().child(row.title))
      .when(unread, (el) => el.child(div().id(`unread-${row.address}`).w(6).h(6).rounded(3).flex_none().bg(t.accent).tooltip("Unread")))
      // The design's needs-you dot: the state colour ringed in its own tint.
      .when(row.state === "needs", (el) => el.child(div().w(14).h(14).rounded(7).flex_none().bg(t.blocked).border(3).border_color(t.warning)));
  }

  render(_cx) {
    const t = palette(theme());
    const rows = this.rows();
    const selected = shared(SELECTED)?.terminal ?? null;
    const unread = unreadOf(shared(UNREAD));
    const needs = rows.filter((r) => r.state === "needs").length;
    return v_flex()
      .id(BLOCK)
      .size_full()
      .px(4)
      .py(4)
      .gap(2)
      .bg(t.chrome)
      .font_family(fonts.base)
      .text_size(13)
      .text_color(t.foreground)
      .child(sectionHeader(h_flex())
        .child(div().flex_1().child("1 · SHAPING"))
        .when(needs > 0, (el) => el.child(badge(div()).child(String(needs)))))
      .child(v_flex().id("shaping-rows").flex_1().min_h(0).gap(2).overflow_y_scrollbar()
        .children(rows.map((r) => this.row(t, r, r.address === selected, unread.has(r.address)))));
  }
}
