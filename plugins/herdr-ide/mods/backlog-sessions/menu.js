// The session menu: the popup a right-click on a session row of Projects or Shaping opens at the
// pointer, as herdr's own `menu` mod opens from its tabs. props.menu: { address, tab, title, from }.
// The items are ./sessions.js menuFor's: Rename and Archive are herdr's tab.rename and tab.close,
// each asking the person itself; Move to Shaping › renames the tab with a Shaping prefix; Mark as
// unread / read sets the mark Projects and Shaping draw (`backlog.unread`). That shared value is
// the marks' one copy: herdr persists it, and opening a row in Projects or Shaping clears it there.
// ↑/↓ move, Enter runs, Esc closes.

import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { closeOverlay, props, run, setShared, shared, terminals, theme } from "herdr";
import { fonts, palette } from "./backlog-theme.js";
import { UNREAD, menuFor, unreadList, withUnread } from "./sessions.js";

const readUnread = () => unreadList(shared(UNREAD));

export default class SessionMenu {
  init(p, cx) {
    this.overlay = p.overlay ?? null;
    this.row = p.menu ?? null;
    this.sub = null;
    this.at = 0;
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  close() {
    if (this.overlay) closeOverlay(this.overlay);
  }

  items() {
    const row = this.row;
    const terminal = row ? terminals().find((t) => t.address === row.address) ?? null : null;
    const top = menuFor(row, terminal, { from: row?.from, unread: readUnread() }) ?? [];
    if (!this.sub) return top;
    const parent = top.find((i) => i.id === this.sub);
    return parent ? [{ id: "back", label: `‹ ${parent.label}`, back: true }, ...parent.items] : top;
  }

  choose(item, cx) {
    if (!item) return;
    if (item.back) {
      this.sub = null;
      this.at = 0;
    } else if (item.items) {
      this.sub = item.id;
      this.at = 1;
    } else if (item.command) {
      this.close();
      run(item.command, item.args);
    } else if (typeof item.unread === "boolean") {
      setShared(UNREAD, withUnread(readUnread(), item.address, item.unread, new Set(terminals().map((t) => t.address))));
      this.close();
    }
    cx.notify();
  }

  render(_cx) {
    const t = palette(theme());
    const list = this.items();
    if (list.length === 0) return div().id("session-menu");
    if (this.at >= list.length) this.at = 0;
    return v_flex()
      .id("session-menu")
      .track_focus(this.handle)
      .w_full()
      .min_h(0)
      .p(5)
      .bg(t.popover)
      .font_family(fonts.base)
      .text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key === "down") this.at = (this.at + 1) % list.length;
        else if (e.key === "up") this.at = (this.at + list.length - 1) % list.length;
        else if (e.key === "enter") this.choose(list[this.at], cx);
        else if (e.key === "escape") this.close();
        else if (e.key === "left" && this.sub) this.choose(list[0], cx);
        else if (e.key === "right" && list[this.at]?.items) this.choose(list[this.at], cx);
        else return;
        cx.notify();
      })
      .children(list.map((item, i) => v_flex()
        .when(item.id === "archive", (el) => el.child(div().mx(7).my(4).h(1).bg(t.border)))
        .child(h_flex()
          .id(`session-menu-${item.id}`)
          .h(31)
          .px(8)
          .gap(9)
          .rounded(7)
          .items_center()
          .justify_between()
          .cursor_pointer()
          .text_color(item.back ? t.muted : t.foreground)
          .when(i === this.at, (el) => el.bg(t.selected))
          .hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => this.choose(item, cx))
          .child(div().flex_1().child(item.label))
          .when(Boolean(item.items), (el) => el.child(div().text_color(t.dim).child("›"))))));
  }
}
