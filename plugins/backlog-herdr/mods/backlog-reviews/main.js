// Reviews: the Menu's Reviews mode (backlog-area's menu-modes.js), the team members' open pull
// requests in Backlog's repositories that are not archived — also when nobody asked for the
// person's review. The document is reviews.mjs's, read through gh as the account chosen per
// repository, published by the top bar's poll as backlog.reviews (./reviews-poll.js) and kept on
// disk, so the mode works while Backlog is closed.
//
// - Two filters, a project and a team member, hidden while there is nothing to filter.
// - One foldable group per project, named by its alias, with the number waiting on the person; a
//   group that could not be read keeps its last rows and offers Try again, which reads it alone.
// - A row: the title; the author and number, "checks failing" in red, and its place ("asked 2d
//   ago", "changed 1d ago", "open 3d", "waiting on author", "approved"). A click opens it on GitHub.
// - Opening the mode on a list older than STALE_MS reads it again. The mode raises no toast.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Popover } from "gpui-base";
import { theme, props, shared, setShared, checking, layout, exec, appHome, window as app } from "herdr";
import { BacklogClient } from "./backlog.js";
import { button as buttonStyle, fonts, message as messageStyle, palette, row as rowStyle } from "./backlog-theme.js";
import { REVIEWS, isStale, readReviews } from "./reviews-poll.js";
import { viewOf } from "./reviews.js";

const MENU_STACK = "menu-modes";
const CHILD = "backlog-reviews";
const TICK_MS = 1_000;
// How often the rows' ages redraw.
const AGES_MS = 30_000;

const findNode = (node, id) => {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const hit = findNode(child, id);
    if (hit) return hit;
  }
  return null;
};

// Whether the Menu shows this mode: the stack's active child, the Menu not collapsed.
function shownIn(tree) {
  return findNode(tree, MENU_STACK)?.active === CHILD && findNode(tree, "sidebar")?.hidden !== true;
}

export default class Reviews extends View {
  init(_props, cx) {
    this.client = new BacklogClient(props()?.build);
    this.picked = { project: null, person: null };
    this.folded = {};
    this.drop = null;
    this.reading = null;
    this.failed = false;
    this.wasShown = false;
    if (checking()) return;
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    cx.timer.every(AGES_MS, (cx) => { if (app()?.visible !== false && this.wasShown) cx.notify(); });
  }

  // Opening the mode on a list older than STALE_MS reads it again.
  tick(cx) {
    if (app()?.visible === false) return;
    const shown = shownIn(layout());
    if (shown && !this.wasShown && isStale(shared(REVIEWS), Date.now())) this.read(cx);
    this.wasShown = shown;
  }

  // Reads every repository, or `only` one for its Try again, and publishes what the script answers.
  read(cx, only = null) {
    if (this.reading) return;
    this.reading = only ?? "all";
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const doc = await readReviews({ exec, appHome: appHome(), client: this.client, only });
        if (doc) setShared(REVIEWS, doc);
        this.failed = doc === null;
      } catch {
        this.failed = true;
      } finally {
        this.reading = null;
        cx.notify();
      }
    });
  }

  // A filter: a chip that opens its choices, as the settings dialog's account chips do.
  filter(t, id, label, choices, value, pick) {
    const open = this.drop === id;
    const chip = h_flex().id(`reviews-${id}-chip`).w_full().min_w(0).h(28).px(6).gap(4).items_center().rounded(6)
      .border(1).border_color(open ? t.accent : t.border).bg(t.background).cursor_pointer().text_size(12)
      .tooltip(label)
      .child(div().flex_1().min_w(0).truncate().child(value))
      .child(div().flex_none().text_color(t.dim).child("▾"));
    return div().flex_1().min_w(0).child(Popover.new(`reviews-${id}`).anchor("top_left")
      .open(open)
      .on_open_change((o, cx) => { this.drop = o ? id : null; cx.notify(); })
      .trigger(chip)
      .content(v_flex().w(200).p(4).gap(1).mt(4).rounded(8).bg(t.popover).border(1).border_color(t.border)
        .children(choices.map((c, i) => h_flex().id(`reviews-${id}-${i}`).px(8).h(26).items_center().rounded(5).text_size(12).cursor_pointer()
          .text_color(c === value ? t.foreground : t.muted)
          .when(c === value, (el) => el.bg(t.selected))
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => { pick(c); this.drop = null; cx.notify(); })
          .child(div().min_w(0).truncate().child(c))))));
  }

  tryAgain(t, id, only) {
    const busy = this.reading !== null;
    return buttonStyle(div().id(id)).flex_none().cursor_pointer()
      .when(busy, (el) => el.opacity(0.6))
      .on_click((_e, cx) => { cx.stop_propagation(); this.read(cx, only); })
      .child(busy && (this.reading === "all" || this.reading === only) ? "Reading…" : "Try again");
  }

  group(t, g) {
    const fold = (cx) => { this.folded = { ...this.folded, [g.repository]: g.open }; cx.notify(); };
    return v_flex().id(`reviews-group-${g.repository}`).flex_none().gap(2).mb(8)
      .child(h_flex().id(`reviews-head-${g.repository}`).h(28).px(8).gap(6).items_center().rounded(6).cursor_pointer()
        .text_color(t.foreground).font_semibold().hover((s) => s.bg(t.hover))
        .tooltip(g.count ? `${g.alias}, ${g.count} for you` : g.alias)
        .on_click((_e, cx) => fold(cx))
        .child(svg(`mods/${CHILD}/${g.open ? "chevron-down" : "chevron-right"}.svg`).size(12).flex_none())
        .child(div().flex_1().min_w(0).truncate().child(g.alias))
        .when(g.count > 0, (el) => el.child(div().flex_none().text_size(11).text_color(t.blocked).child(String(g.count)))))
      .when(g.open && g.error !== null, (el) => el.child(h_flex().id(`reviews-error-${g.repository}`).pl(26).pr(8).gap(8).items_center()
        .child(div().flex_1().min_w(0).text_size(11).text_color(t.errorText).tooltip(g.why ?? g.error).child(g.error))
        .child(this.tryAgain(t, `reviews-retry-${g.repository}`, g.repository))))
      .when(g.open, (el) => el.children(g.rows.map((r) => rowStyle(v_flex().id(`reviews-pr-${g.repository}-${r.number}`), {})
        .h_auto().py(6).pl(26).gap(2).items_start().cursor_pointer()
        .tooltip(r.title)
        .on_click((_e, cx) => { if (r.url) cx.open_url(r.url); })
        .child(div().w_full().truncate().child(r.title))
        .child(h_flex().w_full().gap(6).items_center().text_size(11).text_color(t.muted)
          .child(div().flex_none().child(`${r.author} #${r.number}`))
          .child(div().flex_1().min_w(0).truncate().text_color(t.errorText).child(r.warn ?? ""))
          .child(div().flex_none().text_color(r.forYou ? t.blocked : t.muted).child(r.state))))));
  }

  render() {
    const t = palette(theme());
    const doc = shared(REVIEWS) ?? null;
    const view = viewOf(doc, this.picked, this.folded, Date.now(), this.failed);
    const f = view.filters;
    return v_flex()
      .id("backlog-reviews")
      .size_full()
      .px(4)
      .pb(8)
      .gap(2)
      .bg(t.chrome)
      .font_family(fonts.base)
      .text_size(13)
      .text_color(t.foreground)
      .when(f.shown && view.failure === null, (el) => el.child(h_flex().id("reviews-filters").flex_none().px(4).pb(10).gap(6)
        .child(this.filter(t, "project", "Project", f.projects, f.project, (v) => { this.picked = { ...this.picked, project: v }; }))
        .child(this.filter(t, "person", "Team member", f.people, f.person, (v) => { this.picked = { ...this.picked, person: v }; }))))
      .when(view.failure !== null, (el) => el.child(v_flex().id("reviews-failure").flex_none().p(4).gap(8)
        .child(messageStyle(div().id("reviews-failure-text"), { tone: "warning" }).child(div().flex_1().child(view.failure)))
        .child(h_flex().child(this.tryAgain(t, "reviews-retry", null)))))
      .when(view.failure === null, (el) => el.child(v_flex().id("reviews-rows").flex_1().min_h(0).overflow_y_scrollbar()
        .when(view.message !== null, (el) => el.child(div().px(8).py(4).text_color(t.muted).child(view.message)))
        .children(view.groups.map((g) => this.group(t, g)))));
  }
}
