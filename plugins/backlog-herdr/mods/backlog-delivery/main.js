// The Delivery tab of the tool panes (layouts/backlog.json, design artboard Delivery): the delivery
// run of the session the menu picked (`backlog.selectedSession`), else of the focused tab's agent —
// its stages in order, each done, waiting or to do, and a highlighted card while its Personal
// Validation waits on the person. A plan session lists its entries instead — one row each with its
// run's status, current stage and whether Personal Validation waits; a click opens that entry's
// stages. A project manager runs no flow, and the tab says so.
//
// The run comes from Backlog's delivery surface under the Herdr mods grant (./backlog.js):
// list_runs for the terminal's worktree finds it, get_run re-reads it every few seconds so a stage
// that moves redraws the tab. ./delivery.js picks the run and reads its stages.
//
// A plan's entries are the sub-agents its transcript holds (backlog-desktop execute-plan,
// ~/.claude/projects/<folder>/<session>/subagents/agent-*.meta.json) and the herdr terminals under
// it labelled backlog.entry (backlog-herdr execute-plan); each entry's run is list_runs on its
// worktree, re-read every LIST_MS, the opened one every TICK_MS.

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { readFile, readdir, exists } from "fs/promises";
import { agents, appHome, checking, exec, focused, home, panes, run, setShared, shared, terminals, theme, window as app } from "herdr";
import { BacklogClient } from "./backlog.js";
import { design, fonts, message, palette } from "./backlog-theme.js";
import {
  SELECTED, agentIdsOf, claudeFoldersFrom, claudeProjectFolder, dueEntries, entryAgents, entryChildren, entryRow, followedAddress, labelledSession, pickRun,
  planEntries, rereads, runView, sessionCwd, sessionKind, worktreeKey, hasContent,
} from "./delivery.js";
import { CONTENT, reported } from "./tool-tabs.js";

// How often the shown run is re-read, and the worktree's run list looked at again.
const TICK_MS = 3_000;
const LIST_MS = 15_000;
// After Backlog fails to answer, it is asked again only this much later: each try may start the
// token helper.
const RETRY_MS = 30_000;
// A plan's entries whose runs are listed per tick, the rest on later ticks.
const ENTRY_LISTS = 3;
// A plan whose transcript has no subagents folder (backlog-herdr's runs its entries as tabs) is
// looked for again only this much later: the look scans every projects folder.
const SUBAGENTS_MISS_MS = 120_000;

const failure = (e) => String(e?.message ?? e);

// The worktree a folder sits in: a session may have moved into a subfolder.
async function worktreeOf(cwd) {
  const r = await exec("git", ["-C", cwd, "rev-parse", "--show-toplevel"], { timeout: 10_000 }).catch(() => null);
  const top = r?.code === 0 ? r.stdout.trim() : "";
  return worktreeKey(top || cwd);
}

const slash = (path) => String(path).replace(/\\/g, "/");

// The Claude folders — ~/.claude and every account's — from herdr's agent settings, read again at
// most every 30 s.
let claudeHeld = null;
async function claudeFolders() {
  if (claudeHeld && Date.now() - claudeHeld.at < 30_000) return claudeHeld.folders;
  const text = await readFile(`${slash(appHome())}/backlog/agent-settings.json`, "utf8").catch(() => null);
  claudeHeld = { at: Date.now(), folders: claudeFoldersFrom(text, home()) };
  return claudeHeld.folders;
}

// The subagents folder of a session's transcript, under whichever Claude folder it ran in: in the
// projects folder Claude names after its working folder, else in whichever holds the session.
async function subagentsOf(cwd, sessionId) {
  const roots = (await claudeFolders()).map((f) => `${f}/projects`);
  if (cwd) {
    for (const root of roots) {
      const guess = `${root}/${claudeProjectFolder(cwd)}/${sessionId}/subagents`;
      if (await exists(guess)) return guess;
    }
  }
  for (const root of roots) {
    for (const dir of await readdir(root).catch(() => [])) {
      const folder = `${root}/${dir}/${sessionId}/subagents`;
      if (await exists(folder)) return folder;
    }
  }
  return null;
}

// The meta files of a subagents folder: [{ id, meta }], an unreadable one skipped.
async function agentMetas(folder) {
  const ids = agentIdsOf(await readdir(folder).catch(() => []));
  const metas = [];
  for (const id of ids) {
    const text = await readFile(`${folder}/agent-${id}.meta.json`, "utf8").catch(() => null);
    try { metas.push({ id, meta: text ? JSON.parse(text) : null }); } catch { /* half-written: next read */ }
  }
  return metas;
}

// The title a terminal's tab or Claude carries that names a plan, if any.
const planTitle = (info) => [info?.tab_name, info?.title].find((x) => /:execute-plan/.test(String(x ?? ""))) ?? null;

export default class DeliveryTab extends View {
  init(_props, cx) {
    this.backlog = new BacklogClient();
    // A task: { mode: "task", address, cwd, worktree, sessionId, listedAt, runId, view }; a plan:
    // { mode: "plan", address, tag, cwd, sessionId, subagents, metasAt, agentEntries, entries, runs, opened, key };
    // a project manager: { mode: "manager", address }.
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
    const all = terminals();
    const terminal = all.find((t) => t.address === address);
    const infos = agents();
    const tabNames = new Map(infos.map((a) => [a.address, a.tab_name]));
    const children = entryChildren(all, address, tabNames);
    const kind = sessionKind(terminal, planTitle(infos.find((a) => a.address === address)), children.length);
    if (kind.kind === "manager") {
      const changed = this.shown?.address !== address || this.shown.mode !== "manager";
      if (changed) this.shown = { mode: "manager", address };
      this.problem = null;
      return changed;
    }
    const cwd = sessionCwd(panes().find((p) => p.terminal === address)?.cwd ?? null, terminal);
    const sessionId = labelledSession(terminal);
    if (kind.kind === "plan") return this.refreshPlan(address, kind.tag, cwd, sessionId, children);
    let changed = false;
    if (this.shown?.mode !== "task" || this.shown.address !== address || this.shown.cwd !== cwd || this.shown.sessionId !== sessionId) {
      this.shown = { mode: "task", address, cwd, worktree: cwd ? await worktreeOf(cwd) : null, sessionId, listedAt: 0, runId: null, view: null };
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

  // A plan's entries and their runs; answers whether anything shown changed.
  async refreshPlan(address, tag, cwd, sessionId, children) {
    let changed = false;
    if (this.shown?.mode !== "plan" || this.shown.address !== address || this.shown.sessionId !== sessionId) {
      this.shown = { mode: "plan", address, tag, cwd, sessionId, subagents: null, metasAt: 0, agentEntries: [], entries: [], runs: new Map(), opened: null, key: null };
      this.problem = null;
      changed = true;
    }
    const s = this.shown;
    // The pick moved while Backlog or a file answered: that answer belongs to a plan no longer shown.
    const stale = () => this.shown !== s || this.address() !== address;
    s.tag = tag ?? s.tag;
    // s.subagents: the folder, null while unlooked-for, false after a look found none.
    const wait = s.subagents === false ? SUBAGENTS_MISS_MS : LIST_MS;
    if (sessionId && Date.now() - s.metasAt > wait) {
      s.metasAt = Date.now();
      const folder = s.subagents || await subagentsOf(cwd, sessionId);
      const metas = folder ? await agentMetas(folder) : null;
      if (stale()) return false;
      s.subagents = folder || false;
      if (metas) s.agentEntries = entryAgents(metas);
    }
    s.entries = planEntries(s.agentEntries, children);
    for (const e of s.entries) if (!s.runs.has(e.key)) s.runs.set(e.key, { listedAt: 0, run: null });
    const due = dueEntries(s.entries, s.runs, Date.now(), LIST_MS, ENTRY_LISTS);
    for (const key of due) {
      const e = s.entries.find((x) => x.key === key);
      const listed = await this.backlog.call("list_runs", { worktree: e.worktree });
      if (stale()) return false;
      const r = s.runs.get(key);
      r.listedAt = Date.now();
      r.run = pickRun(listed?.runs, e.sessionId ?? sessionId);
    }
    const opened = s.entries.find((e) => e.key === s.opened);
    const held = opened ? s.runs.get(opened.key) : null;
    if (opened && !due.includes(opened.key) && rereads(opened, held)) {
      const fresh = await this.backlog.call("get_run", { worktree: opened.worktree, runId: held.run.id });
      if (stale()) return false;
      // The run is gone: keep what is shown until the list is read again.
      if (fresh) held.run = fresh;
      else held.listedAt = 0;
    }
    const openRun = held?.run ?? null;
    const key = JSON.stringify([s.tag, s.entries.map((e) => entryRow(e, s.runs.get(e.key)?.run).key), s.opened, runView(openRun)?.key ?? null]);
    const hadProblem = this.problem !== null;
    this.problem = null;
    const moved = key !== s.key;
    s.key = key;
    return changed || hadProblem || moved;
  }

  // Tells the Tool panes header whether this tab has content for the session followed
  // (backlog.toolContent, ./tool-tabs.js): a run of its worktree that names it; none when it has no
  // worktree; unknown until list_runs answers.
  report() {
    const s = this.shown;
    if (!s) return;
    // A project manager runs no flow; a plan has content once it has entries, none when its
    // transcript was looked in and named none.
    let has;
    if (s.mode === "manager") has = false;
    else if (s.mode === "plan") has = s.entries.length > 0 ? true : !s.sessionId || s.metasAt > 0 ? false : null;
    else has = !s.worktree ? false : hasContent(s.runs, s.sessionId);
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

  card(t, address = this.shown?.address) {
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
    if (this.shown.mode === "manager") return say("A project manager runs no delivery flow — pick one of its sessions to see its run.");
    if (this.shown.mode === "plan") return this.plan(t, root, say);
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

  // One entry of a plan: its description, its run's status and stage, and — opened — its stages.
  entry(t, e, i) {
    const s = this.shown;
    const run = s.runs.get(e.key)?.run ?? null;
    const row = entryRow(e, run);
    const open = s.opened === e.key;
    const view = open ? runView(run) : null;
    const line = [row.status, row.stage].filter(Boolean).join(" · ");
    const head = h_flex().id(`entry-${i}`).px(16).py(10).gap(10).items_center().cursor_pointer()
      .hover((el) => el.bg(t.hover))
      .on_click((_e, cx) => { s.opened = open ? null : e.key; cx.notify(); })
      .child(div().w(10).flex_none().text_color(t.muted).child(open ? "▾" : "▸"))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().font_medium().truncate().child(row.description))
        .child(div().text_size(12).text_color(t.muted).truncate().child(line)))
      .when(row.waits, (el) => el.child(div().flex_none().px(8).py(2).rounded(6).border(1).border_color(t.blocked).bg(t.warning)
        .text_size(12).child("waits on you")));
    return v_flex().id(`entry-box-${i}`).border_b(1).border_color(t.border)
      .child(head)
      .when(open && !view, (el) => el.child(div().px(42).pb(10).text_size(12).text_color(t.muted)
        .child(run ? "This run has no stages yet." : "No delivery run in this entry's worktree yet.")))
      .when(Boolean(view), (el) => el
        .child(v_flex().px(16).pl(42).pt(4)
          .when(Boolean(view.sub), (box) => box.child(div().pb(8).text_size(12).text_color(t.muted).child(view.sub)))
          .children(view.stages.map((st, j) => this.stage(t, st, j, j === view.stages.length - 1))))
        .when(view.waits, (box) => box.child(this.card(t, e.address ?? s.address))));
  }

  plan(t, root, say) {
    const s = this.shown;
    if (s.entries.length === 0) {
      if (this.problem) return root.child(message(h_flex().mx(16).my(14), { marker: div() })
        .child(div().flex_1().min_w(0).child(`Backlog: ${this.problem}`)));
      return say("No entries of this plan have started yet.");
    }
    const n = s.entries.length;
    return root
      .child(v_flex().px(16).py(14).gap(6).border_b(1).border_color(t.border)
        .child(div().font_family(fonts.heading).font_semibold().text_size(design.headingSize).truncate().child(`Plan ${s.tag ?? ""}`.trim()))
        .child(div().text_size(12).text_color(t.muted).child(`${n} ${n === 1 ? "entry" : "entries"} · pick one to see its stages`)))
      .child(v_flex().id("entries").flex_1().overflow_y_scrollbar()
        .children(s.entries.map((e, i) => this.entry(t, e, i))))
      .when(Boolean(this.problem), (el) => el.child(message(h_flex().mx(16).mb(8), { marker: div() })
        .child(div().flex_1().min_w(0).child(this.problem))));
  }
}
