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
// Start runs `tab.new` in the focused space with the start-claude.ps1 launcher on a conversation
// named up front, the box's text as its first message, hands the start on as
// `backlog.pendingStarts` (backlog-projects labels its terminal `claude.session=<id>` and selects
// it in the menu), and turns the area to the Chat view, where the session is. Esc, or Chat or
// Terminal in the area's header, leaves the view.

import { div } from "gpui-kit";
import { v_flex, h_flex, Popover, Textarea, TextareaState } from "gpui-base";
import { appHome, checking, exec, layout, pickFolder, props, run, setShared, shared, spaces, terminals, theme, window as app } from "herdr";
import { fonts, palette } from "./backlog-theme.js";
import { BacklogClient } from "./backlog.js";
import {
  AGENT_LABEL, DEFAULT, DEFAULT_PERMISSION_MODE, EFFORTS, MODELS, PENDING_STARTS, PERMISSION_MODES, SESSION_LABEL,
  addPendingStart, branchFrom, cloneFolderOf, defaultFolder, effortLabel, folderChoices, modeDescription, modeLabel, modelLabel, newTranscriptId,
  projectChoices, rememberFolder, repositoryOf, sessionNameFrom, slashed, startArguments, worktreePlan, worktreeRoot,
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
    this.task.on("change", (_e, cx) => { if (this.error) { this.error = null; cx.notify(); } });
    // Enter has already put its newline in by now; Shift+Enter keeps it.
    this.task.on("submit", (e, cx) => { if (!e.shift) this.start(cx); });
    try {
      cx.bind_keys(["Input", "Textarea", "TextArea"].map((box) => ({ keystroke: "escape", action: LEAVE, context: `BacklogNewSession > ${box}` })));
    } catch {
      // Esc in the box then does nothing; Chat in the header still leaves.
    }
    this.handle = cx.focus_handle();
    if (checking()) return;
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
        if (this.folder) this.resolve(this.folder, cx);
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
    // Known outside git (or not answered yet): no worktree to make from it.
    if (!this.cloneOf(this.folder)) this.worktree = false;
    this.task.focus();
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
          task: text, launcher, transcriptId,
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

  render(_cx) {
    const t = palette(theme());
    const choices = this.choices();
    const chosen = choices.find((c) => this.folder && keyOf(c.folder) === keyOf(this.folder));
    const git = this.cloneOf(this.folder);
    const text = this.task.value();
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
        .child(div().id("new-session-box").p(6).rounded(8).bg(t.chrome).border(1).border_color(t.input)
          .child(Textarea.new(this.task)))
        .child(h_flex().gap(6).items_center()
          .child(folderDrop)
          .when(Boolean(git), (el) => el.child(worktree))
          .child(div().flex_1())
          .child(modelDrop)
          .child(modeDrop)));
  }
}
