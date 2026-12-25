// The Queue: Backlog's session requests with their state and the dispatcher that claimed each, a
// plan request with its plan's progress bar (./progress.js, the Projects mod's copy), the
// answers waiting to be delivered and the session each goes to. The Dispatch switch sits in the
// Queue's header (backlog-area), which hands its click over as DISPATCH; this mod pauses or resumes
// the orchestrator's dispatching (set_dispatch_paused); while paused, the
// repositories the pause holds back, each with Resume. A repository paused after three failed
// sessions in a row (local ADR 0094 §19) is listed with its own Resume (resume_repository), and its
// waiting requests read as held; the kill switch (§20) shows as a banner over the list. Data comes from Backlog's MCP listener under
// the Herdr mods grant (./backlog.js). props: { build?: "release" | "debug" } (default: the first
// build whose settings carry the grant).
//
// Refresh: Backlog's listener has no change feed a mod may reach, so the queue is read every
// POLL_MS while the window is visible and redrawn only when what it shows changed.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, props, shared, setShared, checking, window as app, appHome, exec, readTextFile } from "herdr";
import { BacklogClient } from "./backlog.js";
import { colors, design, fonts, fontWeight, message, palette, state } from "./backlog-theme.js";
import { progressOf, segmentsOf } from "./progress.js";
import { unexpectedOf } from "./unexpected.js";

// Reports a bug of this mod that one of its catch blocks holds.
const unexpected = unexpectedOf("backlog-queue", { appHome, checking, exec, readTextFile });

const POLL_MS = 5_000;
// After a failure (the app closed, no grant) it backs off to this.
const RETRY_MS = 30_000;
const STUCK_MS = 60_000;
// Read by backlog-area's rail for its count.
export const SHARED = "backlog.queue";
// The header's Dispatch switch click: { paused, at }. Taken once, and only while fresh.
const DISPATCH = "backlog.queue.dispatch";
const FRESH_MS = 10_000;
// Shown in the list: a request still on its way to a session.
const ACTIVE = new Set(["requested", "claimed", "started"]);
// The design's request tags: a tint behind the state's ink, by palette name.
const TAG = { requested: ["raised", "muted"], claimed: ["info", "working"], started: ["success", "successText"] };
// A plan request's progress bar, marked as the Projects mod and the plan-based task list mark it.
const MARK = { done: state.done, inSession: colors.primary, ready: state.working };
// A request's kind as the loop card in the app draws it: the Lucide glyph beside this mod, and
// the words for its tooltip.
const KIND_GLYPHS = {
  plan: { icon: "list-todo", title: "Plan request" },
  entry: { icon: "circle-dot", title: "Entry request" },
  ship: { icon: "git-pull-request", title: "Ship request" },
};

export default class Queue extends View {
  init(_props, cx) {
    this.client = new BacklogClient(props()?.build);
    this.requests = [];
    this.deliveries = [];
    this.paused = false;
    // Backlog's limits (local ADR 0094 §19 and §20), as list_session_requests reports them.
    this.killSwitch = false;
    this.pausedRepositories = [];
    this.error = null;
    this.loaded = false;
    this.updatedAt = null;
    this.titles = new Map();
    // A plan request's entries by its tag, from get_plan_items on every read; absent until Backlog
    // answers, and kept as last read when a read fails.
    this.plans = new Map();
    // A delivery's session by its id: its title in Backlog, read once per session.
    this.sessions = new Map();
    this.switching = false;
    // Why the last Dispatch switch or Resume failed, kept until the next one succeeds.
    this.switchError = null;
    // Bumped by every pause or resume, so a read started before it cannot put the old state back.
    this.generation = 0;
    this.signature = "";
    this.nextAt = 0;
    this.busy = 0;
    if (checking()) return;
    // What an earlier run published is stale until the first read.
    setShared(SHARED, null);
    this.refresh(cx);
    cx.timer.every(POLL_MS, (cx) => {
      this.takeDispatch(cx);
      if (app()?.visible === false || Date.now() < this.nextAt) return;
      this.refresh(cx);
    });
  }

  refresh(cx) {
    // A read the listener never answers (fetch has no timeout) is given up after STUCK_MS, so one
    // hung request cannot stop the polling for good.
    if (this.busy && Date.now() - this.busy < STUCK_MS) return;
    const run = (this.busy = Date.now());
    const generation = this.generation;
    cx.spawn(async (cx) => {
      try {
        const [queue, deliveries] = await Promise.all([
          this.client.call("list_session_requests"),
          this.client.call("list_deliveries"),
        ]);
        const requests = (queue?.requests ?? []).filter((r) => ACTIVE.has(r.state));
        const pending = deliveries?.deliveries ?? [];
        await this.resolveTitles(requests);
        await this.resolvePlans(requests);
        await this.resolveSessions(pending);
        if (generation !== this.generation) return;
        this.apply(cx, {
          requests, deliveries: pending, paused: Boolean(queue?.paused),
          killSwitch: Boolean(queue?.killSwitch), pausedRepositories: queue?.pausedRepositories ?? [], error: null,
        });
      } catch (e) {
        unexpected("read queue", e);
        this.client.forget();
        this.nextAt = Date.now() + RETRY_MS;
        this.apply(cx, {
          requests: this.requests, deliveries: this.deliveries, paused: this.paused,
          killSwitch: this.killSwitch, pausedRepositories: this.pausedRepositories, error: String(e?.message ?? e),
        });
      } finally {
        if (this.busy === run) this.busy = 0;
      }
    });
  }

  // An entry request's title, read once per entry; a plan request is named by its tag.
  async resolveTitles(requests) {
    for (const r of requests) {
      if (r.kind !== "entry" || !r.entryId || this.titles.has(r.entryId)) continue;
      try {
        const item = await this.client.call("read_item", { id: r.entryId });
        this.titles.set(r.entryId, item?.title ?? r.entryId);
      } catch (e) {
        unexpected("read entry titles", e);
        // Not kept: the next read tries again.
      }
    }
  }

  // Each plan request's entries, read again on every poll so its bar moves as entries finish.
  async resolvePlans(requests) {
    const tags = new Set(requests.filter((r) => r.kind === "plan" && r.planTag).map((r) => r.planTag));
    for (const tag of this.plans.keys()) if (!tags.has(tag)) this.plans.delete(tag);
    await Promise.all([...tags].map(async (tag) => {
      try {
        const answer = await this.client.call("get_plan_items", { planId: tag });
        this.plans.set(tag, answer?.entries ?? []);
      } catch (e) {
        unexpected("read plans", e);
        // Kept as last read: the next read tries again.
      }
    }));
  }

  progress(r) {
    const entries = r.kind === "plan" ? this.plans.get(r.planTag) : undefined;
    return entries ? progressOf({ entries }) : null;
  }

  // Each delivery's session title, from one list_sessions read whenever a delivery names a session
  // not seen yet. A session Backlog no longer lists keeps its id.
  async resolveSessions(deliveries) {
    const unknown = deliveries.map((d) => d.sessionId).filter((id) => id && !this.sessions.has(id));
    if (unknown.length === 0) return;
    try {
      const listed = await this.client.call("list_sessions");
      for (const s of listed?.sessions ?? []) if (s.title) this.sessions.set(s.id, s.title);
    } catch (e) {
      unexpected("read sessions", e);
      // Not kept: the next read tries again.
      return;
    }
    for (const id of unknown) if (!this.sessions.has(id)) this.sessions.set(id, null);
  }

  // What the header's Dispatch switch asked for, once per click.
  takeDispatch(cx) {
    const d = shared(DISPATCH);
    if (!d || d.at === this.dispatchSeen) return;
    this.dispatchSeen = d.at;
    cx.spawn(async (cx) => {
      await null;
      if (shared(DISPATCH)?.at === d.at) setShared(DISPATCH, null);
      if (Date.now() - d.at < FRESH_MS) this.setPaused(cx, Boolean(d.paused));
    });
  }

  // What the rail's count and the header's switch read.
  publish() {
    setShared(SHARED, {
      requests: this.requests.length, deliveries: this.deliveries.length, paused: this.paused,
      killSwitch: this.killSwitch, pausedRepositories: this.pausedRepositories.length, error: Boolean(this.error),
      switching: this.switching,
    });
  }

  // The Dispatch switch and Resume: pause or resume the whole queue, then read it again.
  setPaused(cx, paused) {
    if (this.switching) return;
    this.switching = true;
    this.publish();
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const answered = await this.client.call("set_dispatch_paused", { paused });
        this.paused = Boolean(answered?.paused);
        this.switchError = null;
      } catch (e) {
        unexpected("switch dispatching", e);
        this.switchError = `Could not ${paused ? "pause" : "resume"} dispatching: ${e?.message ?? e}`;
      } finally {
        this.generation++;
        this.switching = false;
        this.signature = "";
        this.busy = 0;
        if (this.loaded) this.publish();
        cx.notify();
        this.refresh(cx);
      }
    });
  }

  // Resume on a repository paused after failed sessions: only the person lifts that pause.
  resumeRepository(cx, repository) {
    if (this.switching) return;
    this.switching = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const answered = await this.client.call("resume_repository", { repository });
        this.pausedRepositories = answered?.pausedRepositories ?? [];
        this.switchError = null;
      } catch (e) {
        unexpected("resume repository", e);
        this.switchError = `Could not resume ${repository}: ${e?.message ?? e}`;
      } finally {
        this.generation++;
        this.switching = false;
        this.signature = "";
        this.busy = 0;
        cx.notify();
        this.refresh(cx);
      }
    });
  }

  apply(cx, next) {
    const signature = JSON.stringify([
      next.paused, next.error, next.killSwitch,
      next.pausedRepositories.map((p) => [p.repository, p.failuresInRow]),
      next.requests.map((r) => {
        const p = this.progress(r);
        return [r.id, r.state, r.claimedBy, p && [p.total, p.done, p.inSession, p.ready]];
      }),
      [...this.sessions.entries()],
      next.deliveries.map((d) => [d.id, d.state, d.desktopSessionId]),
    ]);
    this.loaded = true;
    this.updatedAt = new Date();
    if (signature === this.signature) return;
    this.signature = signature;
    Object.assign(this, next);
    this.publish();
    cx.notify();
  }

  title(r) {
    return r.kind === "plan" ? `Plan +${r.planTag}` : this.titles.get(r.entryId) ?? `Entry ${(r.entryId ?? "").slice(0, 8)}`;
  }

  heading(t, label, count) {
    return h_flex().justify_between().items_center()
      .child(div().text_size(11).font_semibold().text_color(t.muted).child(label))
      .when(count !== null, (el) => el.child(div().text_size(11).text_color(t.muted).child(String(count))));
  }

  card(t, id) {
    return v_flex().id(id).gap(4).px(10).py(8).rounded(8).border(1).border_color(t.border).bg(t.background);
  }

  tag(t, state) {
    const [bg, ink] = TAG[state] ?? TAG.requested;
    return div().px(6).rounded(4).bg(t[bg]).text_color(t[ink]).child(state);
  }

  // Why a waiting request is not handed out, or null: the kill switch, or its repository paused
  // after failed sessions.
  heldBy(r) {
    if (r.state !== "requested") return null;
    if (this.killSwitch) return "held: every agent is stopped";
    const lower = r.repository.toLowerCase();
    return this.pausedRepositories.some((p) => p.repository.toLowerCase() === lower) ? "held: repository paused after failed sessions" : null;
  }

  // The plan's bar as the Projects mod draws it: done, in a session, ready, then what is left.
  bar(t, progress) {
    const segments = segmentsOf(progress);
    const used = segments.reduce((n, s) => n + s.part, 0);
    return h_flex()
      .h(4)
      .rounded(2)
      .overflow_hidden()
      .bg(t.chrome)
      .children(segments.map((s) => div().h(4).flex_basis(0).flex_grow(s.part).bg(MARK[s.mark])))
      .when(used < 1, (el) => el.child(div().h(4).flex_basis(0).flex_grow(1 - used)));
  }

  requestCard(t, r) {
    const repo = r.repository.split("/").pop();
    const held = this.heldBy(r);
    const progress = this.progress(r);
    const shown = Boolean(progress?.total);
    return this.card(t, `req-${r.id}`)
      .child(h_flex().gap(8).items_center()
        .child(div().flex_1().min_w(0).text_size(13).font_weight(fontWeight.medium).text_color(t.foreground).child(this.title(r)))
        .when(shown, (el) => el.child(div().flex_none().text_size(11).text_color(t.muted).child(`${progress.done} / ${progress.total}`))))
      .when(shown, (el) => el.child(this.bar(t, progress)))
      .child(h_flex().gap(6).items_center().text_size(11).text_color(t.muted)
        .child(this.tag(t, r.state))
        .child(div().truncate().child(repo))
        .child(this.kind(r.kind)))
      .when(Boolean(r.claimedBy), (el) => el.child(div().text_size(11).text_color(t.muted).truncate()
        .tooltip(r.claimedBy).child(`claimed by ${r.claimedBy}`)))
      .when(Boolean(held), (el) => el.child(message(h_flex(), { tone: "warning", marker: div() })
        .child(div().flex_1().min_w(0).child(held))));
  }

  // A request's kind as the glyph the app's loop card draws for it (LoopSessionCard.razor),
  // its word as the tooltip; a kind with no glyph keeps its word in view.
  kind(kind) {
    const glyph = Object.hasOwn(KIND_GLYPHS, kind) ? KIND_GLYPHS[kind] : undefined;
    return glyph
      ? div().ml_auto().flex_none().tooltip(glyph.title).child(svg(`mods/backlog-queue/${glyph.icon}.svg`).size(12))
      : div().ml_auto().child(kind);
  }

  deliveryCard(t, d) {
    const first = (text) => (text ?? "").split("\n", 1)[0];
    const waits = d.desktopSessionId ? (d.state === "claimed" ? `being delivered by ${d.claimedBy ?? "a dispatcher"}` : "waits for the session to go idle") : "no open session to deliver to";
    const to = this.sessions.get(d.sessionId) ?? `session ${(d.sessionId ?? "").slice(0, 8)}`;
    return this.card(t, `del-${d.id}`)
      .child(div().text_size(13).text_color(t.foreground).child(`“${first(d.answer)}” → ${to}`))
      .child(div().text_size(11).text_color(t.muted).truncate().child(first(d.question)))
      .child(d.desktopSessionId
        ? div().text_size(11).text_color(t.muted).child(waits)
        : message(h_flex(), { tone: "warning", marker: div() }).child(div().flex_1().min_w(0).child(waits)));
  }

  action(t, id, label, color, onClick) {
    return div().id(id).h(design.buttonHeight).px(10).flex().items_center().rounded(design.rowRadius).border(1).border_color(color)
      .text_size(design.buttonSize).text_color(color).cursor_pointer().hover((s) => s.bg(t.raised))
      .when(this.switching, (el) => el.opacity(0.5))
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); })
      .child(label);
  }

  pausedSection(t) {
    // Backlog pauses dispatching for the whole queue, so Resume resumes it everywhere; the
    // repositories listed are the ones the pause holds back, those with requests waiting.
    const held = [...new Set(this.requests.filter((r) => r.state === "requested").map((r) => r.repository))];
    const rows = held.length ? held : ["Every repository"];
    return v_flex().gap(8)
      .child(this.heading(t, "PAUSED", null))
      .children(rows.map((repo) => h_flex().id(`paused-${repo}`).gap(8).items_center().px(10).py(8).rounded(8).border(1).border_color(t.errorText).bg(t.error)
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(div().text_size(13).text_color(t.foreground).truncate().child(repo.split("/").pop()))
          .child(div().text_size(11).text_color(t.errorText).child("dispatching is paused")))
        .child(this.action(t, `resume-${repo}`, "Resume", t.errorText, (cx) => this.setPaused(cx, false)))));
  }

  // The repositories paused after three failed sessions in a row (local ADR 0094 §19), each with
  // its own Resume. Apart from the Dispatch switch: that pause is the whole queue's.
  failedSection(t) {
    return v_flex().gap(8)
      .child(this.heading(t, "PAUSED AFTER FAILURES", this.pausedRepositories.length))
      .children(this.pausedRepositories.map((p) => h_flex().id(`failed-${p.repository}`).gap(8).items_center().px(10).py(8).rounded(8).border(1).border_color(t.errorText).bg(t.error)
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(div().text_size(13).text_color(t.foreground).truncate().tooltip(p.repository).child(p.repository.split("/").pop()))
          .child(div().text_size(11).text_color(t.errorText).child(`${p.failuresInRow} failed sessions in a row`)))
        .child(this.action(t, `resume-failed-${p.repository}`, "Resume", t.errorText, (cx) => this.resumeRepository(cx, p.repository)))));
  }

  killSwitchBanner(t) {
    return div().id("kill-switch").px(10).py(8).rounded(8).border(1).border_color(t.errorText).bg(t.error).text_size(12).text_color(t.errorText)
      .child("Every agent is stopped: nothing is handed out until the kill switch is released (Settings, Agent limits, or the top bar).");
  }

  render(cx) {
    this.takeDispatch(cx);
    const t = palette(theme());
    const body = v_flex().id("queue-body").flex_1().min_h(0).gap(16).overflow_y_scrollbar();
    const empty = (text) => div().text_size(12).text_color(t.muted).child(text);
    return v_flex()
      .id("backlog-queue")
      .size_full()
      .px(12)
      .py(14)
      .gap(16)
      .bg(t.chrome)
      .font_family(fonts.base)
      .text_size(13)
      .text_color(t.foreground)
      .child(body
        .when(this.killSwitch, (el) => el.child(this.killSwitchBanner(t)))
        .when(this.pausedRepositories.length > 0, (el) => el.child(this.failedSection(t)))
        .child(v_flex().gap(8)
          .child(this.heading(t, "SESSION REQUESTS", this.requests.length))
          .when(this.requests.length === 0, (el) => el.child(empty(this.loaded ? "Nothing queued." : "Reading Backlog…")))
          .children(this.requests.map((r) => this.requestCard(t, r))))
        .child(v_flex().gap(8)
          .child(this.heading(t, "ANSWERS TO DELIVER", this.deliveries.length))
          .when(this.deliveries.length === 0, (el) => el.child(empty(this.loaded ? "None waiting." : "")))
          .children(this.deliveries.map((d) => this.deliveryCard(t, d))))
        .when(this.paused, (el) => el.child(this.pausedSection(t))))
      .child(this.switchError || this.error
        ? message(h_flex(), { marker: div() }).child(div().flex_1().min_w(0).child(this.switchError || this.error))
        : div().text_size(11).text_color(t.muted).child("The orchestrator claims from here inside the daily budget and capacity."));
  }
}
