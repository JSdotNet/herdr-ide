// The Agents part of the menu column (layouts/backlog.json, design artboard MenuAgents): one row
// per long-running agent — the orchestrator, tend-brain, the Goal tracker and the assistant — each
// a pinned herdr tab running its skill under /loop through the start-claude.ps1 launcher. A row
// shows the agent's herdr state, its last and next tick, a needs-you badge while it is blocked on
// the person or Backlog holds a question its session asked, and opens its tab on click; a missing or stopped agent's row offers Start, which
// opens its pinned tab. props: { agents?: { <key>: { folder?, pace?, skill? } }, launcher? }
// (./agents.js).
//
// Everything comes from herdr's live data (terminals(), agents(), spaces()), which re-renders the
// mod on a change; one timer keeps the relative tick times current, another finishes a Start. The
// menu's three mods share only the selected session, as `backlog.selectedSession`.

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, appHome, checking, focused, hc, nextCommand, props, run, setShared, shared, spaces, terminals, theme } from "herdr";
import { LABEL, agentsFrom, lastTickOf, needsYou, newTranscriptId, startArguments, startable, stateOf, terminalOf, tickText, unlabelledIn } from "./agents.js";

// The session selected in the menu, shared by Shaping, Agents and Projects.
export const SELECTED = "backlog.selectedSession";
// The questions Backlog holds for the person, published by the top bar (backlog-topbar).
const NEEDS_YOU = "backlog.needsYou";
const TICK_MS = 15_000;
// A Start whose tab has shown no terminal by then is given up; its tab stays.
const START_MS = 30_000;
// How long a started terminal is watched for its agent to report, so it can be pinned.
const PIN_MS = 120_000;
// The last working start seen per agent, { <key>: { address, at } }, kept across window restarts.
const TICKS = "backlog-agents.ticks";
const DOT = { working: "working", starting: "working", blocked: "blocked", done: "done", idle: "idle" };

function tabsById() {
  const map = new Map();
  for (const s of spaces()) for (const t of s.tabs ?? []) map.set(t.id, t);
  return map;
}

function readTicks() {
  try {
    return JSON.parse(localStorage.getItem(TICKS) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

const failure = (e) => ({ code: 1, stderr: String(e?.message ?? e) });

export default class Agents extends View {
  init(_props, cx) {
    this.ticks = readTicks();
    this.ticksDirty = false;
    // key → a Start in progress: { since, tabs (ids before it), phase: "tab" | "label" | "pin",
    // address, pinnedAt }.
    this.pending = new Map();
    this.claiming = false;
    this.error = null;
    this.now = Date.now();
    if (checking()) return;
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    // `backlog-agents.open-<key>` and `backlog-agents.start-<key>` (the palette's entries) do what
    // a click on the row does: open a running agent's tab, or start one that is not running.
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        const [verb, ...rest] = String(command).split("-");
        const row = this.rows().find((r) => r.agent.key === rest.join("-"));
        if (!row || (verb !== "open" && verb !== "start")) continue;
        if (startable(row.state)) this.start(row, cx);
        else if (verb === "open") this.open(row);
        cx.notify();
      }
    });
  }

  agents() {
    return agentsFrom(props()?.agents);
  }

  launcher() {
    return props()?.launcher ?? `${appHome()}/bin/start-claude.ps1`;
  }

  // The rows' facts, read from herdr's live data. It also notes, in memory, each working agent's
  // start, so a short tick seen by any redraw is remembered; tick() saves it.
  rows() {
    const all = terminals();
    const reporting = new Map(agents().map((a) => [a.address, a]));
    const tabs = tabsById();
    const now = Date.now();
    const waiting = shared(NEEDS_YOU);
    return this.agents().map((agent) => {
      const terminal = terminalOf(agent.key, all);
      const reported = terminal ? reporting.get(terminal.address) : null;
      const tab = terminal ? tabs.get(reported?.tab ?? terminal.labels?.["herdr.tab"]) : null;
      const start = this.pending.get(agent.key);
      const state = start && start.phase !== "pin" ? "starting" : stateOf(terminal, reported, now);
      const since = state === "working" ? tab?.working_since : null;
      if (Number.isFinite(since)) {
        const kept = this.ticks[agent.key];
        if (kept?.address !== terminal.address || kept?.at !== since) {
          this.ticks[agent.key] = { address: terminal.address, at: since };
          this.ticksDirty = true;
        }
      }
      const lastTick = lastTickOf({ state, workingSince: since, remembered: this.ticks[agent.key], address: terminal?.address, changedAt: tab?.changed_at });
      return { agent, terminal, reported, tab, state, lastTick, needs: needsYou(state, terminal, waiting) };
    });
  }

  // Saves the remembered ticks and redraws the relative tick times.
  tick(cx) {
    this.now = Date.now();
    this.rows();
    if (this.ticksDirty) {
      try {
        localStorage.setItem(TICKS, JSON.stringify(this.ticks));
        this.ticksDirty = false;
      } catch {
        // Kept in memory; the next tick tries again.
      }
    }
    cx.notify();
  }

  // Moves each Start on every second until none is left.
  claimLoop(cx) {
    this.claim(cx);
    if (this.pending.size > 0) cx.timer.after(1_000, (cx) => this.claimLoop(cx));
    else this.claiming = false;
    cx.notify();
  }

  // A Start's tab is the new tab named for the agent. Its terminal is labelled with the agent's key
  // ("label"), then pinned to the top of herdr's agent lists once its agent reports ("pin"): herdr
  // pins agents.
  claim(cx) {
    const all = terminals();
    const reporting = new Map(agents().map((a) => [a.address, a]));
    const now = Date.now();
    for (const [key, start] of this.pending) {
      const agent = this.agents().find((a) => a.key === key);
      if (!agent) {
        this.pending.delete(key);
        continue;
      }
      if (start.phase === "tab") {
        const tab = [...tabsById().values()].find((t) => !start.tabs.has(t.id) && t.name === agent.title);
        const terminal = tab ? unlabelledIn(tab.id, all) : null;
        if (!terminal) {
          if (now - start.since > START_MS) {
            this.pending.delete(key);
            this.error = `${agent.title} started, but its terminal was not found to label.`;
          }
          continue;
        }
        start.phase = "label";
        start.address = terminal.address;
        cx.spawn(async (cx) => {
          const labelled = await hc(["label", terminal.address, `${LABEL}=${key}`, `claude.session=${start.transcriptId}`]).catch(failure);
          if (labelled.code === 0) start.phase = "pin";
          else {
            this.pending.delete(key);
            this.error = `Could not label ${agent.title}'s terminal ${terminal.address}: ${(labelled.stderr ?? "").trim()}`;
          }
          cx.notify();
        });
      } else if (start.phase === "pin") {
        const reported = reporting.get(start.address);
        if (reported?.pinned || now - start.since > PIN_MS) this.pending.delete(key);
        else if (reported && !(now - (start.pinnedAt ?? 0) < 5_000)) {
          start.pinnedAt = now;
          run("terminal.pin", { terminal: start.address, pinned: true });
        }
      }
    }
  }

  // Opens the agent's pinned tab. A stopped agent's old terminal (a shell left in its tab) loses its
  // label first, so the row follows the new one.
  start(row, cx) {
    const { agent } = row;
    if (this.pending.has(agent.key)) return;
    this.error = null;
    const space = spaces().find((s) => s.id === focused()?.space);
    this.pending.set(agent.key, { since: Date.now(), tabs: new Set(tabsById().keys()), phase: "tab", address: null, transcriptId: newTranscriptId() });
    const old = row.state === "stopped" ? row.terminal?.address : null;
    cx.spawn(async (cx) => {
      if (old) await hc(["label", old, `${LABEL}=`]).catch(failure);
      run("tab.new", startArguments(agent, { launcher: this.launcher(), folder: space?.folder || null, transcriptId: this.pending.get(agent.key)?.transcriptId }));
      if (!this.claiming) {
        this.claiming = true;
        cx.timer.after(1_000, (cx) => this.claimLoop(cx));
      }
      cx.notify();
    });
    cx.notify();
  }

  open(row) {
    setShared(SELECTED, { terminal: row.terminal.address, tab: row.tab?.id ?? null, from: "agents" });
    if (row.reported) run("agent.focus", { terminal: row.terminal.address });
    else if (row.tab) run("tab.select", { id: row.tab.id });
  }

  badge(t) {
    return div().w(8).h(8).rounded(4).flex_none().bg(t.blocked).border(2).border_color(t.chrome);
  }

  row(t, row, selected) {
    const { agent, state } = row;
    const offer = startable(state);
    const el = h_flex()
      .id(`agent-${agent.key}`)
      .h(30)
      .px(8)
      .gap(8)
      .items_center()
      .rounded(6)
      .when(selected, (el) => el.bg(t.selected))
      .child(div().w(8).h(8).rounded(4).flex_none().bg(offer ? t.dim : t[DOT[state]] ?? t.unknown))
      .child(div().flex_1().truncate().text_color(offer ? t.muted : t.foreground).child(agent.title))
      .when(row.needs, (el) => el.child(this.badge(t)));
    if (offer) {
      return el
        .when(state === "stopped", (el) => el.child(div().flex_none().text_size(11).text_color(t.muted).child("stopped")))
        .child(div()
          .id(`start-${agent.key}`)
          .px(8)
          .rounded(4)
          .border(1)
          .border_color(t.input)
          .text_size(11)
          .text_color(t.foreground)
          .hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => this.start(row, cx))
          .child("Start"));
    }
    return el
      .hover((s) => s.bg(selected ? t.selected : t.hover))
      .on_click(() => row.terminal && this.open(row))
      .child(div().flex_none().text_size(11).text_color(t.muted).child(tickText({ state, lastTick: row.lastTick, pace: agent.pace, now: this.now })));
  }

  render(_cx) {
    const t = theme();
    const rows = this.rows();
    const selected = shared(SELECTED)?.terminal ?? null;
    const needs = rows.filter((r) => r.needs).length;
    return v_flex()
      .id("backlog-agents")
      .size_full()
      .px(4)
      .py(4)
      .gap(2)
      .bg(t.chrome)
      .text_size(13)
      .text_color(t.foreground)
      .child(h_flex().px(8).py(4).gap(8).items_center()
        .child(div().flex_1().text_size(11).font_semibold().text_color(t.muted).child("2 · AGENTS"))
        .when(needs > 0, (el) => el.child(div().min_w(18).h(18).px(5).rounded(9).bg(t.blocked).text_color(t.background)
          .text_size(11).font_semibold().items_center().justify_center().flex().child(String(needs)))))
      .child(v_flex().id("agents-rows").flex_1().min_h(0).gap(2).overflow_y_scrollbar()
        .children(rows.map((r) => this.row(t, r, selected !== null && r.terminal?.address === selected))))
      .when(this.error !== null, (el) => el.child(div().px(8).text_size(11).text_color(t.blocked).child(this.error)));
  }
}
