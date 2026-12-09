// Needs you: the questions Backlog holds open for the person — a Claude session's, through the
// question relay (local ADR 0041), a delivery run's gate, a long-running agent's `ask` — raised in
// herdr and answered here. Data comes from Backlog's MCP listener under the Herdr mods grant
// (./backlog.js, the same file as backlog-queue's).
//
// One mod, two copies:
// - In a layout without backlog-topbar, which runs the same poll (props { role: "bell", build? }):
//   a bell with its count. It reads list_needs_you every POLL_MS, publishes the open questions and
//   the sessions waiting under
//   backlog.needsYou (./needs-you.js, read by the menu mods for their badges) and raises a herdr
//   notification through notify() for each new one. Clicking the bell opens the answer card.
// - As an overlay (mod.json's dialog, opened by the bell or a toast's click): the answer card. Its
//   answer goes to Backlog through answer_question, so the phone app and the Backlog app see the
//   same question answered; Later closes it and leaves the question open. A delivery run's question
//   (subject sessions/run/<runId>) also offers Changes, Delivery, Artifacts (and Devbook when its
//   evidence names the devbook): each selects the run's session, shows the Tool panes on that tab
//   and closes the card, leaving the question open as Later does (./review.js).

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextView } from "gpui-base";
import { theme, props, shared, setShared, notify, checking, closeOverlay, openOverlay, layout, panes, run, terminals, window as app } from "herdr";
import { SELECTED, candidates, findNode, reviewSteps, runOf, selection, tabsFor, terminalOf } from "./review.js";
import { BacklogClient } from "./backlog.js";
import { badge, design, fonts, message, palette } from "./backlog-theme.js";
import { SHARED, MOD, CARD, publish, unreachable, without, fresh, toast, answerArgs, sessionOf, metaOf, CLAUDE_CODE, MAX_DOTS } from "./needs-you.js";

const POLL_MS = 5_000;
// After a failure (the app closed, no grant) it backs off to this.
const RETRY_MS = 30_000;
const STUCK_MS = 60_000;

export default class NeedsYou extends View {
  init(_props, cx) {
    const p = props() ?? {};
    this.client = new BacklogClient(p.build);
    this.card = Boolean(p.overlay);
    if (this.card) return this.initCard(p, cx);
    this.questions = [];
    this.error = null;
    this.signature = null;
    this.busy = 0;
    this.nextAt = 0;
    // What an earlier run published was raised then: a reload does not raise it again.
    this.seen = new Set((shared(SHARED)?.questions ?? []).map((q) => q.id));
    if (checking()) return;
    this.refresh(cx);
    cx.timer.every(POLL_MS, (cx) => {
      if (app()?.visible === false || Date.now() < this.nextAt) return;
      this.refresh(cx);
    });
  }

  refresh(cx) {
    // A read the listener never answers (fetch has no timeout) is given up after STUCK_MS.
    if (this.busy && Date.now() - this.busy < STUCK_MS) return;
    const run = (this.busy = Date.now());
    cx.spawn(async (cx) => {
      try {
        const listed = await this.client.call("list_needs_you");
        const questions = listed?.questions ?? [];
        for (const q of fresh(questions, this.seen)) notify(toast(q));
        this.apply(cx, questions, null);
      } catch (e) {
        this.client.forget();
        this.nextAt = Date.now() + RETRY_MS;
        this.apply(cx, null, String(e?.message ?? e));
      } finally {
        if (this.busy === run) this.busy = 0;
      }
    });
  }

  // `questions` null: Backlog could not be read, and what was published stays, flagged.
  apply(cx, questions, error) {
    const next = questions ? publish(questions, error) : unreachable(shared(SHARED));
    if (questions) this.questions = questions;
    this.error = error;
    const signature = JSON.stringify([next, this.questions.map((q) => q.id), error]);
    if (signature === this.signature) return;
    this.signature = signature;
    setShared(SHARED, next);
    cx.notify();
  }

  openCard() {
    openOverlay({ mod: MOD, kind: "dialog", width: CARD.width, height: CARD.height, props: { build: props()?.build } });
  }

  // The bell, as the design's top bar draws it: a count of what waits on the person.
  bell(t) {
    // What is published, so an answer given on the card shows at once and an unreachable Backlog
    // keeps the last count.
    const count = shared(SHARED)?.count ?? 0;
    const label = this.error ? `Backlog unreachable: ${this.error}` : count ? `${count} waiting on you` : "Nothing waiting on you";
    return h_flex()
      .id("needs-you-bell")
      .size_full()
      .items_center()
      .justify_center()
      .bg(t.chrome)
      .child(div()
        .id("needs-you-button")
        .relative()
        .w(36)
        .h(32)
        .flex()
        .items_center()
        .justify_center()
        .rounded(8)
        .border(1)
        .border_color(t.border)
        .bg(t.background)
        .cursor_pointer()
        .text_color(this.error ? t.dim : t.foreground)
        .hover((s) => s.bg(t.hover))
        .tooltip(label)
        .on_click((_e, cx) => { cx.stop_propagation(); this.openCard(); })
        .child(svg(`mods/${MOD}/bell.svg`).size(16))
        .when(count > 0, (el) => el.child(badge(div())
          .absolute()
          .top(-6)
          .right(-6)
          .child(String(count)))));
  }

  // --- The answer card -------------------------------------------------------------------------

  initCard(p, cx) {
    this.overlay = p.overlay;
    this.open = [];
    this.index = 0;
    this.picked = [];
    this.problem = null;
    this.sending = false;
    this.loaded = false;
    this.input = InputState.new({ placeholder: "Or answer in your words" });
    this.input.on("change", (_e, cx) => { this.problem = null; cx.notify(); });
    this.input.on("submit", (_e, cx) => this.send(cx));
    if (checking()) return;
    cx.spawn(async (cx) => {
      try {
        const listed = await this.client.call("list_needs_you");
        this.open = listed?.questions ?? [];
      } catch (e) {
        this.problem = String(e?.message ?? e);
      }
      this.loaded = true;
      cx.notify();
    });
  }

  // The terminal running the delivery run `runId`: get_run asked in each live terminal's worktree.
  // Cached per run; null when no live terminal holds it.
  async runTerminal(runId) {
    this.terminalsOf ??= new Map();
    if (this.terminalsOf.get(runId)) return this.terminalsOf.get(runId);
    let found = null;
    for (const group of candidates(panes(), terminals())) {
      const fetched = await this.client.call("get_run", { worktree: group.worktree, runId }).catch(() => null);
      found = terminalOf(fetched, group.terminals);
      if (found) break;
    }
    this.terminalsOf.set(runId, found);
    return found;
  }

  // Shows the run's evidence on `child`'s tool tab and closes the card; the question stays open.
  review(q, child, cx) {
    const runId = runOf(q);
    if (!runId || this.sending) return;
    this.problem = null;
    cx.spawn(async (cx) => {
      const terminal = await this.runTerminal(runId).catch(() => null);
      if (!terminal) {
        this.problem = "No live session in herdr runs this delivery run: open its session first.";
        cx.notify();
        return;
      }
      setShared(SELECTED, selection(terminal));
      const tree = layout();
      const steps = reviewSteps(child, (id) => findNode(tree, id)?.hidden === true, (id) => findNode(tree, id) !== null);
      for (const step of steps) run(step.command, step.args);
      this.later();
    });
  }

  current() {
    return this.open[Math.min(this.index, this.open.length - 1)] ?? null;
  }

  later() {
    this.input.release?.();
    closeOverlay(this.overlay);
  }

  pick(id, cx) {
    const spec = this.current()?.answer;
    if (spec?.allowMultiple) this.picked = this.picked.includes(id) ? this.picked.filter((c) => c !== id) : [...this.picked, id];
    else this.picked = this.picked[0] === id ? [] : [id];
    this.problem = null;
    // A single-pick question with no text to add is answered by the pick itself.
    const choice = spec?.choices.find((c) => c.id === id);
    if (!spec?.allowMultiple && !choice?.takesText && !this.input.value().trim() && this.picked.length) return this.send(cx);
    cx.notify();
  }

  send(cx) {
    const q = this.current();
    if (!q || this.sending) return;
    const made = answerArgs(q, { choices: this.picked, text: this.input.value() });
    if (made.error) { this.problem = made.error; cx.notify(); return; }
    this.sending = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await this.client.call("answer_question", made.args);
        // Settled in Backlog: the bell's next read drops it; this card moves on, or closes.
        this.open = this.open.filter((o) => o.id !== q.id);
        this.picked = [];
        this.input.set_value("");
        this.problem = null;
        const published = shared(SHARED);
        if (published) setShared(SHARED, without(published, q.id));
        if (this.open.length === 0) return this.later();
      } catch (e) {
        // Answered elsewhere already, or the choices no longer fit: say so and keep the card.
        this.problem = String(e?.message ?? e);
      } finally {
        this.sending = false;
        cx.notify();
      }
    });
  }

  button(t, id, label, { primary = false, on = false } = {}, onClick) {
    const lit = primary || on;
    return div()
      .id(id)
      .h(32)
      .px(12)
      .flex()
      .items_center()
      .rounded(8)
      .border(1)
      .border_color(lit ? t.accent : t.strong)
      .when(lit, (el) => el.bg(t.accent).text_color(t.accent_foreground).font_semibold())
      .when(!lit, (el) => el.text_color(t.foreground).hover((s) => s.bg(t.hover)))
      .cursor_pointer()
      .text_size(13)
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); })
      .child(label);
  }

  move(step, cx) {
    const n = this.open.length;
    if (n < 2) return;
    this.index = (Math.min(this.index, n - 1) + step + n) % n;
    this.picked = [];
    this.input.set_value("");
    this.problem = null;
    cx.notify();
  }

  // The phone's pager row: Previous, "n / total" with a dot per question, Next.
  pager(t) {
    const n = this.open.length;
    const at = Math.min(this.index, n - 1);
    const step = (id, icon, label, by) => div().id(id).w(28).h(28).flex().items_center().justify_center().rounded(8)
      .text_color(n > 1 ? t.foreground : t.dim)
      .when(n > 1, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)))
      .tooltip(label)
      .on_click((_e, cx) => { cx.stop_propagation(); this.move(by, cx); })
      .child(svg(`mods/${MOD}/${icon}.svg`).size(18));
    return h_flex().id("card-pager").gap(8).items_center().justify_center()
      .child(step("card-previous", "chevron-left", "Previous", -1))
      .child(v_flex().items_center().gap(4)
        .child(div().text_size(12).text_color(t.muted).child(`${at + 1} / ${n}`))
        .when(n > 1 && n <= MAX_DOTS, (el) => el.child(h_flex().gap(4).items_center().children(this.open.map((q, i) => i === at
          ? div().w(8).h(8).rounded(4).border(1).border_color(t.foreground).bg(t.accent)
          : div().w(6).h(6).rounded(3).bg(t.strong))))))
      .child(step("card-next", "chevron-right", "Next", 1));
  }

  // The phone card's meta line: kind and severity as glyphs, where it came from, then its age.
  meta(t, q) {
    const m = metaOf(q);
    const tone = m.severity === "critical" ? t.errorText : m.severity === "warning" ? t.warning : t.muted;
    const tag = (id, icon, word, color) => div().id(id).w(24).h(22).flex().items_center().justify_center().rounded(6)
      .border(1).border_color(t.border).text_color(color).tooltip(word).child(svg(`mods/${MOD}/${icon}.svg`).size(14));
    const session = sessionOf(q);
    const place = m.origin?.place ?? (session ? `Session ${session}` : null);
    return h_flex().id("card-meta").gap(6).items_center().text_size(12).text_color(t.muted)
      .child(tag("card-kind", "question", "Question", t.blocked))
      .child(tag("card-severity", m.severity, m.severityLabel, tone))
      .when(Boolean(m.origin), (el) => el.child(m.origin.system === CLAUDE_CODE
        ? tag("card-system", "sparkles", m.origin.system, t.foreground)
        : div().h(22).px(8).flex().items_center().rounded(6).border(1).border_color(t.border).child(m.origin.system)))
      .when(Boolean(place), (el) => el.child(div().flex_1().min_w(0).truncate().tooltip(place).child(place)))
      .when(!place, (el) => el.child(div().flex_1()))
      .child(div().flex_none().child(m.age));
  }

  cardView(t) {
    const q = this.current();
    // The design's answer card: the menu's surface, edged in the needs-you colour.
    const root = v_flex().id("answer-card").size_full().p(16).gap(12).bg(t.chrome).border(1).border_color(t.blocked).rounded(12)
      .font_family(fonts.base).text_size(13).text_color(t.foreground);
    const title = (text) => div().font_family(fonts.heading).text_size(design.headingSize).font_semibold().child(text);
    if (!q) {
      return root
        .child(title("Needs you"))
        .child(this.problem
          ? message(h_flex(), { marker: div() }).child(div().flex_1().min_w(0).child(this.problem))
          : div().text_color(t.muted).child(this.loaded ? "Nothing is waiting on you." : "Reading Backlog…"))
        .child(h_flex().mt_auto().justify_end().child(this.button(t, "card-close", "Close", {}, () => this.later())));
    }
    const spec = q.answer;
    const summary = q.summary && q.summary !== q.title ? q.summary : null;
    const body = (q.bodyMarkdown ?? "").trim();
    return root
      .child(this.pager(t))
      .child(this.meta(t, q))
      // The question, the summary and the evidence scroll together; the answers stay in reach below.
      .child(div().id("card-question").flex_1().min_h(0).overflow_y_scrollbar().child(v_flex().gap(10).pr(6)
        .child(title(q.title))
        .when(Boolean(summary), (el) => el.child(div().text_color(t.muted).child(summary)))
        .when(Boolean(body), (el) => el.child(div().id("card-evidence").pt(10).border_t(1).border_color(t.border)
          .child(TextView.markdown(`card-evidence-${q.id}`, body).raw_html(false).selectable(true))))))
      .when(Boolean(spec?.choices.length), (el) => el.child(h_flex().flex_wrap().gap(8)
        .children(spec.choices.map((c) => this.button(t, `choice-${c.id}`, c.label, { on: this.picked.includes(c.id) }, (cx) => this.pick(c.id, cx))))))
      .when(Boolean(spec?.takesText || spec?.choices.some((c) => c.takesText)), (el) => el.child(
        div().h(36).px(10).flex().items_center().rounded(8).border(1).border_color(t.strong).bg(t.background)
          .child(Input.new(this.input).flex_1().text_size(13).text_color(t.foreground))))
      .when(!spec, (el) => el.child(div().text_size(12).text_color(t.muted).child("This one takes no answer here: answer it in Backlog.")))
      .when(Boolean(this.problem), (el) => el.child(message(h_flex(), { marker: div() })
        .child(div().flex_1().min_w(0).child(this.problem))))
      .child(h_flex().gap(8).items_center()
        .child(div().flex_1().text_size(11).text_color(t.muted).child("Answers go through Backlog, so the phone app can answer too."))
        .when(Boolean(runOf(q)), (el) => el.children(tabsFor(q).map((tab) =>
          this.button(t, `card-review-${tab.child}`, tab.label, {}, (cx) => this.review(q, tab.child, cx)))))
        .child(this.button(t, "card-later", "Later", {}, () => this.later()))
        .when(Boolean(spec), (el) => el.child(this.button(t, "card-send", this.sending ? "Sending…" : "Answer", { primary: true }, (cx) => this.send(cx)))));
  }

  render() {
    const t = palette(theme());
    return this.card ? this.cardView(t) : this.bell(t);
  }
}
