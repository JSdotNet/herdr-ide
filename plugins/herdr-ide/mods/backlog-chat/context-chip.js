// The context chip at the right of the box, after the model and effort: how full the shown session's
// context is, "44%" beside a small bar. Its popover breaks the use down as Claude Desktop's Context
// view does. ./context.js holds the numbers.

import { div } from "gpui-kit";
import { h_flex, v_flex, Popover } from "gpui-base";
import { CATEGORY_COLOR, contextBreakdown, folderSettings, formatShare, formatTokens, resolveWindow, windowLabel } from "./context.js";

// How long a folder's settings files are taken as read.
const SETTINGS_MS = 60_000;
// The share used from which the chip warns, as a percentage.
const NEARLY_FULL = 85;
// The rows that open in place to what they count.
const EXPANDS = new Set(["mcpTools", "memory", "skills", "agents"]);
const SOURCE_WORDS = { layout: "the layout's contextWindow", settings: "the Claude Code settings", compaction: "where the session last compacted", auto: "Claude Code's auto setting for this model" };
const ESTIMATE_TIP = "Estimated: counted from characters and scaled to the measured total";

export class ContextChip {
  // `readText` answers a file's text, or null.
  constructor(readText) {
    this.readText = readText;
    this.open = false;
    // The rows opened in place, by key.
    this.opened = new Set();
    this.folder = { cwd: null, at: 0, list: [] };
  }

  // Reads the settings files of the session's folder; `cwd` is null for one that cannot be read here.
  readSettings(cwd, cx) {
    if (cwd === this.folder.cwd && Date.now() - this.folder.at < SETTINGS_MS) return;
    const folder = this.folder = { cwd, at: Date.now(), list: cwd === this.folder.cwd ? this.folder.list : [] };
    cx.spawn(async (cx) => {
      const list = await folderSettings(this.readText, cwd);
      if (this.folder !== folder || JSON.stringify(list) === JSON.stringify(folder.list)) return;
      folder.list = list;
      cx.notify();
    });
  }

  // The chip, or null before a reply was measured. `holds` is ./context.js's facts, `settings` the
  // Claude folder's own, `configured` the layout's window, `px` the chat's text scale and `maxH`
  // the popover's greatest height.
  draw(t, holds, { settings, configured, px, maxH }) {
    const model = holds.model ?? holds.context?.model ?? null;
    const resolved = resolveWindow({
      model, settings: [...this.folder.list, settings], compactions: holds.compactions, tokens: holds.context?.tokens ?? null, configured,
    });
    const b = contextBreakdown(holds, resolved);
    if (b.used === null) return null;
    const tone = b.percent >= NEARLY_FULL ? t.blocked : null;
    const trigger = h_flex().id("context-trigger").flex_none().gap(6).px(8).h(28).items_center().rounded(7)
      .border(1).border_color(this.open ? t.accent : t.border).bg(t.background).cursor_pointer()
      .text_size(px(12)).text_color(tone ?? t.muted)
      .hover((s) => s.text_color(tone ?? t.foreground).border_color(t.input))
      .tooltip(`Context: ${formatTokens(b.used)} of ${formatTokens(b.window)} used`)
      .accessibility_label(`Context, ${b.percent}% used`)
      .child(div().w(20).h(4).flex_none().rounded(2).overflow_hidden().bg(t.raised)
        .child(div().h(4).w(`${b.percent}%`).bg(tone ?? t.accent)))
      .child(`${b.percent}%`);
    return Popover.new("context-drop").anchor("bottom_right")
      .open(this.open)
      .on_open_change((open, cx) => { this.open = open; cx.notify(); })
      .trigger(trigger)
      .content(this.panel(t, b, { model, px, maxH, tone }));
  }

  // The popover: the share used, a stacked bar, the auto-compact point, a row per category, the
  // buffer and free space, the tools kept out of context and the compactions so far.
  panel(t, b, { model, px, maxH, tone }) {
    const colour = (key) => t[CATEGORY_COLOR[key]] ?? t.muted;
    const note = (text) => div().px(8).py(2).text_size(px(11.5)).text_color(t.muted).child(text);
    const segments = b.rows.length
      ? [...b.rows, ...b.reserve.filter((r) => r.key === "buffer")].map((r) => [r.key, r.share])
      : [["messages", (b.used / b.window) * 100]];
    const last = b.compactions.at(-1);
    const between = (id) => h_flex().id(id).px(8).py(2).gap(8).items_center().justify_between();
    return v_flex().id("context-panel").w(320).max_h(maxH).overflow_y_scrollbar().p(4).gap(1).mb(6).rounded(8)
      .bg(t.popover).border(1).border_color(t.border).text_color(t.foreground)
      .child(div().px(8).pt(4).font_semibold().text_size(px(12.5)).child("Context"))
      .child(between("context-used").text_size(px(12))
        .child(div().text_color(tone ?? t.foreground).child(`${b.percent}% used`))
        .child(div().text_color(t.muted).child(`${formatTokens(b.used)} / ${formatTokens(b.window)}`)))
      .child(div().px(8).py(4).child(h_flex().w_full().h(6).rounded(3).overflow_hidden().bg(t.background)
        .children(segments.filter(([, share]) => share > 0).map(([key, share]) =>
          div().h(6).flex_none().w(`${Math.min(100, share)}%`).bg(colour(key))))))
      .child(between("context-window").text_size(px(12))
        .tooltip(`${model ?? "unknown model"} · model window ${formatTokens(b.modelWindow)} · auto-compact window from ${SOURCE_WORDS[b.source]}`)
        .child("Auto-compact at")
        .child(div().text_color(t.muted).child(`${windowLabel(b.source)} (${formatTokens(b.window)})`)))
      .child(div().my(4).h(1).flex_none().bg(t.border))
      .children(b.rows.map((r) => this.row(t, r, colour(r.key), true, px)))
      .children(b.reserve.map((r) => this.row(t, r, colour(r.key), false, px)))
      .when(b.deferred.mcp + b.deferred.system > 0, (el) => el.child(
        note(`Not in context: MCP tools (deferred) ${b.deferred.mcp} · System tools (deferred) ${b.deferred.system}`)
          .id("context-deferred").tooltip("Loaded on demand; the transcript names them but not their size")))
      .when(Boolean(last), (el) => el.child(note(
        `Compacted ${b.compactions.length}× · last at ${last.pre ? `${formatTokens(last.pre)} → ` : ""}${formatTokens(last.post)}${last.trigger === "auto" ? "" : ` (${last.trigger})`}`)));
  }

  // One category: a dot (filled for what is in context), the label and count, the size and the share
  // of the window; those in EXPANDS open to their names.
  row(t, r, colour, filled, px) {
    const opens = EXPANDS.has(r.key) && (r.items?.length ?? 0) > 0;
    const open = opens && this.opened.has(r.key);
    const row = h_flex().id(`context-${r.key}`).h(24).flex_none().px(8).gap(8).items_center().rounded(5).text_size(px(12))
      .hover((s) => s.bg(t.hover))
      .child(div().w(8).h(8).flex_none().rounded(4)
        .when(filled, (d) => d.bg(colour)).when(!filled, (d) => d.border(1.5).border_color(colour)))
      .child(div().flex_1().min_w(0).truncate().child(`${r.label}${r.count == null ? "" : ` (${r.count})`}${opens ? (open ? " ▾" : " ▸") : ""}`))
      .child(div().id(`context-${r.key}-size`).flex_none().text_color(t.muted)
        .when(r.estimated, (el) => el.tooltip(ESTIMATE_TIP))
        .child(`${r.estimated ? "≈ " : ""}${formatTokens(r.tokens)} · ${formatShare(r.share)}`))
      .when(opens, (el) => el.cursor_pointer().on_click((_e, cx) => {
        if (!this.opened.delete(r.key)) this.opened.add(r.key);
        cx.notify();
      }));
    if (!open) return row;
    return v_flex().flex_none().child(row).children(r.items.map((item, i) =>
      div().id(`context-${r.key}-${i}`).pl(24).pr(8).py(1).text_size(px(11)).text_color(t.muted).truncate().tooltip(item).child(item)));
  }
}
