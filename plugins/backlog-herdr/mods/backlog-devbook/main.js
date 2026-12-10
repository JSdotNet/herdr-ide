// The Devbook tab of the tool panes (layouts/backlog.json, design artboard Devbook): a search box,
// the chapter tree of the followed session's repository with each chapter's open notes, and the
// chosen chapter drawn with TextView.markdown. Selecting words in it opens a note box; Post note
// sends a Devbook note through the Herdr mods grant (devbook_post_note), which is where
// handle-remarks reads it.
//
// The tab belongs to one session: the one picked in the menu (`backlog.selectedSession`) when it
// opens, else the focused agent, kept while its terminal lives. It reads that session's devbook
// from the Markdown in its worktree, the way the desktop app does: the chapters `git ls-files`
// lists under .devbook/, each read from the disk and parsed by devbook-source.js. Note counts
// stay the default branch's, from list_knowledge_chapters. A session with no worktree, or none
// with a .devbook/ folder, falls back to the app: the tree from list_knowledge_chapters, a chapter
// from read_knowledge_chapter, and "Default branch" in the footer. The repository is the
// worktree's GitHub remote. props: { build? } — "release" or "debug" to pin which Backlog app is
// asked.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, TextView, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { agents, checking, exec, focused, panes, props, readTextFile, shared, terminals, theme, window as app } from "herdr";
import { BacklogClient } from "./backlog.js";
import { badge, button as buttonStyle, colors, fonts, message, palette } from "./backlog-theme.js";
import { SELECTED, followedAddress, noteAddress, noteBody, repositoryOfRemote, treeOf } from "./devbook.js";
import { chapterOf, chapterPaths, devbookOf } from "./devbook-source.js";

// How often the followed session is looked at, and the tree read again for new note counts.
const TICK_MS = 2_000;
const TREE_MS = 30_000;
const REMOTE_MS = 60_000;

// How many chapter files are read at once.
const READS = 16;

const failure = (e) => String(e?.message ?? e);
const baseName = (path) => String(path ?? "").replace(/[\\/]+$/, "").split(/[\\/]/).at(-1) ?? "";

// The status badge a tone's modifier wears: DevbookStatus's badge--status-* colours.
const STATUS_STYLE = {
  draft: { bg: colors.backgroundRaised, ink: colors.textSecondary },
  ready: { bg: colors.info, ink: colors.textPrimary },
  active: { bg: colors.primary, ink: colors.textInverse },
  done: { bg: colors.success, ink: colors.textPrimary },
  blocked: { bg: colors.error, ink: colors.textPrimary },
  archived: { bg: null, ink: colors.textDisabled, line: colors.border },
  "": { bg: colors.backgroundRaised, ink: colors.textPrimary },
};

async function inBatches(items, size, read) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(read))));
  return out;
}

export default class DevbookTab extends View {
  init(_props, cx) {
    this.backlog = new BacklogClient(props()?.build ?? null);
    this.places = new Map(); // cwd → { root: the worktree or null, repository: owner/name or null, at }
    this.session = null; // the terminal address of the session this tab belongs to
    this.root = null; // that session's worktree
    this.repository = null;
    this.source = null; // "worktree" when the tree is read from this.root's Markdown, "default" from the app
    this.chapters = null; // the tree's answer, list_knowledge_chapters' shape
    this.treeAt = 0;
    this.treeSeq = 0;
    this.collapsed = new Set(); // folder keys the reader closed
    this.open = null; // { path, markdown } of the chapter shown, markdown null while it is read
    this.selection = null; // { path, text, range } the note box is about
    this.posting = false;
    this.said = null; // a line under the note box: what happened to the last note
    this.problem = null;
    this.busy = false;

    this.search = InputState.new({ placeholder: "Search chapters" });
    this.search.on("change", (_e, cx) => cx.notify());
    this.note = TextareaState.new({ placeholder: "Note on the highlighted words" });
    this.note.set_auto_grow(2, 6);

    if (checking()) return;
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    cx.timer.after(50, (cx) => this.tick(cx));
  }

  // The session this tab belongs to: the first one followed, kept while its terminal lives; a
  // closed one hands the tab to the session followed now.
  address() {
    const live = new Set(terminals().map((t) => t.address));
    if (this.session && live.has(this.session)) return this.session;
    const agent = focused()?.agent ?? agents().find((a) => a.focused)?.address ?? null;
    this.session = followedAddress(shared(SELECTED), agent, live);
    return this.session;
  }

  // The session's worktree and its repository, asked of git once per folder; a folder without
  // either is asked again after a minute, so a remote added or a slow git later is seen.
  async placeNow() {
    const address = this.address();
    const cwd = address ? panes().find((p) => p.terminal === address)?.cwd ?? null : null;
    if (!cwd) return { root: null, repository: null };
    const known = this.places.get(cwd);
    if (!known || ((!known.repository || !known.root) && Date.now() - known.at > REMOTE_MS)) {
      const git = (args) => exec("git", ["-C", cwd, ...args], { timeout: 10_000 }).catch(() => null);
      const [top, remote] = await Promise.all([git(["rev-parse", "--show-toplevel"]), git(["remote", "get-url", "origin"])]);
      this.places.set(cwd, {
        root: top?.code === 0 ? top.stdout.trim() || null : null,
        repository: remote?.code === 0 ? repositoryOfRemote(remote.stdout) : null,
        at: Date.now(),
      });
    }
    return this.places.get(cwd);
  }

  tick(cx) {
    if (this.busy || app()?.visible === false) return;
    this.busy = true;
    cx.spawn(async (cx) => {
      try {
        if (await this.refresh()) cx.notify();
      } catch (e) {
        this.backlog.forget();
        this.problem = failure(e);
        cx.notify();
      } finally {
        this.busy = false;
      }
    });
  }

  // Answers whether anything shown changed.
  async refresh() {
    const { root, repository } = await this.placeNow();
    if (root !== this.root || repository !== this.repository) {
      Object.assign(this, { root, repository, source: null, countsProblem: null, chapters: null, treeAt: 0, open: null, selection: null, said: null, problem: null });
      if (!root && !repository) return true;
    }
    if ((!root && !repository) || Date.now() - this.treeAt < TREE_MS) return false;
    await this.readTree();
    return true;
  }

  // The worktree's chapters, parsed; null when it has no worktree or no chapter under .devbook/.
  async readWorktree(root) {
    if (!root) return null;
    const out = await exec("git", ["-C", root, "-c", "core.quotePath=false", "ls-files", "--cached", "--others", "--exclude-standard", "--", ".devbook"], { timeout: 20_000 }).catch(() => null);
    const paths = out?.code === 0 ? chapterPaths(out.stdout) : [];
    if (paths.length === 0) return null;
    const read = await inBatches(paths, READS, async (path) => {
      const markdown = await readTextFile(`${root}/${path}`).catch(() => null);
      return markdown === null ? null : chapterOf(path, markdown);
    });
    const chapters = read.filter(Boolean);
    return chapters.length ? chapters : null;
  }

  // Each read is numbered, so a slow answer never replaces a newer one. The worktree's Markdown
  // first; the app's listing for the note counts, and for the whole tree when there is none.
  async readTree() {
    const { root, repository } = this;
    const seq = ++this.treeSeq;
    this.treeAt = Date.now();
    const local = await this.readWorktree(root);
    let notes = null;
    let problem = null;
    if (repository) {
      try {
        notes = await this.backlog.call("list_knowledge_chapters", { repository });
      } catch (e) {
        if (!local) throw e;
        this.backlog.forget();
        problem = failure(e);
      }
    }
    if (root !== this.root || repository !== this.repository || seq !== this.treeSeq) return;
    this.source = local ? "worktree" : "default";
    this.chapters = local ? devbookOf(local, notes) : notes;
    this.problem = null;
    this.countsProblem = problem;
  }

  openChapter(path, cx) {
    if (this.open?.path === path) return;
    const { repository, root, source } = this;
    const current = () => this.repository === repository && this.root === root && this.source === source && this.open?.path === path;
    this.open = { path, markdown: null };
    this.selection = null;
    this.said = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const markdown = source === "worktree"
          ? await readTextFile(`${root}/${path}`)
          : (await this.backlog.call("read_knowledge_chapter", { repository, chapterPath: path }))?.markdown;
        if (current()) this.open = { path, markdown: String(markdown ?? "") };
      } catch (e) {
        this.backlog.forget();
        if (current()) this.open = { path, markdown: null, error: failure(e) };
      }
      cx.notify();
    });
  }

  postNote(cx) {
    const sel = this.selection;
    const text = this.note.value().trim();
    if (!sel || !text || this.posting || !this.open?.markdown || !this.repository) return;
    this.posting = true;
    this.said = null;
    cx.notify();
    const repository = this.repository;
    cx.spawn(async (cx) => {
      try {
        await this.backlog.call("devbook_post_note", {
          repository,
          address: noteAddress(sel.path, this.open.markdown, sel.range),
          body: noteBody(sel.text, text),
          kind: "comment",
        });
        this.note.set_value("");
        this.selection = null;
        this.said = { ok: true, text: "Note posted: a session picks it up through handle-remarks." };
        await this.readTree().catch(() => {});
      } catch (e) {
        this.backlog.forget();
        this.said = { ok: false, text: `Not posted: ${failure(e)}` };
      } finally {
        this.posting = false;
        cx.notify();
      }
    });
  }

  button(t, id, label, primary, enabled, onClick) {
    return buttonStyle(div().id(id), { primary })
      .px(10)
      .when(primary, (el) => el.font_semibold())
      .when(!primary, (el) => el.border_color(t.strong))
      .when(!enabled, (el) => el.opacity(0.5))
      .when(enabled, (el) => el.cursor_pointer().on_click((_e, cx) => onClick(cx)))
      .child(label);
  }

  count(t, n) {
    return badge(div()).child(String(n));
  }

  // A chapter's status, in the word and tone the desktop app draws it with.
  status(t, status) {
    const s = STATUS_STYLE[status.modifier] ?? STATUS_STYLE[""];
    return div().px(6).h(18).flex().items_center().rounded(3).text_size(11).text_color(s.ink)
      .when(Boolean(s.bg), (el) => el.bg(s.bg))
      .when(Boolean(s.line), (el) => el.border(1).border_color(s.line))
      .child(status.word);
  }

  tree(t) {
    const list = v_flex().id("devbook-tree").gap(2).p(8).max_h(320).overflow_y_scrollbar()
      .border_b(1).border_color(t.border);
    if (!this.chapters) return list.child(div().px(6).text_size(12).text_color(t.muted).child(this.problem ? `Backlog: ${this.problem}` : "Reading the devbook…"));
    if (this.problem) list.child(div().px(6).text_size(12).text_color(t.muted).child(`Backlog: ${this.problem}`));
    else if (this.countsProblem) list.child(div().px(6).text_size(12).text_color(t.muted).child(`Note counts unavailable — Backlog: ${this.countsProblem}`));
    const query = this.search.value();
    const folders = treeOf(this.chapters, query);
    if (folders.length === 0) return list.child(div().px(6).text_size(12).text_color(t.muted).child(query.trim() ? "No chapter matches." : "This repository has no devbook folder."));
    for (const f of folders) {
      const shut = this.collapsed.has(f.key) && !query.trim();
      list.child(h_flex().id(`folder-${f.key}`).gap(6).h(26).px(6).items_center().rounded(6).cursor_pointer()
        .text_color(t.muted).hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { if (shut) this.collapsed.delete(f.key); else this.collapsed.add(f.key); cx.notify(); })
        .child(div().w(12).child(svg(`mods/backlog-devbook/chevron-${shut ? "right" : "down"}.svg`).size(12)))
        .child(div().flex_1().truncate().child(f.label))
        .when(shut && f.notes > 0, (el) => el.child(this.count(t, f.notes))));
      if (shut) continue;
      if (!f.available) {
        list.child(div().pl(24).text_size(12).text_color(t.muted).child(f.message ?? "Not readable now."));
        continue;
      }
      for (const g of f.groups) {
        if (g.name) list.child(div().pl(24).pt(4).text_size(11).font_semibold().text_color(t.muted).child(g.name));
        for (const c of g.chapters) {
          const on = this.open?.path === c.path;
          list.child(h_flex().id(`chapter-${c.path}`).gap(8).h(26).items_center().rounded(6).cursor_pointer()
            .pl(g.name ? 36 : 24).pr(6)
            .when(on, (el) => el.bg(t.selected))
            .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
            .tooltip(c.path)
            .on_click((_e, cx) => this.openChapter(c.path, cx))
            .child(div().flex_1().truncate().text_color(on ? t.foreground : t.muted).child(c.name))
            .when(Boolean(c.status), (el) => el.child(this.status(t, c.status)))
            .when(c.notes > 0, (el) => el.child(this.count(t, c.notes))));
        }
      }
    }
    return list;
  }

  noteBox(t) {
    const sel = this.selection;
    const box = v_flex().gap(8).p(10).rounded(8).bg(t.chrome).border(1).border_color(t.accent)
      .child(div().text_size(12).text_color(t.muted).truncate().child(`Note on “${sel.text}”`))
      .child(div().rounded(6).border(1).border_color(t.strong).bg(t.background).p(6).child(Textarea.new(this.note)))
      .child(h_flex().gap(8).justify_end()
        .child(this.button(t, "note-cancel", "Cancel", false, !this.posting, (cx) => { this.selection = null; this.note.set_value(""); cx.notify(); }))
        .child(this.button(t, "note-post", this.posting ? "Posting…" : "Post note", true, !this.posting, (cx) => this.postNote(cx))));
    return box;
  }

  chapter(t) {
    const pane = v_flex().id("devbook-chapter").flex_1().min_h(0).p(16).gap(12).overflow_y_scrollbar();
    if (!this.open) return pane.child(div().text_size(12).text_color(t.muted).child("Pick a chapter. Select words in it to leave a note."));
    if (this.open.error) return pane.child(message(h_flex(), { marker: div() })
      .child(div().flex_1().min_w(0).child(`Backlog: ${this.open.error}`)));
    if (this.open.markdown === null) return pane.child(div().text_size(12).text_color(t.muted).child("Reading the chapter…"));
    const path = this.open.path;
    const md = this.open.markdown;
    let view = TextView.markdown(`devbook-md-${path}`, md).selectable(true).on_selection_change((s, cx) => {
      if (s?.text) {
        this.selection = { path, text: s.text, range: s.range ?? null };
        this.said = null;
        cx.notify();
      }
    });
    const range = this.selection?.path === path ? this.selection.range : null;
    if (range) view = view.highlight_range(range.start, range.end, t.selection);
    // An archived repository's devbook is read-only: Backlog refuses a note there. A worktree with
    // no GitHub remote has no devbook in Backlog to post one to.
    const archived = this.chapters?.archived === true || !this.repository;
    return pane
      .child(div().text_size(11).text_color(t.muted).truncate().child(path))
      .child(view)
      .when(this.selection?.path === path && !archived, (el) => el.child(this.noteBox(t)))
      .when(this.selection?.path === path && archived, (el) => el.child(div().text_size(12).text_color(t.muted)
        .child(this.repository ? "This repository is archived: its devbook takes no new notes." : "This worktree has no GitHub remote, so a note has nowhere to go.")))
      .when(Boolean(this.said) && this.said.ok, (el) => el.child(div().text_size(12).text_color(t.done).child(this.said.text)))
      .when(Boolean(this.said) && !this.said.ok, (el) => el.child(message(h_flex(), { marker: div() })
        .child(div().flex_1().min_w(0).child(this.said.text))));
  }

  render(_cx) {
    const t = palette(theme());
    const root = v_flex().id("backlog-devbook").size_full().bg(t.background).font_family(fonts.base).text_size(13).text_color(t.foreground);
    if (!this.repository && !this.root) {
      return root.p(14).child(div().text_size(12).text_color(t.muted)
        .child(this.session ? "This session's folder is no git worktree, so it has no devbook." : "Pick a session in the menu, or focus a Claude tab."));
    }
    if (!this.repository && this.source === "default") {
      return root.p(14).child(div().text_size(12).text_color(t.muted)
        .child("This worktree has no .devbook/ folder and no GitHub remote, so it has no devbook."));
    }
    const where = this.source === "worktree" ? `worktree ${baseName(this.root)}` : this.source === "default" ? "Default branch" : null;
    const footer = [this.repository ?? baseName(this.root), where, "notes reach a session through handle-remarks"].filter(Boolean).join(" · ");
    return root
      .child(h_flex().px(14).py(10).gap(8).items_center().border_b(1).border_color(t.border)
        .child(div().flex_1().h(32).px(10).flex().items_center().rounded(8).border(1).border_color(t.strong).bg(t.chrome)
          .child(Input.new(this.search).flex_1().text_size(13))))
      .child(this.tree(t))
      .child(this.chapter(t))
      .child(div().px(14).py(10).border_t(1).border_color(t.border).text_size(12).text_color(t.muted)
        .child(footer));
  }
}
