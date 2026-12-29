// The Sources tab of the Backlog settings dialog: per kind of Backlog data where it comes from, and per
// job the skill herdr starts, both ./source-choices.js's; and the switch that counts opened tool panes,
// ./usage-counting.js's.

import { div } from "gpui-kit";
import { v_flex, h_flex, InputState } from "gpui-base";
import { button as buttonStyle, message as messageStyle, sectionHeader } from "./backlog-theme.js";
import { JOBS, OFF, RETRY_MS } from "./sources-settings.js";

export { pickupHint } from "./source-choices.js";

export class SourcesTab {
  // sources() answers the window's SourceChoices, `usage` is its UsageCounting; hint, segmented,
  // inputBox and switchView are the dialog's own;
  // warnings() answers { <job>: text } for the skills not found; skillsChanged() runs once a skill
  // changed; failed(operation, error) reports a bug. Not made during a render: herdr refuses
  // InputState.new there.
  constructor({ sources, usage, hint, segmented, inputBox, switchView, warnings, skillsChanged, failed }) {
    Object.assign(this, { sources, usage, hint, segmented, inputBox, switchView, warnings, skillsChanged, failed });
    this.loaded = false;
    this.busy = false;
    this.error = null;
    this.missing = {};
    this.counting = false;
    // One box per job, Enter keeping the name.
    this.boxes = new Map(JOBS.map(({ id }) => {
      const state = InputState.new({ placeholder: "plugin:skill" });
      state.on("submit", (_e, cx) => { if (cx) this.chooseSkill(cx, id, state.value().trim()); });
      return [id, state];
    }));
  }

  // The file read again, so the tab shows it as it is and Backlog is looked for. Read until it is once
  // read: the tab has nothing to show or change before that.
  read(cx) {
    if (this.busy) return;
    this.busy = true;
    this.error = null;
    cx.spawn(async (cx) => {
      try {
        await this.sources().load();
        while (this.sources().unread) {
          cx.notify();
          await cx.sleep(RETRY_MS);
          await this.sources().load();
        }
      } catch (e) {
        this.failed("apply sources", e);
        this.error = `Read, but not applied: ${String(e?.message ?? e)}. It applies on the next start.`;
      }
      // An unreadable file counts nothing, so it stands as off.
      this.counting = await this.usage.on().catch(() => false);
      this.syncBoxes();
      Object.assign(this, { loaded: true, busy: false });
      cx.notify();
      await this.lookForSkills(cx);
    });
  }

  chooseSource(cx, kind, value) {
    this.keep(cx, () => this.sources().choose(kind, value));
  }

  // Keeps a job's skill, "off", or with null its starting value. A name refused stays in its box.
  chooseSkill(cx, job, value) {
    this.keep(cx, () => this.sources().chooseSkill(job, value), async (cx) => {
      if (this.error === null) this.syncBoxes();
      await this.lookForSkills(cx);
    });
  }

  turnCounting(cx, on) {
    this.keep(cx, async () => {
      try {
        await this.usage.turn(on);
        this.counting = on;
        return null;
      } catch (e) {
        this.failed("keep usage counting", e);
        return `Not kept: ${String(e?.message ?? e)}. Try once more.`;
      }
    });
  }

  keep(cx, choose, then = null) {
    if (this.busy || !this.loaded) return;
    this.busy = true;
    this.error = null;
    cx.spawn(async (cx) => {
      this.error = await choose();
      this.busy = false;
      cx.notify();
      await then?.(cx);
    });
    cx.notify();
  }

  syncBoxes() {
    for (const { id, value } of this.sources().skillRows()) {
      const text = value === OFF ? "" : value;
      if (this.boxes.get(id).value() !== text) this.boxes.get(id).set_value(text);
    }
  }

  // The warnings again, for the skills as they are once the look is over.
  async lookForSkills(cx) {
    const skills = this.sources().skills;
    try {
      const missing = await this.warnings();
      if (skills === this.sources().skills) this.missing = missing;
      await this.skillsChanged();
    } catch (e) {
      this.failed("look for skills", e);
    }
    cx.notify();
  }

  notChosen(t) {
    return div().flex_none().text_size(11).text_color(t.muted).child("Not chosen");
  }

  // A kind of data: its label, its choice, and what hides while it is off.
  sourceRow(t, r) {
    return v_flex().id(`source-${r.id}`).flex_none().py(4)
      .child(h_flex().flex_none().h(32).px(8).gap(8).items_center()
        .child(div().flex_1().min_w(0).truncate().text_color(r.value === "off" ? t.muted : t.foreground).child(r.label))
        .when(r.unchosen, (el) => el.child(this.notChosen(t)))
        .child(this.segmented(t, `source-${r.id}`, [["backlog", "Backlog"], ["off", "Off"]], r.value, (cx, value) => this.chooseSource(cx, r.id, value))))
      .child(this.hint(t, r.note));
  }

  // A job: its label, the box with its skill, Reset while the person chose one, and Off.
  skillRow(t, r) {
    const off = r.value === OFF;
    const button = (id, label, on, value) => buttonStyle(div().id(`skill-${id}-${r.id}`)).flex_none().h(24).text_size(11)
      .when(on, (el) => el.cursor_pointer().on_click((_e, cx) => this.chooseSkill(cx, r.id, value)))
      .child(label);
    return v_flex().id(`skill-${r.id}`).flex_none()
      .child(h_flex().flex_none().h(32).px(8).gap(8).items_center()
        .child(div().w(110).flex_none().truncate().text_color(off ? t.muted : t.foreground).child(r.label))
        .child(div().flex_1().min_w(0).child(this.inputBox(t, this.boxes.get(r.id))))
        .when(r.unchosen, (el) => el.child(this.notChosen(t)))
        .child(button("reset", "Reset", r.chosen, null).when(!r.chosen, (el) => el.opacity(0.5)))
        .child(button("off", "Off", !(off && r.chosen), OFF).when(off, (el) => el.bg(t.selected))))
      .when(Boolean(this.missing[r.id]), (el) => el.child(div().flex_none().px(8).pb(4).text_size(11).text_color(t.blocked).child(this.missing[r.id])));
  }

  countingRow(t) {
    const on = this.counting;
    return h_flex().id("count-tool-panes").flex_none().h(32).px(8).gap(8).items_center().cursor_pointer()
      .on_click((_e, cx) => this.turnCounting(cx, !on))
      .child(div().flex_1().min_w(0).truncate().text_color(on ? t.foreground : t.muted).child("Count opened tool panes"))
      .child(this.switchView(t, on));
  }

  draw(t) {
    if (!this.loaded) return this.hint(t, this.sources().unread ? "The sources cannot be read just now. They are read again every few seconds." : "Reading the sources…");
    const opening = this.sources().opening();
    return v_flex().id("backlog-sources").flex_none()
      .when(opening !== null, (el) => el.child(messageStyle(h_flex().flex_none().mx(8), { tone: "info", marker: div() })
        .child(div().flex_1().min_w(0).child(opening))))
      .children(this.sources().rows().map((r) => this.sourceRow(t, r)))
      .child(this.hint(t, "Off reads nothing of that kind from Backlog and hides what is named under it. A choice applies at once."))
      .child(sectionHeader(h_flex().flex_none(), "Skills"))
      .child(this.hint(t, "The skill herdr starts for each job, as plugin:skill or a personal skill's name. Enter keeps a name; it applies at the next start. Reset goes back to the starting value. What a skill of your own must do is in herdr-ide's README, under What a replacement must do."))
      .children(this.sources().skillRows().map((r) => this.skillRow(t, r)))
      .child(sectionHeader(h_flex().flex_none(), "Usage"))
      .child(this.countingRow(t))
      .child(this.hint(t, `Keeps how often each tool pane is opened per day, for 90 days, on this computer only, in ${this.usage.folder()}.`));
  }
}
