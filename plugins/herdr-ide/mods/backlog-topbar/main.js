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
// - The budget meter and Stop all agents are the herdr IDE's own pickup quotas (local ADR 0094 §18 and
//   §20), not Backlog's limits: ./quotas.js reads <app home>/backlog/quotas.json every POLL_MS, so a
//   change the settings dialog keeps shows within seconds. The meter is today's uncached
//   spend over the IDE's daily budget, both of the UTC day; quota-spend.mjs counts the spend every
//   SPEND_MS from the transcripts of the sessions herdr started (./topbar.js sessionsOf). A click
//   opens the Agents tab of the Backlog settings, where the quotas are set. Stop all agents writes
//   `stopAll` against the text last read, and once it is on the button releases it.
// - The bar is the window's title bar (the layout's `titlebar: none` and `window_drag`): a drag on
//   the brand or the empty space moves the window and a double-click maximises it, so every control
//   here takes its own press (own()). Where the system draws no window buttons (Windows, Linux),
//   minimise, maximise or restore, and close sit flush at the right end, each the bar's full height
//   and 46 px wide; macOS keeps its traffic lights, and the brand leaves them room (./topbar.js).

import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { mkdir } from "fs/promises";
import { theme, props, shared, setShared, notify, checking, nextCommand, exec, appHome, home, run, terminals, panes, spaces, readTextFile, writeTextFile, window as app } from "herdr";
import { BacklogClient } from "./backlog.js";
import { badge, fonts, palette } from "./backlog-theme.js";
import { SHARED, PICKED, OPEN_PAGE, FILTER, ALL, publish, unreachable, fresh, toast, bellLabel, pickOf, aliasesOf, sessionNames, revealing } from "./needs-you.js";
import { REPOSITORIES_CHANGED, readList } from "./repositories.js";
import { REVIEWS, POLL_MS as REVIEWS_POLL_MS, readKept, readReviews } from "./reviews-poll.js";
import { USAGE_SHARED, USAGE_MOD, accountsLine, claudeWeek, level, weekTip, budgetDay, budgetTip, stopButton, sessionsOf, sessionArgs, windowButtons, brandInset } from "./topbar.js";
import { quotasFrom, quotasPath, quotasText, withQuota } from "./quotas.js";
import { unexpectedOf } from "./unexpected.js";

// Reports a bug of this mod that one of its catch blocks holds.
const unexpected = unexpectedOf("backlog-topbar", { appHome, checking, exec, readTextFile });

const POLL_MS = 5_000;
// Today's spend changes with every reply: counted every minute.
const SPEND_MS = 60_000;
const SPEND_TIMEOUT = 60_000;
const SPEND = () => `${appHome()}/mods/backlog-topbar/quota-spend.mjs`;
// The Backlog settings dialog, opened on its Agents tab (backlog-area's buttons.js SETTINGS_TAB).
const SETTINGS_TAB = "backlog.settingsTab";
// After a failure (the app closed, no grant) the bell backs off to this.
const RETRY_MS = 30_000;
const STUCK_MS = 60_000;
const TICK_MS = 60_000;
// The error reporter, which ends at once while the person's switch is off. See ADR 0002.
const REPORT_MS = 600_000;
const REPORT_TIMEOUT = 60_000;
const REPORT = () => `${appHome()}/bin/report-errors.mjs`;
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
    // The IDE's quotas: the text last read (what a write must still match) and quotasFrom's reading.
    this.quotasText = null;
    this.quotas = null;
    this.quotasError = null;
    this.quotasBusy = false;
    this.stopping = false;
    // Bumped by every Stop or Release, so a read started before it cannot put the old state back.
    this.quotasGeneration = 0;
    this.spend = null;
    this.spendError = null;
    this.spendBusy = false;
    this.reviewsReading = false;
    // The repository list's last change the Reviews poll read after.
    this.reviewsFor = null;
    // What an earlier run published was raised then: a reload does not raise it again.
    this.seen = new Set((shared(SHARED)?.questions ?? []).map((q) => q.id));
    if (checking()) return;
    this.refresh(cx);
    this.readWeek(cx);
    this.readQuotas(cx);
    this.readSpend(cx);
    this.publishKeptReviews(cx);
    this.readReviews(cx);
    cx.timer.every(REVIEWS_POLL_MS, (cx) => {
      if (app()?.visible === false) return;
      this.readReviews(cx);
    });
    cx.timer.every(SPEND_MS, (cx) => {
      if (app()?.visible === false) return;
      this.readSpend(cx);
    });
    cx.timer.every(POLL_MS, (cx) => {
      this.readQuotas(cx);
      if (app()?.visible !== false && this.reviewsFor !== (shared(REPOSITORIES_CHANGED)?.at ?? 0)) this.readReviews(cx);
      if (app()?.visible === false || Date.now() < this.nextAt) return;
      this.refresh(cx);
    });
    cx.timer.every(TICK_MS, (cx) => {
      if (app()?.visible === false) return;
      this.readWeek(cx);
    });
    // Also while the window is hidden: an error recorded then is no less one.
    cx.timer.every(REPORT_MS, () => {
      exec("node", [REPORT()], { timeout: REPORT_TIMEOUT }).catch(() => {});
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
    this.reviewsFor = shared(REPOSITORIES_CHANGED)?.at ?? 0;
    cx.spawn(async () => {
      try {
        const doc = await readReviews({ exec, appHome: appHome(), read: (path) => readTextFile(path) });
        // No document (no node, the mod not installed): what was published stays.
        if (doc) setShared(REVIEWS, doc);
      } catch (e) {
        unexpected("read reviews", e);
        // As above.
      } finally {
        this.reviewsReading = false;
      }
    });
  }

  // --- The IDE's quotas ------------------------------------------------------------------------

  readQuotas(cx) {
    if (this.quotasBusy || this.stopping) return;
    this.quotasBusy = true;
    const generation = this.quotasGeneration;
    cx.spawn(async (cx) => {
      try {
        const text = await readTextFile(quotasPath(appHome()));
        if (generation !== this.quotasGeneration) return;
        if (text !== this.quotasText || this.quotas === null) {
          this.quotasText = text;
          this.quotas = quotasFrom(text);
          cx.notify();
        }
      } catch (e) {
        unexpected("read quotas", e);
        // A read that failed reads as no file: the last reading stands until the next.
      } finally {
        this.quotasBusy = false;
      }
    });
  }

  // Stop all agents, or Release them: `stopAll` written against the text last read. A file changed
  // since is read again and the click is not kept; the button says why.
  setStopAll(cx, on) {
    const button = stopButton(this.quotas);
    if (this.stopping || button.refused || this.quotas === null) return;
    this.stopping = true;
    this.quotasGeneration += 1;
    cx.spawn(async (cx) => {
      const path = quotasPath(appHome());
      try {
        const next = quotasText(withQuota(this.quotas.quotas, "stopAll", on));
        await mkdir(`${appHome()}/backlog`, { recursive: true });
        await writeTextFile(path, next, this.quotasText);
        this.quotasText = next;
        this.quotas = quotasFrom(next);
        this.quotasError = null;
      } catch (e) {
        unexpected("stop all", e);
        this.quotasError = String(e?.message ?? e);
        this.quotasText = await readTextFile(path).catch(() => this.quotasText);
        this.quotas = quotasFrom(this.quotasText);
      } finally {
        this.stopping = false;
        cx.notify();
      }
    });
  }

  readSpend(cx) {
    if (this.spendBusy) return;
    this.spendBusy = true;
    const args = [SPEND(), "--app-home", appHome(), "--home", home(), ...sessionArgs(sessionsOf(terminals()))];
    cx.spawn(async (cx) => {
      try {
        const r = await exec("node", args, { timeout: SPEND_TIMEOUT });
        if (r.code !== 0) throw new Error(String(r.stderr || r.stdout || `exit ${r.code}`).trim().split("\n", 1)[0]);
        this.spend = JSON.parse(r.stdout);
        this.spendError = null;
      } catch (e) {
        unexpected("read spend", e);
        this.spendError = String(e?.message ?? e);
      } finally {
        this.spendBusy = false;
        cx.notify();
      }
    });
  }

  openQuotas() {
    setShared(SETTINGS_TAB, { tab: "agents", at: Date.now() });
    run("mod.open", { name: "backlog-area" });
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
        unexpected("read questions", e);
        this.client.forget();
        this.nextAt = Date.now() + RETRY_MS;
        this.apply(cx, null, String(e?.message ?? e));
      } finally {
        if (this.busy === started) this.busy = 0;
      }
    });
  }

  // The short names of the person's repository list, for the questions' groups; a repository not in it
  // goes by its owner/name.
  async readAliases() {
    this.aliases = aliasesOf((await readList({ read: (path) => readTextFile(path), appHome: appHome() })).repositories);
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
    const day = budgetDay(this.quotas, this.spend);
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
      .child(this.meter(t, "topbar-budget-today", "Budget, today", day.pct, dayFill, budgetTip(this.quotas, this.spend, this.spendError), () => this.openQuotas()));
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

  // Stop all agents (local ADR 0094 §20): sets the IDE's Stop all; once on, Release agents clears it.
  stop(t) {
    const button = stopButton(this.quotas);
    const tip = this.quotasError ? `Not kept: ${this.quotasError}. quotas.json was read again; try once more.` : button.tip;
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
      .tooltip(tip)
      .on_click((_e, cx) => { cx.stop_propagation(); this.setStopAll(cx, button.on); })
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
