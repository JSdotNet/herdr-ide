// The Factory tab's Project manager section: what the person lets this repository's project manager do.
// What it shows and keeps is ./manager-rows.js's and ./manager-settings.js's.

import { div } from "gpui-kit";
import { v_flex, h_flex, Input, InputState, Radio, RadioGroup } from "gpui-base";
import { appHome, readTextFile, setShared, shared, writeTextFile } from "herdr";
import { design, message, sectionHeader } from "./backlog-theme.js";
import { CHANGED, NEXT_ROUND, boxRows, changedAt, choiceRows, isOverridden, isRead, tickPath, valueOf, withChange } from "./manager-rows.js";
import { managersFrom, managersPath, managersText, readManagers, settingsOf, withSetting } from "./manager-settings.js";

// Below this width a row's choice stands under its text.
const WIDE = 620;

export class ManagerSection {
  // failed(operation, error) reports a bug. Not made during a render: herdr refuses InputState.new there.
  constructor({ failed }) {
    this.failed = failed;
    this.repository = null;
    this.managers = null;
    this.busy = false;
    this.error = null;
    // A box per field, Enter keeping it, and the text each was last given: typed text differs from it.
    this.given = {};
    this.boxes = new Map(boxRows(managersFrom(null), "").map(({ field, placeholder }) => {
      const state = InputState.new({ placeholder });
      state.on("submit", (_e, cx) => { if (cx) this.keep(cx, field, valueOf(field, state.value())); });
      return [field, state];
    }));
  }

  // Another repository's settings, none read yet. What was typed for the one before is dropped.
  follow(repository) {
    if (repository === this.repository) return;
    Object.assign(this, { repository, managers: null, error: null, given: {} });
    for (const state of this.boxes.values()) state.set_value("");
  }

  // The settings and the last round read again. Answers whether what is drawn changed.
  async read() {
    const { repository } = this;
    if (!repository || this.busy) return false;
    const managers = await readManagers({ read: readTextFile, appHome: appHome() });
    // A change or another pick meanwhile: this answer is old.
    if (this.repository !== repository || this.busy) return false;
    const changed = JSON.stringify(managers) !== JSON.stringify(this.managers);
    this.managers = managers;
    if (changed) {
      // What a save was refused for belongs to the file as it was.
      this.error = null;
      this.syncBoxes();
    }
    return await this.readRound(repository) || changed;
  }

  // Forgets the last change once a round started after it.
  async readRound(repository) {
    const changed = changedAt(shared(CHANGED), repository);
    if (changed === null) return false;
    // A file being replaced cannot be read just now: the next look does.
    const tick = await readTextFile(tickPath(appHome(), repository)).catch(() => null);
    if (!isRead(changed, tick) || changedAt(shared(CHANGED), repository) !== changed) return false;
    setShared(CHANGED, withChange(shared(CHANGED), repository, null));
    return true;
  }

  // Puts the kept values in the boxes, leaving a box the person is typing in.
  syncBoxes() {
    for (const { field, value } of boxRows(this.managers, this.repository)) {
      const state = this.boxes.get(field);
      if (state.value() !== (this.given[field] ?? "")) continue;
      if (state.value() !== value) state.set_value(value);
      this.given[field] = value;
    }
  }

  // Keeps one setting, null for the default, in the file as it is now.
  keep(cx, field, value) {
    const { repository } = this;
    if (this.busy || !repository || !this.managers) return;
    this.busy = true;
    this.error = null;
    cx.spawn(async (cx) => {
      let error = null;
      let managers = null;
      try {
        const path = managersPath(appHome());
        const text = await readTextFile(path);
        const next = withSetting(managersFrom(text), repository, field, value);
        const written = managersText(next);
        if (written !== text) {
          await writeTextFile(path, written, text);
          setShared(CHANGED, withChange(shared(CHANGED), repository, new Date().toISOString()));
        }
        managers = next;
      } catch (e) {
        this.failed("keep manager setting", e);
        error = `Not kept: ${String(e?.message ?? e)}`;
      }
      this.busy = false;
      if (this.repository === repository) {
        this.error = error;
        if (managers) {
          this.managers = managers;
          // The box kept is no longer being typed in.
          if (this.boxes.has(field)) this.given[field] = this.boxes.get(field).value();
          this.syncBoxes();
        }
      }
      cx.notify();
    });
    cx.notify();
  }

  // Whether the project manager answers Personal Validation, for the map.
  overrides(read) {
    return Boolean(this.managers) && isOverridden(this.managers, this.repository, read);
  }

  // --- drawing

  draw(t, read, width) {
    const root = v_flex().id("factory-manager").flex_none().w_full().rounded(design.cardRadius).border(1).border_color(t.border).p(10);
    const say = (text) => root.child(div().px(8).py(4).text_size(12).text_color(t.muted).child(text));
    const waits = Boolean(this.repository) && changedAt(shared(CHANGED), this.repository) !== null;
    root.child(h_flex().flex_none().items_center()
      .child(sectionHeader(h_flex().flex_1().min_w(0), "Project manager"))
      .when(waits, (el) => el.child(div().id("manager-next-round").flex_none().px(8).text_size(11).text_color(t.accent)
        .tooltip("The project manager reads a change when its next round starts").child(NEXT_ROUND))));
    if (!this.repository) return say("This project manager names no repository, so it has no settings.");
    if (!this.managers) return say("Reading the settings…");
    const locked = this.managers.state === "unreadable";
    const { problems } = settingsOf(this.managers, this.repository);
    const strip = (tone, text) => message(h_flex().flex_none().mx(8).my(4), { tone, marker: div() }).child(div().flex_1().min_w(0).child(text));
    const row = this.rowOf(t, width >= WIDE);
    return root
      .when(problems.length > 0, (el) => el.child(strip(locked ? "error" : "warning", problems.join("; "))))
      .when(this.error !== null, (el) => el.child(strip("error", this.error)))
      .children(choiceRows(this.managers, this.repository, read).map((r) => row(r, this.choice(t, r))))
      .children(boxRows(this.managers, this.repository).map((r) => row(r, this.box(t, r, locked))))
      .child(div().px(8).pt(4).text_size(11).text_color(t.muted).child("A choice is kept at once, a box with Enter. Empty is the default."));
  }

  // A row: its name and what it does, the reason a choice cannot be made, and its control.
  rowOf(t, wide) {
    return (r, control) => (wide ? h_flex().gap(14).items_center() : v_flex().gap(6).items_start()).id(`manager-${r.field}`).flex_none().w_full().px(8).py(7)
      .border_t(1).border_color(t.border)
      .child(v_flex().min_w(0).gap(2).when(wide, (el) => el.flex_1()).when(!wide, (el) => el.w_full())
        .child(div().font_medium().child(r.label))
        .child(div().text_size(11).line_height(1.35).text_color(t.muted).child(r.text))
        .when(Boolean(r.reason), (el) => el.child(div().id(`manager-${r.field}-reason`).text_size(11).line_height(1.35).text_color(t.blocked).child(r.reason))))
      .child(control);
  }

  choice(t, r) {
    return RadioGroup.new(`manager-${r.field}-choice`).accessibility_label(r.label)
      .flex().flex_wrap().flex_none().max_w_full().p(2).gap(2).rounded(7).bg(t.background).border(1).border_color(t.border)
      .children(r.options.map(([value, label], i) => {
        const on = r.value === value;
        const off = r.off.includes(value);
        return Radio.new(`manager-${r.field}-${value ?? "default"}`).checked(on).disabled(off).set_position(i + 1, r.options.length)
          .accessibility_label(off && r.reason ? `${label}. ${r.reason}` : label)
          .flex().items_center().px(8).h(24).rounded(5).text_size(12).whitespace_nowrap()
          .text_color(on ? t.foreground : t.muted)
          .when(on, (el) => el.bg(t.selected).font_medium())
          .when(off, (el) => el.opacity(0.5))
          .when(!off && !on, (el) => el.cursor_pointer().hover((s) => s.text_color(t.foreground)))
          .on_change((_on, cx) => this.keep(cx, r.field, value))
          .child(label);
      }));
  }

  box(t, r, locked) {
    const minutes = /Minutes$/.test(r.field);
    return div().flex_none().w(minutes ? 86 : 260).max_w_full()
      .child(Input.new(this.boxes.get(r.field)).accessibility_label(r.label).disabled(locked)
        .w_full().h(26).px(6).rounded(5).border_1().border_color(t.strong).bg(t.background).text_size(12)
        .when(locked, (el) => el.opacity(0.5)));
  }
}
