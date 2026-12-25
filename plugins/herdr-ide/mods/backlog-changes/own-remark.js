// The editor a click on a line of a pull request's diff opens, while its page is shown: a remark of
// the person's own — its kind and words — on that line, saved already approved into the pull request's
// remarks.json through backlog-reviews' remarks.mjs, the store the Remarks tab and the skills write
// through. Never a change note: a session's own diff keeps change-note.js.

import { div } from "gpui-kit";
import { v_flex, h_flex, Textarea, TextareaState } from "gpui-base";
import { appHome, checking, closeOverlay, exec, readTextFile, setShared, theme } from "herdr";
import { palette } from "./backlog-theme.js";
import { REMARKS_CHANGED, REMARK_KINDS, ownRemarkArgs } from "./changes.js";
import { unexpectedOf } from "./unexpected.js";

// Reports a bug of this mod that one of its catch blocks holds.
const unexpected = unexpectedOf("backlog-changes", { appHome, checking, exec, readTextFile });

const slashed = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
const button = (id, label, t, action, enabled = true, on = false) => div().id(id).flex_none().px(9).py(5).rounded(6).text_size(12)
  .border(1).border_color(on ? t.accent : "#00000000")
  .text_color(enabled ? t.foreground : t.dim).when(enabled, (e) => e.bg(t.raised).cursor_pointer().hover((s) => s.bg(t.hover)).on_click(action)).child(label);

export default class OwnRemark {
  init(p, cx) {
    this.id = p.overlay;
    this.info = p.ownRemark;
    this.choice = this.info.choices[this.info.choices.length - 1];
    this.kind = "Suggestion";
    this.saving = false;
    this.error = null;
    this.input = TextareaState.new({ placeholder: "Your remark on this line, as the author will read it" });
    this.input.on("change", (_e, cx) => cx.notify());
    this.input.on("submit", (e, cx) => { if (e.secondary && cx) this.save(cx); });
    this.input.focus();
  }

  save(cx) {
    const i = this.info;
    if (this.saving || !this.input.value().trim()) return;
    let args;
    try {
      args = ownRemarkArgs({ review: i.review, path: i.path, choice: this.choice, kind: this.kind, text: this.input.value(), head: i.head ?? null });
    } catch (e) {
      unexpected("save remark", e);
      this.error = String(e?.message ?? e);
      cx.notify();
      return;
    }
    this.saving = true; this.error = null;
    cx.notify();
    cx.spawn(async (cx) => {
      const home = slashed(appHome());
      const r = await exec("node", [`${home}/mods/backlog-reviews/remarks.mjs`, ...args, "--app-home", home], { timeout: 30_000 }).catch((e) => ({ code: 1, stderr: String(e?.message ?? e) }));
      if (r?.code === 0) {
        setShared(REMARKS_CHANGED, { review: i.review, at: Date.now() });
        closeOverlay(this.id);
        return;
      }
      this.error = `The remark could not be saved: ${String(r?.stderr ?? "").trim() || `exit ${r?.code}`}`;
      this.saving = false;
      cx.notify();
    });
  }

  render(cx) {
    const t = palette(theme()), i = this.info, c = this.choice;
    return v_flex().id("own-remark").w_full().h_full().min_h(0).p(14).gap(9)
      .bg(t.popover).text_color(t.foreground).text_size(12.5)
      .child(div().font_semibold().text_size(15).truncate().child("Your remark"))
      .child(h_flex().gap(6).items_center().child(div().flex_1().truncate().child(i.path))
        .children(i.choices.map((at) => button("side-" + at.side, (c === at ? "✓ " : "") + (at.side === "old" ? "removed " : "") + "line " + at.line, t,
          (_e, cx) => { this.choice = at; this.input.focus(); cx.notify(); }))))
      .child(div().truncate().text_color(t.dim).child(c.text || "(empty line)"))
      .child(h_flex().gap(6).items_center()
        .children(REMARK_KINDS.map((k) => button("kind-" + k, k, t, (_e, cx) => { this.kind = k; cx.notify(); }, true, this.kind === k))))
      .child(Textarea.new(this.input).flex_1().min_h(40).px(8).py(6).border_1().border_color(t.input).rounded(6).bg(t.background))
      .when(Boolean(this.error), (e) => e.child(div().text_size(11.5).text_color(t.errorText).child(this.error)))
      .child(h_flex().gap(6).items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child("Approved, in the Remarks tab · posts nothing"))
        .child(button("cancel", "Cancel", t, () => closeOverlay(this.id)))
        .child(button("save", this.saving ? "Saving…" : "Add remark", t, (_e, cx) => this.save(cx), Boolean(this.input.value().trim()) && !this.saving)));
  }
}
