// The Queue: Backlog's session requests with their state, the answers waiting to be delivered and
// whether dispatching is paused, read-only. Data comes from Backlog's MCP listener under the Herdr
// mods grant (./backlog.js). props: { build?: "release" | "debug" } (default: the first build
// whose settings carry the grant).
//
// Refresh: Backlog's listener has no change feed a mod may reach, so the queue is read every
// POLL_MS while the window is visible and redrawn only when what it shows changed.

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, props, setShared, checking, window as app } from "herdr";
import { BacklogClient } from "./backlog.js";

const POLL_MS = 5_000;
// After a failure (the app closed, no grant) it backs off to this.
const RETRY_MS = 30_000;
const STUCK_MS = 60_000;
// Read by backlog-area's rail for its count.
export const SHARED = "backlog.queue";
// Shown in the list: a request still on its way to a session.
const ACTIVE = new Set(["requested", "claimed", "started"]);
const TAG = { requested: "idle", claimed: "working", started: "done" };

export default class Queue extends View {
  init(_props, cx) {
    this.client = new BacklogClient(props()?.build);
    this.requests = [];
    this.deliveries = [];
    this.paused = false;
    this.error = null;
    this.loaded = false;
    this.updatedAt = null;
    this.titles = new Map();
    this.signature = "";
    this.nextAt = 0;
    this.busy = 0;
    if (checking()) return;
    // What an earlier run published is stale until the first read.
    setShared(SHARED, null);
    this.refresh(cx);
    cx.timer.every(POLL_MS, (cx) => {
      if (app()?.visible === false || Date.now() < this.nextAt) return;
      this.refresh(cx);
    });
  }

  refresh(cx) {
    // A read the listener never answers (fetch has no timeout) is given up after STUCK_MS, so one
    // hung request cannot stop the polling for good.
    if (this.busy && Date.now() - this.busy < STUCK_MS) return;
    const run = (this.busy = Date.now());
    cx.spawn(async (cx) => {
      try {
        const [queue, deliveries] = await Promise.all([
          this.client.call("list_session_requests"),
          this.client.call("list_deliveries"),
        ]);
        const requests = (queue?.requests ?? []).filter((r) => ACTIVE.has(r.state));
        await this.resolveTitles(requests);
        this.apply(cx, { requests, deliveries: deliveries?.deliveries ?? [], paused: Boolean(queue?.paused), error: null });
      } catch (e) {
        this.client.forget();
        this.nextAt = Date.now() + RETRY_MS;
        this.apply(cx, { requests: this.requests, deliveries: this.deliveries, paused: this.paused, error: String(e?.message ?? e) });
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
      } catch {
        // Not kept: the next read tries again.
      }
    }
  }

  apply(cx, next) {
    const signature = JSON.stringify([
      next.paused, next.error,
      next.requests.map((r) => [r.id, r.state]),
      next.deliveries.map((d) => [d.id, d.state, d.desktopSessionId]),
    ]);
    this.loaded = true;
    this.updatedAt = new Date();
    if (signature === this.signature) return;
    this.signature = signature;
    Object.assign(this, next);
    setShared(SHARED, { requests: next.requests.length, deliveries: next.deliveries.length, paused: next.paused, error: Boolean(next.error) });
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
    const color = t[TAG[state]] ?? t.muted;
    return div().px(6).rounded(4).border(1).border_color(color).text_color(color).child(state);
  }

  requestCard(t, r) {
    const repo = r.repository.split("/").pop();
    return this.card(t, `req-${r.id}`)
      .child(div().text_size(13).font_semibold().text_color(t.foreground).child(this.title(r)))
      .child(h_flex().gap(6).items_center().text_size(11).text_color(t.muted)
        .child(this.tag(t, r.state))
        .child(div().truncate().child(repo))
        .child(div().ml_auto().child(r.kind)));
  }

  deliveryCard(t, d) {
    const first = (text) => (text ?? "").split("\n", 1)[0];
    const waits = d.desktopSessionId ? (d.state === "claimed" ? "being delivered" : "waits for the session to go idle") : "no open session to deliver to";
    return this.card(t, `del-${d.id}`)
      .child(div().text_size(13).text_color(t.foreground).child(`“${first(d.answer)}”`))
      .child(div().text_size(11).text_color(t.muted).truncate().child(first(d.question)))
      .child(div().text_size(11).text_color(d.desktopSessionId ? t.muted : t.blocked).child(waits));
  }

  pausedSection(t) {
    // Dispatching pauses for the whole queue; the repositories it holds back are those with
    // requests waiting.
    const held = [...new Set(this.requests.filter((r) => r.state === "requested").map((r) => r.repository))];
    const rows = held.length ? held : ["Every repository"];
    return v_flex().gap(8)
      .child(this.heading(t, "PAUSED", null))
      .children(rows.map((repo) => v_flex().id(`paused-${repo}`).gap(2).px(10).py(8).rounded(8).border(1).border_color(t.blocked)
        .child(div().text_size(13).text_color(t.foreground).child(repo.split("/").pop()))
        .child(div().text_size(11).text_color(t.blocked).child("dispatching is paused in Backlog"))));
  }

  render(cx) {
    const t = theme();
    const body = v_flex().id("queue-body").flex_1().min_h(0).gap(16).overflow_y_scrollbar();
    const empty = (text) => div().text_size(12).text_color(t.dim).child(text);
    return v_flex()
      .id("backlog-queue")
      .size_full()
      .px(12)
      .py(14)
      .gap(16)
      .bg(t.chrome)
      .text_size(13)
      .text_color(t.foreground)
      .child(h_flex().gap(8).items_center()
        .child(div().flex_1().text_size(15).font_semibold().child("Queue"))
        .child(div().text_size(12).text_color(this.paused ? t.blocked : t.muted)
          .child(this.loaded ? (this.paused ? "Dispatch paused" : "Dispatch on") : "")))
      .child(body
        .child(v_flex().gap(8)
          .child(this.heading(t, "SESSION REQUESTS", this.requests.length))
          .when(this.requests.length === 0, (el) => el.child(empty(this.loaded ? "Nothing queued." : "Reading Backlog…")))
          .children(this.requests.map((r) => this.requestCard(t, r))))
        .child(v_flex().gap(8)
          .child(this.heading(t, "ANSWERS TO DELIVER", this.deliveries.length))
          .when(this.deliveries.length === 0, (el) => el.child(empty(this.loaded ? "None waiting." : "")))
          .children(this.deliveries.map((d) => this.deliveryCard(t, d))))
        .when(this.paused, (el) => el.child(this.pausedSection(t))))
      .child(div().text_size(11).text_color(this.error ? t.blocked : t.dim)
        .child(this.error ?? "Read-only. The orchestrator claims from here inside the daily budget and capacity."));
  }
}
