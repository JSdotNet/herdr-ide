// The editor a click on a line of a session's diff opens: the line, its side when a split row has
// two, and the note. Save note keeps it in the mod's own list through change-notes.mjs and tells the
// pane to read that list (NOTES_CHANGED), where Send to session delivers it. Nothing is copied to the
// clipboard.

import { div } from "gpui-kit";
import { v_flex, h_flex, Textarea, TextareaState } from "gpui-base";
import { appHome, checking, closeOverlay, exec, readTextFile, setShared, theme } from "herdr";
import { palette } from "./backlog-theme.js";
import { NOTES_CHANGED, addArgs, scriptOf } from "./change-notes.js";
import { unexpectedOf } from "./unexpected.js";

// Reports a bug of this mod that one of its catch blocks holds.
const unexpected = unexpectedOf("backlog-changes", { appHome, checking, exec, readTextFile });

const button = (id, label, t, action, enabled = true) => div().id(id).flex_none().px(9).py(5).rounded(6).text_size(12)
  .text_color(enabled ? t.foreground : t.dim).when(enabled, (e) => e.bg(t.raised).cursor_pointer().hover((s) => s.bg(t.hover)).on_click(action)).child(label);

export default class ChangeNote {
  init(p, cx) {
    this.id = p.overlay;
    this.info = p.changeNote;
    this.choice = this.info.choices[this.info.choices.length - 1];
    this.saving = false;
    this.error = null;
    this.input = TextareaState.new({ placeholder: "A note for the session on this line" });
    this.input.on("change", (_e, cx) => cx.notify());
    this.input.on("submit", (e, cx) => { if (e.secondary && cx) this.save(cx); });
    this.input.focus();
  }

  save(cx) {
    const i = this.info, body = this.input.value().trim();
    if (!body || this.saving) return;
    this.saving = true; this.error = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const args = addArgs({ session: i.session, path: i.path, choice: this.choice, body, head: i.head });
        const r = await exec("node", [scriptOf(appHome()), ...args, "--app-home", appHome()]);
        if (r.code !== 0) throw new Error(r.stderr.trim() || `The note could not be saved (exit ${r.code}).`);
        setShared(NOTES_CHANGED, Date.now());
        closeOverlay(this.id);
        return;
      } catch (e) {
        unexpected("save line note", e);
        this.error = String(e?.message ?? e);
        this.saving = false;
      }
      cx.notify();
    });
  }

  render(cx) {
    const t = palette(theme()), i = this.info, c = this.choice;
    return v_flex().id("change-note").w_full().h_full().min_h(0).p(14).gap(9)
      .bg(t.popover).text_color(t.foreground).text_size(12.5)
      .child(div().font_semibold().text_size(15).truncate().child("Note for the session"))
      .child(h_flex().gap(6).items_center().child(div().flex_1().truncate().child(i.path))
        .children(i.choices.map((at) => button("side-" + at.side, (c === at ? "✓ " : "") + (at.side === "old" ? "removed" : "") + " line " + at.line, t,
          (_e, cx) => { this.choice = at; this.input.focus(); cx.notify(); }))))
      .child(div().truncate().text_color(t.dim).child(c.text || "(empty line)"))
      .child(Textarea.new(this.input).flex_1().min_h(40).px(8).py(6).border_1().border_color(t.input).rounded(6).bg(t.background))
      .when(Boolean(this.error), (e) => e.child(div().text_size(11.5).text_color(t.errorText).child(this.error)))
      .child(h_flex().gap(6).items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child("Kept on this computer, outside the repository"))
        .child(button("cancel", "Cancel", t, () => closeOverlay(this.id)))
        .child(button("save", this.saving ? "Saving…" : "Save note", t, (_e, cx) => this.save(cx), Boolean(this.input.value().trim()) && !this.saving)));
  }
}
