// The Devbook tab of the tool panes (layouts/backlog.json, design artboard Devbook): a search box,
// the chapter tree of the followed session's repository with each chapter's open notes, and the
// chosen chapter drawn with TextView.markdown. Selecting words in it opens a note box; Post note
// sends a Devbook note through the Herdr mods grant (devbook_post_note), which is where
// handle-remarks reads it.
//
// Everything comes from the Backlog app, never the disk, so the tab shows what the app's Devbook
// panels show: the tree from list_knowledge_chapters, a chapter from read_knowledge_chapter. The
// session followed is the one picked in the menu (`backlog.selectedSession`), else the focused
// agent; its repository is its folder's GitHub remote. props: { build? } — "release" or "debug" to
// pin which Backlog app is asked.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, TextView, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { agents, checking, exec, focused, panes, props, shared, terminals, theme, window as app } from "herdr";
import { BacklogClient } from "./backlog.js";
import { badge, button as buttonStyle, fonts, message, palette } from "./backlog-theme.js";
import { SELECTED, followedAddress, noteAddress, noteBody, repositoryOfRemote, treeOf } from "./devbook.js";

// How often the followed session is looked at, and the tree read again for new note counts.
const TICK_MS = 2_000;
const TREE_MS = 30_000;
const REMOTE_MS = 60_000;

const failure = (e) => String(e?.message ?? e);

export default class DevbookTab extends View {
  init(_props, cx) {
    this.backlog = new BacklogClient(props()?.build ?? null);
    this.repos = new Map(); // cwd → { repository: owner/name or null without a GitHub remote, at }
    this.repository = null;
    this.chapters = null; // the list_knowledge_chapters answer for this.repository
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

  address() {
    const live = new Set(terminals().map((t) => t.address));
    const agent = focused()?.agent ?? agents().find((a) => a.focused)?.address ?? null;
    return followedAddress(shared(SELECTED), agent, live);
  }

  // The repository of the followed session's folder, asked of git once per folder; a folder
  // without one is asked again after a minute, so a remote added later is seen.
  async repositoryNow() {
    const address = this.address();
    const cwd = address ? panes().find((p) => p.terminal === address)?.cwd ?? null : null;
    if (!cwd) return null;
    const known = this.repos.get(cwd);
    if (!known || (!known.repository && Date.now() - known.at > REMOTE_MS)) {
      const out = await exec("git", ["-C", cwd, "remote", "get-url", "origin"], { timeout: 10_000 }).catch(() => null);
      this.repos.set(cwd, { repository: out?.code === 0 ? repositoryOfRemote(out.stdout) : null, at: Date.now() });
    }
    return this.repos.get(cwd).repository;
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
    const repository = await this.repositoryNow();
    if (repository !== this.repository) {
      Object.assign(this, { repository, chapters: null, treeAt: 0, open: null, selection: null, said: null, problem: null });
      if (!repository) return true;
    }
    if (!repository || Date.now() - this.treeAt < TREE_MS) return false;
    await this.readTree();
    return true;
  }

  // Each read is numbered, so a slow answer never replaces a newer one.
  async readTree() {
    const repository = this.repository;
    const seq = ++this.treeSeq;
    this.treeAt = Date.now();
    const answer = await this.backlog.call("list_knowledge_chapters", { repository });
    if (repository !== this.repository || seq !== this.treeSeq) return;
    this.chapters = answer;
    this.problem = null;
  }

  openChapter(path, cx) {
    if (this.open?.path === path) return;
    const repository = this.repository;
    const current = () => this.repository === repository && this.open?.path === path;
    this.open = { path, markdown: null };
    this.selection = null;
    this.said = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const chapter = await this.backlog.call("read_knowledge_chapter", { repository, chapterPath: path });
        if (current()) this.open = { path, markdown: String(chapter?.markdown ?? "") };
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
    if (!sel || !text || this.posting || !this.open?.markdown) return;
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

  tree(t) {
    const list = v_flex().id("devbook-tree").gap(2).p(8).max_h(320).overflow_y_scrollbar()
      .border_b(1).border_color(t.border);
    if (!this.chapters) return list.child(div().px(6).text_size(12).text_color(t.muted).child(this.problem ? `Backlog: ${this.problem}` : "Reading the devbook…"));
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
    // An archived repository's devbook is read-only: Backlog refuses a note there.
    const archived = this.chapters?.archived === true;
    return pane
      .child(div().text_size(11).text_color(t.muted).truncate().child(path))
      .child(view)
      .when(this.selection?.path === path && !archived, (el) => el.child(this.noteBox(t)))
      .when(this.selection?.path === path && archived, (el) => el.child(div().text_size(12).text_color(t.muted).child("This repository is archived: its devbook takes no new notes.")))
      .when(Boolean(this.said) && this.said.ok, (el) => el.child(div().text_size(12).text_color(t.done).child(this.said.text)))
      .when(Boolean(this.said) && !this.said.ok, (el) => el.child(message(h_flex(), { marker: div() })
        .child(div().flex_1().min_w(0).child(this.said.text))));
  }

  render(_cx) {
    const t = palette(theme());
    const root = v_flex().id("backlog-devbook").size_full().bg(t.background).font_family(fonts.base).text_size(13).text_color(t.foreground);
    if (!this.repository) {
      return root.p(14).child(div().text_size(12).text_color(t.muted)
        .child(this.address() ? "This session's folder has no GitHub remote, so it has no devbook in Backlog." : "Pick a session in the menu, or focus a Claude tab."));
    }
    return root
      .child(h_flex().px(14).py(10).gap(8).items_center().border_b(1).border_color(t.border)
        .child(div().flex_1().h(32).px(10).flex().items_center().rounded(8).border(1).border_color(t.strong).bg(t.chrome)
          .child(Input.new(this.search).flex_1().text_size(13))))
      .child(this.tree(t))
      .child(this.chapter(t))
      .child(div().px(14).py(10).border_t(1).border_color(t.border).text_size(12).text_color(t.muted)
        .child(`${this.repository} · notes reach a session through handle-remarks`));
  }
}
