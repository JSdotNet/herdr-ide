// The tool panes' Factory tab (layouts/backlog.json): what the person lets a repository's project
// manager do (./manager-section.js), above the Backlog app's Factory map of that repository. It shows
// while the followed session is that repository's project manager. The map is read-only: the shared
// start, the Which lane? decision and every lane's steps — who runs each, its model and effort, its
// loop, its gate — from the .devbook/factory.json committed in the project manager's clone, or the
// built-in order when it commits none (./factory.js). Any other session reports no content, so the
// Tool panes header leaves the tab out.
//
// It calls git alone, never the Backlog app: editing the map, the autonomy level and the figures stay there.

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, appHome, checking, exec, focused, panes, readTextFile, setShared, settings, shared, terminals, theme, window as app } from "herdr";
import { design, fonts, message, palette, state as stateColors } from "./backlog-theme.js";
import { SELECTED, answered, followedAddress, isManager, laneRows, loopText, readFactory, repositoryOf, sourceText } from "./factory.js";
import { ManagerSection } from "./manager-section.js";
import { CONTENT, TOOLS_STARTED, currentReports, reported } from "./tool-tabs.js";
import { unexpectedOf } from "./unexpected.js";

const unexpected = unexpectedOf("backlog-factory", { appHome, checking, exec, readTextFile });

// How often the followed session is looked at, and the configuration read again.
const TICK_MS = 3_000;
const READ_MS = 30_000;
// The map's own padding, left and right together.
const PADDING = 32;
const GAP = 10;

export default class FactoryTab extends View {
  init(_props, cx) {
    // { address, manager, repository, cwd, read, readAt }; read is null until the first answer.
    this.shown = null;
    this.busy = false;
    this.size = null;
    this.manager = new ManagerSection({ failed: unexpected });
    this.reading = false;
    if (checking()) return;
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    cx.timer.after(50, (cx) => this.tick(cx));
  }

  width() { return (this.size?.width ?? 0) / (Number(settings()?.zoom) || 1); }

  // The session followed now, or null: { address, manager, repository, cwd }.
  followed() {
    const all = terminals();
    const live = new Set(all.map((t) => t.address));
    const agent = focused()?.agent ?? (agents().find((a) => a.focused)?.address ?? null);
    // With nothing picked and no agent focused — this pane has the focus — the session shown stays.
    const kept = live.has(this.shown?.address) ? this.shown.address : null;
    const address = followedAddress(shared(SELECTED), agent ?? kept, live);
    if (!address) return null;
    const terminal = all.find((t) => t.address === address);
    const cwd = panes().find((p) => p.terminal === address)?.cwd || terminal?.cwd || null;
    return { address, manager: isManager(terminal), repository: repositoryOf(terminal), cwd };
  }

  tick(cx) {
    if (app()?.visible === false) return;
    const now = this.followed();
    const same = ["address", "manager", "repository", "cwd"].every((k) => now?.[k] === this.shown?.[k]);
    if (!same) {
      this.shown = now && { ...now, read: null, readAt: 0 };
      this.manager.follow(now?.manager ? now.repository : null);
      cx.notify();
    }
    this.report();
    this.readManager(cx);
    const s = this.shown;
    if (this.busy || !s?.manager || !s.cwd || Date.now() - s.readAt < READ_MS) return;
    this.busy = true;
    cx.spawn(async (cx) => {
      try {
        const { error, ...read } = await readFactory(exec, s.cwd);
        if (error) unexpected("read factory", error);
        const changed = JSON.stringify(read) !== JSON.stringify(s.read);
        s.read = read;
        s.readAt = Date.now();
        // The pick may have moved meanwhile: that answer belongs to a repository no longer shown.
        if (changed && this.shown === s) cx.notify();
      } finally {
        this.busy = false;
      }
    });
  }

  // The project manager's settings again: another window or an edit by hand may have changed them.
  readManager(cx) {
    if (this.reading || !this.shown?.manager) return;
    this.reading = true;
    cx.spawn(async (cx) => {
      try {
        if (await this.manager.read()) cx.notify();
      } catch (e) {
        unexpected("read manager settings", e);
      } finally {
        this.reading = false;
      }
    });
  }

  // Tells the Tool panes header the tab has content for a project manager alone (./tool-tabs.js).
  report() {
    if (!this.shown) return;
    const next = reported(currentReports(shared(CONTENT), shared(TOOLS_STARTED)), "factory", this.shown.address, this.shown.manager);
    if (next) setShared(CONTENT, next);
  }

  // --- drawing

  render(_cx) {
    const t = palette(theme());
    const root = v_flex().id("backlog-factory").size_full().bg(t.background).font_family(fonts.base).text_size(13).text_color(t.foreground)
      .on_size_change((size, cx) => { if (Math.abs((size?.width ?? 0) - (this.size?.width ?? 0)) > 1) { this.size = size; cx.notify(); } });
    const say = (text) => root.child(div().px(16).py(14).text_size(12).text_color(t.muted).child(text));
    const s = this.shown;
    if (!s?.manager) return say("The Factory map shows a repository's project manager. Pick one in the menu.");
    if (!s.cwd) return say("This project manager has no working folder, so its repository's factory cannot be read.");
    if (!s.read) return say("Loading the Factory map…");
    root.child(this.header(t, s));
    const width = this.width() - PADDING;
    const body = v_flex().id("factory-map").flex_1().min_h(0).overflow_y_scrollbar().px(PADDING / 2).py(14).gap(14)
      .child(this.manager.draw(t, s.read, width));
    if (!s.read.map) {
      return root.child(body.child(message(h_flex().flex_none(), { marker: div() }).child(div().flex_1().min_w(0).child(s.read.problem))));
    }
    const override = this.manager.overrides(s.read);
    const rows = laneRows(s.read.map.lanes, width);
    return root.child(body
      .child(this.start(t, s.read.map.start))
      .children(rows.map((lanes, i) => h_flex().id(`factory-row-${i}`).flex_none().w_full().gap(GAP).items_start()
        .children(lanes.map((lane) => this.lane(t, lane, override))))));
  }

  header(t, s) {
    const source = sourceText(s.read);
    return v_flex().id("factory-head").flex_none().px(16).pt(14).pb(12).gap(4).border_b(1).border_color(t.border)
      .child(h_flex().gap(8).items_center()
        .child(div().flex_none().font_family(fonts.heading).font_semibold().text_size(design.headingSize).child("Factory map"))
        .when(Boolean(s.repository), (el) => el.child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(s.repository))))
      .when(Boolean(source), (el) => el.child(div().font_family(fonts.mono).text_size(11).text_color(t.muted).child(source)));
  }

  // The shared start, left to right into the decision, wrapping when narrow.
  start(t, phases) {
    const pill = (text) => div().flex_none().px(10).py(5).rounded(design.rowRadius).border(1).border_color(t.border).bg(t.chrome).font_medium().child(text);
    const arrow = () => div().flex_none().text_color(t.muted).child("→");
    return h_flex().id("factory-start").flex_none().flex_wrap().gap(6).items_center()
      .children(["Queue", ...phases].flatMap((name) => [pill(name), arrow()]))
      .child(pill("Which lane?").border_dashed().border_color(t.accent).text_color(t.accent)
        .id("factory-route").tooltip("Scope derives the flow and the kind, and the kind picks the lane"));
  }

  lane(t, lane, override) {
    const kinds = lane.kinds.length ? lane.kinds.join(", ") : "no kind yet";
    return v_flex().id(`lane-${lane.id}`).flex_1().min_w(0).p(10).rounded(design.cardRadius).border(1).border_color(t.border)
      .child(v_flex().id(`lane-head-${lane.id}`).pb(8).gap(2).tooltip(`${lane.flow} · ${kinds}`)
        .child(div().font_semibold().truncate().child(lane.name))
        .child(div().text_size(11).text_color(t.muted).truncate().child(lane.route)))
      .children(lane.steps.flatMap((step, i) => [
        ...(i ? [div().ml(16).w(1).h(8).flex_none().bg(t.strong)] : []),
        this.step(t, lane, answered(step, override, lane.flow)),
      ]));
  }

  // One step's card: its name and rounds, who runs or answers it with the model and effort set, and
  // its note. A gate is edged in the colour of who answers it; the ready check is a rounder, bare card.
  step(t, lane, step) {
    const ink = step.tone === "you" ? stateColors.needsYou : step.tone === "manager" ? stateColors.working : null;
    const loop = loopText(step);
    const small = (text) => div().text_size(11).line_height(1.35).text_color(t.muted).child(text);
    const tip = [step.name, [step.who, step.tune].filter(Boolean).join(" · "), step.with, step.note, loop].filter(Boolean).join("\n");
    return v_flex().id(`step-${lane.id}-${step.id}`).flex_none().px(10).py(6).gap(2).border(1)
      .rounded(step.kind === "check" ? 16 : design.rowRadius)
      .border_color(ink ?? t.border)
      .when(step.kind !== "check", (el) => el.bg(t.chrome))
      .when(step.tone === "you", (el) => el.border_dashed())
      .tooltip(tip)
      .child(h_flex().gap(6).items_center()
        .child(div().flex_1().min_w(0).truncate().font_medium().child(step.name))
        .when(Boolean(loop), (el) => el.child(div().flex_none().font_family(fonts.mono).text_size(11).text_color(t.accent).child(`↺ ${step.budget ?? "∞"}`))))
      .when(step.kind !== "check", (el) => el.child(h_flex().gap(6).items_center().font_family(fonts.mono).text_size(11)
        .child(div().flex_1().min_w(0).truncate().text_color(ink ?? (step.set ? t.foreground : t.muted)).child(step.who))
        .when(Boolean(step.tune), (el) => el.child(div().flex_none().text_color(t.muted).child(step.tune)))))
      .when(Boolean(step.with), (el) => el.child(small(step.with)))
      .when(Boolean(step.note), (el) => el.child(small(step.note)))
      .when(Boolean(loop), (el) => el.child(small(loop)));
  }
}
