// The Projects part of the menu column (layouts/backlog.json, design artboard MenuProjects): one
// folding group per repository, headed by its project-manager row — the repository's
// /loop /backlog-herdr:project-manager tab (local ADR 0080 §2), or Start while none runs and the
// repository is a clone with a GitHub origin; a folder with neither has no such row — then the
// sessions working there, ordered by state the way Shaping orders
// them: needs you, working, idle, done. A plan session (the parent execute-plan starts its entry
// sessions under) is a folding row with a progress bar marked the way Backlog's plan-based task
// list marks it, and under it one row per sub-session in its state. A row carries the needs-you
// badge while herdr reports it blocked or `backlog.needsYou` lists its session, and a click opens
// its tab and selects it in the menu (`backlog.selectedSession`). A right-click on a session, plan
// or sub-session row opens backlog-sessions' session menu; a row marked unread there carries an
// accent dot until it is opened (`backlog.unread`). props: { build?: "release" | "debug", launcher? }.
//
// Sessions come from herdr's live data (terminals(), agents(), spaces()), which re-renders the mod
// on a change. Three things it reads beside them, each cached: the repository a folder belongs to
// (`git rev-parse --git-common-dir`, once per folder), its clone's GitHub owner/name (`git remote
// get-url origin`, once per repository), and a plan's entries from Backlog's
// `get_plan_items` under the Herdr mods grant (./backlog.js, a copy of backlog-queue's), once it
// shows and every POLL_MS after while the window is visible. Without Backlog a plan's bar counts its sub-sessions.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { mkdir } from "fs/promises";
import { agents, appHome, checking, exec, hc, home, layout, openOverlay, props, readTextFile, run, setShared, shared, spaces, terminals, theme, writeTextFile, window as app } from "herdr";
import { launchProfile } from "./agent-settings.js";
import { BacklogClient } from "./backlog.js";
import { badge, button, colors, fonts, message, palette, row as rowStyle, sectionHeader, state } from "./backlog-theme.js";
import { AGENT_LABEL, PENDING_STARTS, UNREAD, cloneFolderOf, errorLineOf, inPlan, pendingPickOf, pendingStarts, pickAfterClaim, startedTerminal, withStarts, withoutStart, groupsOf, managerLabels, managerRowOf, managerStartArguments, managerStopCommand, managerTabName, markedRead, newTranscriptId, ownerNameOf, progressOf, repositoryOf, segmentsOf, toggled, unreadOf } from "./projects.js";

// The session selected in the menu, shared by Shaping, Agents and Projects.
export const SELECTED = "backlog.selectedSession";
// The questions Backlog holds for the person, published by the top bar (backlog-topbar).
const NEEDS_YOU = "backlog.needsYou";
// The mod whose popup is a session row's right-click menu (props.menu), and its height: four items
// and a rule, or Move to Shaping's four prefixes under its way back.
const SESSIONS = "backlog-sessions";
const MENU_W = 210;
const MENU_H = 5 * 31 + 19;
// A plan row or a plan's sub-session: Rename, Mark as unread and Archive, no Move to Shaping.
const PLAN_MENU_H = 3 * 31 + 19;
// The groups and plans folded, kept across window restarts.
const FOLDED = "backlog-projects.folded";
// New folders and plans are looked up every TICK_MS; a plan's entries are read again every POLL_MS.
const TICK_MS = 5_000;
const POLL_MS = 30_000;
const RETRY_MS = 120_000;
// A project manager's Start: its tab is looked for this long, then its agent watched this long to pin it.
const START_MS = 30_000;
const PIN_MS = 120_000;
const DOT = { needs: "blocked", working: "working", starting: "working", idle: "idle", done: "done", ended: "dim" };
// The task list's marks: done green, in a session yellow, ready teal.
const MARK = { done: state.done, inSession: colors.primary, ready: state.working };

// The long-running agents' profile the person set in the Backlog agents settings (auto when
// none is), under the repository's account (else the long-running agents'), with that account's
// plugin-cache settings file when its switch is on (./agent-settings.js).
const managerProfile = (repository) => launchProfile("agents", {
  appHome: appHome(),
  home: home(),
  who: "project-manager",
  repository,
  read: (path) => readTextFile(path),
  write: (path, text, previous) => writeTextFile(path, text, previous),
  mkdir: (folder) => mkdir(folder, { recursive: true }),
});

function readFolded() {
  try {
    const list = JSON.parse(localStorage.getItem(FOLDED) ?? "[]");
    return new Set(Array.isArray(list) ? list : []);
  } catch {
    return new Set();
  }
}


// A session picked in the menu while the Session area shows New session (backlog-sessions) or the
// Notifications page (backlog-notify): the area turns to the chat, where the picked session is
// (backlog-area/buttons.js viewAfterPick).
// The views a pick leaves for the chat (backlog-area/buttons.js LEFT_ON_PICK).
const LEFT_ON_PICK = ["new", "question"];
function showPicked() {
  const find = (node) => (node?.id === "views" ? node : (node?.children ?? []).map(find).find(Boolean));
  if (LEFT_ON_PICK.includes(find(layout())?.active)) run("layout.select", { stack: "views", child: "chat" });
}

export default class Projects extends View {
  init(_props, cx) {
    this.folded = readFolded();
    this.unread = new Set();
    // cwd → the repository git names for it; a cwd being asked is held as null.
    this.repos = new Map();
    // repository name → its clone folder, from git's common dir.
    this.clones = new Map();
    // repository name → its origin's GitHub owner/name, else null; a clone being asked is absent.
    this.origins = new Map();
    // repository name → a project manager's Start in progress:
    // { since, tabs (ids before it), phase: "tab" | "label" | "pin", address, transcriptId, repository }.
    this.pending = new Map();
    this.claiming = false;
    // The New session starts being labelled, by transcript id.
    this.labelling = new Set();
    this.error = null;
    // plan tag → { entries, at }; a tag being read is held with its last answer.
    this.plans = new Map();
    this.client = new BacklogClient(props()?.build);
    this.backlogDown = 0;
    this.polledAt = Date.now();
    if (checking()) return;
    cx.timer.after(0, (cx) => this.tick(cx));
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    cx.timer.every(1_000, (cx) => this.claimStarts(cx));
  }

  // Asks git for the folders not seen yet, and Backlog for the plans not read yet — or for every
  // plan once POLL_MS has passed.
  tick(cx) {
    this.resolveRepos(cx);
    if (app()?.visible === false) return;
    const again = Date.now() - this.polledAt >= POLL_MS;
    if (again) this.polledAt = Date.now();
    this.readPlans(cx, again);
  }

  tabsById() {
    const map = new Map();
    for (const s of spaces()) for (const t of s.tabs ?? []) map.set(t.id, t);
    return map;
  }

  // The repository of a terminal's folder: what git said for it, else its path's own reading.
  repoOf(terminal) {
    const cwd = terminal?.cwd;
    if (!cwd) return null;
    return this.repos.get(cwd) || repositoryOf(cwd);
  }

  // Asks git, once per folder, which clone each live terminal's folder belongs to, and once per
  // clone, its origin's owner/name.
  resolveRepos(cx) {
    for (const t of terminals()) {
      const cwd = t?.cwd;
      if (!cwd || t.state !== "live" || this.repos.has(cwd)) continue;
      this.repos.set(cwd, null);
      cx.spawn(async (cx) => {
        const out = await exec("git", ["-C", cwd, "rev-parse", "--path-format=absolute", "--git-common-dir"], { timeout: 10_000 }).catch(() => null);
        const common = out?.code === 0 ? String(out.stdout ?? "").trim() : null;
        const repo = repositoryOf(cwd, common);
        this.repos.set(cwd, repo);
        const clone = cloneFolderOf(common);
        if (repo && clone && !this.clones.has(repo)) {
          this.clones.set(repo, clone);
          this.resolveOrigin(repo, clone, cx);
        }
        if (repo !== repositoryOf(cwd)) cx.notify();
      });
    }
  }

  // Reads a clone's origin once: its GitHub owner/name, else null.
  resolveOrigin(repo, clone, cx) {
    cx.spawn(async (cx) => {
      const out = await exec("git", ["-C", clone, "remote", "get-url", "origin"], { timeout: 10_000 }).catch(() => null);
      this.origins.set(repo, out?.code === 0 ? ownerNameOf(out.stdout) : null);
      cx.notify();
    });
  }

  groups() {
    const reported = new Map(agents().map((a) => [a.address, a]));
    const tabs = this.tabsById();
    return groupsOf(terminals(), {
      reporting: new Set(reported.keys()),
      waiting: shared(NEEDS_YOU),
      repoOf: (t) => this.repoOf(t),
      info: (t) => {
        const a = reported.get(t.address);
        const tab = tabs.get(a?.tab ?? t.labels?.["herdr.tab"]);
        return { title: a?.tab_name ?? tab?.name ?? null, tab: tab?.id ?? a?.tab ?? null, app: a?.app ?? null, reported: Boolean(a) };
      },
    });
  }

  // Reads each shown plan's entries from Backlog: the first time a tag shows, then every POLL_MS.
  readPlans(cx, again = false) {
    if (checking() || Date.now() < this.backlogDown) return;
    const tags = [];
    for (const g of this.groups()) for (const r of g.rows) if (r.plan?.tag) tags.push(r.plan.tag);
    for (const tag of new Set(tags)) {
      const known = this.plans.get(tag);
      if (known && (known.busy || !again)) continue;
      this.plans.set(tag, { ...(known ?? { entries: null }), busy: true });
      cx.spawn(async (cx) => {
        try {
          const answer = await this.client.call("get_plan_items", { planId: tag });
          this.plans.set(tag, { entries: answer?.entries ?? [], busy: false });
        } catch {
          this.client.forget();
          this.backlogDown = Date.now() + RETRY_MS;
          this.plans.set(tag, { entries: this.plans.get(tag)?.entries ?? null, busy: false });
        }
        cx.notify();
      });
    }
  }

  fold(key) {
    this.folded = toggled(this.folded, key);
    try {
      localStorage.setItem(FOLDED, JSON.stringify([...this.folded]));
    } catch {
      // Kept in memory for this window.
    }
  }

  open(row) {
    setShared(SELECTED, { terminal: row.address, tab: row.tab ?? null, from: "projects" });
    showPicked();
    const marks = markedRead(shared(UNREAD), row.address);
    if (marks) setShared(UNREAD, marks);
    if (row.reported) run("agent.focus", { terminal: row.address });
    else if (row.tab) run("tab.select", { id: row.tab });
  }

  // A session, plan or sub-session row's right-click: the session menu (backlog-sessions) at the
  // pointer, about the row's tab under its own name. The project manager's row opens none.
  menu(row) {
    const tab = row.tab ? this.tabsById().get(row.tab) : null;
    const terminal = terminals().find((t) => t.address === row.address) ?? null;
    const height = !row.tab ? 41 : inPlan(row, terminal) ? PLAN_MENU_H : MENU_H;
    openOverlay({ mod: SESSIONS, kind: "popup", width: MENU_W, height, props: {
      menu: { address: row.address, tab: row.tab ?? null, title: tab?.name || row.title, plan: Boolean(row.plan), from: "projects" },
    } });
  }

  // The unread mark: a small accent dot, set from the session menu, cleared by opening the row.
  unreadDot(t, row) {
    return div().id(`unread-${row.address}`).w(6).h(6).rounded(3).flex_none().bg(t.accent).tooltip("Unread");
  }

  // Opens the repository's project-manager tab in its clone folder, labelled so its group finds it
  // again and pinned once it reports (local ADR 0080 §2). Its owner/name is its origin's, as
  // resolveOrigin cached it.
  startManager(group, cx) {
    const name = group.repository;
    if (this.pending.has(name)) return;
    const folder = this.clones.get(name);
    if (!folder) {
      this.error = { tone: "warning", text: `No clone folder is known for ${name} yet.` };
      return;
    }
    const repository = this.origins.get(name);
    if (!repository) {
      this.error = { tone: "warning", text: `${name} has no GitHub origin to manage.` };
      return;
    }
    this.error = null;
    const start = { since: Date.now(), tabs: new Set(this.tabsById().keys()), phase: "tab", address: null, transcriptId: newTranscriptId(), repository };
    this.pending.set(name, start);
    cx.spawn(async (cx) => {
      const launcher = props()?.launcher ?? `${appHome()}/bin/start-claude.ps1`;
      const { profile, pluginCacheFile, configDir, defaultAccount, warning } = await managerProfile(repository);
      if (warning) this.error = errorLineOf(warning, "warning");
      // Looked for only from here: the tab is requested right after.
      start.tabs = new Set(this.tabsById().keys());
      start.since = Date.now();
      run("tab.new", managerStartArguments({ repository, folder, launcher, transcriptId: start.transcriptId, profile, pluginCacheFile, configDir, defaultAccount }));
      if (!this.claiming) {
        this.claiming = true;
        cx.timer.after(1_000, (cx) => this.claimLoop(cx));
      }
      cx.notify();
    });
  }

  // Stops the group's running project manager: a Start still being claimed is dropped, and its tab
  // closed (terminal killed when the tab is not known), so the row offers Start again.
  stopManager(group) {
    this.error = null;
    this.pending.delete(group.repository);
    const stop = managerStopCommand(group.manager);
    if (stop) run(stop.command, stop.args);
  }

  claimLoop(cx) {
    this.claim(cx);
    if (this.pending.size > 0) cx.timer.after(1_000, (cx) => this.claimLoop(cx));
    else this.claiming = false;
    cx.notify();
  }

  // A Start's tab is the new one named for the project manager: its terminal is labelled, then
  // pinned once its agent reports, as the Agents mod pins its agents.
  claim(cx) {
    const all = terminals();
    const reporting = new Map(agents().map((a) => [a.address, a]));
    const now = Date.now();
    for (const [name, start] of this.pending) {
      if (start.phase === "tab") {
        const tab = [...this.tabsById().values()].find((t) => !start.tabs.has(t.id) && t.name === managerTabName(start.repository));
        const terminal = tab ? all.find((t) => t?.state === "live" && t.labels?.["herdr.tab"] === tab.id && !t.labels?.[AGENT_LABEL]) : null;
        if (!terminal) {
          if (now - start.since > START_MS) {
            this.pending.delete(name);
            this.error = { tone: "error", text: `The project manager for ${name} started, but its terminal was not found to label.` };
          }
          continue;
        }
        start.phase = "label";
        start.address = terminal.address;
        cx.spawn(async (cx) => {
          const labelled = await hc(["label", terminal.address, ...managerLabels(start)]).catch((e) => ({ code: 1, stderr: String(e?.message ?? e) }));
          if (labelled.code === 0) {
            start.phase = "pin";
            this.error = null;
          } else {
            this.pending.delete(name);
            this.error = { tone: "error", text: `Could not label the project manager's terminal ${terminal.address}: ${(labelled.stderr ?? "").trim()}` };
          }
          cx.notify();
        });
      } else if (start.phase === "pin") {
        const reported = reporting.get(start.address);
        if (reported?.pinned || now - start.since > PIN_MS) this.pending.delete(name);
        else if (reported && !(now - (start.pinnedAt ?? 0) < 5_000)) {
          start.pinnedAt = now;
          run("terminal.pin", { terminal: start.address, pinned: true });
        }
      }
    }
  }

  // The New session starts backlog-sessions handed on (`backlog.pendingStarts`): each one's new
  // terminal is labelled with its conversation and selected in the menu, so Backlog lists it and the
  // Session area follows it, whether or not the New session view still shows. One not found within START_MS
  // is dropped with an error line.
  claimStarts(cx) {
    const list = pendingStarts(shared(PENDING_STARTS));
    if (list.length === 0) return;
    const tabs = [...this.tabsById().values()];
    const all = terminals();
    const windows = (app()?.platform ?? "windows") === "windows";
    for (const start of list) {
      if (this.labelling.has(start.transcriptId)) continue;
      // A project manager starting at the same time is never taken for it: without an argv to
      // match, a start waits until none is.
      const terminal = startedTerminal(start, { tabs, terminals: all, windows, fallback: this.pending.size === 0 });
      if (!terminal) {
        if (Date.now() - (start.since || 0) > START_MS) {
          setShared(PENDING_STARTS, withoutStart(shared(PENDING_STARTS), start.transcriptId));
          if (pickAfterClaim(shared(SELECTED), start.transcriptId, null) === null) setShared(SELECTED, null);
          this.error = { tone: "warning", text: "A new session started, but its terminal was not found to label: Backlog may not list it." };
          cx.notify();
        }
        continue;
      }
      this.labelling.add(start.transcriptId);
      cx.spawn(async (cx) => {
        const labelled = await hc(["label", terminal.address, `claude.session=${start.transcriptId}`]).catch((e) => ({ code: 1, stderr: String(e?.message ?? e) }));
        setShared(PENDING_STARTS, withoutStart(shared(PENDING_STARTS), start.transcriptId));
        this.labelling.delete(start.transcriptId);
        // Its terminal is found either way, so the pick moves to it even when the label failed.
        const pick = pickAfterClaim(shared(SELECTED), start.transcriptId, terminal);
        if (pick !== undefined) setShared(SELECTED, pick);
        if (labelled.code === 0) {
          this.error = null;
        } else {
          this.error = { tone: "error", text: `Could not label the new session's terminal ${terminal.address}: ${(labelled.stderr ?? "").trim()}` };
        }
        cx.notify();
      });
    }
  }

  // The groups with the New session starts not claimed yet, each placed by its folder's repository
  // and found by the terminal claimStarts would take for it — or has just labelled, while the
  // start is still listed.
  startsShown(groups, pick) {
    if (pendingStarts(shared(PENDING_STARTS)).length === 0) return { groups, selected: null };
    const tabs = [...this.tabsById().values()];
    const all = terminals();
    const windows = (app()?.platform ?? "windows") === "windows";
    return withStarts(groups, shared(PENDING_STARTS), {
      pick,
      repoOf: (folder) => this.repos.get(folder) || repositoryOf(folder),
      terminalOf: (start) => startedTerminal(start, { tabs, terminals: all, windows, fallback: this.pending.size === 0 })
        ?? all.find((t) => t?.state === "live" && t.labels?.["claude.session"] === start.transcriptId) ?? null,
    });
  }

  // The group's head row: its project manager, opened on a click, or Start while none runs and the
  // repository has a GitHub origin; else no row.
  manager(t, group, selected) {
    if (!managerRowOf(group, this.origins.get(group.repository))) return null;
    const m = group.manager;
    const head = h_flex()
      .id(`manager-${group.repository}`)
      .h(30)
      .pl(28)
      .pr(8)
      .gap(8)
      .items_center()
      .rounded(6);
    if (m && !m.stopped) {
      return head
        .when(m.address === selected, (el) => el.bg(t.selected))
        .hover((s) => s.bg(m.address === selected ? t.selected : t.hover))
        .on_click(() => this.open(m))
        .child(div().w(8).h(8).rounded(4).flex_none().bg(t[DOT[m.state]] ?? t.unknown))
        .child(this.managerIcon(t.foreground))
        .child(div().flex_1().truncate().font_semibold().child("Project manager"))
        .when(m.needs, (el) => el.child(this.badge(t)))
        .child(this.iconButton(`stop-manager-${group.repository}`, svg("mods/backlog-projects/stop.svg").size(12), "Stop the project manager: closes its tab")
          .on_click((_e, cx) => { cx.stop_propagation(); this.stopManager(group); cx.notify(); }));
    }
    const starting = this.pending.has(group.repository);
    return head
      .child(div().w(8).h(8).rounded(4).flex_none().bg(starting ? t.working : t.dim))
      .child(this.managerIcon(t.muted))
      .child(div().flex_1().truncate().text_color(t.muted).child(m && !starting ? "Project manager stopped" : "Project manager"))
      .child(starting
        ? this.iconButton(`start-manager-${group.repository}`, svg("mods/workspace-chrome/spinner.svg").size(12).spin(900), "Starting the project manager")
        : this.iconButton(`start-manager-${group.repository}`, svg("mods/backlog-projects/play.svg").size(12), "Start the project manager")
          .on_click((_e, cx) => { cx.stop_propagation(); this.startManager(group, cx); cx.notify(); }));
  }

  // A square Start or Stop button holding its glyph; its label is the tooltip and what a screen
  // reader says.
  iconButton(id, glyph, label) {
    return button(div().id(id))
      .h(22)
      .w(22)
      .px(0)
      .flex_none()
      .tooltip(label)
      .accessibility_label(label)
      .child(glyph);
  }

  // The project manager's glyph, coloured as its row's title.
  managerIcon(color) {
    return div().w(14).flex_none().text_color(color).child(svg("mods/backlog-projects/clipboard.svg").size(14));
  }

  // The design's needs-you dot: the state colour ringed in its own tint.
  badge(t) {
    return div().w(14).h(14).rounded(7).flex_none().bg(t.blocked).border(3).border_color(t.warning);
  }

  chevron(t, open, color = t.muted) {
    return div().w(12).flex_none().text_color(color).child(svg(`mods/backlog-projects/chevron-${open ? "down" : "right"}.svg`).size(12));
  }

  // A New session start not claimed yet (`backlog.pendingStarts`): its tab's name, Starting…, and
  // the selection while the menu's pick waits on it, so no other row reads as picked meanwhile.
  starting(t, start) {
    return rowStyle(h_flex().id(`starting-${start.key}`), { selected: start.selected, hover: false })
      .h(30)
      .pl(28)
      .child(div().w(8).h(8).rounded(4).flex_none().bg(t.working))
      .child(div().flex_1().truncate().child(start.title))
      .child(div().flex_none().text_size(11).text_color(t.muted).child("Starting…"));
  }

  session(t, row, indent, selected, height = 30) {
    return rowStyle(h_flex().id(`project-${row.address}`), { selected: row.address === selected })
      .h(height)
      .pl(indent)
      .on_click(() => this.open(row))
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.menu(row); })
      .child(div().w(8).h(8).rounded(4).flex_none().bg(t[DOT[row.state]] ?? t.unknown))
      .child(div().flex_1().truncate().text_color(row.state === "ended" ? t.muted : t.foreground).child(row.title))
      .when(this.unread.has(row.address), (el) => el.child(this.unreadDot(t, row)))
      .when(Boolean(row.provider), (el) => el.child(div().flex_none().text_size(10).text_color(t.muted).child(row.provider)))
      .when(row.needs, (el) => el.child(this.badge(t)));
  }

  bar(t, progress) {
    const segments = segmentsOf(progress);
    const used = segments.reduce((n, s) => n + s.part, 0);
    return h_flex()
      .h(4)
      .rounded(2)
      .overflow_hidden()
      .bg(t.background)
      .children(segments.map((s) => div().h(4).flex_basis(0).flex_grow(s.part).bg(MARK[s.mark])))
      .when(used < 1, (el) => el.child(div().h(4).flex_basis(0).flex_grow(1 - used)));
  }

  // A plan card rests on the hover surface, the same colour as selected, so the picked one is
  // outlined in the brand colour; the others keep a border in their own background, so none shifts.
  plan(t, row, selected) {
    const key = `plan:${row.address}`;
    const open = !this.folded.has(key);
    const known = row.plan.tag ? this.plans.get(row.plan.tag) : null;
    const progress = progressOf({ entries: known?.entries ?? null, sessions: row.plan.sessions });
    const picked = row.address === selected;
    const head = v_flex()
      .id(`plan-${row.address}`)
      .gap(6)
      .py(6)
      .pl(28)
      .pr(8)
      .rounded(6)
      .bg(t.hover)
      .border(1)
      .border_color(picked ? colors.primary : t.hover)
      .child(h_flex().gap(8).items_center()
        .child(div().id(`fold-${row.address}`).on_click((_e, cx) => { cx.stop_propagation(); this.fold(key); cx.notify(); }).child(this.chevron(t, open, t.foreground)))
        .child(div().flex_1().truncate().font_semibold().child(row.title))
        .when(this.unread.has(row.address), (el) => el.child(this.unreadDot(t, row)))
        .child(div().flex_none().text_size(11).text_color(t.muted).child(progress.total ? `${progress.done} / ${progress.total}` : ""))
        .when(row.needs, (el) => el.child(this.badge(t))))
      .child(this.bar(t, progress))
      .on_click(() => this.open(row))
      .on_mouse_down("right", (_e, cx) => { cx.stop_propagation(); this.menu(row); });
    const subs = open ? row.plan.sessions.map((s) => this.session(t, s, 48, selected, 28)) : [];
    return [head, ...subs];
  }

  group(t, group, selected) {
    const key = `repo:${group.repository}`;
    const open = !this.folded.has(key);
    const head = h_flex()
      .id(`repo-${group.repository}`)
      .h(30)
      .px(8)
      .gap(8)
      .items_center()
      .rounded(6)
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { this.fold(key); cx.notify(); })
      .child(this.chevron(t, open))
      .child(div().flex_1().truncate().font_semibold().child(group.repository))
      .when(!open && group.needs > 0, (el) => el.child(this.badge(t)))
      .child(div().flex_none().text_size(11).text_color(t.muted).child(String(group.count)));
    if (!open) return [head];
    const manager = this.manager(t, group, selected);
    const starts = (group.starting ?? []).map((s) => this.starting(t, s));
    return [head, ...(manager ? [manager] : []), ...starts, ...group.rows.flatMap((r) => (r.plan ? this.plan(t, r, selected) : [this.session(t, r, 28, selected)]))];
  }

  render(_cx) {
    const t = palette(theme());
    const picked = shared(SELECTED);
    const { groups, selected: started } = this.startsShown(this.groups(), pendingPickOf(picked));
    const selected = picked?.terminal ?? started;
    this.unread = unreadOf(shared(UNREAD));
    const needs = groups.reduce((n, g) => n + g.needs, 0);
    const error = errorLineOf(this.error);
    return v_flex()
      .id("backlog-projects")
      .size_full()
      .px(4)
      .py(4)
      .gap(2)
      .bg(t.chrome)
      .font_family(fonts.base)
      .text_size(13)
      .text_color(t.foreground)
      .child(sectionHeader(h_flex())
        .child(div().flex_1().child("3 · PROJECTS"))
        .when(needs > 0, (el) => el.child(badge(div()).child(String(needs)))))
      .child(v_flex().id("projects-rows").flex_1().min_h(0).gap(2).overflow_y_scrollbar()
        .when(groups.length === 0, (el) => el.child(div().px(8).py(4).text_size(12).text_color(t.muted).child("No sessions running")))
        .children(groups.flatMap((g) => this.group(t, g, selected))))
      .when(error !== null, (el) => el.child(message(h_flex().mx(8), { tone: error.tone, marker: div() })
        .child(div().flex_1().min_w(0).child(error.text))));
  }
}
