// The session sidebar (layouts/backlog.json, design artboard SessionSidebar): beside the chat, the
// facts of the session shown there — its Backlog entry with type and status, its branch and
// worktree, its pull request, its task list, how full its context is, and the artifacts it
// published. It follows the session picked in the menu (`backlog.selectedSession`), else the
// focused tab's agent.
//
// The task list, context use, artifacts, branch and worktree come from the session's Claude Code
// transcript (~/.claude/projects/<folder>/<session>.jsonl), read a new part at a time
// (./session.js folds it). The entry, and a pull request the entry names, come from Backlog under
// the Herdr mods grant (read_item, ./backlog.js). props: { contextWindow? } — the tokens a session
// may hold when its model does not say (200k).

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { readFile, readdir, exists } from "fs/promises";
import os from "os";
import { agents, checking, exec, focused, hc, home, panes, props, shared, terminals, theme, window as app } from "herdr";
import { BacklogClient } from "./backlog.js";
import { fonts, palette, sectionHeader } from "./backlog-theme.js";
import {
  SELECTED, contextPercent, emptyFacts, entryView, folderName, followedAddress, foldText, labelledSession, taskLook, worktreeText,
} from "./session.js";

const CLAUDE = `${home()}/.claude`;
// How often the shown session's transcript is looked at, and Backlog's entry re-read.
const TICK_MS = 2_000;
const ENTRY_MS = 30_000;
const IDLE_MS = 15_000;
// A terminal's session is looked up again this often: /clear starts a new transcript.
const LOCATE_MS = 60_000;
// At most this much of a transcript is decoded per tick; a long one catches up over a few ticks.
const CHUNK = 4 * 1024 * 1024;
const PR_URL = /https:\/\/github\.com\/([^/\s)]+\/[^/\s)]+)\/pull\/(\d+)/;

// UTF-8 bytes as a string (this runtime's Buffer can't decode, and there's no TextDecoder).
function utf8(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return decodeURIComponent(escape(bin));
}

// The process tree, parent pid → [{ pid }], as backlog-chat reads it.
async function children() {
  const win = /^win/.test(os.platform());
  const r = win
    ? await exec("powershell", ["-NoProfile", "-Command", "Get-CimInstance Win32_Process | ForEach-Object { '{0}|{1}' -f $_.ProcessId, $_.ParentProcessId }"])
    : await exec("ps", ["-A", "-o", "pid=,ppid="]);
  const map = new Map();
  for (const line of r.stdout.split("\n")) {
    const m = /^(\d+)\D+(\d+)/.exec(line.trim());
    if (m) map.set(Number(m[2]), [...(map.get(Number(m[2])) ?? []), Number(m[1])]);
  }
  return map;
}

// The transcript id of the Claude running under a terminal: its sessions/<pid>.json, found by
// walking the terminal's process tree.
async function sessionUnder(address) {
  const got = await hc(["get", address, "--json"]);
  if (got.code !== 0) return null;
  const shell = JSON.parse(got.stdout)?.pid;
  if (!Number.isFinite(shell)) return null;
  const known = new Set((await readdir(`${CLAUDE}/sessions`).catch(() => [])).filter((f) => f.endsWith(".json")).map((f) => Number(f.slice(0, -5))));
  const tree = known.has(shell) ? null : await children();
  const queue = [shell];
  while (queue.length) {
    const pid = queue.shift();
    if (known.has(pid)) {
      const file = JSON.parse(await readFile(`${CLAUDE}/sessions/${pid}.json`, "utf8"));
      return typeof file?.sessionId === "string" ? file.sessionId : null;
    }
    queue.push(...(tree?.get(pid) ?? []));
  }
  return null;
}

async function transcriptOf(sessionId, cwd) {
  if (cwd) {
    const guess = `${CLAUDE}/projects/${folderName(cwd)}/${sessionId}.jsonl`;
    if (await exists(guess)) return guess;
  }
  for (const dir of await readdir(`${CLAUDE}/projects`).catch(() => [])) {
    const file = `${CLAUDE}/projects/${dir}/${sessionId}.jsonl`;
    if (await exists(file)) return file;
  }
  return null;
}

const failure = (e) => String(e?.message ?? e);

export default class SessionSidebar extends View {
  init(_props, cx) {
    this.backlog = new BacklogClient();
    // The terminal shown and what is known of it: { address, sessionId, locatedAt, file, pos, facts }.
    this.shown = null;
    this.entry = null; // { id, view, pr, at }
    this.problem = null;
    this.busy = false;
    if (checking()) return;
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    cx.timer.after(50, (cx) => this.tick(cx));
  }

  address() {
    const live = new Set(terminals().map((t) => t.address));
    const f = focused();
    const agent = f?.agent ?? (agents().find((a) => a.focused)?.address ?? null);
    return followedAddress(shared(SELECTED), agent, live);
  }

  tick(cx) {
    if (this.busy || app()?.visible === false) return;
    this.busy = true;
    cx.spawn(async (cx) => {
      try {
        if (await this.refresh()) cx.notify();
      } catch (e) {
        this.problem = failure(e);
        cx.notify();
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
    let changed = false;
    if (this.shown?.address !== address) {
      this.shown = { address, sessionId: null, locatedAt: 0, file: null, pos: 0, facts: emptyFacts() };
      this.problem = null;
      changed = true;
    }
    const s = this.shown;
    if (!s.sessionId || Date.now() - s.locatedAt > LOCATE_MS) {
      const terminal = terminals().find((t) => t.address === address);
      const id = labelledSession(terminal) ?? (await sessionUnder(address).catch(() => null));
      s.locatedAt = Date.now();
      if (id !== s.sessionId) {
        Object.assign(s, { sessionId: id, file: null, pos: 0, facts: emptyFacts() });
        changed = true;
      }
      if (!id) {
        if (this.problem === null) changed = true;
        this.problem = "No Claude session runs in this terminal.";
        return changed;
      }
    }
    if (!s.file) {
      const pane = panes().find((p) => p.terminal === address);
      s.file = await transcriptOf(s.sessionId, pane?.cwd ?? null);
      if (!s.file) {
        this.problem = "No transcript yet: the session has not said anything.";
        return true;
      }
    }
    // A whole transcript is read as bytes to find its new part, so an idle session whose herdr
    // state has not changed is read only every IDLE_MS.
    const agent = agents().find((a) => a.address === address);
    const stamp = `${agent?.status ?? "?"}:${agent?.since ?? ""}`;
    if (s.pos > 0 && agent?.status !== "working" && stamp === s.stamp && Date.now() - s.readAt < IDLE_MS) return (await this.readEntry(s.facts.entryId)) || changed;
    s.stamp = stamp;
    s.readAt = Date.now();
    const before = JSON.stringify([s.facts.tasks, s.facts.context, s.facts.artifacts, s.facts.entryId, s.facts.pullRequest, s.facts.cwd, s.facts.branch]);
    const bytes = await readFile(s.file);
    if (bytes.length < s.pos) Object.assign(s, { pos: 0, facts: emptyFacts() });
    const last = bytes.lastIndexOf(10) + 1;
    let end = s.pos + CHUNK < last ? bytes.lastIndexOf(10, s.pos + CHUNK - 1) + 1 : last;
    if (end <= s.pos) end = last;
    if (end > s.pos) {
      foldText(s.facts, utf8(bytes.subarray(s.pos, end)));
      s.pos = end;
    }
    this.problem = null;
    changed = changed || before !== JSON.stringify([s.facts.tasks, s.facts.context, s.facts.artifacts, s.facts.entryId, s.facts.pullRequest, s.facts.cwd, s.facts.branch]);
    return (await this.readEntry(s.facts.entryId)) || changed;
  }

  // The entry through the grant, read again every ENTRY_MS and whenever the session names another.
  async readEntry(id) {
    if (!id) {
      const had = this.entry !== null;
      this.entry = null;
      return had;
    }
    if (this.entry?.id === id && Date.now() - this.entry.at < ENTRY_MS) return false;
    const was = JSON.stringify(this.entry?.view ?? null) + JSON.stringify(this.entry?.pr ?? null);
    try {
      const item = await this.backlog.call("read_item", { id });
      const m = PR_URL.exec(String(item?.markdown ?? ""));
      this.entry = { id, view: entryView(item), pr: m ? { repository: m[1], number: Number(m[2]), url: m[0] } : null, at: Date.now(), error: null };
    } catch (e) {
      this.backlog.forget();
      this.entry = { id, view: this.entry?.id === id ? this.entry.view : null, pr: null, at: Date.now(), error: failure(e) };
    }
    return was !== JSON.stringify(this.entry.view) + JSON.stringify(this.entry.pr) || Boolean(this.entry.error);
  }

  heading(t, text, right = null) {
    return h_flex().items_center().justify_between()
      .child(sectionHeader(div().px(0).py(0), text))
      .when(right !== null, (el) => el.child(div().text_size(12).text_color(t.foreground).child(right)));
  }

  link(t, id, text, url) {
    return div().id(id).truncate().text_color(t.accent).cursor_pointer()
      .hover((s) => s.text_color(t.foreground))
      .tooltip(url)
      .on_click((_e, cx) => cx.open_url(url))
      .child(text);
  }

  chip(text, bg, ink) {
    return div().px(6).py(1).rounded(4).text_size(11).bg(bg).text_color(ink).child(text);
  }

  entrySection(t, facts) {
    const section = v_flex().gap(6).child(this.heading(t, "BACKLOG ENTRY"));
    if (!facts.entryId) return section.child(div().text_size(12).text_color(t.muted).child("No Backlog entry named in this session."));
    const view = this.entry?.id === facts.entryId ? this.entry.view : null;
    if (!view) {
      const said = this.entry?.error ? `Backlog: ${this.entry.error}` : "Reading the entry…";
      return section.child(div().text_size(12).text_color(this.entry?.error ? t.errorText : t.muted).child(said));
    }
    return section
      .child(div().font_semibold().line_height(1.4).child(view.title))
      .child(h_flex().gap(6)
        .when(Boolean(view.type), (el) => el.child(this.chip(view.type, t.info, t.working)))
        .when(Boolean(view.status), (el) => el.child(this.chip(view.status, t.raised, t.muted))));
  }

  environment(t, facts) {
    const pane = panes().find((p) => p.terminal === this.shown?.address);
    const branch = pane?.branch || facts.branch;
    const folder = facts.cwd || pane?.cwd;
    const pr = facts.pullRequest ?? (this.entry?.id === facts.entryId ? this.entry?.pr : null);
    return v_flex().gap(6)
      .child(this.heading(t, "ENVIRONMENT"))
      .child(div().truncate().font_family(fonts.mono).text_size(12).text_color(t.muted).child(branch || "No branch"))
      .when(Boolean(folder), (el) => el.child(div().truncate().text_size(12).text_color(t.muted).tooltip(folder).child(`Worktree · ${worktreeText(folder)}`)))
      .child(pr
        ? this.link(t, "session-pr", `Pull request #${pr.number}`, pr.url).text_size(12)
        : div().text_size(12).text_color(t.muted).child("No pull request yet"));
  }

  tasks(t, facts) {
    const look = {
      done: { ring: t.done, fill: t.done, ink: t.muted },
      now: { ring: t.accent, fill: null, ink: t.foreground },
      todo: { ring: t.strong, fill: null, ink: t.muted },
    };
    return v_flex().gap(8)
      .child(this.heading(t, "TASKS"))
      .when(facts.tasks.length === 0, (el) => el.child(div().text_size(12).text_color(t.muted).child("No task list yet.")))
      .children(facts.tasks.map((task, i) => {
        const l = look[taskLook(task.status)];
        return h_flex().id(`task-${i}`).gap(8).items_start()
          .child(div().w(14).h(14).mt(1).flex_none().rounded(7).border(1.5).border_color(l.ring).when(l.fill !== null, (el) => el.bg(l.fill)))
          .child(div().flex_1().line_height(1.35).text_color(l.ink).child(task.label));
      }));
  }

  context(t, facts) {
    const pct = contextPercent(facts.context, props()?.contextWindow ?? null);
    return v_flex().gap(6)
      .child(this.heading(t, "CONTEXT", pct === null ? "—" : `${pct}%`))
      .child(div().h(6).rounded(3).bg(t.raised)
        .child(div().h(6).rounded(3).w(`${pct ?? 0}%`).bg(pct !== null && pct >= 85 ? t.blocked : t.accent)));
  }

  outputs(t, facts) {
    return v_flex().gap(6)
      .child(this.heading(t, "OUTPUTS"))
      .when(facts.artifacts.length === 0, (el) => el.child(div().text_size(12).text_color(t.muted).child("Nothing published yet.")))
      .children(facts.artifacts.map((a, i) => v_flex().gap(0)
        .child(this.link(t, `artifact-${i}`, a.title, a.url))
        .child(div().text_size(11).text_color(t.muted).child(a.kind))));
  }

  render(_cx) {
    const t = palette(theme());
    const root = v_flex().id("backlog-session").size_full().px(14).py(16).gap(18)
      .bg(t.chrome).font_family(fonts.base).text_size(13).text_color(t.foreground).overflow_y_scrollbar();
    if (!this.shown) return root.child(div().text_size(12).text_color(t.muted).child("Pick a session in the menu, or focus a Claude tab."));
    if (this.problem && !this.shown.file) return root.child(div().text_size(12).text_color(t.muted).child(this.problem));
    const facts = this.shown.facts;
    return root
      .child(this.entrySection(t, facts))
      .child(this.environment(t, facts))
      .child(this.tasks(t, facts))
      .child(this.context(t, facts))
      .child(this.outputs(t, facts))
      .when(Boolean(this.problem), (el) => el.child(div().text_size(11).text_color(t.errorText).child(this.problem)));
  }
}
