// The Delivery tab of the tool panes (layouts/backlog.json, design artboard Delivery): the delivery
// run of the session the menu picked (`backlog.selectedSession`), else of the focused tab's agent —
// its stages in order, each done, waiting or to do, and a highlighted card while its Personal
// Validation waits on the person.
//
// The run comes from Backlog's delivery surface under the Herdr mods grant (./backlog.js):
// list_runs for the terminal's worktree finds it, get_run re-reads it every few seconds so a stage
// that moves redraws the tab. ./delivery.js picks the run and reads its stages.

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, checking, exec, focused, panes, run, setShared, shared, terminals, theme, window as app } from "herdr";
import { BacklogClient } from "./backlog.js";
import { design, fonts, message, palette } from "./backlog-theme.js";
import { SELECTED, followedAddress, hasContent, labelledSession, pickRun, runView, worktreeKey } from "./delivery.js";
import { CONTENT, reported } from "./tool-tabs.js";

// How often the shown run is re-read, and the worktree's run list looked at again.
const TICK_MS = 3_000;
const LIST_MS = 15_000;
// After Backlog fails to answer, it is asked again only this much later: each try may start the
// token helper.
const RETRY_MS = 30_000;

const failure = (e) => String(e?.message ?? e);

// The worktree a folder sits in: a session may have moved into a subfolder.
async function worktreeOf(cwd) {
  const r = await exec("git", ["-C", cwd, "rev-parse", "--show-toplevel"], { timeout: 10_000 }).catch(() => null);
  const top = r?.code === 0 ? r.stdout.trim() : "";
  return worktreeKey(top || cwd);
}

export default class DeliveryTab extends View {
  init(_props, cx) {
    this.backlog = new BacklogClient();
    // { address, cwd, worktree, sessionId, listedAt, runId, view }
    this.shown = null;
    this.problem = null;
    this.busy = false;
    this.failedAt = 0;
    if (checking()) return;
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    cx.timer.after(50, (cx) => this.tick(cx));
  }

  address() {
    const live = new Set(terminals().map((t) => t.address));
    const agent = focused()?.agent ?? (agents().find((a) => a.focused)?.address ?? null);
    return followedAddress(shared(SELECTED), agent, live);
  }

  tick(cx) {
    if (this.busy || app()?.visible === false || Date.now() - this.failedAt < RETRY_MS) return;
    this.busy = true;
    cx.spawn(async (cx) => {
      try {
        if (await this.refresh()) cx.notify();
        this.failedAt = 0;
        this.report();
      } catch (e) {
        this.backlog.forget();
        this.failedAt = Date.now();
        const was = this.problem;
        this.problem = failure(e);
        if (was !== this.problem) cx.notify();
      } finally {
        this.busy = false;
      }
    });
  }

  // Answers whether anything shown changed.
  async refresh() {
    const address = this.address();
    if (!address) {
      const had = this.shown !== null;
      this.shown = null;
      return had;
    }
    const cwd = panes().find((p) => p.terminal === address)?.cwd ?? null;
    const sessionId = labelledSession(terminals().find((t) => t.address === address));
    let changed = false;
    if (this.shown?.address !== address || this.shown.cwd !== cwd || this.shown.sessionId !== sessionId) {
      this.shown = { address, cwd, worktree: cwd ? await worktreeOf(cwd) : null, sessionId, listedAt: 0, runId: null, view: null };
      this.problem = null;
      changed = true;
    }
    const s = this.shown;
    if (!s.worktree) return changed;
    const before = s.view?.key ?? null;
    let fresh = null;
    if (s.runId && Date.now() - s.listedAt <= LIST_MS) {
      fresh = await this.backlog.call("get_run", { worktree: s.worktree, runId: s.runId });
      // The run is gone: keep what is shown until the list is read again.
      if (!fresh) s.listedAt = 0;
    }
    if (!fresh && (!s.runId || Date.now() - s.listedAt > LIST_MS)) {
      const listed = await this.backlog.call("list_runs", { worktree: s.worktree });
      s.listedAt = Date.now();
      s.runs = Array.isArray(listed?.runs) ? listed.runs : [];
      fresh = pickRun(listed?.runs, s.sessionId);
      s.runId = fresh?.id ?? null;
    }
    if (fresh || !s.runId) s.view = runView(fresh);
    const hadProblem = this.problem !== null;
    this.problem = null;
    return changed || hadProblem || before !== (s.view?.key ?? null);
  }

  // Tells the Tool panes header whether this tab has content for the session followed
  // (backlog.toolContent, ./tool-tabs.js): a run of its worktree that names it; none when it has no
  // worktree; unknown until list_runs answers.
  report() {
    const s = this.shown;
    if (!s) return;
    const has = !s.worktree ? false : hasContent(s.runs, s.sessionId);
    const next = reported(shared(CONTENT), "delivery", s.address, has);
    if (next) setShared(CONTENT, next);
  }

  stage(t, stage, i, last) {
    const look = {
      done: { ring: t.done, fill: t.done, rail: t.done, ink: t.foreground, weight: "medium" },
      waiting: { ring: t.blocked, fill: null, rail: t.border, ink: t.foreground, weight: "bold" },
      todo: { ring: t.strong, fill: null, rail: t.border, ink: t.muted, weight: "normal" },
    }[stage.mark];
    const name = div().text_color(look.ink).child(stage.name);
    return h_flex().id(`stage-${i}`).gap(12).items_start()
      .child(v_flex().w(18).items_center().self_stretch()
        .child(div().w(16).h(16).flex_none().rounded(8).border(2).border_color(look.ring).when(look.fill !== null, (el) => el.bg(look.fill)))
        .when(!last, (el) => el.child(div().w(2).flex_1().min_h(28).bg(look.rail))))
      .child(v_flex().flex_1().gap(2).pb(12)
        .child(look.weight === "bold" ? name.font_bold() : look.weight === "medium" ? name.font_medium() : name)
        .when(Boolean(stage.note), (el) => el.child(div().text_size(12).text_color(t.muted).child(stage.note))));
  }

  card(t) {
    const address = this.shown?.address;
    return h_flex().id("validation").mx(12).mb(12).p(12).gap(10).items_center().rounded(10)
      .border(1).border_color(t.blocked).bg(t.warning)
      .child(div().flex_1().line_height(1.4).child("Personal Validation waits on you: the draft pull request is ready to check."))
      .child(div().id("validate").h(32).px(12).flex().items_center().rounded(8).cursor_pointer()
        .bg(t.accent).text_color(t.accent_foreground).font_semibold()
        .hover((s) => s.opacity(0.85))
        .tooltip("Go to the session that asks")
        .on_click(() => { if (address) run("agent.focus", { terminal: address }); })
        .child("Validate"));
  }

  render(_cx) {
    const t = palette(theme());
    const root = v_flex().id("backlog-delivery").size_full().bg(t.background).font_family(fonts.base).text_size(13).text_color(t.foreground);
    const say = (text, color = t.muted) => root.child(div().px(16).py(14).text_size(12).text_color(color).child(text));
    if (!this.shown) return say("Pick a session in the menu, or focus a Claude tab.");
    const view = this.shown.view;
    if (!view) {
      if (this.problem) return root.child(message(h_flex().mx(16).my(14), { marker: div() })
        .child(div().flex_1().min_w(0).child(`Backlog: ${this.problem}`)));
      return say(this.shown.worktree ? "No delivery run in this session's worktree yet." : "This terminal has no working folder.");
    }
    return root
      .child(v_flex().px(16).py(14).gap(6).border_b(1).border_color(t.border)
        .child(div().font_family(fonts.heading).font_semibold().text_size(design.headingSize).truncate().child(view.title))
        .when(Boolean(view.sub), (el) => el.child(div().text_size(12).text_color(t.muted).child(view.sub))))
      .child(v_flex().id("stages").flex_1().px(16).py(14).overflow_y_scrollbar()
        .children(view.stages.map((s, i) => this.stage(t, s, i, i === view.stages.length - 1))))
      .when(view.waits, (el) => el.child(this.card(t)))
      .when(Boolean(this.problem), (el) => el.child(message(h_flex().mx(16).mb(8), { marker: div() })
        .child(div().flex_1().min_w(0).child(this.problem))));
  }
}
