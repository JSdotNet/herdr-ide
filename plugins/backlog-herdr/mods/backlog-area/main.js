// One area of the Backlog layout (layouts/backlog.json): its header strip with full screen and
// collapse, or, with props.rail, the 36 px rail it collapses to. props: { area, label, rail?, stack?,
// full? } — full: false drops the full screen button (Session details, a card sized to its content;
// the Queue). The strip names no area: what the area shows already says it, so `label` is the
// rail's text and the buttons' tooltips. With props.footer it is instead the Menu's footer: one row,
// Add machine with the Settings button beside it.
// With props.stack the strip also draws one tab per child of that stack, by its `title`: herdr-app
// 0.1.20 takes a stack `header` only as an object naming a mod, not the "tabs" shorthand.
//
// The layout pairs every area column `<area>` with a hidden block `<area>-rail`. Collapsing
// toggles both (`layout.toggle`); the session and tool columns are weights, so they take the
// width. Full screen hides every other area and rail (`layout.hide`) and shows them again on the
// way out (`layout.show`), giving a fixed-width area a weight meanwhile (`layout.resize`); the session area also zooms the focused pane of a split tab
// (`pane.zoom`). The session header switches its Chat / Terminal stack (`layout.select`).
//
// props.scope says what the area covers (./scope.js). "session": the Session area and its Session
// details share an accent underline and both name the session they show. The Queue's strip
// carries the Dispatch switch, drawn from what backlog-queue publishes and handed back to it as a
// request (DISPATCH), since only that mod talks to Backlog.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, checking, layout, nextCommand, panes, focused, props, run, shared, setShared, spaces, theme, updates } from "herdr";
import { badge, fonts, palette } from "./backlog-theme.js";
import { SELECTED, followedSessionName, sessionHeaderName, sessionHeaderTip } from "./scope.js";
import { NEW_SESSION_COMMAND, NEW_SESSION_VIEW, commandCopy, headerButtons } from "./buttons.js";

export const AREAS = ["sidebar", "session", "session-sidebar", "tools", "queue"];
// The area shown full screen: { area, shown: [ids hidden on the way in], zoomed: pane | null }.
const FULL = "backlog.full";
// What backlog-queue publishes for the rail's count.
const QUEUE = "backlog.queue";
// The Dispatch switch's click, for backlog-queue to carry out: { paused, at }.
const DISPATCH = "backlog.queue.dispatch";
const VIEWS = { stack: "views", chat: "chat", terminal: "main" };

const rail = (area) => `${area}-rail`;

function find(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const hit = find(child, id);
    if (hit) return hit;
  }
  return null;
}

const tree = () => layout();
const exists = (id) => find(tree(), id) !== null;
const hidden = (id) => find(tree(), id)?.hidden === true;

// Shows backlog-sessions' New session view in the Session area, expanding the area first.
export function openNewSession() {
  expand("session");
  run("layout.select", { ...NEW_SESSION_VIEW });
}

export function collapse(area) {
  if (!hidden(area)) run("layout.toggle", { id: area });
  if (hidden(rail(area))) run("layout.toggle", { id: rail(area) });
}

export function expand(area) {
  if (shared(FULL)) leaveFull();
  if (hidden(area)) run("layout.toggle", { id: area });
  if (!hidden(rail(area))) run("layout.toggle", { id: rail(area) });
}

function enterFull(area) {
  const shown = AREAS.filter((a) => a !== area)
    .flatMap((a) => [a, rail(a)])
    .filter((id) => exists(id) && !hidden(id));
  for (const id of shown) run("layout.hide", { id });
  // A fixed-width area (the Menu) would keep its px with the rest of the row empty: it takes a
  // weight while full screen and its px back on the way out.
  const px = find(tree(), area)?.size?.px ?? null;
  if (px !== null) run("layout.resize", { id: area, weight: 1 });
  let zoomed = null;
  if (area === "session") {
    const f = focused();
    const mine = panes().filter((p) => p.tab === f?.tab);
    const pane = mine.find((p) => p.pane === f?.pane);
    if (pane && mine.length > 1 && !pane.zoomed) {
      run("pane.zoom", { pane: pane.pane });
      zoomed = pane.pane;
    }
  }
  setShared(FULL, { area, shown, zoomed, px });
}

function leaveFull() {
  const full = shared(FULL);
  if (!full) return;
  if (full.px !== null && full.px !== undefined) run("layout.resize", { id: full.area, px: full.px });
  for (const id of full.shown ?? []) run("layout.show", { id });
  if (full.zoomed && panes().find((p) => p.pane === full.zoomed)?.zoomed) run("pane.zoom", { pane: full.zoomed });
  setShared(FULL, null);
}

export default class Area extends View {
  // The palette's New session (mod.json): every shown copy hears it, and only the first header or
  // rail shown (./buttons.js commandCopy) runs it.
  init(_props, cx) {
    if (checking()) return;
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        const { area, rail: isRail } = props() ?? {};
        const mine = area ? `${area}-${isRail ? "rail" : "head"}` : null;
        if (command === NEW_SESSION_COMMAND && mine && commandCopy(tree()) === mine) openNewSession();
        cx.notify();
      }
    });
  }

  button(t, id, icon, label, onClick, color) {
    return div()
      .id(id)
      .p(3)
      .rounded(5)
      .cursor_pointer()
      .text_color(color ?? t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(label)
      .on_click((_e, cx) => {
        cx.stop_propagation();
        onClick();
      })
      .child(svg(`mods/backlog-area/${icon}.svg`).size(14));
  }

  // The Queue's Dispatch switch: on while the orchestrator may claim, off while paused. Absent until
  // backlog-queue has read Backlog once.
  dispatchSwitch(t) {
    const queue = shared(QUEUE);
    if (!queue) return null;
    const on = !queue.paused;
    return h_flex().id("dispatch-switch").flex_none().gap(6).items_center().cursor_pointer()
      .tooltip(on ? "Pause the orchestrator's dispatching" : "Resume the orchestrator's dispatching")
      .when(queue.switching === true, (el) => el.opacity(0.5))
      .on_click((_e, cx) => { cx.stop_propagation(); setShared(DISPATCH, { paused: on, at: Date.now() }); })
      .child(h_flex().w(28).h(16).p(2).rounded(8).bg(on ? t.accent : t.border).when(on, (el) => el.justify_end())
        .child(div().size(12).rounded(6).bg(t.background)))
      .child(div().text_size(12).text_color(on ? t.muted : t.errorText).child(on ? "Dispatch on" : "Dispatch paused"));
  }

  railView(t, area, label) {
    const queue = area === "queue" ? shared(QUEUE) : null;
    const count = queue ? (queue.requests ?? 0) + (queue.deliveries ?? 0) : 0;
    return v_flex()
      .id(`rail-${area}`)
      .size_full()
      .pt(4)
      .gap(10)
      .items_center()
      .bg(t.chrome)
      .font_family(fonts.base)
      .cursor_pointer()
      .on_click(() => expand(area))
      .child(this.button(t, `rail-open-${area}`, "rail", `Expand ${label}`, () => expand(area), t.accent))
      .child(v_flex().items_center().text_size(11).font_semibold().text_color(t.muted)
        .children([...label.toUpperCase()].map((c, i) => div().id(`rail-${area}-${i}`).child(c === " " ? " " : c))))
      .when(count > 0 || queue?.paused === true, (el) => el.child(
        badge(div(), { tone: queue?.paused ? "needsYou" : "working" })
          .child(queue?.paused ? "!" : String(count))));
  }

  // The Menu's footer, in place of workspace-chrome's two rows: Add machine, and Settings as an icon
  // on the same line, dotted while an app update is ready.
  footerView(t) {
    const ready = Boolean(updates()?.app?.ready);
    return h_flex()
      .id("menu-footer")
      .size_full()
      .px(8)
      .gap(4)
      .items_center()
      .bg(t.chrome)
      .border_t(1)
      .border_color(t.border)
      .font_family(fonts.base)
      .text_size(13)
      .child(h_flex().id("machine").flex_1().min_w(0).h(28).px(8).gap(9).items_center().rounded(8)
        .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer()
        .on_click(() => run("mod.open", { name: "machine-add" }))
        .child(svg("mods/workspace-chrome/plus.svg").size(14))
        .child("Add machine"))
      .child(div().id("settings").relative().size(28).flex_none().flex().items_center().justify_center().rounded(8)
        .text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer()
        .tooltip(ready ? "Settings: an update is ready" : "Settings")
        .on_click(() => run("app.settings"))
        .child(svg("mods/workspace-chrome/settings.svg").size(14))
        .when(ready, (el) => el.child(div().absolute().top(5).right(5).size(6).rounded_full().bg(t.accent))));
  }

  render() {
    const t = palette(theme());
    const { area, label = area ?? "", rail: isRail, stack, scope, full: fullScreen, newSession, footer } = props() ?? {};
    if (footer) return this.footerView(t);
    if (!area) return div();
    if (isRail) return this.railView(t, area, label);

    const full = shared(FULL);
    const isFull = full?.area === area;
    const views = area === "session" ? find(tree(), VIEWS.stack) : null;
    const tab = (node, id, child, text) => div()
      .id(`view-${id}-${child}`)
      .px(8)
      .rounded(5)
      .cursor_pointer()
      .text_color(node?.active === child ? t.foreground : t.muted)
      .when(node?.active === child, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .on_click(() => run("layout.select", { stack: id, child }))
      .child(text);
    const view = (child, text) => tab(views, VIEWS.stack, child, text);
    const tabs = stack ? find(tree(), stack) : null;
    const shown = (tabs?.children ?? []).filter((c) => !c.hidden && c.id);
    const ofSession = scope === "session";
    const here = ofSession ? focused() : null;
    const tabName = here ? spaces().flatMap((s) => s.tabs ?? []).find((tb) => tb.id === here.tab)?.name ?? null : null;
    const followed = ofSession ? followedSessionName(shared(SELECTED), here?.agent, agents(), tabName) : null;
    // The Session area's own header says New session while that view shows (Session details
    // keeps naming the session it shows).
    const sessionName = area === "session" ? sessionHeaderName(views?.active, followed) : followed;

    return h_flex()
      .id(`head-${area}`)
      .size_full()
      .pl(10)
      .pr(6)
      .gap(4)
      .items_center()
      .bg(t.chrome)
      .font_family(fonts.base)
      .when(ofSession, (el) => el.border_b_2().border_color(t.accent))
      .child(h_flex().flex_1().min_w(0).gap(6).items_center()
        .when(Boolean(sessionName), (el) => el.child(div().id(`scope-${area}`).min_w(0).truncate().text_size(11)
          .text_color(t.foreground).tooltip(sessionHeaderTip(area === "session" ? views?.active : null, sessionName)).child(sessionName)))
        .when(shown.length > 0, (el) => el.child(h_flex().gap(2).text_size(11)
          .children(shown.map((c) => tab(tabs, stack, c.id, c.title ?? c.id))))))
      .when(Boolean(views), (el) => el.child(h_flex().gap(2).text_size(11)
        .child(view(VIEWS.chat, "Chat"))
        .child(view(VIEWS.terminal, "Terminal"))))
      .when(area === "queue", (el) => { const sw = this.dispatchSwitch(t); return sw ? el.child(sw) : el; })
      .children(headerButtons({ full: fullScreen, newSession, isFull }).map((b) => this.headerButton(t, b, area, label, isFull)));
  }

  headerButton(t, kind, area, label, isFull) {
    if (kind === "new") return this.button(t, `new-session-${area}`, "new", "New session", () => openNewSession());
    if (kind === "full") {
      return this.button(t, `full-${area}`, isFull ? "unfull" : "full",
        `${isFull ? "Exit full screen" : "Full screen"}: ${label}`,
        () => (isFull ? leaveFull() : (leaveFull(), enterFull(area))));
    }
    return this.button(t, `collapse-${area}`, "rail", `Collapse ${label}`, () => collapse(area));
  }
}
