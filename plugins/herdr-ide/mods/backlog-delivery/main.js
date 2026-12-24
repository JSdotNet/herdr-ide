// Two tabs of the tool panes (layouts/backlog.json), one mod: props.view "plan" is the Plan tab,
// anything else the Delivery tab. Both follow the session the menu picked (`backlog.selectedSession`),
// else the focused tab's agent.
//
// Delivery (design artboard Delivery): the one delivery run of a task session — a header with its
// title, flow · kind · branch → base, elapsed time and a status chip; the phase stepper in the run's
// engine order, Implement and Review folded into one loop step and Personal Validation a dashed gate;
// and the detail of the step it stands at: who ran it, effort and round, the slices its executions
// name, its latest moves and Open in Backlog. A plan session or a project manager has no run of its
// own here, so the tab reports no content and the header leaves it out.
//
// Plan (design artboard Plan): a plan session's entries from its plan file (./plan-file.js),
// grouped into waves by their `after` edges — name, plan/ branch → base once the entries' pull
// requests name it, when the file was written, the current wave, a status chip, a segmented progress bar with its counts, a callout for each
// entry whose Personal Validation waits on the person, and a row per entry: its state, flow and
// stage, what it waits on and its pull request.
//
// The runs come from the run files on this computer (./runs.js), so both tabs work while the Backlog
// app is closed: a worktree's runs are listed every LIST_MS, and the shown run's files re-read every
// TICK_MS. Neither reads from the Backlog app: ./backlog.js finds whether it is set up, which Open in
// Backlog is drawn by, and sends it the person's Approve on a gate it asks them about. The plan file is as fresh as its last write, so an entry's merged pull request
// or open run counts over it; with no file the tab lists the plan's sessions. A plan's sessions are the
// sub-agents its transcript holds (backlog-desktop execute-plan,
// ~/.claude/projects/<folder>/<session>/subagents/agent-*.meta.json) and the herdr terminals under it
// labelled backlog.entry (backlog-herdr execute-plan); each one's runs are listed every LIST_MS. A
// pull request is `gh pr list --head <branch>` in the worktree, every PR_MS. Nothing without a source
// is drawn: no token counts or pull request checks.

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { readFile, readdir, exists } from "fs/promises";
import os from "os";
import { agents, appHome, checking, exec, focused, hc, home, panes, props, readTextFile, run, settings, setShared, shared, terminals, theme, window as app } from "herdr";
import { BacklogClient } from "./backlog.js";
import { claudeFiles } from "./claude-files.js";
import { openBacklogLink } from "./open-link.js";
import { RunFiles, placesOf } from "./runs.js";
import { design, fonts, message, palette, state as stateColors } from "./backlog-theme.js";
import {
  APPROVAL_SHOWN_MS, SELECTED, agentIdsOf, approvalRoute, approveBlocker, awaitsValidation, claudeFoldersFrom, claudeProjectFolder, currentStepIndex, dueEntries, elapsedOf, entryAgents, entryChildren, executionChips,
  followedAddress, gateCallout, hasContent, labelledSession, ownRun, pickRun, planEntries, pullRequestOf, recentMoves, runLine, runMark, sessionCwd, sessionKind, slicesOf,
  statusChip, stepsOf, worktreeKey,
} from "./delivery.js";
import { MergedEntries, entriesNow, freshnessOf, readPlan } from "./plan-file.js";
import { STATE_WORDS, asksPerson, assignSessions, planItemsOf, planMark, planModel, planName, planSegments, stateTone } from "./plan.js";
import { CONTENT, reported } from "./tool-tabs.js";

// How often the shown run is re-read, and a worktree's run list looked at again.
const TICK_MS = 3_000;
const LIST_MS = 15_000;
// How often a worktree's branch and pull request, and a plan's base branch, are read again.
const PR_MS = 60_000;
// After a refresh fails, the next one waits this long.
const RETRY_MS = 30_000;
// How often whether the Backlog app is set up here is looked at again, for Open in Backlog.
const SETUP_MS = 60_000;
// A plan's sessions whose runs are listed per tick, the rest on later ticks; likewise pull requests.
const ENTRY_LISTS = 3;
// A plan whose transcript has no subagents folder (backlog-herdr's runs its entries as tabs) is
// looked for again only this much later: the look scans every projects folder.
const SUBAGENTS_MISS_MS = 120_000;
// Below this width the Delivery tab stacks its stepper above the detail.
const NARROW = 560;

const failure = (e) => String(e?.message ?? e);
const slash = (path) => String(path).replace(/\\/g, "/");

const files = claudeFiles({ fs: { readdir, readFile, exists }, readTextFile, exec, home: home() });
const runFiles = new RunFiles({ files, exec, home: home() });

// The worktree a folder sits in — a session may have moved into a subfolder — and the clone it
// belongs to: { worktree, clone }, clone null outside git. Held per folder: neither moves.
const placesHeld = new Map();
function placesOfFolder(cwd) {
  if (!placesHeld.has(cwd)) {
    placesHeld.set(cwd, exec("git", ["-C", cwd, "rev-parse", "--path-format=absolute", "--git-common-dir", "--show-toplevel"], { timeout: 10_000 })
      .catch(() => null)
      .then((r) => {
        const got = r?.code === 0 ? placesOf(r.stdout) : { worktree: null, clone: null };
        if (r?.code !== 0) placesHeld.delete(cwd);
        return { worktree: worktreeKey(got.worktree || cwd), clone: got.clone ? worktreeKey(got.clone) : null };
      }));
  }
  return placesHeld.get(cwd);
}

// A session's runs in a worktree, the last updated first.
async function runsOf(cwd, sessionId) {
  const { worktree, clone } = await placesOfFolder(cwd);
  return runFiles.list(worktree, { sessions: sessionId ? [sessionId] : [], clone });
}

// A worktree's branch and its pull request: { branch, pr } — pr null when gh finds none or fails.
async function branchAndPullRequest(worktree) {
  const b = await exec("git", ["-C", worktree, "branch", "--show-current"], { timeout: 10_000 }).catch(() => null);
  const branch = b?.code === 0 ? b.stdout.trim() || null : null;
  if (!branch) return { branch: null, pr: null };
  const out = await exec("gh", ["pr", "list", "--head", branch, "--state", "all", "--limit", "5", "--json", "number,state,isDraft,baseRefName"],
    { cwd: worktree, timeout: 15_000 }).catch(() => null);
  return { branch, pr: out?.code === 0 ? pullRequestOf(out.stdout) : null };
}

// The base branch a checkout's origin points HEAD at, without origin/: the plan's base.
async function defaultBranch(cwd) {
  const r = await exec("git", ["-C", cwd, "symbolic-ref", "--short", "refs/remotes/origin/HEAD"], { timeout: 10_000 }).catch(() => null);
  const ref = r?.code === 0 ? r.stdout.trim() : "";
  return ref ? ref.replace(/^origin\//, "") : null;
}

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

// The Claude sessions a question waits on the person for, published by the top bar (backlog-topbar).
const NEEDS_YOU = "backlog.needsYou";

const sessionBlocked = (entry) => asksPerson(entry, agents(), shared(NEEDS_YOU));

// What Open in Backlog opens (./open-link.js, local ADR 0098 §10): the Sessions surface, where the delivery surface lists every run.
const SESSIONS_LINK = "backlog://window/sessions";

export default class DeliveryTab extends View {
  init(_props, cx) {
    this.view = (props() ?? {}).view === "plan" ? "plan" : "run";
    this.tab = this.view === "plan" ? "plan" : "delivery";
    this.backlog = new BacklogClient();
    // Delivery: { mode: "task", address, cwd, worktree, sessionId, listedAt, run, runs, branch, pr, prAt };
    // Plan: { mode: "plan", address, tag, cwd, sessionId, subagents, metasAt, agentEntries, entries, runs, prs, file, items, fileAt, base, baseAt, key },
    // file as readPlan answers it, null before the first read;
    // neither: { mode: "none", address, reason }.
    this.shown = null;
    this.merged = new MergedEntries();
    // Terminal → when Approve typed into it: its callout reads "Approval sent" for APPROVAL_SHOWN_MS.
    // approveNote: { address, text } — why Approve typed nothing, shown in that callout for a while.
    this.approved = new Map();
    this.approveNote = null;
    this.problem = null;
    this.busy = false;
    this.failedAt = 0;
    // Whether the Backlog app is set up here, which Open in Backlog needs; null until looked at.
    this.setUp = null;
    this.setUpAt = 0;
    this.size = null;
    if (checking()) return;
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    cx.timer.after(50, (cx) => this.tick(cx));
  }

  address() {
    const live = new Set(terminals().map((t) => t.address));
    const agent = focused()?.agent ?? (agents().find((a) => a.focused)?.address ?? null);
    return followedAddress(shared(SELECTED), agent, live);
  }

  width() { return (this.size?.width ?? 0) / (Number(settings()?.zoom) || 1); }

  tick(cx) {
    if (this.busy || app()?.visible === false || Date.now() - this.failedAt < RETRY_MS) return;
    this.busy = true;
    cx.spawn(async (cx) => {
      try {
        if (await this.refresh()) cx.notify();
        if (await this.lookForBacklog()) cx.notify();
        this.failedAt = 0;
        this.report();
      } catch (e) {
        this.failedAt = Date.now();
        const was = this.problem;
        this.problem = failure(e);
        if (was !== this.problem) cx.notify();
      } finally {
        this.busy = false;
      }
    });
  }

  // Looks whether the Backlog app is set up; answers whether that changed.
  async lookForBacklog() {
    if (Date.now() - this.setUpAt < SETUP_MS) return false;
    this.setUpAt = Date.now();
    const was = this.setUp;
    this.setUp = await this.backlog.locate().then(() => true, () => false);
    return was !== this.setUp;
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
    const cwd = sessionCwd(panes().find((p) => p.terminal === address)?.cwd ?? null, terminal);
    const sessionId = labelledSession(terminal);
    if (this.view === "plan") {
      if (kind.kind === "plan") return this.refreshPlan(address, kind.tag, cwd, sessionId, children);
      return this.none(address, kind.kind === "manager"
        ? "A project manager runs no plan here — pick one of its plan sessions."
        : "This session runs no plan — its run is on the Delivery tab.");
    }
    if (kind.kind === "manager") return this.none(address, "A project manager runs no delivery flow — pick one of its sessions to see its run.");
    if (kind.kind === "plan") return this.none(address, "A plan session runs its entries' flows — see the Plan tab, or pick an entry.");
    return this.refreshTask(address, cwd, sessionId);
  }

  none(address, reason) {
    const changed = this.shown?.mode !== "none" || this.shown.address !== address || this.shown.reason !== reason;
    if (changed) this.shown = { mode: "none", address, reason };
    this.problem = null;
    return changed;
  }

  // A task session's run; answers whether anything shown changed.
  async refreshTask(address, cwd, sessionId) {
    let changed = false;
    if (this.shown?.mode !== "task" || this.shown.address !== address || this.shown.cwd !== cwd || this.shown.sessionId !== sessionId) {
      this.shown = { mode: "task", address, cwd, worktree: cwd ? (await placesOfFolder(cwd)).worktree : null, sessionId, listedAt: 0, run: null, runs: undefined, branch: null, pr: null, prAt: 0 };
      this.problem = null;
      changed = true;
    }
    const s = this.shown;
    if (!s.worktree) return changed;
    const before = JSON.stringify([s.run, s.branch, s.pr]);
    let fresh = null;
    let picked = s.run;
    if (s.run && Date.now() - s.listedAt <= LIST_MS) {
      fresh = await runFiles.again(s.run);
      // The run is gone: keep what is shown until the list is read again.
      if (!fresh) s.listedAt = 0;
    }
    if (!fresh && Date.now() - s.listedAt > LIST_MS) {
      s.runs = await runsOf(s.cwd, s.sessionId);
      s.listedAt = Date.now();
      fresh = ownRun(s.runs, s.sessionId);
      picked = fresh;
    }
    // The pick moved while the files or git answered: that answer belongs to a session no longer shown.
    const stale = () => this.shown !== s || this.address() !== address;
    if (stale()) return false;
    if (fresh || !picked) s.run = fresh;
    if (Date.now() - s.prAt > PR_MS) {
      s.prAt = Date.now();
      const got = await branchAndPullRequest(s.worktree);
      if (stale()) return false;
      s.branch = got.branch;
      s.pr = got.pr;
    }
    const hadProblem = this.problem !== null;
    this.problem = null;
    return changed || hadProblem || before !== JSON.stringify([s.run, s.branch, s.pr]);
  }

  // A plan's items, sessions, their runs and pull requests; answers whether anything shown changed.
  async refreshPlan(address, tag, cwd, sessionId, children) {
    let changed = false;
    if (this.shown?.mode !== "plan" || this.shown.address !== address || this.shown.sessionId !== sessionId) {
      this.shown = { mode: "plan", address, tag, cwd, sessionId, subagents: null, metasAt: 0, agentEntries: [], entries: [], runs: new Map(), prs: new Map(), file: null, items: [], fileAt: 0, base: null, baseAt: 0, key: null };
      this.problem = null;
      changed = true;
    }
    const s = this.shown;
    // The pick moved while a file or git answered: that answer belongs to a plan no longer shown.
    const stale = () => this.shown !== s || this.address() !== address;
    if (tag && tag !== s.tag) Object.assign(s, { tag, fileAt: 0 });
    if (Date.now() - s.fileAt > LIST_MS) {
      const file = await readPlan(files, appHome(), s.tag);
      if (stale()) return false;
      Object.assign(s, { file, items: planItemsOf(file.entries), fileAt: Date.now() });
    }
    if (cwd && !s.base && Date.now() - s.baseAt > PR_MS) {
      s.baseAt = Date.now();
      s.base = await defaultBranch(cwd);
      if (stale()) return false;
    }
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
    for (const key of dueEntries(s.entries, s.runs, Date.now(), LIST_MS, ENTRY_LISTS)) {
      const e = s.entries.find((x) => x.key === key);
      const runs = await runsOf(e.worktree, e.sessionId ?? sessionId);
      if (stale()) return false;
      const r = s.runs.get(key);
      r.listedAt = Date.now();
      r.run = pickRun(runs, e.sessionId ?? sessionId);
    }
    // Pull requests: a merged one is settled; the rest are read again every PR_MS, a few per tick.
    const duePrs = s.entries
      .filter((e) => { const p = s.prs.get(e.key); return !(p?.pr?.state === "MERGED") && Date.now() - (p?.at ?? 0) > PR_MS; })
      .slice(0, ENTRY_LISTS);
    for (const e of duePrs) {
      const got = await branchAndPullRequest(e.worktree);
      if (stale()) return false;
      s.prs.set(e.key, { at: Date.now(), pr: got.pr });
    }
    for (const [id, session] of assignSessions(s.items, this.sessions())) if (session.pr?.state === "MERGED") this.merged.add(s.tag, id);
    s.items = entriesNow(s.items, (e) => ({ merged: this.merged.has(s.tag, e.id), open: false }));
    const key = JSON.stringify([s.tag, s.items, freshnessOf(s.file), s.base, s.entries.map((e) => [e.key, s.runs.get(e.key)?.run, s.prs.get(e.key)?.pr ?? null, sessionBlocked(e)])]);
    const problemMoved = this.problem !== s.file.problem;
    this.problem = s.file.problem;
    const moved = key !== s.key;
    s.key = key;
    return changed || problemMoved || moved;
  }

  // The plan's sessions with their run, their pull request and whether they wait on the person, as
  // plan.js planModel reads them.
  sessions() {
    const s = this.shown;
    return s.entries.map((e) => ({ ...e, run: s.runs.get(e.key)?.run ?? null, pr: s.prs.get(e.key)?.pr ?? null, blocked: sessionBlocked(e) }));
  }

  // The plan as drawn: from its file's items, else — no file, or one that cannot be read — one row
  // per session found, all in one wave.
  model() {
    const s = this.shown;
    const items = s.items.length ? s.items : s.entries.map((e) => ({ id: e.key, title: e.description, status: "", type: "prompt", effort: null, after: [] }));
    const sessions = s.items.length ? this.sessions() : this.sessions().map((e) => ({ ...e, entryId: e.key }));
    return planModel(items, sessions);
  }

  // Tells the Tool panes header whether this tab has content for the session followed
  // (backlog.toolContent, ./tool-tabs.js) and what its title carries: the Delivery tab a run of its
  // worktree that names it, with a live dot while it runs; the Plan tab a plan with items or
  // sessions, or a file it says is unreadable, with done/total. The Plan tab is unknown until the plan
  // file and the plan's transcript are looked for.
  report() {
    const s = this.shown;
    if (!s) return;
    let has;
    let mark = null;
    if (s.mode === "none") has = false;
    else if (s.mode === "plan") {
      const any = s.items.length > 0 || s.entries.length > 0;
      has = any || s.file?.problem ? true : s.file === null ? null : false;
      if (any) mark = planMark(this.model());
    } else {
      has = !s.worktree ? false : hasContent(s.runs, s.sessionId);
      mark = runMark(s.run);
    }
    const next = reported(shared(CONTENT), this.tab, s.address, has, Date.now(), mark);
    if (next) setShared(CONTENT, next);
  }

  // --- drawing

  chip(t, id, text, tone = null) {
    const ink = tone ? stateColors[tone] ?? t.muted : t.muted;
    return div().id(id).flex_none().px(7).py(1).rounded_full().border(1).border_color(tone ? ink : t.border)
      .text_size(11).text_color(tone ? ink : t.muted).child(text);
  }

  dot(color, size = 8) { return div().size(size).flex_none().rounded_full().bg(color); }

  label(t, text) { return div().text_size(design.labelSize).font_semibold().text_color(t.muted).child(text.toUpperCase()); }

  problemStrip(t, el) {
    return el.when(Boolean(this.problem), (box) => box.child(message(h_flex().mx(16).mb(8), { marker: div() })
      .child(div().flex_1().min_w(0).child(this.problem))));
  }

  render(_cx) {
    const t = palette(theme());
    const root = v_flex().id(`backlog-${this.tab}`).size_full().bg(t.background).font_family(fonts.base).text_size(13).text_color(t.foreground)
      .on_size_change((size, cx) => { if (Math.abs((size?.width ?? 0) - (this.size?.width ?? 0)) > 1) { this.size = size; cx.notify(); } });
    const say = (text, color = t.muted) => root.child(div().px(16).py(14).text_size(12).text_color(color).child(text));
    if (!this.shown) return say(this.view === "plan" ? "Pick a plan session in the menu." : "Pick a session in the menu, or focus a Claude tab.");
    if (this.shown.mode === "none") return say(this.shown.reason);
    if (this.shown.mode === "plan") return this.plan(t, root, say);
    const r = this.shown.run;
    if (!r) {
      if (this.problem) return root.child(message(h_flex().mx(16).my(14), { marker: div() })
        .child(div().flex_1().min_w(0).child(this.problem)));
      if (!this.shown.worktree) return say("This terminal has no working folder.");
      return say(this.shown.sessionId ? "This session runs no delivery flow." : "This terminal's Claude session is not known, so its delivery run cannot be found.");
    }
    return this.problemStrip(t, this.runView(t, root, r));
  }

  // The run's header, stepper and detail; the stepper beside the detail, or above it when narrow.
  runView(t, root, r) {
    const s = this.shown;
    const chip = statusChip(r, s.pr);
    const elapsed = elapsedOf(r);
    const steps = stepsOf(r, s.pr);
    const at = currentStepIndex(steps);
    const narrow = this.size ? this.width() < NARROW : false;
    const header = h_flex().id("run-head").flex_none().px(16).pt(14).pb(12).gap(12).items_start().flex_wrap().border_b(1).border_color(t.border)
      .child(v_flex().flex_1().min_w(0).gap(4)
        .child(div().font_family(fonts.heading).font_semibold().text_size(design.headingSize).truncate().child(r.title ?? "Delivery run"))
        .child(div().font_family(fonts.mono).text_size(12).text_color(t.muted).truncate().child(runLine(r, s.branch, s.pr?.base ?? null))))
      .child(h_flex().flex_none().gap(6).items_center()
        .when(Boolean(elapsed), (el) => el.child(this.chip(t, "run-elapsed", `${elapsed} elapsed`)))
        .when(Boolean(chip), (el) => el.child(this.chip(t, "run-status", chip.label, chip.tone))));
    const stepper = v_flex().id("run-steps").flex_none().px(8).py(10).gap(1)
      .when(!narrow, (el) => el.w(220).border_r(1).border_color(t.border).overflow_y_scrollbar())
      .when(narrow, (el) => el.border_b(1).border_color(t.border))
      .children(steps.map((step, i) => this.step(t, step, i, i === at)));
    const detail = this.detail(t, r, steps[at] ?? null, at === steps.length - 1);
    const body = narrow
      ? v_flex().id("run-body").flex_1().min_h(0).overflow_y_scrollbar().child(stepper).child(detail)
      : h_flex().id("run-body").flex_1().min_h(0).items_start().child(stepper).child(detail.flex_1().min_w(0).h_full().overflow_y_scrollbar());
    return root.child(header).child(body);
  }

  // One row of the stepper: its check, name and note; the current step edged in its state colour,
  // Personal Validation a dashed square in the needs-you colour.
  step(t, step, i, current) {
    const tone = step.mark === "done" || step.mark === "skipped" ? stateColors.done
      : step.mark === "needs" ? stateColors.needsYou
        : step.mark === "active" ? stateColors.working : null;
    const gateInk = step.gate && step.mark !== "done" && step.mark !== "skipped" ? stateColors.needsYou : null;
    const ink = gateInk ?? (step.mark === "todo" ? t.muted : t.foreground);
    let check = div().size(14).flex_none().flex().items_center().justify_center().text_size(10);
    if (step.gate && (step.mark === "todo" || step.mark === "active" || step.mark === "needs")) check = check.rounded(3).border(1).border_dashed().border_color(stateColors.needsYou);
    else if (step.mark === "done") check = check.rounded_full().bg(stateColors.done).text_color(t.background).child("✓");
    else if (step.mark === "skipped") check = check.rounded_full().border(1).border_color(stateColors.done).text_color(stateColors.done).child("–");
    else if (step.mark === "active") check = check.rounded_full().border(2).border_color(stateColors.working);
    else check = check.rounded_full().border(1).border_color(t.border);
    const name = div().flex_1().min_w(0).truncate().child(step.name);
    return h_flex().id(`step-${i}`).h(28).px(8).gap(8).items_center().rounded(6).text_color(ink)
      .when(current && Boolean(tone), (el) => el.bg(t.chrome).border_l(2).border_color(tone))
      .child(check)
      .child(current ? name.font_medium() : name)
      .when(Boolean(step.meta), (el) => el.child(div().flex_none().font_family(fonts.mono).text_size(11)
        .text_color(step.mark === "active" ? stateColors.working : gateInk ?? t.muted).child(step.meta)));
  }

  // The detail of the step the run stands at: its name, its execution's chips, the slices its
  // executions name, the run's latest moves, and Open in Backlog.
  detail(t, r, step, last = false) {
    const box = v_flex().id("run-detail").px(16).py(14).gap(14);
    if (!step) return box.child(div().text_size(12).text_color(t.muted).child("This run has no stages yet."));
    const live = step.stages.find((m) => m.status === "in_progress" || m.status === "blocked") ?? step.stages[0];
    const chips = executionChips(live);
    const slices = slicesOf(step.stages);
    const moves = recentMoves(r);
    const callout = step.gate ? gateCallout(r, this.shown.pr) : null;
    const heading = step.mark === "needs" ? `${step.name} · waiting on you`
      : step.mark === "done" && last ? `${step.name} · done`
        : step.meta && step.mark === "active" ? `${step.name} · ${step.meta}` : step.name;
    return box
      .child(v_flex().gap(6)
        .child(this.label(t, "Now"))
        .child(div().font_semibold().text_size(15).child(heading))
        .when(chips.length > 0, (el) => el.child(h_flex().flex_wrap().gap(6)
          .children(chips.map((c, i) => this.chip(t, `exec-${i}`, c))))))
      .when(Boolean(callout), (el) => el.child(this.callout(t, callout, this.shown.address, "validate")))
      .when(slices.length > 0, (el) => el.child(v_flex().gap(6)
        .child(this.label(t, "Slices"))
        .children(slices.map((sl, i) => h_flex().id(`slice-${i}`).gap(8).items_center()
          .child(this.dot(stateColors.working))
          .child(div().flex_1().min_w(0).truncate().child(`Slice ${sl.slice}`))
          .when(Boolean(sl.round), (row) => row.child(div().text_size(12).text_color(t.muted).child(`round ${sl.round}`)))))))
      .when(moves.length > 0, (el) => el.child(v_flex().gap(4).pt(12).border_t(1).border_color(t.border)
        .child(this.label(t, "Recent stages"))
        .children(moves.map((m, i) => div().id(`move-${i}`).font_family(fonts.mono).text_size(11).text_color(t.muted)
          .child(`${m.name} · ${m.what}`)))))
      .when(this.setUp === true, (el) => el.child(h_flex().justify_end()
        .child(div().id("open-in-backlog").text_size(12).text_color(t.accent).cursor_pointer().hover((s) => s.opacity(0.85))
          .tooltip("Open the Backlog app's Sessions, where this run is listed")
          .on_click((_e, cx) => this.openInBacklog(cx))
          .child("Open in Backlog"))));
  }

  openInBacklog(cx) {
    cx.spawn(async (cx) => {
      try {
        await openBacklogLink({ exec, platform: os.platform() }, SESSIONS_LINK);
      } catch (e) {
        this.problem = `Not opened in Backlog: ${failure(e)}`;
        cx.notify();
      }
    });
  }

  // A needs-you callout with Approve, which answers the gate (approve()), and an action
  // that focuses the session that asks.
  callout(t, text, address, id, title = null) {
    const live = Boolean(address) && agents().some((a) => a.address === address);
    const sent = live && Date.now() - (this.approved.get(address) ?? -Infinity) < APPROVAL_SHOWN_MS;
    const note = this.approveNote?.address === address ? this.approveNote.text : null;
    return h_flex().id(`callout-${id}`).p(10).gap(10).items_center().rounded(8).border(1).border_color(stateColors.needsYou).bg(t.warning)
      .child(this.dot(stateColors.needsYou))
      .child(div().flex_1().min_w(0).line_height(1.4)
        .when(Boolean(title), (el) => el.child(div().font_semibold().child(title)))
        .child(div().child(text))
        .when(Boolean(note), (el) => el.child(div().text_size(12).text_color(t.muted).child(`Not approved: ${note}`))))
      .when(live, (el) => el.child(div().id(`callout-${id}-approve`).flex_none().px(10).py(4).rounded(6).font_medium()
        .when(sent, (b) => b.text_color(t.muted).child("Approval sent"))
        .when(!sent, (b) => b.bg(stateColors.needsYou).text_color(t.background).cursor_pointer().hover((s) => s.opacity(0.85))
          .tooltip("Approve this run's Personal Validation")
          .on_click((_e, cx) => this.approve(address, cx))
          .child("Approve"))))
      .when(Boolean(address), (el) => el.child(div().id(`callout-${id}-open`).flex_none().text_color(t.accent).font_medium().cursor_pointer()
        .hover((s) => s.opacity(0.85))
        .tooltip("Go to the session that asks")
        .on_click(() => this.openSession(address))
        .child("Open session")));
  }

  // The run of the session at `address`, as shown: the Delivery tab's own, or a plan entry's.
  runAt(address) {
    const s = this.shown;
    if (s?.mode === "task") return s.address === address ? s.run : null;
    const entry = s?.entries?.find((e) => e.address === address);
    return entry ? s.runs.get(entry.key)?.run ?? null : null;
  }

  // Approves the gate the way ./delivery.js approvalRoute says: answers the question Backlog asks, or
  // types the approval into the session's prompt, the way the Chat tab sends a message — only with no
  // box of Claude's open and, but for a gate held in Backlog, only while the session is idle; else it
  // says why and types nothing; a question box
  // (the gate asked with one) opens the session instead, where the person picks the answer.
  approve(address, cx) {
    if (Date.now() - (this.approved.get(address) ?? -Infinity) < APPROVAL_SHOWN_MS) return;
    this.approved.set(address, Date.now());
    const shownRun = this.runAt(address);
    cx.notify();
    cx.timer.after(APPROVAL_SHOWN_MS, (cx) => cx.notify());
    cx.spawn(async (cx) => {
      try {
        // The run as its files hold it now: the one shown may be seconds old and its gate decided since.
        const current = shownRun ? await runFiles.again(shownRun) : null;
        if (!awaitsValidation(current)) throw new Error("the run no longer waits at Personal Validation");
        const status = agents().find((a) => a.address === address)?.status;
        const route = approvalRoute(status, current);
        if (route.via === "backlog") {
          // A listener that moved is looked for again on the next press.
          await this.backlog.call("answer_question", route.args).catch((e) => { this.backlog.forget(); throw e; });
          return;
        }
        const read = await hc(["read", address]).catch(() => null);
        const blocker = approveBlocker(status, read && !read.code ? read.stdout ?? "" : null, route.midTurn);
        // A question box is answered in the session: take the person there.
        if (blocker?.box) this.openSession(address);
        if (blocker) throw new Error(blocker.why);
        const r = await hc(["send", address, route.text]);
        if (r?.code) throw new Error((r.stderr || "hc send failed").trim());
      } catch (e) {
        this.approved.delete(address);
        const note = { address, text: failure(e) };
        this.approveNote = note;
        cx.timer.after(8000, (cx) => { if (this.approveNote === note) { this.approveNote = null; cx.notify(); } });
      }
      cx.notify();
    });
  }

  // Opens a session the way a pick in the menu does (backlog-agents open()): it becomes
  // `backlog.selectedSession`, so the menu marks it, and its terminal takes focus.
  openSession(address) {
    const tab = agents().find((a) => a.address === address)?.tab ?? null;
    setShared(SELECTED, { terminal: address, tab, from: "plan" });
    run("agent.focus", { terminal: address });
  }

  // The Plan tab.
  plan(t, root, say) {
    const s = this.shown;
    const m = this.model();
    if (m.total === 0 && m.others.length === 0) {
      if (this.problem) return root.child(message(h_flex().mx(16).my(14), { marker: div() })
        .child(div().flex_1().min_w(0).child(this.problem)));
      return say(s.file?.state === "read" ? "This plan's file lists no entries, and none of its sessions has started." : "No plan file yet, and none of this plan's sessions has started.");
    }
    const name = planName(s.tag) ?? "Plan";
    const where = m.integration ? `${m.integration}${s.base ? ` → ${s.base}` : ""}` : null;
    const segments = planSegments(m.counts, m.total);
    const header = h_flex().id("plan-head").gap(12).items_start().flex_wrap()
      .child(v_flex().flex_1().min_w(0).gap(4)
        .child(div().font_family(fonts.heading).font_semibold().text_size(design.headingSize).truncate().child(name))
        .when(Boolean(where), (el) => el.child(div().font_family(fonts.mono).text_size(12).text_color(t.muted).truncate().child(where)))
        .when(Boolean(s.file) && !s.file.problem, (el) => el.child(div().id("plan-freshness").text_size(12).text_color(t.muted).truncate().child(freshnessOf(s.file)))))
      .child(h_flex().flex_none().gap(6).items_center()
        .when(m.waveCount > 1 && m.current != null, (el) => el.child(this.chip(t, "plan-wave", `Wave ${m.current} of ${m.waveCount}`)))
        .child(this.chip(t, "plan-status", m.status.label, m.status.tone)));
    const bar = v_flex().id("plan-progress").gap(8)
      .child(h_flex().h(8).gap(2).rounded(4).overflow_hidden()
        .children(segments.map((sg, i) => div().id(`seg-${i}`).h_full().flex_grow(sg.part).flex_basis(0).bg(stateColors[sg.tone]))))
      .child(h_flex().flex_wrap().gap(14).text_size(12).text_color(t.muted)
        .children(["done", "working", "needs", "waiting"].filter((k) => m.counts[k] > 0).map((k) => h_flex().id(`legend-${k}`).gap(6).items_center()
          .child(this.dot(stateColors[stateTone(k)]))
          .child(`${m.counts[k]} ${STATE_WORDS[k]}`))));
    const callouts = m.needs.map((row, i) => this.callout(t,
      `waits on Personal Validation${row.pr ? ` — ${row.pr.text} is ready to try` : ""}.`, row.address, `needs-${i}`, row.title));
    const list = v_flex().id("plan-waves").gap(4)
      .children(m.waves.flatMap((w) => [
        div().id(`wave-${w.wave}`).px(10).pt(w.wave === m.waves[0].wave ? 0 : 8).child(this.label(t, m.waveCount > 1 ? w.label : "Entries")),
        ...w.rows.map((row, i) => this.entryRow(t, row, `${w.wave}-${i}`, w.wave === m.current)),
      ]))
      .when(m.others.length > 0, (el) => el
        .child(div().id("wave-others").px(10).pt(8).child(this.label(t, "Other sessions")))
        .children(m.others.map((row, i) => this.entryRow(t, row, `other-${i}`, false))));
    return this.problemStrip(t, root.child(v_flex().id("plan-body").flex_1().min_h(0).overflow_y_scrollbar().p(16).gap(16)
      .child(header).child(bar).children(callouts).child(list)));
  }

  // One entry: its state dot, title, line and pull request. Display only: the menu, or a callout's
  // Open session, moves to a session, so a click here never pulls focus away from the menu's pick.
  entryRow(t, row, id, raised) {
    const color = stateColors[row.tone] ?? stateColors.idle;
    const queued = row.queued;
    return h_flex().id(`entry-${id}`).px(10).py(8).gap(10).items_start().rounded(8)
      .when(raised && !queued, (el) => el.bg(t.chrome))
      .child(div().pt(5).child(this.dot(color)))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().truncate().text_color(queued ? t.muted : t.foreground).child(row.title))
        .when(Boolean(row.line), (el) => el.child(div().text_size(12).text_color(t.muted).truncate().child(row.line))))
      .child(div().flex_none().font_family(row.pr ? fonts.mono : fonts.base).text_size(12)
        .text_color(row.pr ? stateColors[row.pr.tone] ?? t.muted : t.muted)
        .child(row.pr ? row.pr.text : queued ? "queued" : ""));
  }
}
