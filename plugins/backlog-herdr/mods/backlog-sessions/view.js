// The New session view: the Session area's third view (layouts/backlog.json, the `views` stack's
// `new` child), shown by the Menu header's + and the palette's "New session" (both backlog-area's).
// Picking a session in the menu while it shows turns the area to the chat (Shaping, Agents, Projects).
// Claude Desktop's New session screen. No dialog: the area itself becomes it.
//
// - Middle: the project select, where Claude works. Backlog's repositories first, from the
//   listener's list_repositories under the Herdr mods grant (./backlog.js, backlog-queue's copy): by
//   alias, owner/name beside, the clone folder the value, archived ones and those with no clone left
//   out; then the folders picked with Browse… and the recent starts (this mod's localStorage) that
//   are not a repository's clone; then Browse… (herdr's pickFolder). The chosen one carries a check;
//   the last folder used is chosen while it is offered, else the first repository. When Backlog
//   cannot be read, or offers no repository with a clone, the clones of the live sessions' folders
//   (git's common dir, as backlog-projects reads it), those folders and the recent starts stand in.
// - Bottom, where the chat's composer sits: one box, "Describe a task or ask a question" (Enter
//   starts, Shift+Enter a new line), and under it the chips: the folder, Worktree (a folder inside
//   a clone), the model and effort, the permission mode. Each opens a small dropdown on its chip.
//
// The first message names the tab (./sessions.js sessionNameFrom, a Shaping prefix kept) and, with
// Worktree on, the branch: `git -C <clone> worktree add -b <branch> <root>/<repository>/<slug>`
// first, `<root>` being BACKLOG_HERDR_WORKTREES or else D:/worktrees/herdr.
//
// The box has the chat's composer helpers (./composer.js, ./skills.js and ./commands.js, backlog-chat's
// files byte for byte): a "/" at a word start opens the / menu over Claude's commands and the skills
// found on disk for the chosen folder (a new session has no transcript to list them), read off
// the UI thread once per folder, again when the folder changes or "+" opens, never while
// `herdr-app check` loads the mod. ↑/↓ move and scroll it, Tab, Enter or a click fills the name in,
// Esc closes it (a second Esc leaves the view). The "+" left of the box adds files or photos as
// "@" references, a folder as a removable chip (one `--add-dir` each at the start), opens the
// / menu, or lists the plugins and, one drilled into, their skills.
//
// Start runs `tab.new` in the focused space with the start-claude.ps1 launcher on a conversation
// named up front, the box's text as its first message, hands the start on as
// `backlog.pendingStarts` (backlog-projects labels its terminal `claude.session=<id>` and selects
// it in the menu), and turns the area to the Chat view, where the session is. Esc, or Chat or
// Terminal in the area's header, leaves the view.

import { div } from "gpui-kit";
import { v_flex, h_flex, Popover, ScrollHandle, Textarea, TextareaState } from "gpui-base";
import { readdir } from "fs/promises";
import { appHome, checking, exec, home, layout, pickFiles, pickFolder, props, readTextFile, run, setShared, shared, spaces, terminals, theme, window as app } from "herdr";
import { fonts, palette } from "./backlog-theme.js";
import { BacklogClient } from "./backlog.js";
import COMMANDS from "./commands.js";
import { fileRef, insertAt, matchSlash, pluginRows, pluginSkills, plusMenu, sameSlash, slashAt } from "./composer.js";
import { discoverSkills } from "./skills.js";
import {
  AGENT_LABEL, DEFAULT, DEFAULT_PERMISSION_MODE, EFFORTS, MODELS, PENDING_STARTS, PERMISSION_MODES, SESSION_LABEL,
  addPendingStart, branchFrom, cloneFolderOf, defaultFolder, effortLabel, folderChoices, modeDescription, modeLabel, modelLabel, newTranscriptId,
  projectChoices, rememberFolder, repositoryOf, sessionNameFrom, slashed, spaceAfter, startArguments, worktreePlan, worktreeRoot,
} from "./sessions.js";

// This mod's recent starts.
const RECENT = "recent";
const ROOT_VARIABLE = "BACKLOG_HERDR_WORKTREES";
// The Session area's stack and the view a start lands on.
const STACK = "views";
const CHAT = "chat";
// New live folders are asked of git this often while the view shows.
const RESOLVE_MS = 5_000;
// Backlog's repositories are read again this often while the view shows; a failed read too.
const REPOSITORIES_MS = 60_000;
const LEAVE = "backlog_sessions_leave";
// The / menu's keys, bound while it shows (see init), and how many rows it shows before scrolling.
const MENU = "backlog_sessions_menu_";
const MENU_ROWS = 8;
const MENU_ROW = 28;
// The disk skills.js reads, through herdr: a missing file or folder reads as nothing.
const DISK = {
  readText: (path) => readTextFile(path),
  readdir: (path) => readdir(path).catch(() => []),
};

function readRecent() {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT) ?? "[]");
    return Array.isArray(list) ? list.filter((f) => typeof f === "string") : [];
  } catch {
    return [];
  }
}

const windows = () => (app()?.platform ?? "windows") === "windows";
const keyOf = (folder) => (windows() ? slashed(folder).toLowerCase() : slashed(folder));
const labelsOf = (t) => (t && typeof t.labels === "object" && t.labels) || {};

// The box can't say where its caret is while it changes, so it's taken from the edit: the end of
// what changed between the two values (backlog-chat's main.js does the same).
function caretAfter(was, now) {
  let a = 0;
  while (a < was.length && a < now.length && was[a] === now[a]) a++;
  let b = 0;
  while (b < was.length - a && b < now.length - a && was[was.length - 1 - b] === now[now.length - 1 - b]) b++;
  return now.length - b;
}

export default class NewSessionView {
  init(_p, cx) {
    this.recent = readRecent();
    // folder key → { clone, repository } once git answered, null while it is asked or outside git.
    this.git = new Map();
    this.picked = [];
    this.folder = this.recent[0] ?? null;
    // Whether the person chose the folder; until then the default follows Backlog's answer.
    this.chosen = false;
    // list_repositories' answer: undefined while unread, null when Backlog could not be read.
    this.repositories = undefined;
    this.repositoriesAt = 0;
    this.repositoriesBusy = false;
    this.client = new BacklogClient(props()?.build);
    this.mode = DEFAULT_PERMISSION_MODE;
    this.model = DEFAULT;
    this.effort = DEFAULT;
    this.worktree = false;
    this.starting = false;
    this.error = null;
    // The dropdown open on a chip: "folder", "model", "mode" or null.
    this.drop = null;
    // The branch an empty first message gets, drawn once so the hint does not change per frame.
    this.spareBranch = branchFrom("");
    this.task = TextareaState.new({ placeholder: "Describe a task or ask a question  (Enter starts, Shift+Enter: new line)" });
    this.task.set_auto_grow(2, 10);
    // The / menu: the "/word" being typed (composer.js slashAt) or null, the highlighted row, and
    // whether Esc closed it for this word.
    this.typed = "";
    this.slash = null;
    this.menuAt = 0;
    this.menuOff = false;
    this.menuScroll = ScrollHandle.new();
    // Skills found on disk, by folder key: { plugins, skills } (skills.js discoverSkills).
    this.found = new Map();
    this.finding = new Set();
    // The folders added with "+" › Add folder, each one `--add-dir` at the start.
    this.addDirs = [];
    // The "+" menu: open or not, and its page: null (the items), "plugins", or a plugin's name.
    this.plus = false;
    this.plusPage = null;
    this.task.on("change", (_e, cx) => {
      const was = this.typed, had = this.slash;
      this.typed = this.task.value();
      let redraw = Boolean(this.error);
      this.error = null;
      // Enter's newline, typed at the word (it arrives before submit): keep the menu as it was
      // for submit to fill from; complete() drops the newline.
      if (!(had && this.typed === was.slice(0, had.end) + "\n" + was.slice(had.end))) {
        this.slash = slashAt(this.typed, caretAfter(was, this.typed));
        if (!sameSlash(had, this.slash)) { this.menuAt = 0; this.menuOff = false; }
        redraw ||= Boolean(had || this.slash);
      }
      if (redraw) cx.notify();
    });
    // Enter has already put its newline in by now; Shift+Enter keeps it. With the / menu open,
    // Enter fills the highlighted name in rather than starting.
    this.task.on("submit", (e, cx) => {
      if (e.shift) return;
      const pick = this.matches()[this.menuAt];
      if (pick) { this.complete(pick[0]); return cx.notify(); }
      this.start(cx);
    });
    // The box binds ↑ ↓ Tab Esc ← → Home End itself, and those run before any key handler around
    // it, so the / menu's keys are bindings under a deeper context (backlog-chat's ChatSlash
    // trick): the box's wrapper is "BacklogSlash" while the menu shows, and the box inside it
    // gpui-component's "Input" / "Textarea". Esc then closes the menu; with it closed, the
    // BacklogNewSession binding leaves the view.
    try {
      const boxes = ["Input", "Textarea", "TextArea"];
      cx.bind_keys(boxes.map((box) => ({ keystroke: "escape", action: LEAVE, context: `BacklogNewSession > ${box}` })));
      cx.bind_keys(boxes.flatMap((box) => [
        ["down", "down"], ["up", "up"], ["tab", "fill"], ["escape", "close"],
        ["left", "leave"], ["right", "leave"], ["home", "leave"], ["end", "leave"],
      ].map(([keystroke, key]) => ({ keystroke, action: MENU + key, context: `BacklogSlash > ${box}` }))));
    } catch {
      // Esc in the box then does nothing; Chat in the header still leaves.
    }
    this.handle = cx.focus_handle();
    if (checking()) return;
    if (this.folder) this.discover(this.folder, cx);
    this.readRepositories(cx);
    for (const folder of [...this.liveFolders(), ...this.recent]) this.resolve(folder, cx);
    cx.timer.every(RESOLVE_MS, (cx) => {
      if (!this.showing()) return;
      if (Date.now() - this.repositoriesAt > REPOSITORIES_MS) this.readRepositories(cx);
      // The live folders are listed only while Backlog's repositories are not.
      if (!projectChoices({ repositories: this.repositories })) for (const f of this.liveFolders()) this.resolve(f, cx);
    });
  }

  // Backlog's repositories, for the project select. A failure keeps the folders herdr knows.
  readRepositories(cx) {
    if (this.repositoriesBusy) return;
    this.repositoriesBusy = true;
    cx.spawn(async (cx) => {
      try {
        this.repositories = await this.client.call("list_repositories");
      } catch {
        this.client.forget();
        this.repositories = null;
      } finally {
        this.repositoriesAt = Date.now();
        this.repositoriesBusy = false;
      }
      if (!this.chosen) {
        this.folder = defaultFolder(this.choices(), this.recent[0], windows());
        if (this.folder) { this.resolve(this.folder, cx); this.discover(this.folder, cx); }
      }
      cx.notify();
    });
  }

  // The folders of the live sessions: a terminal that carries a conversation or reports a status,
  // never a long-running agent's.
  liveFolders() {
    return terminals()
      .filter((t) => t?.state === "live" && t.cwd && !labelsOf(t)[AGENT_LABEL] && (t.status || labelsOf(t)[SESSION_LABEL]))
      .map((t) => slashed(t.cwd));
  }

  // Whether the Session area's stack shows this view: the layout mounts it whichever view shows.
  showing() {
    const find = (node) => (node?.id === STACK ? node : (node?.children ?? []).map(find).find(Boolean));
    return find(layout())?.active === "new";
  }

  // Asks git, once per folder, for the clone it belongs to. A chosen folder outside git leaves
  // Worktree off.
  resolve(folder, cx) {
    const key = keyOf(folder);
    if (!key || this.git.has(key)) return;
    this.git.set(key, null);
    cx.spawn(async (cx) => {
      const out = await exec("git", ["-C", folder, "rev-parse", "--path-format=absolute", "--git-common-dir"], { timeout: 10_000 }).catch(() => null);
      const common = out?.code === 0 ? String(out.stdout ?? "").trim() : null;
      const clone = cloneFolderOf(common);
      this.git.set(key, clone ? { clone, repository: repositoryOf(folder, common) } : null);
      if (!clone && this.folder && keyOf(this.folder) === key) this.worktree = false;
      cx.notify();
    });
  }

  choices() {
    const projects = projectChoices({ repositories: this.repositories, picked: this.picked, recent: this.recent, windows: windows() });
    if (projects) return projects;
    const known = [...this.git.values()].filter(Boolean);
    const clones = [...new Map(known.map((g) => [keyOf(g.clone), { folder: g.clone, repository: g.repository }])).values()]
      .sort((a, b) => a.repository.localeCompare(b.repository));
    const repoOf = (folder) => this.git.get(keyOf(folder))?.repository ?? repositoryOf(folder);
    return folderChoices({ picked: this.picked, clones, liveFolders: this.liveFolders(), recent: this.recent, windows: windows(), repoOf });
  }

  choose(folder, cx) {
    this.folder = slashed(folder);
    this.chosen = true;
    this.error = null;
    this.drop = null;
    this.resolve(this.folder, cx);
    this.discover(this.folder, cx);
    // Known outside git (or not answered yet): no worktree to make from it.
    if (!this.cloneOf(this.folder)) this.worktree = false;
    this.task.focus();
  }

  // The skills Claude Code would offer in folder, read from disk off the UI thread, once per folder
  // unless `fresh` (the "+" menu opening). Never while herdr-app check loads the mod.
  discover(folder, cx, fresh = false) {
    const key = keyOf(folder);
    if (!key || checking() || this.finding.has(key) || (!fresh && this.found.has(key))) return;
    this.finding.add(key);
    cx.spawn(async (cx) => {
      try {
        this.found.set(key, await discoverSkills({ home: home(), folder, fs: DISK }));
      } catch {
        if (!this.found.has(key)) this.found.set(key, { plugins: [], skills: [] });
      } finally {
        this.finding.delete(key);
      }
      cx.notify();
    });
  }

  foundHere() {
    return (this.folder && this.found.get(keyOf(this.folder))) || { plugins: [], skills: [] };
  }

  // The / menu's rows for what's typed after "/": Claude's commands first, then the folder's
  // skills (personal and project by bare name, then the plugins' namespaced), ranked by matchSlash.
  matches() {
    if (!this.slash || this.menuOff) return [];
    const { plugins, skills } = this.foundHere();
    const entry = (s) => [s.name, s.description ?? ""];
    return matchSlash(this.slash.q, [...COMMANDS, ...skills.map(entry), ...plugins.flatMap((p) => p.skills.map(entry))]);
  }

  // Puts the picked name in place of the "/word" being typed (Enter's newline dropped), with a
  // space after it, and the caret after that.
  complete(name) {
    const { text, start, end } = this.slash;
    const rest = text.slice(end);
    const head = `${text.slice(0, start)}/${name}${rest.startsWith(" ") ? "" : " "}`;
    this.slash = null;
    this.setBox(head + rest, head.length);
  }

  setBox(text, caret) {
    this.task.set_value(text);
    this.task.set_selected_range({ start: caret, end: caret });
    this.typed = this.task.value();
    this.task.focus();
  }

  caret() {
    const text = this.task.value();
    const at = this.task.selected_range?.()?.end;
    return Number.isInteger(at) ? Math.min(at, text.length) : text.length;
  }

  // Puts insert at the caret (composer.js insertAt); `spaced` leaves a space after it
  // (sessions.js spaceAfter). A "/word" being typed is over: the insert replaces what it was read
  // from, so the / menu closes until a caller opens it on the new text.
  insert(insert, { spaced = false } = {}) {
    const placed = insertAt(this.task.value(), this.caret(), insert);
    const { text, caret } = spaced ? spaceAfter(placed) : placed;
    this.slash = null;
    this.setBox(text, caret);
    return caret;
  }

  // A / menu key (see the bindings in init).
  menuKey(key, cx) {
    const list = this.matches();
    if (!list.length) return;
    if (key === "down") this.menuAt = (this.menuAt + 1) % list.length;
    else if (key === "up") this.menuAt = (this.menuAt + list.length - 1) % list.length;
    else if (key === "fill") this.complete(list[this.menuAt][0]);
    else if (key === "close") this.menuOff = true;
    else this.slash = null;
    if (key === "down" || key === "up") this.menuScroll.scroll_to_item(this.menuAt);
    cx.notify();
  }

  // ---- the "+" menu

  plusOpen(open, cx) {
    this.plus = open;
    this.plusPage = null;
    if (open && this.folder) this.discover(this.folder, cx, true);
    cx.notify();
  }

  plusPick(id, cx) {
    if (id === "plugins") { this.plusPage = "plugins"; return cx.notify(); }
    this.plus = false;
    this.plusPage = null;
    if (id === "files") this.addFiles(cx);
    else if (id === "folder") this.addFolder(cx);
    else if (id === "slash") this.openSlash();
    cx.notify();
  }

  // "/" at the caret, a word of its own, and the / menu open on it.
  openSlash() {
    const caret = this.insert("/");
    this.slash = slashAt(this.typed, caret);
    this.menuAt = 0;
    this.menuOff = false;
  }

  addFiles(cx) {
    cx.spawn(async (cx) => {
      const files = await pickFiles({ prompt: "Add", multiple: true }).catch(() => null);
      if (files?.length) this.insert(files.map(fileRef).join(" "), { spaced: true });
      cx.notify();
    });
  }

  addFolder(cx) {
    cx.spawn(async (cx) => {
      const folder = await pickFolder({ prompt: "Add" }).catch(() => null);
      if (folder && !this.addDirs.some((f) => keyOf(f) === keyOf(folder))) this.addDirs = [...this.addDirs, slashed(folder)];
      this.task.focus();
      cx.notify();
    });
  }

  dropDir(folder, cx) {
    this.addDirs = this.addDirs.filter((f) => keyOf(f) !== keyOf(folder));
    cx.notify();
  }

  cloneOf(folder) {
    return folder ? this.git.get(keyOf(folder)) ?? null : null;
  }

  browse(cx) {
    this.drop = null;
    cx.spawn(async (cx) => {
      const folder = await pickFolder({ prompt: "Choose" }).catch(() => null);
      if (folder) {
        this.picked = [slashed(folder), ...this.picked.filter((f) => keyOf(f) !== keyOf(folder))];
        this.choose(folder, cx);
      }
      cx.notify();
    });
  }

  leave() {
    this.drop = null;
    run("layout.select", { stack: STACK, child: CHAT });
  }

  // BACKLOG_HERDR_WORKTREES as the person's environment has it (a mod reads no environment of
  // its own), else the orchestrator's root.
  async root() {
    const out = await exec("pwsh", ["-NoLogo", "-NoProfile", "-Command", `[Environment]::GetEnvironmentVariable('${ROOT_VARIABLE}')`], { timeout: 10_000 }).catch(() => null);
    return worktreeRoot(out?.code === 0 ? out.stdout : null);
  }

  branch(text) {
    return text.trim() ? branchFrom(text) : this.spareBranch;
  }

  start(cx) {
    if (this.starting) return;
    const text = this.task.value().trim();
    if (!this.folder) { this.error = "Choose where Claude works first."; cx.notify(); return; }
    if (!text) { this.error = "Describe the task first."; cx.notify(); return; }
    this.starting = true;
    this.error = null;
    this.drop = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        let folder = this.folder;
        if (this.worktree && this.cloneOf(folder)) {
          const git = this.cloneOf(folder);
          const plan = worktreePlan({ clone: git.clone, repository: git.repository, branch: this.branch(text), root: await this.root() });
          const made = await exec("git", plan.args, { timeout: 120_000 }).catch((e) => ({ code: 1, stderr: String(e?.message ?? e) }));
          if (made.code !== 0) throw new Error((made.stderr || made.stdout || "git worktree add failed.").trim());
          folder = plan.folder;
        }
        const transcriptId = newTranscriptId();
        const launcher = props()?.launcher ?? `${appHome()}/bin/start-claude.ps1`;
        const args = startArguments({
          folder, name: sessionNameFrom(text), permissionMode: this.mode, model: this.model, effort: this.effort,
          task: text, launcher, transcriptId, addDirs: this.addDirs,
        });
        const before = new Set(spaces().flatMap((s) => (s.tabs ?? []).map((t) => t.id)));
        run("tab.new", args);
        setShared(PENDING_STARTS, addPendingStart(shared(PENDING_STARTS), { since: Date.now(), before: [...before], folder: args.folder, name: args.name ?? null, transcriptId }));
        this.recent = rememberFolder(this.recent, this.folder);
        try {
          localStorage.setItem(RECENT, JSON.stringify(this.recent));
        } catch {
          // Kept while the window is open.
        }
        // Ready for the next one; the person lands in this one's chat.
        this.task.set_value("");
        this.typed = "";
        this.slash = null;
        this.addDirs = [];
        this.worktree = false;
        this.spareBranch = branchFrom("");
        run("layout.select", { stack: STACK, child: CHAT });
      } catch (e) {
        this.error = String(e?.message ?? e);
      }
      this.starting = false;
      cx.notify();
    });
  }

  // ---- drawing

  folderRow(t, c, id) {
    const on = Boolean(this.folder) && keyOf(this.folder) === keyOf(c.folder);
    return h_flex()
      .id(`${id}-${c.folder}`)
      .h(32)
      .px(10)
      .gap(10)
      .items_center()
      .rounded(6)
      .cursor_pointer()
      .when(on, (el) => el.bg(t.selected))
      .hover((s) => s.bg(on ? t.selected : t.hover))
      .on_click((_e, cx) => { this.choose(c.folder, cx); cx.notify(); })
      .child(div().w(14).flex_none().text_color(t.accent).child(on ? "✓" : ""))
      .child(div().flex_none().font_semibold().child(c.label))
      .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.muted).child(c.detail));
  }

  browseRow(t, id) {
    return h_flex().id(id).h(32).px(10).gap(10).items_center().rounded(6).cursor_pointer().text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => this.browse(cx))
      .child(div().w(14).flex_none().child("…"))
      .child("Browse for a folder");
  }

  chip(t, id, label, open, tip) {
    return h_flex().id(id).flex_none().gap(4).px(8).h(26).items_center().rounded(7)
      .border(1).border_color(open ? t.accent : t.border).bg(t.background).cursor_pointer()
      .text_size(12).text_color(t.muted)
      .hover((s) => s.text_color(t.foreground).border_color(t.input))
      .tooltip(tip)
      .child(label)
      .child(div().text_color(t.dim).child("▾"));
  }

  // A chip with its dropdown, anchored to it and opening upwards.
  dropdown(t, kind, anchor, label, tip, content) {
    const open = this.drop === kind;
    return Popover.new(`drop-${kind}`).anchor(anchor)
      .open(open)
      .on_open_change((o, cx) => { this.drop = o ? kind : null; cx.notify(); })
      .trigger(this.chip(t, `chip-${kind}`, label, open, tip))
      .content(v_flex().p(4).gap(1).mb(6).rounded(8).bg(t.popover).border(1).border_color(t.border).child(content));
  }

  pickRow(t, id, label, on, onPick) {
    return h_flex().id(id).gap(8).px(8).h(26).items_center().rounded(5).text_size(12.5).cursor_pointer()
      .text_color(on ? t.foreground : t.muted)
      .when(on, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => { onPick(); this.drop = null; this.task.focus(); cx.notify(); })
      .child(div().w(12).flex_none().text_color(t.accent).child(on ? "✓" : ""))
      .child(label);
  }

  // A permission mode as Claude Code's picker shows one: its name over one line saying what it allows.
  modeRow(t, mode) {
    const on = mode === this.mode;
    return h_flex().id(`mode-${mode}`).gap(8).px(8).py(5).items_start().rounded(5).cursor_pointer()
      .text_color(on ? t.foreground : t.muted)
      .when(on, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => { this.mode = mode; this.drop = null; this.task.focus(); cx.notify(); })
      .child(div().w(12).flex_none().text_size(12.5).text_color(t.accent).child(on ? "✓" : ""))
      .child(v_flex().min_w(0).gap(1)
        .child(div().text_size(12.5).child(modeLabel(mode)))
        .child(div().text_size(11).text_color(t.dim).child(modeDescription(mode))));
  }

  head(t, text) {
    return div().px(8).pt(4).pb(2).text_size(10.5).text_color(t.dim).child(text);
  }

  // The / menu over the box: every match, MENU_ROWS showing and the rest a scroll away.
  menu(t) {
    const list = this.matches();
    if (!list.length) return null;
    if (this.menuAt >= list.length) this.menuAt = 0;
    return v_flex().p(4).rounded(8).bg(t.popover).border(1).border_color(t.border)
      .child(v_flex().id("slash-menu").max_h(MENU_ROWS * MENU_ROW).overflow_y_scrollbar().track_scroll(this.menuScroll)
        .children(list.map(([name, about], i) => h_flex().id(`cmd-${name}`).flex_none().h(MENU_ROW).gap(10).px(8).rounded(6).items_center()
          .cursor_pointer().when(i === this.menuAt, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => { this.complete(name); cx.notify(); })
          .child(div().w(230).flex_none().truncate().text_color(t.foreground).child(`/${name}`))
          .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).child(about)))))
      .child(div().px(8).pt(4).text_size(10).text_color(t.dim).child("Enter, Tab or click fills in · ↑↓ · Esc"));
  }

  plusRow(t, id, label, { enabled = true, why = "", detail = null, muted = false, more = false, onPick }) {
    return h_flex().id(id).flex_none().gap(8).px(8).h(28).items_center().rounded(5).text_size(12.5)
      .text_color(!enabled ? t.dim : muted ? t.muted : t.foreground)
      .when(enabled, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => onPick(cx)))
      .when(Boolean(why), (el) => el.tooltip(why))
      .child(div().flex_none().max_w(260).truncate().child(label))
      .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(detail ?? ""))
      .when(more, (el) => el.child(div().flex_none().text_color(t.dim).child("›")));
  }

  // The "+" menu's page: its four items, the plugins, or one plugin's skills.
  plusContent(t) {
    const { plugins } = this.foundHere();
    const reading = Boolean(this.folder) && this.finding.has(keyOf(this.folder)) && !plugins.length;
    if (this.plusPage === "plugins") {
      return v_flex().w(320).gap(1)
        .child(this.plusRow(t, "plus-back", "‹ Back", { muted: true, onPick: (cx) => { this.plusPage = null; cx.notify(); } }))
        .child(div().my(2).h(1).bg(t.border))
        .when(!plugins.length, (el) => el.child(div().px(8).py(4).text_size(12).text_color(t.muted)
          .child(reading ? "Reading the plugins…" : "No enabled plugin with skills was found")))
        .child(v_flex().id("plus-plugins").max_h(320).overflow_y_scrollbar()
          .children(pluginRows(plugins).map((row) => this.plusRow(t, `plus-plugin-${row.name}`, row.label, { more: true, onPick: (cx) => { this.plusPage = row.name; cx.notify(); } }))));
    }
    const drill = this.plusPage ? pluginSkills(plugins, this.plusPage) : null;
    if (drill) {
      return v_flex().w(380).gap(1)
        .child(this.plusRow(t, "plus-back", `‹ ${drill.back}`, { muted: true, onPick: (cx) => { this.plusPage = "plugins"; cx.notify(); } }))
        .child(this.head(t, drill.title))
        .child(v_flex().id("plus-skills").max_h(320).overflow_y_scrollbar()
          .children(drill.skills.map((skill) => this.plusRow(t, `plus-skill-${skill.name}`, `/${skill.name}`, {
            detail: skill.description,
            onPick: (cx) => { this.plus = false; this.plusPage = null; this.insert(skill.fill.trimEnd(), { spaced: true }); cx.notify(); },
          }))));
    }
    return v_flex().w(260).gap(1).children(plusMenu({ plugins }).map((item) => this.plusRow(t, `plus-${item.id}`, item.label, {
      enabled: item.enabled || (item.id === "plugins" && reading),
      why: item.id === "plugins" && reading ? "Reading the plugins…" : item.why,
      more: item.id === "plugins",
      onPick: (cx) => this.plusPick(item.id, cx),
    })));
  }

  plusButton(t) {
    return Popover.new("plus").anchor("bottom_left")
      .open(this.plus)
      .on_open_change((o, cx) => this.plusOpen(o, cx))
      .trigger(h_flex().id("plus-button").flex_none().w(26).h(26).items_center().justify_center().rounded(7)
        .border(1).border_color(this.plus ? t.accent : t.border).bg(t.background).cursor_pointer()
        .text_size(15).text_color(t.muted)
        .hover((s) => s.text_color(t.foreground).border_color(t.input))
        .tooltip("Add files, a folder, a command or a plugin's skill")
        .child("+"))
      .content(v_flex().p(4).gap(1).mb(6).rounded(8).bg(t.popover).border(1).border_color(t.border).child(this.plusContent(t)));
  }

  // An added folder: its name, the whole path on hover, and × to take it off.
  dirChip(t, folder) {
    return h_flex().id(`dir-${folder}`).flex_none().gap(6).pl(8).pr(4).h(24).items_center().rounded(7)
      .border(1).border_color(t.border).bg(t.background).text_size(12).text_color(t.muted)
      .tooltip(`--add-dir ${folder}`)
      .child(div().max_w(220).truncate().child(`+ ${folder.split("/").pop() || folder}`))
      .child(div().id(`dir-drop-${folder}`).px(4).rounded(4).cursor_pointer().text_color(t.dim)
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip("Remove this folder")
        .on_click((_e, cx) => this.dropDir(folder, cx))
        .child("×"));
  }

  render(_cx) {
    const t = palette(theme());
    const choices = this.choices();
    const chosen = choices.find((c) => this.folder && keyOf(c.folder) === keyOf(this.folder));
    const git = this.cloneOf(this.folder);
    const text = this.task.value();
    const menu = this.menu(t);
    const folderLabel = chosen?.label ?? (this.folder ? slashed(this.folder).split("/").pop() : "Choose a folder");

    const where = v_flex().w(460).max_w_full().gap(8)
      .child(div().text_size(20).font_semibold().font_family(fonts.heading).text_color(t.foreground).child("New session"))
      .child(div().text_size(12.5).text_color(t.muted).child("Where should Claude work?"))
      .child(v_flex().id("where").max_h(340).p(4).gap(1).rounded(10).border(1).border_color(t.border).bg(t.chrome).overflow_y_scrollbar()
        .when(choices.length === 0, (el) => el.child(div().px(10).py(6).text_size(12).text_color(t.muted).child("No folders known yet.")))
        .children(choices.map((c) => this.folderRow(t, c, "where")))
        .child(this.browseRow(t, "where-browse")));

    const folderDrop = this.dropdown(t, "folder", "bottom_left", folderLabel, "Where Claude works",
      v_flex().w(360).gap(1).children(choices.map((c) => this.folderRow(t, c, "drop-folder"))).child(this.browseRow(t, "drop-browse")));
    const modelDrop = this.dropdown(t, "model", "bottom_right", modelLabel(this.model, this.effort), "Model and effort",
      v_flex().w(220).gap(1)
        .child(this.head(t, "Model"))
        .children([DEFAULT, ...MODELS].map((m) => this.pickRow(t, `model-${m}`, m === DEFAULT ? "Default" : modelLabel(m, DEFAULT), m === this.model, () => { this.model = m; })))
        .child(div().my(4).h(1).bg(t.border))
        .child(this.head(t, "Effort"))
        .children([DEFAULT, ...EFFORTS].map((e) => this.pickRow(t, `effort-${e}`, e === DEFAULT ? "Default" : effortLabel(e), e === this.effort, () => { this.effort = e; }))));
    const modeDrop = this.dropdown(t, "mode", "bottom_right", modeLabel(this.mode), "Permission mode",
      v_flex().w(320).gap(1).child(this.head(t, "Permission mode")).children(PERMISSION_MODES.map((m) => this.modeRow(t, m))));
    const worktree = h_flex().id("chip-worktree").flex_none().gap(6).px(8).h(26).items_center().rounded(7).cursor_pointer()
      .text_size(12).text_color(this.worktree ? t.foreground : t.muted)
      .hover((s) => s.bg(t.hover))
      .tooltip(`A new worktree of ${git?.repository ?? "the repository"} on its own branch`)
      .on_click((_e, cx) => { this.worktree = !this.worktree; cx.notify(); })
      .child(div().w(13).h(13).flex_none().rounded(3).border(1).border_color(this.worktree ? t.accent : t.input)
        .when(this.worktree, (b) => b.bg(t.accent)))
      .child("Worktree")
      .when(this.worktree, (el) => el.child(div().min_w(0).truncate().text_color(t.dim).child(this.branch(text))));

    return v_flex()
      .id("new-session")
      .key_context("BacklogNewSession")
      .track_focus(this.handle)
      .on_action(LEAVE, () => this.leave())
      .on_key_down((e) => { if (e.key === "escape") this.leave(); })
      .size_full()
      .min_h(0)
      .bg(t.background)
      .font_family(fonts.base)
      .text_size(13)
      .text_color(t.foreground)
      // Where Claude works, a little above the middle.
      .child(v_flex().flex_1().min_h(0).items_center().justify_center().px(16).pb(48).child(where))
      .child(v_flex().flex_none().gap(6).px(16).pb(14)
        .when(Boolean(this.error), (el) => el.child(div().px(4).text_size(12).text_color(t.errorText).child(this.error)))
        .when(this.starting, (el) => el.child(div().px(4).text_size(12).text_color(t.muted).child("Starting…")))
        .when(Boolean(menu), (el) => el.child(menu))
        .when(this.addDirs.length > 0, (el) => el.child(h_flex().flex_wrap().gap(6).items_center()
          .child(div().text_size(11.5).text_color(t.dim).child("Also works in"))
          .children(this.addDirs.map((f) => this.dirChip(t, f)))))
        .child(h_flex().id("new-session-box").gap(6).items_end().p(6).rounded(8).bg(t.chrome).border(1).border_color(t.input)
          .when(Boolean(menu), (el) => el.key_context("BacklogSlash"))
          .on_action(`${MENU}down`, (_e, cx) => this.menuKey("down", cx))
          .on_action(`${MENU}up`, (_e, cx) => this.menuKey("up", cx))
          .on_action(`${MENU}fill`, (_e, cx) => this.menuKey("fill", cx))
          .on_action(`${MENU}close`, (_e, cx) => this.menuKey("close", cx))
          .on_action(`${MENU}leave`, (_e, cx) => this.menuKey("leave", cx))
          .child(this.plusButton(t))
          .child(div().flex_1().min_w(0).child(Textarea.new(this.task))))
        .child(h_flex().gap(6).items_center()
          .child(folderDrop)
          .when(Boolean(git), (el) => el.child(worktree))
          .child(div().flex_1())
          .child(modelDrop)
          .child(modeDrop)));
  }
}
