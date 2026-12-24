// The Agents part of the menu column (layouts/backlog.json, design artboard MenuAgents): one row
// per long-running agent — the orchestrator, tend-brain, the Goal tracker and the assistant — each
// a pinned herdr tab running its skill under /loop through the start-claude.ps1 launcher. A row
// shows the agent's own glyph (`icon` in ./agents.js), its herdr state, its last and next tick, a
// needs-you badge while it is blocked on the person or Backlog holds a question its session asked,
// and opens its tab on click; a running
// agent's row offers Stop, which closes its tab; a missing or stopped agent's row offers Start, which
// opens its pinned tab in the agent's folder — asking for one with the folder picker when none is
// set; a stopped agent's Start resumes the conversation it had, and a click on its row opens the
// tab it left. props: { agents?: { <key>: { folder?, pace?, skill? } }, launcher? } (./agents.js).
// An agent whose skill is another plugin's (`requires`: the orchestrator needs backlog-herdr,
// tend-brain and the Goal tracker backlog-tools) has a row only while that plugin is in the installed_plugins.json of the Claude
// folder it starts under, read at start and then at most once a minute; a running agent keeps its row.
//
// The gear on the header opens the Agents tab of the Backlog settings dialog (backlog-area): a folder
// and an account per agent, and the permission profile of the long-running agents and of the entry sessions, kept
// in <app home>/backlog/agent-settings.json (./agent-settings.js), where this mod, the Projects mod
// and the orchestrator's and execute-plan's starts read them.
//
// Everything comes from herdr's live data (terminals(), agents(), spaces()), which re-renders the
// mod on a change; one timer keeps the relative tick times current, another finishes a Start. The
// menu's three mods share only the selected session, as `backlog.selectedSession`.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exists, mkdir, readdir, readFile } from "fs/promises";
import { agents, appHome, checking, exec, hc, home, layout, nextCommand, pickFolder, props, readTextFile, run, setShared, shared, spaces, terminals, theme, writeTextFile } from "herdr";
import { AGENTS, LABEL, agentsFrom, lastTickOf, needsYou, newTranscriptId, resumeIdOf, startArguments, startable, stateOf, stopCommand, terminalOf, tickText, transcriptPath, unlabelledIn } from "./agents.js";
import { accountFor, ensurePluginCacheFile, settingsFrom, settingsPath, settingsText, withFolder } from "./agent-settings.js";
import { claudeFiles } from "./claude-files.js";
import { installedFor, shownAgents } from "./installed-plugins.js";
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
// How often the installed plugins are read again: a folder outside home costs an exec per file.
const INSTALLED_MS = 60_000;
const DOT = { working: "working", starting: "working", blocked: "blocked", done: "done", idle: "idle" };
// An account's Claude folder, read wherever it is (./claude-files.js).
const claudeFs = claudeFiles({ fs: { readdir, readFile, exists }, readTextFile, exec, home: home() });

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

// The settings file `--settings` names when a profile's plugin-cache switch is on, the account's own,
// written when missing or changed. Its path, or null when it could not be written (Claude would not start).
const pluginCacheFile = (account) => ensurePluginCacheFile({ appHome: appHome(), ...files, account, home: home() }).catch(() => null);
// The Backlog settings dialog opens on the tab written here just before `mod.open`
// (backlog-area/buttons.js SETTINGS_TAB).
const SETTINGS_TAB = "backlog.settingsTab";


// A session picked in the menu while the Session area shows New session (backlog-sessions) or the
// Notifications page (backlog-notify) or a pull request's page (backlog-reviews): the area turns to the chat, where the picked session is
// (backlog-area/buttons.js viewAfterPick).
// The views a pick leaves for the chat (backlog-area/buttons.js LEFT_ON_PICK).
const LEFT_ON_PICK = ["new", "question", "review"];
function showPicked() {
  const find = (node) => (node?.id === "views" ? node : (node?.children ?? []).map(find).find(Boolean));
  if (LEFT_ON_PICK.includes(find(layout())?.active)) run("layout.select", { stack: "views", child: "chat" });
}

// The section header's place in `hovered`, beside the agents' keys.
const HEADER = "#header";

export default class Agents extends View {
  init(_props, cx) {
    this.ticks = readTicks();
    this.ticksDirty = false;
    // key → a Start in progress: { since, tabs (ids before it), phase: "tab" | "label" | "pin",
    // address, pinnedAt }.
    this.pending = new Map();
    this.claiming = false;
    this.error = null;
    // The hovered row: an agent's key, or HEADER. Its icon buttons show.
    this.hovered = null;
    this.now = Date.now();
    // key → whether the plugin the agent `requires` is installed where it starts; absent until read.
    this.installed = new Map();
    this.readingInstalled = false;
    this.installedAt = 0;
    if (checking()) return;
    cx.spawn(async (cx) => this.readInstalled(cx));
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    // `backlog-agents.open-<key>` and `backlog-agents.start-<key>` (the palette's entries) do what
    // a click on the row does: open a running agent's tab, or start one that is not running.
    // `backlog-agents.stop-<key>` does what the row's Stop does. One for an agent with no row does nothing.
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
    return shownAgents(agentsFrom(props()?.agents), this.installed, (a) => Boolean(terminalOf(a.key, terminals())));
  }

  // Reads, for each agent that requires another plugin, whether that plugin is installed in the
  // Claude folder the agent starts under; redraws when an answer changed. A file that cannot be read
  // reads as not installed: the row stays away, with no error.
  async readInstalled(cx) {
    if (this.readingInstalled || Date.now() - this.installedAt < INSTALLED_MS) return;
    this.readingInstalled = true;
    this.installedAt = Date.now();
    try {
      const { settings } = await loadSettings();
      const next = await installedFor(agentsFrom(props()?.agents), settings, { home: home(), readText: claudeFs.readText, previous: this.installed });
      const changed = next.size !== this.installed.size || [...next].some(([key, on]) => this.installed.get(key) !== on);
      this.installed = next;
      if (changed) cx.notify();
    } catch {
      // Kept as it was; the next tick reads again.
    } finally {
      this.readingInstalled = false;
    }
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
    cx.spawn(async (cx) => this.readInstalled(cx));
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
  // next start; cancelling starts nothing. A stopped agent whose terminal names a conversation
  // (`claude.session`) with a transcript in that folder resumes it, so it keeps what it knew; else
  // it starts a new one. Its old tab (the shell Claude left) is closed, so no unlabelled agent shell
  // lingers beside the new one.
  start(row, cx) {
    const { agent } = row;
    if (this.pending.has(agent.key)) return;
    this.error = null;
    const start = { since: Date.now(), tabs: new Set(), phase: "folder", address: null, transcriptId: newTranscriptId(), resume: false };
    this.pending.set(agent.key, start);
    const old = row.state === "stopped" ? row.terminal ?? null : null;
    const resumeId = resumeIdOf(old);
    cx.spawn(async (cx) => {
      const given = () => ({ launcher: this.launcher(), home: home(), transcriptId: start.transcriptId, resume: start.resume });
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
      // The account it starts under keeps the transcript: --resume finds none in another's folder.
      const { account } = accountFor(agent.key, settings);
      if (resumeId && (await claudeFs.exists(transcriptPath(account.configDir ?? `${home()}/.claude`, args.folder, resumeId)))) {
        start.transcriptId = resumeId;
        start.resume = true;
        args = startArguments(agent, { ...given(), settings });
      }
      if (settings.agents.pluginCache) {
        const file = await pluginCacheFile(account);
        if (file) args = startArguments(agent, { ...given(), settings, pluginCacheFile: file });
        else this.error = "The plugin-cache settings file could not be written; started without it.";
      }
      if (start.cancelled) {
        this.pending.delete(agent.key);
        cx.notify();
        return;
      }
      const close = stopCommand(old, row.tab?.id ?? null);
      if (close) run(close.command, close.args);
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
    // A stopped agent's tab still holds the shell Claude left, with what it last printed: a click
    // opens it, as a running agent's row does; its Start button still starts.
    const opens = !offer || (state === "stopped" && Boolean(row.terminal));
    const ink = offer ? t.muted : t.foreground;
    const shown = this.hovered === agent.key;
    const el = this.revealing(rowStyle(h_flex().id(`agent-${agent.key}`), { selected, hover: opens }), agent.key)
      .child(div().w(8).h(8).rounded(4).flex_none().bg(offer ? t.dim : t[DOT[state]] ?? t.unknown))
      .child(div().w(14).flex_none().text_color(ink).child(svg(`mods/backlog-agents/${agent.icon}.svg`).size(14)))
      .child(div().flex_1().truncate().text_color(ink).child(agent.title))
      .when(row.needs, (el) => el.child(this.badge(t)));
    if (offer) {
      return el
        .when(opens, (el) => el.on_click(() => this.open(row)))
        .when(state === "stopped", (el) => el.child(div().flex_none().text_size(11).text_color(t.muted).child("stopped")))
        .child(this.iconButton(`start-${agent.key}`, "play", `Start ${agent.title}`, shown)
          .on_click((_e, cx) => { cx.stop_propagation(); this.start(row, cx); }));
    }
    return el
      .on_click(() => row.terminal && this.open(row))
      .child(div().flex_none().text_size(11).text_color(t.muted).child(tickText({ state, lastTick: row.lastTick, pace: agent.pace, now: this.now })))
      .child(this.iconButton(`stop-${agent.key}`, "stop", `Stop ${agent.title}: closes its tab`, shown)
        .on_click((_e, cx) => { cx.stop_propagation(); this.stop(row); cx.notify(); }));
  }

  // Notes the row the pointer is on, so its icon buttons show. Leaving a row clears only that row:
  // the next one's entry can arrive first.
  revealing(el, key) {
    return el.on_hover((over, cx) => {
      if (!over && this.hovered !== key) return;
      this.hovered = over ? key : null;
      cx.notify();
    });
  }

  // A square Start or Stop button holding its glyph (play.svg, stop.svg beside the mod); its label
  // is the tooltip and what a screen reader says. Not `shown`, it is only transparent: the row keeps
  // its layout and a screen reader still finds it.
  iconButton(id, glyph, label, shown) {
    return button(div().id(id))
      .h(22)
      .w(22)
      .px(0)
      .flex_none()
      .opacity(shown ? 1 : 0)
      .tooltip(label)
      .accessibility_label(label)
      .child(svg(`mods/backlog-agents/${glyph}.svg`).size(12));
  }

  render(_cx) {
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
      .child(this.revealing(sectionHeader(h_flex().id("agents-header")), HEADER)
        .child(div().flex_1().child("2 · AGENTS"))
        .when(needs > 0, (el) => el.child(badge(div()).child(String(needs))))
        .child(div().id("agents-settings").flex_none().p(2).rounded(5).text_color(t.dim).cursor_pointer()
          .opacity(this.hovered === HEADER ? 1 : 0)
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .tooltip("Backlog agents settings")
          .on_click((_e, cx) => {
            cx.stop_propagation();
            setShared(SETTINGS_TAB, { tab: "agents", at: Date.now() });
            run("mod.open", { name: "backlog-area" });
          })
          .child(svg("mods/workspace-chrome/settings.svg").size(12))))
      .child(v_flex().id("agents-rows").flex_1().min_h(0).gap(2).overflow_y_scrollbar()
        .children(rows.map((r) => this.row(t, r, selected !== null && r.terminal?.address === selected))))
      .when(this.error !== null, (el) => el.child(messageStyle(h_flex().mx(8), { marker: div() })
        .child(div().flex_1().min_w(0).child(this.error))));
  }
}
