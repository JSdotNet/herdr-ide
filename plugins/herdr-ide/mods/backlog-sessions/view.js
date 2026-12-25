// The New session view: the Session area's third view (layouts/backlog.json, the `views` stack's
// `new` child), shown by the Menu header's + and the palette's "New session" (both backlog-area's),
// and by the + on a project's header (backlog-projects), which also chooses that project's clone.
// Picking a session in the menu while it shows turns the area to the chat (Shaping, Agents, Projects).
// Claude Desktop's New session screen. No dialog: the area itself becomes it.
//
// - Under the box: the project select, where Claude works. The repositories of the person's own list first
//   (./repositories.js, set in the Backlog settings dialog's Repositories tab): by short name,
//   owner/name beside, the clone folder the value, hidden ones and those with no clone left
//   out; then the folders picked with Browse… and the recent starts (this mod's localStorage) that
//   are not a repository's clone; then Browse… (herdr's pickFolder). The chosen one carries a check;
//   the last folder used is chosen while it is offered, else the first repository. While the list
//   offers no repository with a clone, a row opens its settings and the clones of the live sessions' folders
//   (git's common dir, as backlog-projects reads it), those folders and the recent starts stand in.
// - Middle, under a greeting: one box, "Describe a task or ask a question" (Enter
//   starts, Shift+Enter a new line), and under it the chips: the folder, Worktree (a folder inside
//   a clone; on until the person unticks it, kept across starts and folders), the model and effort,
//   the permission mode, these three as last picked (kept across windows), and, once the Backlog
//   settings' Agents tab lists an account (./agent-settings.js, backlog-agents' copy), the account:
//   the chosen repository's, else the entry sessions', until the person picks another; the pick
//   holds until the folder changes. Its dropdown shows each account's login email beside its name.
//   Each opens a small dropdown on its chip.
//
// The first message names the tab (./sessions.js sessionNameFrom, a Shaping prefix kept) and, with
// Worktree on, the branch: `git -C <clone> worktree add -b <branch> <root>/<repository>/<slug>`
// first, `<root>` being BACKLOG_HERDR_WORKTREES or else D:/worktrees/herdr.
//
// Attachments: files dropped anywhere on the view, files copied in Explorer and a clipboard image
// pasted into the box (Ctrl+V finding no text) show as chips above it, each with its ×. A copied or
// dropped file is referenced where it is; a clipboard image is saved by PowerShell as
// %TEMP%\backlog-herdr\<conversation id>\paste-<n>.png, the id the start will use, since the tab
// does not exist yet (./attachments.js). Start sends the text and then a `[Image: …]` or `[File: …]`
// line per attachment as the first message; attachments alone may start a session, its name and
// branch then the defaults. Removing a saved image's chip deletes it. Every minute the view deletes
// the folders under %TEMP%\backlog-herdr that no tab, conversation or pending start names any more
// (attachmentFolders), a folder only on its second stale pass: a closed tab's pastes go with it.
// Clicking an image's chip opens backlog-chat's image viewer, drawing (that mod's image-viewer.js):
// its Save burns the strokes into %TEMP%\backlog-herdr\<conversation id>\<stem>-annotated[-n].png,
// which takes the chip's place (a saved paste it replaces is deleted, a file of the person's own
// never touched); Cancel or Esc changes nothing.
//
// The box has the chat's composer helpers (./composer.js, ./skills.js and ./commands.js, backlog-chat's
// files byte for byte): a "/" at a word start opens the / menu over Claude's commands and the skills
// found on disk for the chosen folder (a new session has no transcript to list them), read off
// the UI thread once per folder, again when the folder changes or "+" opens, never while
// `herdr-app check` loads the mod. ↑/↓ move and scroll it, Tab, Enter or a click fills the name in,
// Esc closes it (a second Esc leaves the view). The "+" at the box's bottom left adds files or photos as
// "@" references, a folder as a removable chip (one `--add-dir` each at the start), opens the
// / menu, or lists the plugins and, one drilled into, their skills. On Windows a microphone
// at its bottom right opens Windows voice typing on it (./voice.js, backlog-chat's file byte for byte).
//
// Start runs `tab.new` in the focused space with the start-claude.ps1 launcher on a conversation
// named up front, the box's text as its first message, hands the start on as
// `backlog.pendingStarts` (backlog-projects lists it as Starting…, then labels its terminal
// `claude.session=<id>` and selects it in the menu, which waits on it meanwhile), and turns the
// area to the Chat view, where the session is. Esc, or Chat or Terminal in the area's header,
// leaves the view.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex, Popover, ScrollHandle, Textarea, TextareaState } from "gpui-base";
import { exists, readdir, readFile, rmdir, unlink } from "fs/promises";
import { appHome, checking, exec, home, layout, machines, openOverlay, pickFiles, pickFolder, props, readTextFile, run, setShared, shared, spaces, terminals, theme, window as app } from "herdr";
import { fonts, palette } from "./backlog-theme.js";
import { claudeFiles } from "./claude-files.js";
import {
  ANNOTATED, ROOT_FOLDER, annotatedFor, attachmentsFrom, clipboardResult, clipboardScript, composeMessage, sweep, viewerRequestId, withAttachments,
  withReplacedAttachment, withoutAttachment,
} from "./attachments.js";
import COMMANDS from "./commands.js";
import { fileRef, insertAt, matchSlash, pluginRows, pluginSkills, plusMenu, sameSlash, slashAt } from "./composer.js";
import { REPOSITORIES_CHANGED, REPOSITORIES_TAB, SETTINGS_ASK, readList } from "./repositories.js";
import { discoverSkills } from "./skills.js";
import { MODEL_LIST } from "./models.js";
import { VOICE_TOOLTIP, voiceNote, voiceScript } from "./voice.js";
import {
  AGENT_LABEL, askedFolder, attachmentFolders, DEFAULT, EFFORTS, MODELS, NEW_SESSION_FOLDER, PENDING_STARTS, PERMISSION_MODES, SESSION_LABEL,
  addPendingStart, branchFrom, cloneFolderOf, launchChoiceFrom, launchChoiceText, defaultFolder, effortLabel, folderChoices, greeting, loginEmail, loginFile, modeDescription, modeLabel, modelLabel, newTranscriptId,
  projectChoices, rememberFolder, repositoryOf, sessionNameFrom, slashed, spaceAfter, startArguments, usableRepositories, worktreePlan, worktreeRoot,
} from "./sessions.js";
import { DEFAULT_ACCOUNT, accountFor, defaultChosen, settingsFrom as agentSettingsFrom, settingsPath as agentSettingsPath } from "./agent-settings.js";
import { unexpectedOf } from "./unexpected.js";

// Reports a bug of this mod that one of its catch blocks holds.
const unexpected = unexpectedOf("backlog-sessions", { appHome, checking, exec, readTextFile });

// This mod's recent starts.
const RECENT = "recent";
// The same, shared for the settings dialog's offer of repositories (backlog-area's main.js).
const RECENT_FOLDERS = "backlog.recentFolders";
// The session picked in the menu, shared by Shaping, Agents and Projects (backlog-area/scope.js).
const SELECTED = "backlog.selectedSession";
// The model, effort and permission mode the last start was set to, offered again on the next.
const LAUNCH = "backlog-sessions.launch";
const ROOT_VARIABLE = "BACKLOG_HERDR_WORKTREES";
// The Session area's stack and the view a start lands on.
const STACK = "views";
const CHAT = "chat";
// New live folders are asked of git this often while the view shows.
const RESOLVE_MS = 5_000;
// The repository list and the accounts are read again this often while the view shows, the list also
// once it changed.
const REPOSITORIES_MS = 60_000;
// A folder a project's + asks for is chosen within this long.
const ASKED_MS = 100;
const LEAVE = "backlog_sessions_leave";
// The folders of closed tabs' pasted images are looked for this often.
const SWEEP_MS = 60_000;
// A note under the box (a paste that found nothing) shows this long.
const NOTE_MS = 6_000;
// The / menu's keys, bound while it shows (see init), and how many rows it shows before scrolling.
const MENU = "backlog_sessions_menu_";
const MENU_ROWS = 8;
const MENU_ROW = 28;
// The widest the greeting, the box and the project list get, in px.
const COLUMN = 720;
// The disk skills.js reads, through herdr: a missing file or folder reads as nothing, and an
// account's folder or a repository outside home is read too (./claude-files.js, backlog-agents' copy).
const claudeFs = claudeFiles({ fs: { readdir, readFile, exists }, readTextFile, exec, home: home() });
const DISK = {
  readText: (path) => claudeFs.readText(path),
  readdir: (path) => claudeFs.list(path),
};

function readLaunch() {
  try {
    return launchChoiceFrom(localStorage.getItem(LAUNCH));
  } catch {
    return launchChoiceFrom(null);
  }
}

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
    // Whether the person chose the folder; until then the default follows the list.
    this.chosen = false;
    // The person's repository list ([] when there is none, or it cannot be read), undefined while
    // unread, and the change it was last read after.
    this.repositories = undefined;
    this.repositoriesSeen = null;
    this.repositoriesAt = 0;
    this.repositoriesBusy = false;
    // The person's last picks, kept across windows (keepLaunch).
    ({ mode: this.mode, model: this.model, effort: this.effort } = readLaunch());
    // The person's preference: on until they untick it, kept across starts and folders. A folder
    // outside git hides the chip and starts without a worktree (start checks cloneOf).
    this.worktree = true;
    this.starting = false;
    this.error = null;
    // The files the first message attaches, and a short note about the last paste.
    this.attached = [];
    this.note = null;
    // The image viewers this view opened, by request id: the chip's image each one was opened on.
    this.viewing = new Map();
    // The conversation the next start makes: a pasted image is saved under its id.
    this.drafting = newTranscriptId();
    // The sweep's state: %TEMP% once read (null when it cannot be), the folders stale last pass.
    this.temp = undefined;
    this.suspects = [];
    // The person's agent settings, for the account chip, and the account picked (null: the default).
    this.agentSettings = agentSettingsFrom(null);
    this.accountPick = null;
    // The login email of each account, by account id; null where none could be read.
    this.accountEmails = {};
    // The dropdown open on a chip: "folder", "model", "mode", "account" or null.
    this.drop = null;
    // The branch an empty first message gets, drawn once so the hint does not change per frame.
    this.spareBranch = branchFrom("");
    this.task = TextareaState.new({ placeholder: "Describe a task or ask a question" });
    this.task.set_auto_grow(2, 10);
    // The / menu: the "/word" being typed (composer.js slashAt) or null, the highlighted row, and
    // whether Esc closed it for this word.
    this.typed = "";
    this.slash = null;
    this.menuAt = 0;
    this.menuOff = false;
    this.menuScroll = ScrollHandle.new();
    // Skills found on disk, by folder and Claude folder (skillsKey): { plugins, skills } (skills.js discoverSkills).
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
    // A paste with no text: files copied in Explorer, or an image.
    this.task.on("paste_other", (_e, cx) => this.pasteOther(cx));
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
    setShared(RECENT_FOLDERS, this.recent);
    this.readRepositories(cx);
    this.readAgentSettings(cx);
    for (const folder of [...this.liveFolders(), ...this.recent]) this.resolve(folder, cx);
    cx.timer.every(RESOLVE_MS, (cx) => {
      if (!this.showing()) return;
      if (Date.now() - this.repositoriesAt > REPOSITORIES_MS) {
        this.readRepositories(cx);
        this.readAgentSettings(cx);
      } else if (this.repositoriesSeen !== (shared(REPOSITORIES_CHANGED)?.at ?? 0)) this.readRepositories(cx);
      // The live folders are listed only while the list's repositories are not.
      if (!projectChoices({ repositories: this.repositories })) for (const f of this.liveFolders()) this.resolve(f, cx);
    });
    cx.timer.every(SWEEP_MS, (cx) => cx.spawn(async () => { await this.sweepAttachments().catch((e) => unexpected("sweep attachments", e)); }));
    // A viewer's save is taken within half a second; nothing is read while none is open.
    cx.timer.every(500, (cx) => this.takeAnnotated(cx));
    cx.timer.every(ASKED_MS, (cx) => this.takeAsked(cx));
  }

  // The accounts the Agents tab keeps, for the account chip, and each one's login email; unreadable
  // is none.
  readAgentSettings(cx) {
    cx.spawn(async (cx) => {
      const text = await readTextFile(agentSettingsPath(appHome())).catch(() => null);
      this.agentSettings = agentSettingsFrom(text, { home: home() });
      // The account a start runs under may have changed, and with it the skills on offer.
      if (this.folder) this.discover(this.folder, cx);
      cx.notify();
      const settings = this.agentSettings;
      if (settings.accounts.length === 0) return;
      const emails = Object.fromEntries(await Promise.all([DEFAULT_ACCOUNT, ...settings.accounts].map(async (a) =>
        [a.id, loginEmail(await claudeFs.readText(loginFile(a, home())))])));
      // A later read has replaced the settings these emails belong to.
      if (settings !== this.agentSettings) return;
      this.accountEmails = emails;
      cx.notify();
    });
  }

  // The account the start runs under: the one picked while it is still listed, else the chosen
  // repository's (its owner/name, as the list names it), else the entry sessions', else Default —
  // with `defaultAccount` when Default was chosen on purpose while accounts exist.
  accountChoice(chosen) {
    const settings = this.agentSettings;
    const picked = this.accountPick === DEFAULT_ACCOUNT.id ? DEFAULT_ACCOUNT : settings.accounts.find((a) => a.id === this.accountPick);
    const got = picked ? { account: picked, reason: "picked" } : accountFor("entries", settings, { repository: chosen?.kind === "repository" ? chosen.detail : null });
    return { account: got.account, defaultAccount: defaultChosen(settings, got) };
  }

  account(chosen) {
    return this.accountChoice(chosen).account;
  }

  // The skills found for a folder are the Claude folder's of the account a start there runs under:
  // keyed by both, so a change of account reads them again.
  skillsKey(folder) {
    const key = keyOf(folder);
    if (!key) return null;
    const chosen = this.choices().find((c) => keyOf(c.folder) === key);
    const claude = this.account(chosen).configDir ?? `${slashed(home())}/.claude`;
    return { key: `${key}|${keyOf(claude)}`, claude };
  }

  // The person's repository list, for the project select.
  readRepositories(cx) {
    if (this.repositoriesBusy) return;
    this.repositoriesBusy = true;
    cx.spawn(async (cx) => {
      this.repositoriesSeen = shared(REPOSITORIES_CHANGED)?.at ?? 0;
      ({ repositories: this.repositories } = await readList({ read: (path) => readTextFile(path), appHome: appHome() }));
      this.repositoriesAt = Date.now();
      this.repositoriesBusy = false;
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

  // Asks git, once per folder, for the clone it belongs to.
  resolve(folder, cx) {
    const key = keyOf(folder);
    if (!key || this.git.has(key)) return;
    this.git.set(key, null);
    cx.spawn(async (cx) => {
      const out = await exec("git", ["-C", folder, "rev-parse", "--path-format=absolute", "--git-common-dir"], { timeout: 10_000 }).catch(() => null);
      const common = out?.code === 0 ? String(out.stdout ?? "").trim() : null;
      const clone = cloneFolderOf(common);
      this.git.set(key, clone ? { clone, repository: repositoryOf(folder, common) } : null);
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
    this.accountPick = null;
    this.error = null;
    this.drop = null;
    this.resolve(this.folder, cx);
    this.discover(this.folder, cx);
    this.task.focus();
  }

  // Chooses the folder a project's + asked for, listed as a browsed one when no choice holds it. It
  // waits while a start runs, which still reads the folder it started from.
  takeAsked(cx) {
    if (this.starting) return;
    const folder = askedFolder(shared(NEW_SESSION_FOLDER));
    if (!folder) return;
    setShared(NEW_SESSION_FOLDER, null);
    if (!this.choices().some((c) => keyOf(c.folder) === keyOf(folder))) this.picked = [folder, ...this.picked];
    this.choose(folder, cx);
    cx.notify();
  }

  // The skills Claude Code would offer in folder, read from disk off the UI thread, once per folder
  // unless `fresh` (the "+" menu opening). Never while herdr-app check loads the mod.
  discover(folder, cx, fresh = false) {
    const at = this.skillsKey(folder);
    if (!at || checking() || this.finding.has(at.key) || (!fresh && this.found.has(at.key))) return;
    const { key, claude } = at;
    this.finding.add(key);
    cx.spawn(async (cx) => {
      try {
        this.found.set(key, await discoverSkills({ home: home(), folder, fs: DISK, claude }));
      } catch (e) {
        unexpected("find skills", e);
        if (!this.found.has(key)) this.found.set(key, { plugins: [], skills: [] });
      } finally {
        this.finding.delete(key);
      }
      cx.notify();
    });
  }

  foundHere() {
    return (this.folder && this.found.get(this.skillsKey(this.folder)?.key)) || { plugins: [], skills: [] };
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

  // ---- attachments

  attach(list, cx) {
    this.attached = withAttachments(this.attached, list, { windows: windows() });
    this.error = null;
    cx.notify();
  }

  // Removing a saved image's chip deletes the image; a file of the person's own stays.
  detach(a, cx) {
    this.attached = withoutAttachment(this.attached, a.path, { windows: windows() });
    if (a.saved) cx.spawn(async () => { await unlink(a.path).catch(() => {}); });
    cx.notify();
  }

  // Opens backlog-chat's image viewer on an image chip, drawing; drawing needs Windows (the save is
  // PowerShell's), so elsewhere it only shows the image.
  openImage(a) {
    const request = viewerRequestId();
    this.viewing.set(request, a.path);
    openOverlay({ mod: "backlog-chat", kind: "dialog", modal: true, width: 0.85, height: 0.85, props: { imageViewer: {
      path: a.path, folder: this.drafting, request, mode: "annotate", canAnnotate: windows(),
    } } });
  }

  // A viewer's save for a chip of this view: its annotated copy takes the chip's place, or joins
  // the list when the chip went meanwhile; a saved paste it replaces is deleted.
  takeAnnotated(cx) {
    if (!this.viewing.size) return;
    const got = annotatedFor(shared(ANNOTATED), this.viewing);
    if (!got) return;
    const from = this.viewing.get(got.id);
    this.viewing.delete(got.id);
    setShared(ANNOTATED, null);
    const [copy] = attachmentsFrom([got.to], { saved: true });
    if (!copy) return;
    const old = this.attached.find((a) => !withoutAttachment([a], from, { windows: windows() }).length);
    this.attached = withReplacedAttachment(this.attached, from, copy, { windows: windows() });
    if (old?.saved) cx.spawn(async () => { await unlink(old.path).catch(() => {}); });
    this.error = null;
    cx.notify();
  }

  showNote(text, cx) {
    this.note = text;
    cx.notify();
    cx.timer.after(NOTE_MS, (cx) => { if (this.note === text) { this.note = null; cx.notify(); } });
  }

  // Opens Windows voice typing on the box, which types what it hears at the caret.
  // A click while the last one's keys are on their way is ignored: a second Win+H would undo them.
  talk(cx) {
    this.task.focus();
    if (this.talking) return;
    this.talking = true;
    cx.notify();
    cx.spawn(async (cx) => {
      const r = await exec("powershell", ["-NoProfile", "-Command", voiceScript()], { timeout: 15_000 })
        .catch((e) => ({ code: -1, stderr: String(e?.message ?? e) }));
      this.talking = false;
      cx.notify();
      const note = voiceNote(r);
      if (note) this.showNote(note, cx);
    });
  }

  // The clipboard is read with .NET (PowerShell -STA): copied files, else an image saved as a PNG.
  pasteOther(cx) {
    // As a drop: what arrives while a start runs would miss its first message.
    if (this.starting) return;
    if (!windows()) return this.showNote("Pasting files and images needs Windows; drop them instead.", cx);
    const drafting = this.drafting;
    cx.spawn(async (cx) => {
      const r = await exec("powershell", ["-NoProfile", "-STA", "-Command", clipboardScript(drafting)], { timeout: 30_000 })
        .catch((e) => ({ code: -1, stderr: String(e?.message ?? e) }));
      const got = r.code === 0 ? clipboardResult(r.stdout) : null;
      if (got?.image) this.attach(attachmentsFrom([got.image], { saved: true }), cx);
      else if (got?.files.length) this.attach(attachmentsFrom(got.files), cx);
      else if (r.code === 3 || got) this.showNote("Nothing to attach on the clipboard.", cx);
      else this.showNote(`Couldn't read the clipboard: ${String(r.stderr || `exit ${r.code}`).trim().slice(0, 200)}`, cx);
    });
  }

  // Deletes the folders of pasted images no tab, conversation or start names any more. Only while
  // herdr knows this computer's tabs: before its layout is read, every folder would look stale.
  async sweepAttachments() {
    if (!windows()) return;
    const local = (machines() ?? []).find((m) => m.name === null);
    if ((local && local.layout !== "ready") || spaces().length === 0) return;
    if (this.temp === undefined) {
      // $env:TEMP, as clipboardScript saves under it (GetTempPath may answer TMP instead).
      const out = await exec("powershell", ["-NoProfile", "-Command", "$env:TEMP"], { timeout: 10_000 }).catch(() => null);
      this.temp = out?.code === 0 ? slashed(out.stdout) || null : null;
    }
    if (!this.temp) return;
    const root = `${this.temp}/${ROOT_FOLDER}`;
    const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
    const names = entries.filter((e) => e.isDirectory()).map((e) => e.name);
    const keep = attachmentFolders({ spaces: spaces(), terminals: terminals(), pending: shared(PENDING_STARTS), drafting: this.drafting });
    const { remove, suspects } = sweep(names, keep, this.suspects);
    this.suspects = suspects;
    for (const name of remove) {
      const folder = `${root}/${name}`;
      for (const file of await readdir(folder).catch(() => [])) await unlink(`${folder}/${file}`).catch(() => {});
      await rmdir(folder).catch(() => {});
    }
  }

  branch(text) {
    return text.trim() ? branchFrom(text) : this.spareBranch;
  }

  // Keeps the model, effort and mode just picked, so the next New session offers them again.
  keepLaunch() {
    try {
      localStorage.setItem(LAUNCH, launchChoiceText({ model: this.model, effort: this.effort, mode: this.mode }));
    } catch {
      // Kept while the window is open.
    }
  }

  start(cx) {
    if (this.starting) return;
    const text = this.task.value().trim();
    if (!this.folder) { this.error = "Choose where Claude works first."; cx.notify(); return; }
    if (!text && this.attached.length === 0) { this.error = "Describe the task or attach a file first."; cx.notify(); return; }
    const attached = this.attached;
    const transcriptId = this.drafting;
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
        const launcher = props()?.launcher ?? `${appHome()}/bin/start-claude.ps1`;
        const chosen = this.choices().find((c) => keyOf(c.folder) === keyOf(this.folder));
        const { account, defaultAccount } = this.accountChoice(chosen);
        const args = startArguments({
          folder, name: sessionNameFrom(text), permissionMode: this.mode, model: this.model, effort: this.effort,
          task: composeMessage(text, attached), launcher, transcriptId, addDirs: this.addDirs, configDir: account.configDir, defaultAccount,
        });
        const before = new Set(spaces().flatMap((s) => (s.tabs ?? []).map((t) => t.id)));
        run("tab.new", args);
        // The menu's pick waits on this start: Projects selects its Starting row, then its session's
        // row once backlog-projects claims the terminal. No terminal, so the header and chat follow the
        // new, focused tab meanwhile.
        setShared(SELECTED, { terminal: null, tab: null, pending: transcriptId, from: "new" });
        setShared(PENDING_STARTS, addPendingStart(shared(PENDING_STARTS), { since: Date.now(), before: [...before], folder: args.folder, name: args.name ?? null, transcriptId }));
        this.recent = rememberFolder(this.recent, this.folder);
        try {
          localStorage.setItem(RECENT, JSON.stringify(this.recent));
        } catch {
          // Kept while the window is open.
        }
        setShared(RECENT_FOLDERS, this.recent);
        // Ready for the next one; the person lands in this one's chat.
        this.task.set_value("");
        // The files went with the message; a saved image stays until its tab closes. One attached
        // while the start ran (a paste already on its way) stays for the next.
        this.attached = this.attached.filter((a) => !attached.includes(a));
        this.drafting = newTranscriptId();
        this.typed = "";
        this.slash = null;
        this.addDirs = [];
        this.spareBranch = branchFrom("");
        // A project's + pressed meanwhile keeps this view: it asked for the next session.
        if (!askedFolder(shared(NEW_SESSION_FOLDER))) run("layout.select", { stack: STACK, child: CHAT });
      } catch (e) {
        unexpected("start session", e);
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
      .flex_none()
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

  // While the list offers nothing: the way to the dialog's Repositories tab.
  listRow(t, id) {
    if (this.repositories === undefined || usableRepositories(this.repositories).length > 0) return null;
    return h_flex().id(id).flex_none().min_h(32).px(10).py(4).gap(10).items_center().rounded(6).cursor_pointer().text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => { this.drop = null; setShared(SETTINGS_ASK, { tab: REPOSITORIES_TAB, at: Date.now() }); run("mod.open", { name: "backlog-area" }); cx.notify(); })
      .child(div().w(14).flex_none())
      .child(div().flex_1().min_w(0).child(this.repositories.length ? "Set a clone folder to list your repositories here…" : "Choose the repositories listed here…"));
  }

  browseRow(t, id) {
    return h_flex().id(id).flex_none().h(32).px(10).gap(10).items_center().rounded(6).cursor_pointer().text_color(t.muted)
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

  // One choice of a dropdown, with an optional dim `detail` at its right, whole on hover.
  pickRow(t, id, label, on, onPick, detail = null) {
    return h_flex().id(id).gap(8).px(8).h(26).items_center().rounded(5).text_size(12.5).cursor_pointer()
      .text_color(on ? t.foreground : t.muted)
      .when(on, (el) => el.bg(t.selected))
      .when(Boolean(detail), (el) => el.tooltip(`${label}: ${detail}`))
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => { onPick(cx); this.drop = null; this.task.focus(); cx.notify(); })
      .child(div().w(12).flex_none().text_color(t.accent).child(on ? "✓" : ""))
      .child(detail ? div().flex_none().max_w(120).truncate().child(label) : label)
      .when(Boolean(detail), (el) => el.child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(detail)));
  }

  // An attachment above the box: its kind, its name (the path on hover) and ×. An image's kind and
  // name open it in the image viewer (openImage).
  attachmentChip(t, a, i) {
    const image = a.kind === "image";
    return h_flex().id(`attachment-${i}`).flex_none().max_w(260).gap(6).pl(8).pr(4).h(26).items_center().rounded(7)
      .border(1).border_color(t.border).bg(t.background).text_size(12).text_color(t.foreground)
      .tooltip(image ? `${a.path}\nClick to view it or draw on it` : a.path)
      .child(h_flex().id(`attachment-open-${i}`).min_w(0).gap(6).items_center()
        .when(image && !this.starting, (el) => el.cursor_pointer().hover((s) => s.opacity(0.8)).on_click(() => this.openImage(a)))
        .child(div().flex_none().text_color(t.muted).child(image ? "🖼" : "📄"))
        .child(div().min_w(0).truncate().child(a.name)))
      .child(div().id(`attachment-x-${i}`).flex_none().w(18).h(18).rounded(4).flex().items_center().justify_center()
        .text_color(t.dim).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip("Remove")
        .on_click((_e, cx) => this.detach(a, cx))
        .child("×"));
  }

  // A permission mode as Claude Code's picker shows one: its name over one line saying what it allows.
  modeRow(t, mode) {
    const on = mode === this.mode;
    return h_flex().id(`mode-${mode}`).gap(8).px(8).py(5).items_start().rounded(5).cursor_pointer()
      .text_color(on ? t.foreground : t.muted)
      .when(on, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => { this.mode = mode; this.keepLaunch(); this.drop = null; this.task.focus(); cx.notify(); })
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
    return v_flex().min_h(0).p(4).rounded(8).bg(t.popover).border(1).border_color(t.border)
      .child(v_flex().id("slash-menu").min_h(0).max_h(MENU_ROWS * MENU_ROW).overflow_y_scrollbar().track_scroll(this.menuScroll)
        .children(list.map(([name, about], i) => h_flex().id(`cmd-${name}`).flex_none().h(MENU_ROW).gap(10).px(8).rounded(6).items_center()
          .cursor_pointer().when(i === this.menuAt, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => { this.complete(name); cx.notify(); })
          .child(div().w(230).flex_none().truncate().text_color(t.foreground).child(`/${name}`))
          .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.dim).child(about)))))
      .child(div().flex_none().px(8).pt(4).text_size(10).text_color(t.dim).child("Enter, Tab or click fills in · ↑↓ · Esc"));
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
    const reading = Boolean(this.folder) && this.finding.has(this.skillsKey(this.folder)?.key) && !plugins.length;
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
        .cursor_pointer().text_size(18).text_color(this.plus ? t.foreground : t.muted)
        .when(this.plus, (el) => el.bg(t.selected))
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip("Add files, a folder, a command or a plugin's skill. Files can be pasted or dropped too.")
        .child("+"))
      .content(v_flex().p(4).gap(1).mb(6).rounded(8).bg(t.popover).border(1).border_color(t.border).child(this.plusContent(t)));
  }

  // The talk button at the box's bottom right: voice.js opens Windows voice typing on the box.
  talkButton(t) {
    return div().id("talk-button").flex_none().size(26).flex().items_center().justify_center().rounded(7)
      .cursor_pointer().text_color(this.talking ? t.accent : t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(VOICE_TOOLTIP)
      .on_click((_e, cx) => this.talk(cx))
      .child(svg("mods/backlog-sessions/mic.svg").size(15));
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

    // One centred column the greeting, the box and the project list share.
    const column = () => v_flex().w_full().max_w(COLUMN + 32).min_h(0).mx_auto().px(16).gap(6);
    const where = v_flex().w_full().min_h(0).gap(6)
      .child(div().flex_none().px(4).text_size(12).text_color(t.muted).child("Where should Claude work?"))
      .child(v_flex().id("where").min_h(0).max_h(340).p(4).gap(1).rounded(10).border(1).border_color(t.border).bg(t.chrome).overflow_y_scrollbar()
        .when(choices.length === 0, (el) => el.child(div().px(10).py(6).text_size(12).text_color(t.muted).child("No folders known yet.")))
        .children(choices.map((c) => this.folderRow(t, c, "where")))
        .when(this.listRow(t, "where-list") !== null, (el) => el.child(this.listRow(t, "where-list")))
        .child(this.browseRow(t, "where-browse")));

    const folderDrop = this.dropdown(t, "folder", "bottom_left", folderLabel, "Where Claude works",
      v_flex().w(360).gap(1).children(choices.map((c) => this.folderRow(t, c, "drop-folder"))).child(this.browseRow(t, "drop-browse")));
    // Claude's own list, once the chat has read it off a /model picker on this computer.
    const names = shared(MODEL_LIST)?.local?.main;
    const modelDrop = this.dropdown(t, "model", "bottom_right", modelLabel(this.model, this.effort, names), "Model and effort",
      v_flex().w(220).gap(1)
        .child(this.head(t, "Model"))
        .children([DEFAULT, ...MODELS].map((m) => this.pickRow(t, `model-${m}`, m === DEFAULT ? "Default" : modelLabel(m, DEFAULT, names), m === this.model, () => { this.model = m; this.keepLaunch(); })))
        .child(div().my(4).h(1).bg(t.border))
        .child(this.head(t, "Effort"))
        .children([DEFAULT, ...EFFORTS].map((e) => this.pickRow(t, `effort-${e}`, e === DEFAULT ? "Default" : effortLabel(e), e === this.effort, () => { this.effort = e; this.keepLaunch(); }))));
    const modeDrop = this.dropdown(t, "mode", "bottom_right", modeLabel(this.mode), "Permission mode",
      v_flex().w(320).gap(1).child(this.head(t, "Permission mode")).children(PERMISSION_MODES.map((m) => this.modeRow(t, m))));
    // Only once an account is set up: with none, every start is Default's, as before.
    const accounts = this.agentSettings.accounts;
    const account = this.account(chosen);
    const accountDrop = accounts.length === 0 ? null : this.dropdown(t, "account", "bottom_right", account.name, "The Claude account it runs under",
      v_flex().w(340).gap(1).child(this.head(t, "Account"))
        .children([DEFAULT_ACCOUNT, ...accounts].map((a) => this.pickRow(t, `account-${a.id}`, a.name, a.id === account.id, (cx) => { this.accountPick = a.id; if (this.folder) this.discover(this.folder, cx); }, this.accountEmails[a.id]))));
    const worktree = h_flex().id("chip-worktree").min_w(0).max_w_full().flex_shrink_1().gap(6).px(8).h(26).items_center().rounded(7).cursor_pointer()
      .text_size(12).text_color(this.worktree ? t.foreground : t.muted)
      .hover((s) => s.bg(t.hover))
      .tooltip(`A new worktree of ${git?.repository ?? "the repository"} on its own branch`)
      .on_click((_e, cx) => { this.worktree = !this.worktree; cx.notify(); })
      .child(div().w(13).h(13).flex_none().rounded(3).border(1).border_color(this.worktree ? t.accent : t.input)
        .when(this.worktree, (b) => b.bg(t.accent)))
      .child(div().flex_none().child("Worktree"))
      .when(this.worktree, (el) => el.child(div().min_w(0).truncate().text_color(t.dim).child(this.branch(text))));

    return v_flex()
      .id("new-session")
      .key_context("BacklogNewSession")
      .track_focus(this.handle)
      .on_action(LEAVE, () => this.leave())
      .on_key_down((e) => { if (e.key === "escape") this.leave(); })
      // Files dropped anywhere on the view attach to the first message. herdr reports no drag
      // hovering a mod, so there is no highlight while dragging; the chips show what landed.
      .on_drop((e, cx) => { if (!this.starting) this.attach(attachmentsFrom(e?.paths ?? []), cx); })
      .size_full()
      .min_h(0)
      .bg(t.background)
      .font_family(fonts.base)
      .text_size(13)
      .text_color(t.foreground)
      // The regions over and under the box share the height left, so the box sits in the middle and
      // stays there whatever either one shows.
      .child(column().flex_1().justify_end().pt(16).pb(10)
        // The / menu takes the greeting's place; in a short pane the greeting gives way first.
        .child(menu ?? div().min_h(0).overflow_hidden().pb(14).text_center().text_size(28).font_semibold().font_family(fonts.heading).child(greeting(new Date().getHours())))
        .when(Boolean(this.error), (el) => el.child(div().flex_none().px(4).text_size(12).text_color(t.errorText).child(this.error)))
        .when(this.starting, (el) => el.child(div().flex_none().px(4).text_size(12).text_color(t.muted).child("Starting…")))
        .when(Boolean(this.note), (el) => el.child(div().flex_none().px(4).text_size(12).text_color(t.muted).child(this.note)))
        .when(this.addDirs.length > 0, (el) => el.child(h_flex().flex_none().flex_wrap().gap(6).items_center()
          .child(div().text_size(11.5).text_color(t.dim).child("Also works in"))
          .children(this.addDirs.map((f) => this.dirChip(t, f)))))
        .when(this.attached.length > 0, (el) => el.child(h_flex().flex_none().flex_wrap().gap(6)
          .children(this.attached.map((a, i) => this.attachmentChip(t, a, i))))))
      .child(column().flex_none()
        .child(v_flex().id("new-session-box").gap(6).p(8).rounded(12).bg(t.chrome).border(1).border_color(t.input)
          .when(Boolean(menu), (el) => el.key_context("BacklogSlash"))
          .on_action(`${MENU}down`, (_e, cx) => this.menuKey("down", cx))
          .on_action(`${MENU}up`, (_e, cx) => this.menuKey("up", cx))
          .on_action(`${MENU}fill`, (_e, cx) => this.menuKey("fill", cx))
          .on_action(`${MENU}close`, (_e, cx) => this.menuKey("close", cx))
          .on_action(`${MENU}leave`, (_e, cx) => this.menuKey("leave", cx))
          .child(div().w_full().min_w(0).px(4).pt(2).child(Textarea.new(this.task)))
          .child(h_flex().items_center().justify_between()
            .child(this.plusButton(t))
            .when(windows(), (el) => el.child(this.talkButton(t)))))
        // In a narrow pane the model and mode chips wrap to a second row.
        .child(h_flex().flex_wrap().gap(6).items_center()
          .child(folderDrop)
          .when(Boolean(git), (el) => el.child(worktree))
          .child(div().flex_1())
          .child(h_flex().flex_none().gap(6).items_center()
            .when(Boolean(accountDrop), (el) => el.child(accountDrop))
            .child(modelDrop)
            .child(modeDrop))))
      .child(column().flex_1().pt(18).pb(16).child(where));
  }
}
