// The Agents part of the menu column (layouts/backlog.json, design artboard MenuAgents): one row
// per long-running agent — the orchestrator, tend-brain, the Goal tracker and the assistant — each
// a pinned herdr tab running its skill under /loop through the start-claude.ps1 launcher. A row
// shows the agent's herdr state, its last and next tick, a needs-you badge while it is blocked on
// the person or Backlog holds a question its session asked, and opens its tab on click; a running
// agent's row offers Stop, which closes its tab; a missing or stopped agent's row offers Start, which
// opens its pinned tab in the agent's folder — asking for one with the folder picker when none is
// set. props: { agents?: { <key>: { folder?, pace?, skill? } }, launcher? } (./agents.js).
//
// Opened as an overlay (the gear on the header, or the palette's "Backlog agents settings"), it is
// that dialog instead: a folder per agent, and the permission profile of the long-running agents
// and of the entry sessions, kept in <app home>/backlog/agent-settings.json (./agent-settings.js),
// where the Projects mod and the orchestrator's and execute-plan's starts read them too.
//
// Everything comes from herdr's live data (terminals(), agents(), spaces()), which re-renders the
// mod on a change; one timer keeps the relative tick times current, another finishes a Start. The
// menu's three mods share only the selected session, as `backlog.selectedSession`.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { mkdir } from "fs/promises";
import { agents, appHome, checking, closeOverlay, hc, home, layout, nextCommand, pickFolder, props, readTextFile, run, setShared, shared, spaces, terminals, theme, writeTextFile } from "herdr";
import { AGENTS, LABEL, agentsFrom, lastTickOf, needsYou, newTranscriptId, startArguments, startable, stateOf, stopCommand, terminalOf, tickText, unlabelledIn } from "./agents.js";
import { MODES, ensurePluginCacheFile, settingsFrom, settingsPath, settingsText, withFolder, withProfile } from "./agent-settings.js";
import { badge, button, fonts, message as messageStyle, palette, row as rowStyle, sectionHeader } from "./backlog-theme.js";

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
const message = (e) => String(e?.message ?? e);

// herdr's file access, as ./agent-settings.js takes it.
const files = {
  read: (path) => readTextFile(path),
  write: (path, text, previous) => writeTextFile(path, text, previous),
  mkdir: (folder) => mkdir(folder, { recursive: true }),
};

// The person's agent settings, as stored (`text`, the snapshot a write must still match) and read.
async function loadSettings() {
  const text = await readTextFile(settingsPath(appHome())).catch(() => null);
  return { text, settings: settingsFrom(text, { home: home() }) };
}

// Keeps the settings, unless the file changed since `text` was read (rejects then).
async function saveSettings(text, settings) {
  const next = settingsText(settings);
  await mkdir(`${appHome()}/backlog`, { recursive: true });
  await writeTextFile(settingsPath(appHome()), next, text);
  return next;
}

// The settings file `--settings` names when a profile's plugin-cache switch is on, written when
// missing or changed. Its path, or null when it could not be written (Claude would not start).
const pluginCacheFile = () => ensurePluginCacheFile({ appHome: appHome(), ...files }).catch(() => null);
const PROFILE_TEXT = {
  agents: ["Long-running agents", "The four agents above and each repository's project manager."],
  entries: ["Entry sessions", "Sessions the orchestrator dispatches and execute-plan starts, each in its own worktree."],
};
const MODE_TEXT = { acceptEdits: "Accept edits", auto: "Auto", dontAsk: "Don't ask" };


// A session picked in the menu while the Session area shows New session (backlog-sessions): the
// area turns to the chat, where the picked session is (backlog-area/buttons.js viewAfterPick).
function showPicked() {
  const find = (node) => (node?.id === "views" ? node : (node?.children ?? []).map(find).find(Boolean));
  if (find(layout())?.active === "new") run("layout.select", { stack: "views", child: "chat" });
}

export default class Agents extends View {
  init(_props, cx) {
    if (props()?.overlay) return this.initDialog(cx);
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
    // `backlog-agents.stop-<key>` does what the row's Stop does.
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        const [verb, ...rest] = String(command).split("-");
        const row = this.rows().find((r) => r.agent.key === rest.join("-"));
        if (!row || !["open", "start", "stop"].includes(verb)) continue;
        if (verb === "stop") {
          if (!startable(row.state)) this.stop(row);
        } else if (startable(row.state)) this.start(row, cx);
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
      // Still reading the settings or waiting on the folder picker: no tab yet to look for.
      if (start.phase === "folder") continue;
      if (start.phase === "tab") {
        const tab = [...tabsById().values()].find((t) => !start.tabs.has(t.id) && t.name === agent.title);
        if (tab && start.cancelled) {
          this.pending.delete(key);
          run("tab.close", { id: tab.id });
          continue;
        }
        const terminal = tab ? unlabelledIn(tab.id, all) : null;
        if (!terminal) {
          if (now - start.since > START_MS) {
            this.pending.delete(key);
            if (!start.cancelled) this.error = `${agent.title} started, but its terminal was not found to label.`;
          }
          continue;
        }
        start.phase = "label";
        start.address = terminal.address;
        start.tabId = tab.id;
        cx.spawn(async (cx) => {
          if (start.cancelled) return;
          const labelled = await hc(["label", terminal.address, `${LABEL}=${key}`, `claude.session=${start.transcriptId}`]).catch(failure);
          if (start.cancelled) return;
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

  // Opens the agent's pinned tab in its folder, under the long-running agents' profile. An agent
  // with no folder (or only the home folder) gets one from the folder picker first, kept for the
  // next start; cancelling starts nothing. A stopped agent's old terminal (a shell left in its tab)
  // loses its label first, so the row follows the new one.
  start(row, cx) {
    const { agent } = row;
    if (this.pending.has(agent.key)) return;
    this.error = null;
    const start = { since: Date.now(), tabs: new Set(), phase: "folder", address: null, transcriptId: newTranscriptId() };
    this.pending.set(agent.key, start);
    const old = row.state === "stopped" ? row.terminal?.address : null;
    cx.spawn(async (cx) => {
      const given = () => ({ launcher: this.launcher(), home: home(), transcriptId: start.transcriptId });
      let { text, settings } = await loadSettings();
      let args = startArguments(agent, { ...given(), settings });
      if (!args) {
        const picked = await pickFolder({ prompt: `Start ${agent.title} here` }).catch(() => null);
        if (start.cancelled) {
          this.pending.delete(agent.key);
          cx.notify();
          return;
        }
        try {
          if (!picked) throw new Error(`${agent.title} has no folder to start in: choose one to start it.`);
          settings = withFolder(settings, agent.key, picked, { home: home() });
        } catch (e) {
          this.pending.delete(agent.key);
          this.error = message(e);
          cx.notify();
          return;
        }
        // Kept for the next start; a failed save still starts this one where the person chose.
        await saveSettings(text, settings).catch((e) => { this.error = `${agent.title}'s folder was not kept: ${message(e)}`; });
        args = startArguments(agent, { ...given(), settings });
      }
      if (settings.agents.pluginCache) {
        const file = await pluginCacheFile();
        if (file) args = startArguments(agent, { ...given(), settings, pluginCacheFile: file });
        else this.error = "The plugin-cache settings file could not be written; started without it.";
      }
      if (old) await hc(["label", old, `${LABEL}=`]).catch(failure);
      if (start.cancelled) {
        this.pending.delete(agent.key);
        cx.notify();
        return;
      }
      start.tabs = new Set(tabsById().keys());
      start.since = Date.now();
      start.phase = "tab";
      run("tab.new", args);
      if (!this.claiming) {
        this.claiming = true;
        cx.timer.after(1_000, (cx) => this.claimLoop(cx));
      }
      cx.notify();
    });
    cx.notify();
  }

  // Stops a running agent: closes the agent's tab, which ends its terminal (herdr asks first while
  // it works); the row then reads missing and offers Start. A Start in progress is cancelled: before
  // its tab opens it opens none, and a tab already asked for is closed once claim() finds it.
  stop(row) {
    this.error = null;
    const start = this.pending.get(row.agent.key);
    if (start) {
      start.cancelled = true;
      if (start.phase === "folder" || start.phase === "tab") return;
      this.pending.delete(row.agent.key);
    }
    const terminal = row.terminal ?? (start?.address ? { address: start.address } : null);
    const stop = stopCommand(terminal, row.tab?.id ?? start?.tabId ?? null);
    if (stop) run(stop.command, stop.args);
  }

  // --- The settings dialog ---------------------------------------------------------------------

  initDialog(cx) {
    this.overlay = props().overlay;
    this.dialog = { text: null, settings: settingsFrom(null), loaded: false, busy: false, error: null };
    if (checking()) return;
    cx.spawn(async (cx) => {
      Object.assign(this.dialog, await loadSettings(), { loaded: true });
      cx.notify();
    });
  }

  // Applies one change and keeps it. A change refused (the home folder, a mode not offered) or a
  // file changed elsewhere since it was read leaves the stored settings as they were, and says why.
  change(cx, apply) {
    const d = this.dialog;
    if (d.busy || !d.loaded) return;
    let next;
    try {
      next = apply(d.settings);
    } catch (e) {
      d.error = message(e);
      cx.notify();
      return;
    }
    d.busy = true;
    d.error = null;
    cx.spawn(async (cx) => {
      try {
        d.text = await saveSettings(d.text, next);
        d.settings = next;
        if (next.agents.pluginCache || next.entries.pluginCache) {
          if (!(await pluginCacheFile())) d.error = "The plugin-cache settings file could not be written.";
        }
      } catch (e) {
        Object.assign(d, await loadSettings());
        d.error = `Not kept: ${message(e)}. The settings were read again; try once more.`;
      }
      d.busy = false;
      cx.notify();
    });
    cx.notify();
  }

  chooseFolder(cx, agent) {
    cx.spawn(async (cx) => {
      const picked = await pickFolder({ prompt: `Use for ${agent.title}` }).catch(() => null);
      if (picked) this.change(cx, (s) => withFolder(s, agent.key, picked, { home: home() }));
    });
  }

  folderRow(t, agent) {
    const folder = this.dialog.settings.folders[agent.key] ?? null;
    return h_flex().id(`folder-${agent.key}`).h(34).px(8).gap(8).items_center()
      .child(div().w(100).flex_none().truncate().child(agent.title))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(folder ? t.foreground : t.muted)
        .child(folder ?? "Not set: Start asks for one"))
      .child(button(div().id(`choose-${agent.key}`)).h(24).text_size(11).on_click((_e, cx) => this.chooseFolder(cx, agent)).child("Choose…"))
      .when(folder !== null, (el) => el.child(button(div().id(`clear-${agent.key}`)).h(24).text_size(11)
        .on_click((_e, cx) => this.change(cx, (s) => withFolder(s, agent.key, null)))
        .child("Clear")));
  }

  // A profile: its mode, one of the three offered (bypassPermissions is not among them), and the
  // switch that lets its sessions read the installed plugins' files without asking.
  profileBlock(t, which) {
    const profile = this.dialog.settings[which];
    const [title, note] = PROFILE_TEXT[which];
    const mode = (value) => div().id(`${which}-mode-${value}`).px(8).h(22).flex().items_center().rounded(5).text_size(12).cursor_pointer()
      .when(profile.mode === value, (el) => el.bg(t.selected).text_color(t.foreground))
      .when(profile.mode !== value, (el) => el.text_color(t.muted).hover((s) => s.text_color(t.foreground)))
      .on_click((_e, cx) => this.change(cx, (s) => withProfile(s, which, { mode: value })))
      .child(MODE_TEXT[value]);
    const on = profile.pluginCache;
    return v_flex().gap(2)
      .child(sectionHeader(h_flex(), title))
      .child(div().px(8).text_size(11).text_color(t.muted).child(note))
      .child(h_flex().h(34).px(8).gap(8).items_center()
        .child(div().flex_1().child("Permission mode"))
        .child(h_flex().flex_none().p(2).gap(2).rounded(7).bg(t.background).border(1).border_color(t.border).children(MODES.map(mode))))
      .child(h_flex().id(`${which}-plugin-cache`).h(34).px(8).gap(8).items_center().cursor_pointer()
        .on_click((_e, cx) => this.change(cx, (s) => withProfile(s, which, { pluginCache: !on })))
        .child(div().flex_1().child("Read installed plugin files without asking"))
        .child(div().w(34).h(18).flex_none().rounded(9).p(2).flex().items_center()
          .bg(on ? t.accent : t.background).border(1).border_color(on ? t.accent : t.border)
          .when(on, (el) => el.justify_end())
          .child(div().size(12).rounded(6).bg(on ? t.background : t.muted))));
  }

  renderDialog() {
    const t = palette(theme());
    const d = this.dialog;
    return v_flex()
      .id("backlog-agents-settings")
      .size_full()
      .p(12)
      .gap(8)
      .bg(t.chrome)
      .font_family(fonts.base)
      .text_size(13)
      .text_color(t.foreground)
      .child(div().text_size(15).child("Backlog agents settings"))
      .child(v_flex().id("settings-body").flex_1().min_h(0).gap(10).overflow_y_scrollbar()
        .child(v_flex().gap(2)
          .child(sectionHeader(h_flex(), "Folders"))
          .child(div().px(8).text_size(11).text_color(t.muted).child("Where each agent starts. Never the home folder: Claude Code would ask for workspace trust on every start."))
          .children(AGENTS.map((a) => this.folderRow(t, a))))
        .child(this.profileBlock(t, "agents"))
        .child(this.profileBlock(t, "entries"))
        .child(div().px(8).text_size(11).text_color(t.muted)
          .child("A change applies to the next start. Read installed plugin files hands Claude a settings file allowing Read(~/.claude/plugins/cache/**) and nothing more.")))
      .when(d.error !== null, (el) => el.child(messageStyle(h_flex().mx(8), { marker: div() })
        .child(div().flex_1().min_w(0).child(d.error))))
      .child(h_flex().justify_end()
        .child(button(div().id("settings-close"), { primary: true }).on_click(() => closeOverlay(this.overlay)).child("Close")));
  }

  open(row) {
    setShared(SELECTED, { terminal: row.terminal.address, tab: row.tab?.id ?? null, from: "agents" });
    showPicked();
    if (row.reported) run("agent.focus", { terminal: row.terminal.address });
    else if (row.tab) run("tab.select", { id: row.tab.id });
  }

  // The design's needs-you dot: the state colour ringed in its own tint.
  badge(t) {
    return div().w(14).h(14).rounded(7).flex_none().bg(t.blocked).border(3).border_color(t.warning);
  }

  row(t, row, selected) {
    const { agent, state } = row;
    const offer = startable(state);
    const el = rowStyle(h_flex().id(`agent-${agent.key}`), { selected, hover: !offer })
      .child(div().w(8).h(8).rounded(4).flex_none().bg(offer ? t.dim : t[DOT[state]] ?? t.unknown))
      .child(div().flex_1().truncate().text_color(offer ? t.muted : t.foreground).child(agent.title))
      .when(row.needs, (el) => el.child(this.badge(t)));
    if (offer) {
      return el
        .when(state === "stopped", (el) => el.child(div().flex_none().text_size(11).text_color(t.muted).child("stopped")))
        .child(button(div().id(`start-${agent.key}`))
          .h(22)
          .text_size(11)
          .on_click((_e, cx) => this.start(row, cx))
          .child("Start"));
    }
    return el
      .on_click(() => row.terminal && this.open(row))
      .child(div().flex_none().text_size(11).text_color(t.muted).child(tickText({ state, lastTick: row.lastTick, pace: agent.pace, now: this.now })))
      .child(button(div().id(`stop-${agent.key}`))
        .h(22)
        .text_size(11)
        .tooltip(`Stop ${agent.title}: closes its tab`)
        .on_click((_e, cx) => { cx.stop_propagation(); this.stop(row); cx.notify(); })
        .child("Stop"));
  }

  render(_cx) {
    if (this.dialog) return this.renderDialog();
    const t = palette(theme());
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
      .font_family(fonts.base)
      .text_size(13)
      .text_color(t.foreground)
      .child(sectionHeader(h_flex())
        .child(div().flex_1().child("2 · AGENTS"))
        .when(needs > 0, (el) => el.child(badge(div()).child(String(needs))))
        .child(div().id("agents-settings").flex_none().p(2).rounded(5).text_color(t.dim).cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .tooltip("Backlog agents settings")
          .on_click((_e, cx) => { cx.stop_propagation(); run("mod.open", { name: "backlog-agents" }); })
          .child(svg("mods/workspace-chrome/settings.svg").size(12))))
      .child(v_flex().id("agents-rows").flex_1().min_h(0).gap(2).overflow_y_scrollbar()
        .children(rows.map((r) => this.row(t, r, selected !== null && r.terminal?.address === selected))))
      .when(this.error !== null, (el) => el.child(messageStyle(h_flex().mx(8), { marker: div() })
        .child(div().flex_1().min_w(0).child(this.error))));
  }
}
