// The New session dialog: a folder, then the start settings, then Start. Opened by the Menu
// header's New session (backlog-area) and the palette's "New session", both `mod.open`, so it is
// this mod's mod.json overlay.
//
// Folders: the clone of every repository a live session works in (git's common dir, as
// backlog-projects reads it), the live sessions' own folders, the recent starts (kept in this
// mod's localStorage), and Browse… (herdr's pickFolder). For a folder inside a clone, New worktree
// makes `<root>/<repository>/<branch slug>` from the clone first; `<root>` is
// BACKLOG_HERDR_WORKTREES, else the orchestrator's D:/worktrees/herdr.
//
// Start runs `tab.new` in the focused space with the start-claude.ps1 launcher on a conversation
// named up front, hands the start on as `backlog.pendingStarts` and closes. backlog-projects,
// whose pane outlives this dialog, claims it the way it claims a project manager: the new tab not
// in the snapshot, its unlabelled live terminal, labelled `claude.session=<id>`, then selected in
// the menu (`backlog.selectedSession`). An Esc or a click beside the dialog cannot lose the label.

import { div } from "gpui-kit";
import { v_flex, h_flex, Input, InputState, Textarea, TextareaState } from "gpui-base";
import { appHome, checking, closeOverlay, exec, pickFolder, props, run, setShared, shared, spaces, terminals, theme, window as app } from "herdr";
import { button as buttonStyle, fonts, palette } from "./backlog-theme.js";
import {
  AGENT_LABEL, DEFAULT, DEFAULT_PERMISSION_MODE, EFFORTS, MODELS, PENDING_STARTS, PERMISSION_MODES, SESSION_LABEL,
  addPendingStart, cloneFolderOf, folderChoices, newTranscriptId, rememberFolder, repositoryOf, slashed,
  startArguments, worktreePlan, worktreeRoot,
} from "./sessions.js";

// This mod's recent starts.
const RECENT = "recent";
const ROOT_VARIABLE = "BACKLOG_HERDR_WORKTREES";

const MODEL_NAMES = { [DEFAULT]: "Default", opus: "Opus", fable: "Fable", sonnet: "Sonnet", haiku: "Haiku" };
const MODE_NAMES = { acceptEdits: "Accept edits", plan: "Plan", auto: "Auto", manual: "Manual", dontAsk: "Don't ask", bypassPermissions: "Bypass" };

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

export default class NewSession {
  init(p, cx) {
    this.overlay = p.overlay ?? null;
    this.recent = readRecent();
    // folder key → { clone, repository } once git answered, null while it is asked or outside git.
    this.git = new Map();
    this.picked = [];
    this.folder = null;
    this.mode = DEFAULT_PERMISSION_MODE;
    this.model = DEFAULT;
    this.effort = DEFAULT;
    this.worktree = false;
    this.starting = false;
    this.error = null;
    this.name = InputState.new({ placeholder: "Session name (optional; PLAN: … lists it in Shaping)" });
    this.branch = InputState.new({ placeholder: "Branch for the new worktree" });
    this.task = TextareaState.new({ placeholder: "First message (optional)", rows: 3 });
    for (const input of [this.name, this.branch, this.task]) input.on("change", (_e, cx) => { this.error = null; cx.notify(); });
    if (checking()) return;
    for (const folder of [...this.liveFolders(), ...this.recent]) this.resolve(folder, cx);
  }

  // The folders of the live sessions: a terminal that carries a conversation or reports a status,
  // never a long-running agent's.
  liveFolders() {
    return terminals()
      .filter((t) => t?.state === "live" && t.cwd && !labelsOf(t)[AGENT_LABEL] && (t.status || labelsOf(t)[SESSION_LABEL]))
      .map((t) => slashed(t.cwd));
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
    const known = [...this.git.values()].filter(Boolean);
    const clones = [...new Map(known.map((g) => [keyOf(g.clone), { folder: g.clone, repository: g.repository }])).values()]
      .sort((a, b) => a.repository.localeCompare(b.repository));
    const repoOf = (folder) => this.git.get(keyOf(folder))?.repository ?? repositoryOf(folder);
    return folderChoices({
      clones,
      picked: this.picked,
      liveFolders: this.liveFolders(),
      recent: this.recent,
      windows: windows(),
      repoOf,
    });
  }

  choose(folder, cx) {
    this.folder = slashed(folder);
    this.error = null;
    this.resolve(this.folder, cx);
    if (!this.cloneOf(this.folder)) this.worktree = false;
  }

  cloneOf(folder) {
    return folder ? this.git.get(keyOf(folder)) ?? null : null;
  }

  browse(cx) {
    cx.spawn(async (cx) => {
      const folder = await pickFolder({ prompt: "Choose" }).catch(() => null);
      if (folder) {
        this.picked = [slashed(folder), ...this.picked.filter((f) => keyOf(f) !== keyOf(folder))];
        this.choose(folder, cx);
      }
      cx.notify();
    });
  }

  // BACKLOG_HERDR_WORKTREES as the person's environment has it (a mod reads no environment of
  // its own), else the orchestrator's root.
  async root() {
    const out = await exec("pwsh", ["-NoLogo", "-NoProfile", "-Command", `[Environment]::GetEnvironmentVariable('${ROOT_VARIABLE}')`], { timeout: 10_000 }).catch(() => null);
    return worktreeRoot(out?.code === 0 ? out.stdout : null);
  }

  start(cx) {
    if (this.starting || !this.folder) return;
    this.starting = true;
    this.error = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        let folder = this.folder;
        if (this.worktree) {
          const git = this.cloneOf(folder);
          const plan = worktreePlan({ clone: git?.clone, repository: git?.repository, branch: this.branch.value().trim(), root: await this.root() });
          const made = await exec("git", plan.args, { timeout: 120_000 }).catch((e) => ({ code: 1, stderr: String(e?.message ?? e) }));
          if (made.code !== 0) throw new Error((made.stderr || made.stdout || "git worktree add failed.").trim());
          folder = plan.folder;
        }
        const transcriptId = newTranscriptId();
        const launcher = props()?.launcher ?? `${appHome()}/bin/start-claude.ps1`;
        const args = startArguments({
          folder, name: this.name.value(), permissionMode: this.mode, model: this.model, effort: this.effort,
          task: this.task.value(), launcher, transcriptId,
        });
        const before = new Set(spaces().flatMap((s) => (s.tabs ?? []).map((t) => t.id)));
        run("tab.new", args);
        this.recent = rememberFolder(this.recent, folder);
        try {
          localStorage.setItem(RECENT, JSON.stringify(this.recent));
        } catch {
          // Kept for this dialog only.
        }
        setShared(PENDING_STARTS, addPendingStart(shared(PENDING_STARTS), { since: Date.now(), before: [...before], folder: args.folder, name: args.name ?? null, transcriptId }));
        if (this.overlay) closeOverlay(this.overlay);
        return;
      } catch (e) {
        this.error = String(e?.message ?? e);
        this.starting = false;
      }
      cx.notify();
    });
  }

  // A row of choices, one chip each, the picked one filled.
  chips(t, id, values, current, names, onPick) {
    return h_flex().gap(4).flex_wrap().children(values.map((v) => div()
      .id(`${id}-${v}`)
      .px(8)
      .py(3)
      .rounded(5)
      .border_1()
      .text_size(12)
      .cursor_pointer()
      .border_color(v === current ? t.accent : t.input)
      .text_color(v === current ? t.foreground : t.muted)
      .when(v === current, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { onPick(v); cx.notify(); })
      .child(names?.[v] ?? v)));
  }

  field(t, label, child) {
    return v_flex().gap(4).child(div().text_size(11).font_semibold().text_color(t.muted).child(label)).child(child);
  }

  folderRow(t, c) {
    const on = this.folder && keyOf(this.folder) === keyOf(c.folder);
    return h_flex()
      .id(`folder-${c.folder}`)
      .h(30)
      .px(8)
      .gap(8)
      .items_center()
      .rounded(6)
      .cursor_pointer()
      .when(on, (el) => el.bg(t.selected))
      .hover((s) => s.bg(on ? t.selected : t.hover))
      .on_click((_e, cx) => { this.choose(c.folder, cx); cx.notify(); })
      .child(div().flex_none().font_semibold().child(c.label))
      .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.muted).child(c.detail));
  }

  render(_cx) {
    const t = palette(theme());
    const choices = this.choices();
    const git = this.cloneOf(this.folder);
    const input = (state) => Input.new(state).h(30).px(8).rounded(6).border_1().border_color(t.input).bg(t.background).text_color(t.foreground);
    const canStart = Boolean(this.folder) && !this.starting && (!this.worktree || Boolean(this.branch.value().trim()));
    return v_flex()
      .id("new-session")
      .w_full()
      .h_full()
      .min_h(0)
      .p(14)
      .gap(10)
      .bg(t.popover)
      .font_family(fonts.base)
      .text_size(13)
      .text_color(t.foreground)
      .child(div().font_semibold().text_size(15).child("New session"))
      .child(v_flex().id("new-session-body").flex_1().min_h(0).gap(12).overflow_y_scrollbar()
        .child(this.field(t, "FOLDER", v_flex().gap(2)
          .when(choices.length === 0, (el) => el.child(div().px(8).text_size(12).text_color(t.muted).child("No folders known yet: Browse… for one.")))
          .children(choices.map((c) => this.folderRow(t, c)))
          .child(h_flex().id("folder-browse").h(30).px(8).items_center().rounded(6).cursor_pointer().text_color(t.accent)
            .hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => this.browse(cx))
            .child("Browse…"))))
        .when(Boolean(git), (el) => el.child(v_flex().gap(6)
          .child(h_flex().id("worktree-toggle").gap(8).items_center().cursor_pointer()
            .on_click((_e, cx) => { this.worktree = !this.worktree; if (this.worktree) this.branch.focus(); cx.notify(); })
            .child(div().w(14).h(14).rounded(3).border_1().border_color(this.worktree ? t.accent : t.input)
              .when(this.worktree, (b) => b.bg(t.accent)))
            .child(div().child(`New worktree of ${git?.repository ?? "the repository"}`)))
          .when(this.worktree, (w) => w.child(input(this.branch)))))
        .child(this.field(t, "SESSION NAME", input(this.name)))
        .child(this.field(t, "PERMISSION MODE", this.chips(t, "mode", PERMISSION_MODES, this.mode, MODE_NAMES, (v) => { this.mode = v; })))
        .child(this.field(t, "MODEL", this.chips(t, "model", [DEFAULT, ...MODELS], this.model, MODEL_NAMES, (v) => { this.model = v; })))
        .child(this.field(t, "EFFORT", this.chips(t, "effort", [DEFAULT, ...EFFORTS], this.effort, { [DEFAULT]: "Default" }, (v) => { this.effort = v; })))
        .child(this.field(t, "FIRST MESSAGE", Textarea.new(this.task).min_h(60).px(8).py(6).rounded(6).border_1().border_color(t.input).bg(t.background))))
      .when(Boolean(this.error), (el) => el.child(div().text_size(12).text_color(t.errorText).child(this.error)))
      .child(h_flex().gap(6).items_center().justify_end()
        .child(buttonStyle(div().id("cancel")).on_click(() => { if (this.overlay) closeOverlay(this.overlay); }).child("Cancel"))
        .child(buttonStyle(div().id("start"), { primary: canStart })
          .when(canStart, (el) => el.on_click((_e, cx) => this.start(cx)))
          .when(!canStart, (el) => el.text_color(t.dim))
          .child(this.starting ? "Starting…" : "Start")));
  }
}
