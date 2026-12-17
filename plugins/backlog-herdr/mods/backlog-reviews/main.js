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
//   ago", "changed 1d ago", "open 3d", "waiting on author", "approved"). A click opens its page.
// - Opening the mode on a list older than STALE_MS reads it again. The mode raises no toast.
//
// With props.view "review" it is instead a pull request's page, the Session area's `review` view
// (./review-page.js): the one a row's click picked (backlog.selectedReview). On a new pick it runs
// review.mjs once — the overview through gh, and the head fetched into the repository's clone folder
// Backlog keeps — and publishes what the Changes tab shows (backlog.reviewChanges).

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Popover } from "gpui-base";
import { theme, props, shared, setShared, checking, layout, exec, run, appHome, window as app } from "herdr";
import { BacklogClient } from "./backlog.js";
import { button as buttonStyle, fonts, message as messageStyle, palette, row as rowStyle } from "./backlog-theme.js";
import { REVIEWS, isStale, readReviews } from "./reviews-poll.js";
import { viewOf } from "./reviews.js";
import { OPEN_PAGE, PICKED_REVIEW, REVIEW_CHANGES, SELECTED, changesOf, cloneFrom, pageOf, pickOf, reviewKey, rowOf } from "./review-page.js";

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

const slashed = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
// One review.mjs run: gh's 30 s and a fetch that may take minutes.
const PAGE_TIMEOUT_MS = 480_000;
// A shared value as compared: keys sorted, so a host that hands objects back reordered is no change.
const sorted = (v) => JSON.stringify(v ?? null, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));

export default class Reviews extends View {
  init(_props, cx) {
    this.client = new BacklogClient(props()?.build);
    if (props()?.view === "review") return this.initPage(cx);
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
        .when(this.isPicked(g.repository, r.number), (el) => el.bg(t.selected))
        .on_click((_e, cx) => this.pick(g, r, cx))
        .child(div().w_full().truncate().child(r.title))
        .child(h_flex().w_full().gap(6).items_center().text_size(11).text_color(t.muted)
          .child(div().flex_none().child(`${r.author} #${r.number}`))
          .child(div().flex_1().min_w(0).truncate().text_color(t.errorText).child(r.warn ?? ""))
          .child(div().flex_none().text_color(r.forYou ? t.blocked : t.muted).child(r.state))))));
  }

  // A row's click: the pull request picked, the tool panes following none — the Changes tab shows its
  // diff — and backlog-area's command showing the page.
  pick(group, row, cx) {
    const { pick, selected } = pickOf(group, row);
    setShared(PICKED_REVIEW, pick);
    setShared(SELECTED, selected);
    run(OPEN_PAGE);
    cx.notify();
  }

  // Whether the row is the pull request the page shows.
  isPicked(repository, number) {
    const views = findNode(layout(), "views");
    const p = shared(PICKED_REVIEW);
    return views?.active === "review" && p?.repository === repository && p?.number === number;
  }

  // ---- the page

  initPage(cx) {
    this.doc = null;
    this.key = null;
    this.reading = false;
    if (checking()) return;
    cx.timer.every(TICK_MS, (cx) => this.followPick(cx));
    cx.timer.every(AGES_MS, (cx) => { if (app()?.visible !== false) cx.notify(); });
  }

  // A new pick — another pull request, or the same one picked again — is read once.
  followPick(cx) {
    const pick = shared(PICKED_REVIEW) ?? null;
    const key = reviewKey(pick) ? `${reviewKey(pick)}@${pick.at ?? 0}` : null;
    const changes = changesOf(pick, this.doc);
    if (sorted(shared(REVIEW_CHANGES)) !== sorted(changes)) setShared(REVIEW_CHANGES, changes);
    if (key === this.key || this.reading || !key) return;
    this.key = key;
    if (!(this.doc?.repository === pick.repository && this.doc?.number === pick.number)) this.doc = null;
    this.reading = true;
    setShared(REVIEW_CHANGES, changesOf(pick, this.doc));
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        let clone = null;
        let asked = true;
        try { clone = cloneFrom(await this.client.call("list_repositories"), pick.repository); } catch { this.client.forget?.(); asked = false; }
        const home = slashed(appHome());
        const args = [`${home}/mods/${CHILD}/review.mjs`, "--app-home", home, "--repository", pick.repository, "--number", String(pick.number)];
        if (clone) args.push("--clone", clone);
        else if (!asked) args.push("--no-backlog");
        const r = await exec("node", args, { timeout: PAGE_TIMEOUT_MS }).catch(() => null);
        let doc = null;
        try { doc = r && r.code === 0 ? JSON.parse(String(r.stdout).trim()) : null; } catch { doc = null; }
        const now = shared(PICKED_REVIEW);
        if (doc?.v === 1 && now?.repository === pick.repository && now?.number === pick.number) this.doc = doc;
        else if (now?.repository === pick.repository && now?.number === pick.number) {
          this.doc = { v: 1, repository: pick.repository, number: pick.number, error: r && r.code === 0 ? "review.mjs answered something this page cannot read." : "review.mjs gave no answer: is Node on PATH, and the mods up to date?", pr: null, changes: { state: "failed", error: "The pull request could not be fetched." } };
        }
      } finally {
        this.reading = false;
        cx.notify();
      }
    });
  }

  renderPage(t) {
    const pick = shared(PICKED_REVIEW) ?? null;
    const page = pageOf(pick, this.doc, rowOf(shared(REVIEWS), pick), Date.now());
    const o = page.overview;
    return v_flex().id("review-page").size_full().bg(t.background).font_family(fonts.base).text_size(13).text_color(t.foreground)
      .when(Boolean(page.title), (el) => el.child(v_flex().id("review-head").flex_none().px(20).pt(16).gap(4)
        .child(div().id("review-title").text_size(20).font_semibold().child(page.title))
        .when(Boolean(page.ask), (el) => el.child(div().id("review-ask").text_size(12).text_color(t.muted).child(page.ask)))))
      .when(Boolean(page.title), (el) => el.child(h_flex().id("review-tabs").flex_none().px(20).pt(10).gap(20).border_b(1).border_color(t.border)
        .children(page.tabs.map((tab) => div().id(`review-tab-${tab.id}`).h(32).flex().items_center().border_b_2().border_color(t.accent)
          .font_semibold().child(tab.text)))))
      .child(v_flex().id("review-overview").flex_1().min_h(0).px(20).pt(18).pb(20).gap(18).overflow_y_scrollbar()
        .when(Boolean(page.message), (el) => el.child(div().id("review-message").text_color(t.muted).child(page.message)))
        .when(Boolean(page.error), (el) => el.child(messageStyle(div().id("review-error"), { tone: "warning" }).child(div().flex_1().child(page.error))))
        .when(Boolean(o?.about), (el) => el.child(div().id("review-about").child(o.about)))
        .when((o?.rows ?? []).length > 0, (el) => el.child(v_flex().id("review-facts").gap(8)
          .children(o.rows.map((r, i) => h_flex().id(`review-fact-${i}`).gap(8).items_start()
            .child(div().w(150).flex_none().text_color(t.muted).child(r.label))
            .child(div().flex_1().min_w(0).text_color(r.tone === "error" ? t.errorText : t.foreground).child(r.text))))))
        .when(Boolean(o?.url), (el) => el.child(h_flex().child(buttonStyle(div().id("review-open")).cursor_pointer()
          .tooltip(o.url)
          .on_click((_e, cx) => cx.open_url(o.url))
          .child("Open on GitHub")))));
  }

  render() {
    const t = palette(theme());
    if (props()?.view === "review") return this.renderPage(t);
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
