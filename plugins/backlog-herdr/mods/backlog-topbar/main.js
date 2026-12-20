// The top bar: the design's TopBar artboard (props { build? }). Left to right: the Backlog mark,
// Claude's weekly limit and today's token budget, then on the right the notifications button and
// Stop all agents.
//
// - The weekly meter runs Agent Usage's limits step (`collect.mjs --limits` in the installed
//   backlog-usage, the poll its own glance makes) every TICK_MS while the window is visible, and
//   takes the dialog's published reading when that is newer (./topbar.js). A click opens the
//   Agent Usage dialog.
// - The bell is the needs-you poller: it reads list_needs_you every POLL_MS under the Herdr mods
//   grant (./backlog.js), publishes backlog.needsYou for the menu mods' badges, the menu's
//   bell mode and the chat (./needs-you.js, backlog-notify's own, byte for byte), raises a
//   herdr notification for each new question and shows the count. Its click and a toast's click
//   (notification-<id>) pick the question (pickOf: the toast's own, else the list's first row) and
//   open backlog-notify's Notifications page in the Session area. The bar is always on screen while
//   it is on, so a toast's command arrives (herdr delivers <mod>.<command> to shown copies only).
//   The palette's "Answer what Backlog is waiting on" is backlog-area's, so it works with the bar
//   off too.
// - The Reviews poll: every REVIEWS_POLL_MS while the window is visible it reads the team members'
//   open pull requests (backlog-reviews' reviews.mjs, through gh as the account per repository) and
//   publishes them as backlog.reviews, for the Menu's Reviews mode and the counts on its switcher and
//   rail (./reviews-poll.js, backlog-reviews' own, byte for byte). It sits here, as the bell's poll
//   does, so it runs in every mode and with the Menu collapsed. It raises no toast. Until the
//   first read of a herdr start answers, it publishes the list reviews.mjs kept on disk.
// - The budget meter and Stop all agents read get_agent_limits every LIMITS_MS under the same
//   grant (local ADR 0094 §18 and §20). The meter is today's uncached spend over the daily budget set
//   in Backlog's Settings, Agent limits; a click opens Agent Usage. Stop all agents sets the kill
//   switch through set_kill_switch, and once it is on the button releases it.
// - The bar is the window's title bar (the layout's `titlebar: none` and `window_drag`): a drag on
//   the brand or the empty space moves the window and a double-click maximises it, so every control
//   here takes its own press (own()). Where the system draws no window buttons (Windows, Linux),
//   minimise, maximise or restore, and close sit flush at the right end, each the bar's full height
//   and 46 px wide; macOS keeps its traffic lights, and the brand leaves them room (./topbar.js).

import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme, props, shared, setShared, notify, checking, nextCommand, exec, appHome, run, terminals, panes, spaces, readTextFile, window as app } from "herdr";
import { BacklogClient } from "./backlog.js";
import { badge, fonts, palette } from "./backlog-theme.js";
import { SHARED, PICKED, OPEN_PAGE, FILTER, ALL, publish, unreachable, fresh, toast, bellLabel, pickOf, aliasesOf, sessionNames, revealing } from "./needs-you.js";
import { REVIEWS, POLL_MS as REVIEWS_POLL_MS, readKept, readReviews } from "./reviews-poll.js";
import { USAGE_SHARED, USAGE_MOD, accountsLine, claudeWeek, level, weekTip, budgetDay, budgetTip, stopButton, windowButtons, brandInset } from "./topbar.js";

const POLL_MS = 5_000;
// The repositories' aliases name the bell mode's groups; they change rarely.
const ALIASES_MS = 300_000;
// The limits change slowly (a run's tokens, a setting): read every 30 s, and at once after a click.
const LIMITS_MS = 30_000;
// After a failure (the app closed, no grant) the bell backs off to this.
const RETRY_MS = 30_000;
const STUCK_MS = 60_000;
const TICK_MS = 60_000;
// The limits step waits for the usage state folder's lock while a collection holds it (up to 15 s).
const LIMITS_TIMEOUT = 20_000;
const COLLECT = () => `${appHome()}/mods/${USAGE_MOD}/collect.mjs`;
// The brand's width matches the menu column under it.
const BRAND_W = 232;
// A window button: Windows' own width, and the bar's full height (48 px), past the 44 px target.
const WINDOW_BUTTON_W = 46;

// A control in the draggable bar: the press is its own, not the window's (a left press would start
// a drag, a right one open the system's window menu).
function own(el) {
  return el.on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_mouse_down("right", (_e, cx) => cx.stop_propagation());
}

export default class TopBar extends View {
  init(_props, cx) {
    this.client = new BacklogClient(props()?.build);
    this.error = null;
    this.signature = null;
    this.busy = 0;
    this.nextAt = 0;
    this.step = null;
    this.reading = false;
    this.limits = null;
    this.limitsError = null;
    this.limitsBusy = false;
    // Bumped by every Stop or Release, so an older poll's answer is dropped.
    this.limitsGeneration = 0;
    // The Reviews poll's own client, so its failures never reset the bell's.
    this.reviewsClient = new BacklogClient(props()?.build);
    this.reviewsReading = false;
    // What an earlier run published was raised then: a reload does not raise it again.
    this.seen = new Set((shared(SHARED)?.questions ?? []).map((q) => q.id));
    if (checking()) return;
    this.refresh(cx);
    this.readWeek(cx);
    this.readLimits(cx);
    this.publishKeptReviews(cx);
    this.readReviews(cx);
    cx.timer.every(REVIEWS_POLL_MS, (cx) => {
      if (app()?.visible === false) return;
      this.readReviews(cx);
    });
    cx.timer.every(LIMITS_MS, (cx) => {
      if (app()?.visible === false) return;
      this.readLimits(cx);
    });
    cx.timer.every(POLL_MS, (cx) => {
      if (app()?.visible === false || Date.now() < this.nextAt) return;
      this.refresh(cx);
    });
    cx.timer.every(TICK_MS, (cx) => {
      if (app()?.visible === false) return;
      this.readWeek(cx);
    });
    // A toast's click (notification-<id>) opens the page on its question.
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        this.openPage(command);
        cx.notify();
      }
    });
  }

  // --- Claude's week ---------------------------------------------------------------------------

  readWeek(cx) {
    if (this.reading) return;
    this.reading = true;
    cx.spawn(async (cx) => {
      try {
        const r = await exec("node", [COLLECT(), "--limits"], { timeout: LIMITS_TIMEOUT });
        if (r.code === 0) this.step = r.stdout;
      } catch {
        // No node, or no Agent Usage installed: the dialog's published reading stands alone.
      } finally {
        this.reading = false;
        cx.notify();
      }
    });
  }

  // --- Team members' pull requests -------------------------------------------------------------

  // After a herdr start nothing is published until the first read answers, which takes a gh call
  // per repository: the kept list stands in, for the Reviews mode's rows and the switcher's count.
  // The read's own answer replaces it, and is never replaced by it.
  publishKeptReviews(cx) {
    if (shared(REVIEWS)) return;
    cx.spawn(async (cx) => {
      const kept = await readKept({ read: (path) => readTextFile(path), appHome: appHome() });
      if (kept && !shared(REVIEWS)) {
        setShared(REVIEWS, kept);
        cx.notify();
      }
    });
  }

  readReviews(cx) {
    if (this.reviewsReading) return;
    this.reviewsReading = true;
    cx.spawn(async () => {
      try {
        const doc = await readReviews({ exec, appHome: appHome(), client: this.reviewsClient });
        // No document (no node, the mod not installed): what was published stays.
        if (doc) setShared(REVIEWS, doc);
      } catch {
        // As above.
      } finally {
        this.reviewsReading = false;
      }
    });
  }

  // --- Backlog's limits on the agents ----------------------------------------------------------

  readLimits(cx) {
    this.callLimits(cx, "get_agent_limits", {});
  }

  // Stop all agents, or Release them: the answer is the limits read back.
  setKillSwitch(cx, on) {
    this.callLimits(cx, "set_kill_switch", { on });
  }

  callLimits(cx, tool, args) {
    // A poll already reading is enough; a click is never dropped, and a poll started before it
    // cannot put the old state back.
    if (this.limitsBusy && tool === "get_agent_limits") return;
    this.limitsBusy = true;
    const generation = tool === "get_agent_limits" ? this.limitsGeneration : ++this.limitsGeneration;
    cx.spawn(async (cx) => {
      try {
        const answered = await this.client.call(tool, args);
        if (generation !== this.limitsGeneration) return;
        this.limits = answered;
        this.limitsError = null;
      } catch (e) {
        this.client.forget();
        this.limitsError = String(e?.message ?? e);
      } finally {
        this.limitsBusy = false;
        cx.notify();
      }
    });
  }

  // --- Needs you -------------------------------------------------------------------------------

  refresh(cx) {
    // A read the listener never answers (fetch has no timeout) is given up after STUCK_MS.
    if (this.busy && Date.now() - this.busy < STUCK_MS) return;
    const started = (this.busy = Date.now());
    cx.spawn(async (cx) => {
      try {
        const listed = await this.client.call("list_needs_you");
        const questions = listed?.questions ?? [];
        await this.readAliases();
        for (const q of fresh(questions, this.seen)) notify(toast(q));
        this.apply(cx, questions, null);
      } catch (e) {
        this.client.forget();
        this.nextAt = Date.now() + RETRY_MS;
        this.apply(cx, null, String(e?.message ?? e));
      } finally {
        if (this.busy === started) this.busy = 0;
      }
    });
  }

  // list_repositories' aliases, read at most every ALIASES_MS; a failed read keeps the last ones,
  // and a group without an alias goes by its owner/name meanwhile.
  async readAliases() {
    if (this.aliasesAt && Date.now() - this.aliasesAt < ALIASES_MS) return;
    this.aliasesAt = Date.now();
    try {
      this.aliases = aliasesOf(await this.client.call("list_repositories"));
    } catch {
      this.aliases ??= {};
    }
  }

  // `questions` null: Backlog could not be read, and what was published stays, flagged.
  apply(cx, questions, error) {
    const names = sessionNames(terminals(), panes(), spaces());
    const next = questions ? publish(questions, error, { aliases: this.aliases ?? {}, names }) : unreachable(shared(SHARED));
    this.error = error;
    const signature = JSON.stringify([next, error]);
    if (signature === this.signature) return;
    this.signature = signature;
    setShared(SHARED, next);
    cx.notify();
  }

  // Picks the question `command` names (pickOf) and shows the Notifications page on it, clearing
  // the bell mode's filters when they hide it; a command that is not the top bar's is left alone.
  openPage(command) {
    const pick = pickOf(command, shared(SHARED), Date.now(), shared(FILTER) ?? ALL);
    if (!pick) return;
    const cleared = revealing(shared(FILTER), shared(SHARED), pick.id);
    if (cleared) setShared(FILTER, cleared);
    setShared(PICKED, pick);
    run(OPEN_PAGE);
  }

  // --- Drawing ---------------------------------------------------------------------------------

  // The brand is the bar's drag handle: it takes no press of its own.
  brand(t, w) {
    return h_flex()
      .id("topbar-brand")
      .w(BRAND_W)
      .flex_none()
      .pl(brandInset(w))
      .gap(10)
      .items_center()
      .child(div()
        .w(22)
        .h(22)
        .rounded(6)
        .flex()
        .items_center()
        .justify_center()
        .bg(t.accent)
        .text_color(t.accent_foreground)
        .font_family(fonts.heading)
        .text_size(13)
        .font_semibold()
        .child("B"))
      .child(div().font_family(fonts.heading).text_size(14).font_semibold().child("Backlog"))
      .child(div().text_color(t.muted).child("in herdr"));
  }

  // One meter of the design: a label, a 96 px bar and the percentage.
  meter(t, id, label, pct, fill, tip, onClick) {
    return own(h_flex())
      .id(id)
      .gap(8)
      .items_center()
      .px(6)
      .h(28)
      .rounded(6)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .tooltip(tip)
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(); })
      .child(div().text_color(t.muted).child(label))
      .child(div()
        .w(96)
        .h(6)
        .rounded(3)
        .bg(t.raised)
        .child(div().w(Math.round((96 * (pct ?? 0)) / 100)).h(6).rounded(3).bg(fill)))
      .child(div().min_w(34).child(pct == null ? "—" : `${pct}%`));
  }

  // The meters, left aligned after the brand: Claude's week, then today's token budget.
  meters(t) {
    const week = claudeWeek(this.step, shared(USAGE_SHARED));
    // The other Claude accounts' weeks, one short line, only once an account has a reading.
    const others = accountsLine(this.step);
    const lv = week ? level(week.pct) : "ok";
    const fill = lv === "over" ? t.blocked : lv === "tight" ? t.working : t.accent;
    const day = budgetDay(this.limits);
    const dayLv = day.reached ? "over" : day.pct == null ? "ok" : level(day.pct);
    const dayFill = dayLv === "over" ? t.blocked : dayLv === "tight" ? t.working : t.accent;
    return h_flex()
      .id("topbar-meters")
      .flex_1()
      .min_w(0)
      .gap(20)
      .items_center()
      .child(this.meter(t, "topbar-claude-week", "Claude, week", week?.pct ?? null, fill, weekTip(week, Date.now(), others), () => run("mod.open", { name: USAGE_MOD })))
      .when(others !== null, (el) => el.child(own(div()).id("topbar-accounts").text_size(11).text_color(t.muted).child(others)))
      .child(this.meter(t, "topbar-budget-today", "Budget, today", day.pct, dayFill, budgetTip(this.limits, this.limitsError), () => run("mod.open", { name: USAGE_MOD })));
  }

  // The notifications button, as the design draws it: a bell with the count of backlog.needsYou.
  bell(t) {
    // What is published, so an answer given on the page shows at once and an unreachable Backlog
    // keeps the last count.
    const published = shared(SHARED);
    const count = published?.count ?? 0;
    return own(div())
      .id("topbar-notifications")
      .relative()
      .w(36)
      .h(32)
      .flex()
      .flex_none()
      .items_center()
      .justify_center()
      .rounded(8)
      .border(1)
      .border_color(t.border)
      .bg(t.background)
      .cursor_pointer()
      .text_color(this.error ? t.dim : t.foreground)
      .hover((s) => s.bg(t.hover))
      .tooltip(bellLabel(published, this.error))
      .on_click((_e, cx) => { cx.stop_propagation(); this.openPage("notifications"); })
      .child(svg("mods/backlog-topbar/bell.svg").size(16))
      .when(count > 0, (el) => el.child(badge(div())
        .absolute()
        .top(-6)
        .right(-6)
        .child(String(count))));
  }

  // Stop all agents (local ADR 0094 §20): sets the kill switch; once on, Release agents clears it.
  stop(t) {
    const button = stopButton(this.limits, this.limitsError);
    const stopped = !button.on;
    return own(div())
      .id("topbar-stop-agents")
      .h(32)
      .px(12)
      .flex()
      .flex_none()
      .items_center()
      .gap(8)
      .rounded(8)
      .border(1)
      .border_color(t.errorText)
      .bg(stopped ? t.errorText : t.error)
      .text_color(stopped ? t.accent_foreground : t.errorText)
      .font_semibold()
      .cursor_pointer()
      .hover((s) => s.opacity(0.85))
      .tooltip(button.tip)
      .on_click((_e, cx) => { cx.stop_propagation(); this.setKillSwitch(cx, button.on); })
      .when(!stopped, (el) => el.child(svg("mods/backlog-topbar/stop.svg").size(14)))
      .child(button.label);
  }

  // The right-hand actions: the bell, then Stop all agents.
  actions(t) {
    return h_flex().id("topbar-actions").flex_none().gap(12).items_center().child(this.bell(t)).child(this.stop(t));
  }

  // The window's own buttons, flat, the bar's full height and flush with the window's right edge;
  // close turns the error colour on hover, as the system's does.
  windowButtons(t, w) {
    return h_flex()
      .id("topbar-window")
      .h_full()
      .flex_none()
      .children(windowButtons(w).map((b) => own(div())
        .id(b.id)
        .w(WINDOW_BUTTON_W)
        .h_full()
        .flex()
        .flex_none()
        .items_center()
        .justify_center()
        .text_color(t.foreground)
        .cursor_pointer()
        .hover((s) => (b.danger ? s.bg(t.errorText).text_color(t.accent_foreground) : s.bg(t.hover)))
        .tooltip(b.label)
        .on_click((_e, cx) => { cx.stop_propagation(); run(b.command); })
        .child(svg(`mods/backlog-topbar/${b.icon}.svg`).size(16))));
  }

  render() {
    const t = palette(theme());
    const w = app();
    // The content keeps the bar's 16 px inset; the window buttons sit outside it, at the edge.
    return h_flex()
      .id("backlog-topbar")
      .size_full()
      .items_center()
      .bg(t.chrome)
      .font_family(fonts.base)
      .text_size(13)
      .text_color(t.foreground)
      .child(h_flex()
        .id("topbar-content")
        .flex_1()
        .min_w(0)
        .h_full()
        .px(16)
        .gap(24)
        .items_center()
        .child(this.brand(t, w))
        .child(this.meters(t))
        .child(this.actions(t)))
      .when(Boolean(w?.buttons), (el) => el.child(this.windowButtons(t, w)));
  }
}
