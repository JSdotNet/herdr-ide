// Notifications: the questions Backlog holds open for the person — a Claude session's, through the
// question relay (local ADR 0094 §9), a delivery run's gate, a long-running agent's `ask` — listed in
// the Menu and answered on a page of the Session area. Data comes from Backlog's MCP listener under
// the Herdr mods grant (./sources.js, the same file as backlog-area's); which terminal runs a
// delivery run, from the run files on this computer (./runs.js).
//
// The top bar's bell (backlog-topbar) polls list_needs_you, publishes backlog.needsYou and raises
// the toasts; its click, a toast's click and the palette open the page. This mod polls nothing on
// its own, and with `questions` off it reads and draws nothing. One mod, two copies:
// - props { role: "menu" }: the menu's bell mode (backlog-area's menu-modes.js), with no header of
//   its own under the mode switcher (./notifications.js sectionsOf): the filters (a project
//   dropdown; All, Approvals, Questions), kept in backlog.notificationFilter; then the open
//   questions from backlog.needsYou in one foldable group per project (./notifications.js listOf),
//   the picked one (backlog.selectedQuestion) highlighted. A row's click picks its question and
//   runs backlog-area's notifications command, which expands the Session area and shows the page.
// - props { view: "question" }: the Notifications page, a child of the Session area's views stack.
//   It reads list_needs_you for the full questions only while it shows, and shows the picked one:
//   the pager (Previous and Next move the pick through the list's order and filters), the meta
//   line (project, source, age), the title, the summary, the Markdown body with a delivery run's
//   stages drawn as steps (./stages.js), the choices, a labelled free-text answer where the
//   question or one of its choices takes words, and Answer, sent through answer_question so the
//   phone app and the Backlog app see the question answered. After an answer it moves to the next
//   open question. The question it shows selects its session for the tool panes
//   (backlog.selectedSession, from "notifications"): the session it waits in, the terminal running
//   its delivery run, or — with no live terminal — nothing to follow (./notifications.js,
//   ./review.js). A run question also offers its tool tabs, which show beside the page.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, Popover, TextView, Toggle } from "gpui-base";
import { exists, readdir, readFile } from "fs/promises";
import { theme, props, shared, setShared, checking, exec, home, layout, panes, readTextFile, run, terminals, agents, focused, window as app, appHome } from "herdr";
import { SELECTED, candidates, findNode, reviewSteps, runOf, selection, terminalOf } from "./review.js";
import { CONTENT, TOOLS_STARTED, currentReports, shownTabs, toolKey } from "./tool-tabs.js";
import { BacklogClient } from "./sources.js";
import { claudeFiles } from "./claude-files.js";
import { RunFiles, placesOf } from "./runs.js";
import { chip, design, fonts, message, palette, state } from "./backlog-theme.js";
import { SHARED, MOD, PICKED, OPEN_PAGE, FILTER, ALL, LABELS, without, answerArgs, kindOf, metaOf, projectOf, sourceOf, CLAUDE_CODE, MAX_DOTS } from "./needs-you.js";
import { ANSWER_PLACEHOLDER, FROM, NO_PROJECT, answerField, currentOf, evidenceOf, reviewTabs, leftPick, linkTarget, listOf, moved, nextAfterAnswer, pageEmpty, pageOrder, pageShown, partOf, picking, readQuestions, refiltered, sectionsOf, settledPick, unread } from "./notifications.js";
import { openAtFirst, splitBody, toggled } from "./stages.js";
import { unexpectedOf } from "./unexpected.js";

// Reports a bug of this mod that one of its catch blocks holds.
const unexpected = unexpectedOf("backlog-notify", { appHome, checking, exec, readTextFile });

// How often the page reads Backlog while it shows, and how long after a failure.
const POLL_MS = 5_000;
const RETRY_MS = 30_000;
const TICK_MS = 1_000;
// How often the menu's bell mode redraws so its rows' ages ("2m", "1h") stay current.
const AGES_MS = 30_000;

export default class Notifications extends View {
  init(_props, cx) {
    const p = props() ?? {};
    this.client = new BacklogClient(p.build, (ms) => cx.sleep(ms));
    // Whether questions come from Backlog; false until the settings are read.
    this.asks = false;
    // The bell mode's folded groups, by project key, and whether its project dropdown is open.
    this.folded = new Set();
    this.dropping = false;
    const page = partOf(p, true) === "page";
    if (!checking()) {
      this.heed(cx, page);
      cx.timer.every(TICK_MS, (cx) => this.heed(cx, page));
      if (!page) cx.timer.every(AGES_MS, (cx) => { if (app()?.visible !== false) cx.notify(); });
    }
    if (!page) return;
    // `all`: every question list_needs_you answered; `open` is those the filters let through, in the list's order.
    Object.assign(this, unread());
    this.sending = false;
    this.picked = [];
    this.busy = 0;
    // The question whose choices and words the page holds, and the one it selected the session for.
    this.answering = null;
    this.linked = null;
    // The stage steps open on the shown question: { id, open }, null until one is pressed.
    this.steps = null;
    this.input = InputState.new({ placeholder: ANSWER_PLACEHOLDER });
    this.input.on("change", (_e, cx) => { this.problem = null; cx.notify(); });
    this.input.on("submit", (_e, cx) => this.send(cx));
  }

  // Every tick of either copy: with `questions` off the page forgets what it read, and nothing draws.
  heed(cx, page) {
    if (app()?.visible === false) return;
    cx.spawn(async (cx) => {
      const was = this.asks;
      this.asks = await this.client.follows("questions");
      if (this.asks !== was) cx.notify();
      if (!page) return;
      if (!this.asks) Object.assign(this, unread());
      this.tick(cx);
    });
  }

  shown() {
    return pageShown(layout());
  }

  // The questions the page pages through: the list's, in its order, as the Menu's filters leave it.
  get open() {
    return pageOrder(this.all, shared(FILTER) ?? ALL);
  }

  // While the page shows: reads Backlog when due or when the pick is not among what it read, and
  // selects the shown question's session once per question. Hidden, it forgets the question it
  // selected for, so coming back selects again, and releases a selection that follows nothing; so it
  // does with `questions` off.
  tick(cx) {
    if (!this.asks || !this.shown()) {
      this.linked = null;
      if (leftPick(shared(SELECTED), false)) setShared(SELECTED, null);
      return;
    }
    const pick = shared(PICKED);
    const missing = pick?.id != null && !this.all.some((q) => q.id === pick.id);
    const due = Date.now() - this.readAt >= POLL_MS || (missing && Date.now() - this.readAt >= TICK_MS);
    if (due && Date.now() >= this.nextAt) this.read(cx);
    this.follow(cx);
  }

  read(cx) {
    if (this.busy) return;
    const started = (this.busy = Date.now());
    // The pick as the read finds it: one made while the read is out is not settled over.
    const pickedAt = shared(PICKED)?.at ?? null;
    cx.spawn(async (cx) => {
      try {
        const questions = await readQuestions(this.client);
        if (!questions) return;
        this.all = questions;
        this.loaded = true;
        if (!this.sending) this.problem = null;
        // A pick answered elsewhere, or none: the page settles it on the question it shows, so the
        // highlighted row is that one and the next read waits its turn.
        const settled = settledPick(this.open, shared(PICKED), Date.now(), pickedAt);
        if (settled) setShared(PICKED, settled);
      } catch (e) {
        unexpected("read questions", e);
        this.client.forget();
        this.nextAt = Date.now() + RETRY_MS;
        this.problem = String(e?.message ?? e);
        this.loaded = true;
      } finally {
        this.readAt = Date.now();
        if (this.busy === started) this.busy = 0;
        this.follow(cx);
        cx.notify();
      }
    });
  }

  current() {
    return currentOf(this.open, shared(PICKED));
  }

  // The panes follow the question shown: its session's terminal, its run's, or nothing.
  follow(cx) {
    const { question: q } = this.current();
    if (q?.id !== this.answering) {
      this.answering = q?.id ?? null;
      this.picked = [];
      this.input.set_value("");
    }
    if (!q || q.id === this.linked) return;
    this.linked = q.id;
    const target = linkTarget(q, candidates(panes(), terminals()));
    const select = (terminal) => {
      // Left the page, or moved on, while the run files were read: the pick is no longer this page's.
      if (!this.shown() || this.current().question?.id !== q.id) return;
      setShared(SELECTED, selection(terminal ?? null, FROM, q.id, evidenceOf(q)));
    };
    if (!target?.run) return select(target?.terminal ?? null);
    cx.spawn(async (cx) => {
      select(await this.runTerminal(target.run).catch((e) => (unexpected("find session", e), null)));
      cx.notify();
    });
  }

  // The terminal running the delivery run `runId`: looked for among the runs of each live terminal's
  // worktree. Cached per run once found; null when no live terminal holds it.
  async runTerminal(runId) {
    this.terminalsOf ??= new Map();
    if (this.terminalsOf.get(runId)) return this.terminalsOf.get(runId);
    this.runFiles ??= new RunFiles({ files: claudeFiles({ fs: { readdir, readFile, exists }, readTextFile, exec, home: home() }), exec, home: home() });
    let found = null;
    for (const group of candidates(panes(), terminals())) {
      const out = await exec("git", ["-C", group.worktree, "rev-parse", "--path-format=absolute", "--git-common-dir", "--show-toplevel"], { timeout: 10_000 }).catch(() => null);
      const places = out?.code === 0 ? placesOf(out.stdout) : { worktree: null, clone: null };
      const sessions = group.terminals.map((t) => t.session).filter(Boolean);
      const fetched = await this.runFiles.find(places.worktree ?? group.worktree, runId, { sessions, clone: places.clone }).catch((e) => (unexpected("find delivery run", e), null));
      found = terminalOf(fetched, group.terminals);
      if (found) break;
    }
    if (found) this.terminalsOf.set(runId, found);
    return found;
  }

  // The tool tabs the Tool panes header draws now (backlog-area's tool-tabs.js, the same rules from
  // this mod's copy): the page offers a review button for these alone.
  toolTabs() {
    const stack = findNode(layout(), "tool-tabs");
    const on = (stack?.children ?? []).filter((c) => !c.hidden && c.id).map((c) => c.id);
    const selected = shared(SELECTED);
    const agent = focused()?.agent ?? agents().find((a) => a.focused)?.address ?? null;
    return shownTabs(on, currentReports(shared(CONTENT), shared(TOOLS_STARTED)), toolKey(selected, agent, new Set(terminals().map((x) => x.address))), stack?.active ?? null, selected?.evidence ?? []).tabs;
  }

  // Shows the run's evidence on `child`'s tool tab beside the page, which stays.
  review(q, child, cx) {
    const runId = runOf(q);
    if (!runId || this.sending) return;
    this.problem = null;
    cx.spawn(async (cx) => {
      const terminal = await this.runTerminal(runId).catch((e) => (unexpected("find session", e), null));
      if (!terminal) {
        this.problem = "No live session in herdr runs this delivery run: open its session first.";
        cx.notify();
        return;
      }
      setShared(SELECTED, selection(terminal, FROM, q.id, evidenceOf(q)));
      const tree = layout();
      const steps = reviewSteps(child, (id) => findNode(tree, id)?.hidden === true, (id) => findNode(tree, id) !== null);
      for (const step of steps) run(step.command, step.args);
      cx.notify();
    });
  }

  pick(id, cx) {
    const { picked, answers } = picking(this.current().question?.answer, this.picked, id, this.input.value());
    this.picked = picked;
    this.problem = null;
    if (answers) return this.send(cx);
    cx.notify();
  }

  send(cx) {
    const { question: q, index } = this.current();
    if (!q || this.sending) return;
    const made = answerArgs(q, { choices: this.picked, text: this.input.value() });
    if (made.error) { this.problem = made.error; cx.notify(); return; }
    // The order the answer was given in: a read while it is sent may replace this.open.
    const ids = this.open.map((o) => o.id);
    this.sending = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await this.client.call("answer_question", made.args);
        // Settled in Backlog: the bell's next read drops it; the page moves on to the next one.
        this.all = this.all.filter((o) => o.id !== q.id);
        this.problem = null;
        const published = shared(SHARED);
        if (published) setShared(SHARED, without(published, q.id));
        setShared(PICKED, { id: nextAfterAnswer(ids, q.id, index), at: Date.now() });
      } catch (e) {
        unexpected("answer question", e);
        // Answered elsewhere already, or the choices no longer fit: say so and keep the question.
        this.problem = String(e?.message ?? e);
      } finally {
        this.sending = false;
        this.follow(cx);
        cx.notify();
      }
    });
  }

  // Previous and Next move the pick, so the Menu's highlighted row is the question shown.
  move(step, cx) {
    const pick = moved(this.open, shared(PICKED), step);
    if (!pick) return;
    setShared(PICKED, pick);
    this.problem = null;
    this.follow(cx);
    cx.notify();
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

  // The phone's pager row: Previous, "n / total" with a dot per question, Next.
  pager(t, at) {
    const open = this.open;
    const n = open.length;
    const step = (id, icon, label, by) => div().id(id).w(28).h(28).flex().items_center().justify_center().rounded(8)
      .text_color(n > 1 ? t.foreground : t.dim)
      .when(n > 1, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)))
      .tooltip(label)
      .on_click((_e, cx) => { cx.stop_propagation(); this.move(by, cx); })
      .child(svg(`mods/${MOD}/${icon}.svg`).size(18));
    return h_flex().id("page-pager").gap(8).items_center().justify_center()
      .child(step("page-previous", "chevron-left", "Previous", -1))
      .child(v_flex().items_center().gap(4)
        .child(div().text_size(12).text_color(t.muted).child(`${at + 1} / ${n}`))
        .when(n > 1 && n <= MAX_DOTS, (el) => el.child(h_flex().gap(4).items_center().children(open.map((q, i) => i === at
          ? div().w(8).h(8).rounded(4).border(1).border_color(t.foreground).bg(t.accent)
          : div().w(6).h(6).rounded(3).bg(t.strong))))))
      .child(step("page-next", "chevron-right", "Next", 1));
  }

  // The meta line: kind and severity as glyphs, the system, then the project, the source (the
  // session the question comes from) and its age — as the bell mode's row names them.
  meta(t, q) {
    const m = metaOf(q);
    const tone = m.severity === "critical" ? t.errorText : m.severity === "warning" ? t.blocked : t.muted;
    const tag = (id, icon, word, color) => div().id(id).w(24).h(22).flex().items_center().justify_center().rounded(6)
      .border(1).border_color(t.border).text_color(color).tooltip(word).child(svg(`mods/${MOD}/${icon}.svg`).size(14));
    const listed = (shared(SHARED)?.questions ?? []).find((x) => x.id === q.id);
    const project = listed?.project ?? projectOf(q.repository) ?? NO_PROJECT;
    const source = listed?.source ?? sourceOf(q);
    const where = `${project}, ${source}`;
    return h_flex().id("page-meta").gap(6).items_center().text_size(12).text_color(t.muted)
      .child(tag("page-kind", "question", LABELS[kindOf(q)], t.blocked))
      .child(tag("page-severity", m.severity, m.severityLabel, tone))
      .when(Boolean(m.origin), (el) => el.child(m.origin.system === CLAUDE_CODE
        ? tag("page-system", "sparkles", m.origin.system, t.foreground)
        : div().h(22).px(8).flex().items_center().rounded(6).border(1).border_color(t.border).child(m.origin.system)))
      .child(div().id("page-where").flex_1().min_w(0).truncate().tooltip(where).child(where))
      .child(div().flex_none().child(m.age));
  }

  // A delivery run's stages as a wrapping row of steps, as the Backlog app's card draws them; a
  // press opens what that stage reported under the row.
  stageSteps(t, q, stages) {
    const open = this.steps?.id === q.id ? this.steps.open : openAtFirst(stages);
    const inks = { done: state.done, blocked: t.errorText, skipped: t.muted };
    const glyphs = { done: "✓", blocked: "!", skipped: "–" };
    return v_flex().id("page-stages").gap(10)
      .child(h_flex().flex_wrap().gap(8).children(stages.map((s, i) => {
        const ink = inks[s.status];
        const on = open.includes(i);
        return Toggle.new(`stage-${i}`).pressed(on).accessibility_label(`${s.name}, ${s.word}`)
          .flex().flex_col().min_w(132).px(10).py(6).gap(2).rounded(8).border(1).border_color(on ? ink : t.border).bg(on ? t.hover : t.chrome)
          .cursor_pointer().hover((el) => el.bg(t.hover))
          .on_change((_on, cx) => { this.steps = { id: q.id, open: toggled(open, i) }; cx.notify(); })
          .child(h_flex().w_full().gap(6).items_center()
            .child(div().size(16).flex_none().flex().items_center().justify_center().rounded_full().border(1).border_color(ink)
              .text_color(ink).text_size(10).child(glyphs[s.status]))
            .child(div().font_semibold().whitespace_nowrap().child(s.name)))
          .child(h_flex().w_full().gap(8).items_center().text_size(12).text_color(t.muted)
            .child(div().flex_1().child(s.word))
            .child(div().flex_none().child(on ? "▴" : "▾")));
      })))
      .children(open.map((i) => v_flex().id(`stage-report-${i}`).pl(10).gap(2).border_l(2).border_color(inks[stages[i].status])
        .child(div().font_semibold().child(stages[i].name))
        .child(TextView.markdown(`page-stage-${q.id}-${i}`, stages[i].output).raw_html(false).selectable(true))));
  }

  // The question's evidence: its Markdown, with a run's stages as steps where the body lists them.
  evidence(t, q, body) {
    const { before, stages, after } = splitBody(body);
    const markdown = (part, text) => TextView.markdown(`page-evidence-${q.id}${part}`, text).raw_html(false).selectable(true);
    return v_flex().id("page-evidence").gap(10).pt(10).border_t(1).border_color(t.border)
      .when(Boolean(before), (el) => el.child(markdown("", before)))
      .when(stages.length > 0, (el) => el.child(this.stageSteps(t, q, stages)))
      .when(Boolean(after), (el) => el.child(markdown("-after", after)));
  }

  pageView(t) {
    const { question: q, index } = this.current();
    // The answer card filling the Session area, edged above in the needs-you colour.
    const root = v_flex().id("notifications-page").size_full().p(16).gap(12).bg(t.background).border_t_2().border_color(t.blocked)
      .font_family(fonts.base).text_size(13).text_color(t.foreground);
    const title = (text) => div().font_family(fonts.heading).text_size(design.headingSize).font_semibold().child(text);
    if (!q) {
      const empty = pageEmpty({ loaded: this.loaded, total: this.all.length });
      return root
        .child(title("Notifications"))
        .child(this.problem
          ? message(h_flex(), { marker: div() }).child(div().flex_1().min_w(0).child(this.problem))
          : div().text_size(empty.size).text_color(t.muted).child(empty.text));
    }
    const spec = q.answer;
    const field = answerField(q);
    const summary = q.summary && q.summary !== q.title ? q.summary : null;
    const body = (q.bodyMarkdown ?? "").trim();
    return root
      .child(this.pager(t, index))
      .child(this.meta(t, q))
      // The question, the summary and the evidence scroll together; the answers stay in reach below.
      .child(div().id("page-question").flex_1().min_h(0).overflow_y_scrollbar().child(v_flex().gap(10).pr(6)
        .child(title(q.title))
        .when(Boolean(summary), (el) => el.child(div().text_color(t.muted).child(summary)))
        .when(Boolean(body), (el) => el.child(this.evidence(t, q, body)))))
      .when(Boolean(spec?.choices.length), (el) => el.child(h_flex().flex_wrap().gap(8)
        .children(spec.choices.map((c) => this.button(t, `choice-${c.id}`, c.label, { on: this.picked.includes(c.id) }, (cx) => this.pick(c.id, cx))))))
      .when(Boolean(field), (el) => el.child(v_flex().id("page-answer").gap(4)
        .child(div().text_size(12).text_color(t.muted).child(field.label))
        .child(div().h(36).px(10).flex().items_center().rounded(8).border(1).border_color(t.strong).bg(t.chrome)
          .child(Input.new(this.input).flex_1().text_size(13).text_color(t.foreground)))))
      .when(!spec, (el) => el.child(div().text_size(12).text_color(t.muted).child("This one takes no answer here: answer it in Backlog.")))
      .when(Boolean(this.problem), (el) => el.child(message(h_flex(), { marker: div() })
        .child(div().flex_1().min_w(0).child(this.problem))))
      .child(h_flex().gap(8).items_center()
        .child(div().flex_1().text_size(11).text_color(t.muted).child("Answers go through Backlog, so the phone app can answer too."))
        .when(Boolean(runOf(q)), (el) => el.children(reviewTabs(q, this.toolTabs()).map((tab) =>
          this.button(t, `page-review-${tab.child}`, tab.label, {}, (cx) => this.review(q, tab.child, cx)))))
        .when(Boolean(spec), (el) => el.child(this.button(t, "page-send", this.sending ? "Sending…" : "Answer", { primary: true }, (cx) => this.send(cx)))));
  }

  // --- The menu's bell mode --------------------------------------------------------------------

  // A row's click: pick the question and show the page on it.
  openPage(id) {
    setShared(PICKED, { id, at: Date.now() });
    run(OPEN_PAGE);
  }

  // The filters move the pager too, so they live in shared state (needs-you.js FILTER); a pick
  // they hide moves with them (./notifications.js refiltered).
  setFilter(change, cx) {
    const { filter, pick } = refiltered(shared(FILTER), change, shared(SHARED), shared(PICKED));
    setShared(FILTER, filter);
    if (pick) setShared(PICKED, pick);
    this.dropping = false;
    cx.notify();
  }

  // Above the list: the project dropdown, then All, Approvals and Questions with their counts.
  filters(t, list) {
    const chosen = list.projects.find((p) => p.on) ?? list.projects[0];
    const option = (p, i) => h_flex().id(`notifications-project-${i}`).gap(8).px(8).h(26).items_center().rounded(5).text_size(12).cursor_pointer()
      .text_color(p.on ? t.foreground : t.muted)
      .when(p.on, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => this.setFilter({ project: p.key }, cx))
      .child(div().w(12).flex_none().text_color(t.accent).child(p.on ? "✓" : ""))
      .child(div().flex_1().min_w(0).truncate().child(p.label));
    const trigger = h_flex().id("notifications-project").w_full().gap(4).px(8).h(28).items_center().rounded(6)
      .border(1).border_color(this.dropping ? t.accent : t.border).bg(t.background).cursor_pointer().text_size(12)
      .tooltip("Project")
      .child(div().flex_1().min_w(0).truncate().child(chosen.label))
      .child(div().flex_none().text_color(t.dim).child("▾"));
    return v_flex().id("notifications-filters").flex_none().px(4).pb(6).gap(6)
      .child(Popover.new("notifications-project-drop").anchor("top_left")
        .open(this.dropping)
        .on_open_change((o, cx) => { this.dropping = o; cx.notify(); })
        .trigger(trigger)
        .content(v_flex().w(220).p(4).gap(1).mt(4).rounded(8).bg(t.popover).border(1).border_color(t.border)
          .children(list.projects.map(option))))
      .child(h_flex().flex_wrap().gap(6).children(list.kinds.map((k) => chip(h_flex().id(`notifications-kind-${k.id}`), { selected: k.on })
        .cursor_pointer()
        .on_click((_e, cx) => this.setFilter({ kind: k.id }, cx))
        .child(`${k.label} ${k.count}`))));
  }

  // One project's group: its name and count, foldable, then its questions.
  group(t, g) {
    const open = !this.folded.has(g.key);
    return v_flex().id(`notifications-group-${g.key || "none"}`).flex_none().gap(2).mb(6)
      .child(h_flex().id(`notifications-fold-${g.key || "none"}`).h(28).px(8).gap(6).items_center().rounded(6).cursor_pointer()
        .font_semibold().hover((s) => s.bg(t.hover))
        .tooltip(open ? `Fold ${g.name}` : `Unfold ${g.name}`)
        .on_click((_e, cx) => { if (open) this.folded.add(g.key); else this.folded.delete(g.key); cx.notify(); })
        .child(div().w(12).flex_none().text_color(t.muted).child(open ? "▾" : "▸"))
        .child(div().flex_1().min_w(0).truncate().child(g.name))
        .child(div().flex_none().text_size(11).text_color(t.blocked).child(String(g.count))))
      // Two lines a row: the title, then its kind, source and age.
      .when(open, (el) => el.children(g.rows.map((r) => v_flex().id(`notification-${r.id}`).py(6).pl(26).pr(8).gap(2).rounded(design.rowRadius)
        .when(r.selected, (s) => s.bg(t.selected))
        .hover((s) => s.bg(t.hover))
        .cursor_pointer()
        .on_click(() => this.openPage(r.id))
        .child(div().w_full().min_w(0).truncate().tooltip(r.title).child(r.title))
        .child(h_flex().w_full().gap(8).text_size(11).text_color(t.muted)
          .child(div().flex_1().min_w(0).truncate().child(r.source ? `${r.kind}, ${r.source}` : r.kind))
          .child(div().flex_none().child(r.age))))));
  }

  menuView(t) {
    const list = listOf(shared(SHARED), shared(FILTER) ?? ALL, shared(PICKED));
    const sections = sectionsOf(list);
    const rows = sections.find((s) => s.part !== "filters");
    return v_flex().id("backlog-notifications").size_full().px(4).py(4).gap(2).bg(t.chrome)
      .font_family(fonts.base).text_size(13).text_color(t.foreground)
      .when(sections[0].part === "filters", (el) => el.child(this.filters(t, list)))
      .child(v_flex().id("notifications-rows").flex_1().min_h(0).gap(2).overflow_y_scrollbar()
        .when(rows.part === "empty", (el) => el.child(div().px(8).py(4).text_size(rows.size).text_color(t.muted).child(rows.text)))
        .when(rows.part === "groups", (el) => el.children(rows.groups.map((g) => this.group(t, g)))));
  }

  render() {
    const t = palette(theme());
    const part = partOf(props(), this.asks);
    return part === "menu" ? this.menuView(t) : part === "page" ? this.pageView(t) : div();
  }
}
