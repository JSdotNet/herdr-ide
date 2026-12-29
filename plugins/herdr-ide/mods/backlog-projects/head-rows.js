// The rows that head a repository's group, its project manager's and its scout's: drawn, started,
// claimed and stopped the same way. ./group-heads.js holds what each is and when its row shows.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, appHome, hc, props, run, terminals } from "herdr";
import { hoverItem } from "./backlog-theme.js";
import { HEADS, headLabels, headRowOf, headSkillOf, headStartArguments, headStopCommand, headTabName } from "./group-heads.js";
import { headProfile, headSkills, scoutRefusal } from "./head-start.js";
import { skillWarning } from "./installed-plugins.js";
import { AGENT_LABEL, errorLineOf, newTranscriptId } from "./projects.js";
import { OFF } from "./sources-settings.js";

// A Start's tab is looked for this long, then its agent watched this long to pin it.
const START_MS = 30_000;
const PIN_MS = 120_000;

const pendingKey = (head, name) => `${head.key}:${name}`;

export class HeadRows {
  // `view` is the Projects view: its clones and origins, its error line, and the parts its other rows
  // draw with. `measures` is { height, left, gap }, a row's.
  constructor(view, { claudeFs, measures, failed }) {
    Object.assign(this, { view, claudeFs, measures });
    this.jobs = headSkills({ ownerNames: () => view.repositories(), claudeFs, failed });
    // pendingKey → a Start in progress: { head, name, since, tabs (ids before it), phase: "tab" |
    // "label" | "pin", address, transcriptId, repository }.
    this.pending = new Map();
    this.claiming = false;
  }

  skill(head, name) {
    return headSkillOf(head, this.view.origins.get(name), this.jobs);
  }

  // Opens the head's tab in the repository's clone folder, labelled so its group finds it again and
  // pinned once it reports (local ADR 0094 §16). Its owner/name is its origin's. The skill and the
  // switch are those set by then: one off, or a skill not found, starts nothing; nor does a scout that
  // would not be held to reading.
  start(head, group, cx) {
    const { view } = this;
    const name = group.repository;
    const key = pendingKey(head, name);
    if (this.pending.has(key)) return;
    const folder = view.clones.get(name);
    if (!folder) {
      view.error = { tone: "warning", text: `No clone folder is known for ${name} yet.` };
      return;
    }
    const repository = view.origins.get(name);
    if (!repository) {
      view.error = { tone: "warning", text: `${name} has no GitHub origin.` };
      return;
    }
    view.error = null;
    const start = { head, name, since: Date.now(), tabs: new Set(view.tabsById().keys()), phase: "tab", address: null, transcriptId: newTranscriptId(), repository };
    this.pending.set(key, start);
    // Starts nothing after all, saying why unless the row already shows it.
    const drop = (cx, text = null) => {
      this.pending.delete(key);
      if (text) view.error = { tone: "warning", text };
      cx.notify();
    };
    cx.spawn(async (cx) => {
      await this.jobs.refresh(true);
      const { value: skill, found, on } = this.skill(head, name);
      if (!on || skill === OFF) return drop(cx);
      if (!found) return drop(cx, skillWarning(skill));
      const launcher = props()?.launcher ?? `${appHome()}/bin/start-claude.ps1`;
      const { profile, pluginCacheFile, configDir, defaultAccount, warning } = await headProfile(repository);
      const refusal = head.held ? await scoutRefusal({ launcher, configDir, claudeFs: this.claudeFs }) : null;
      if (refusal) return drop(cx, refusal);
      if (warning) {
        view.error = errorLineOf(warning, "warning");
        start.warning = view.error;
      }
      // Without an account, a held one is told to clear an inherited CLAUDE_CONFIG_DIR (defaultAccount
      // below), so it runs under the folder whose hook was checked.
      // Looked for only from here: the tab is requested right after.
      start.tabs = new Set(view.tabsById().keys());
      start.since = Date.now();
      run("tab.new", headStartArguments(head, { repository, skill, folder, launcher, transcriptId: start.transcriptId, profile, pluginCacheFile, configDir, defaultAccount: defaultAccount || (head.held && !configDir) }));
      if (!this.claiming) {
        this.claiming = true;
        cx.timer.after(1_000, (cx) => this.claimLoop(cx));
      }
      cx.notify();
    });
  }

  // Stops the group's running one: a Start still being claimed is dropped, and its tab closed
  // (terminal killed when the tab is not known), so the row offers Start again while it still shows.
  stop(head, group) {
    this.view.error = null;
    this.pending.delete(pendingKey(head, group.repository));
    const stop = headStopCommand(group[head.key]);
    if (stop) run(stop.command, stop.args);
  }

  claimLoop(cx) {
    this.claim(cx);
    if (this.pending.size > 0) cx.timer.after(1_000, (cx) => this.claimLoop(cx));
    else this.claiming = false;
    cx.notify();
  }

  // A Start's tab is the new one named for it: its terminal is labelled, then pinned once its agent
  // reports, as the Agents mod pins its agents.
  claim(cx) {
    const { view } = this;
    const all = terminals();
    const reporting = new Map(agents().map((a) => [a.address, a]));
    const now = Date.now();
    for (const [key, start] of this.pending) {
      const { head } = start;
      if (start.phase === "tab") {
        const tab = [...view.tabsById().values()].find((t) => !start.tabs.has(t.id) && t.name === headTabName(head, start.repository));
        const terminal = tab ? all.find((t) => t?.state === "live" && t.labels?.["herdr.tab"] === tab.id && !t.labels?.[AGENT_LABEL]) : null;
        if (!terminal) {
          if (now - start.since > START_MS) {
            this.pending.delete(key);
            view.error = { tone: "error", text: `The ${head.name} for ${start.name} started, but its terminal was not found to label.` };
          }
          continue;
        }
        start.phase = "label";
        start.address = terminal.address;
        cx.spawn(async (cx) => {
          const labelled = await hc(["label", terminal.address, ...headLabels(head, start)]).catch((e) => ({ code: 1, stderr: String(e?.message ?? e) }));
          if (labelled.code === 0) {
            start.phase = "pin";
            // Only its own: the group's other head may have said why it did not start.
            if (view.error === start.warning) view.error = null;
          } else {
            this.pending.delete(key);
            view.error = { tone: "error", text: `Could not label the ${head.name}'s terminal ${terminal.address}: ${(labelled.stderr ?? "").trim()}` };
          }
          cx.notify();
        });
      } else if (start.phase === "pin") {
        const reported = reporting.get(start.address);
        if (reported?.pinned || now - start.since > PIN_MS) this.pending.delete(key);
        else if (reported && !(now - (start.pinnedAt ?? 0) < 5_000)) {
          start.pinnedAt = now;
          run("terminal.pin", { terminal: start.address, pinned: true });
        }
      }
    }
  }

  // The group's head rows, in HEADS order, those that show.
  rows(t, group, selected) {
    return HEADS.map((head) => this.row(t, head, group, selected)).filter(Boolean);
  }

  // One head's row: the running one, opened on a click, or Start; a skill the person set that is not
  // found says so in place of Start (./group-heads.js headRowOf).
  row(t, head, group, selected) {
    const { view, measures } = this;
    const name = group.repository;
    const skill = this.skill(head, name);
    const running = group[head.key];
    const shows = headRowOf(running, view.origins.get(name), skill);
    if (!shows) return null;
    const id = `${head.key}-${name}`;
    const shown = view.hovered === id;
    const el = hoverItem(h_flex().id(id), view, id)
      .h(measures.height)
      .pl(measures.left)
      .pr(8)
      .gap(measures.gap)
      .items_center()
      .rounded(6);
    if (shows === "running") {
      return el
        .when(running.address === selected, (el) => el.bg(t.selected))
        .hover((s) => s.bg(running.address === selected ? t.selected : t.hover))
        .on_click(() => view.open(running))
        .child(view.dot(t, running))
        .child(this.icon(head, t.foreground))
        .child(div().flex_1().truncate().font_semibold().child(head.title))
        .when(running.needs, (el) => el.child(view.badge(t)))
        .child(view.iconButton(`stop-${id}`, svg("mods/backlog-projects/stop.svg").size(12), `Stop the ${head.name}: closes its tab`, shown)
          .on_click((_e, cx) => { cx.stop_propagation(); this.stop(head, group); cx.notify(); }));
    }
    const starting = this.pending.has(pendingKey(head, name));
    return el
      .child(div().w(8).h(8).rounded(4).flex_none().bg(starting ? t.working : t.dim))
      .child(this.icon(head, t.muted))
      .child(div().flex_1().truncate().text_color(t.muted).child(running && !starting ? `${head.title} stopped` : head.title))
      .child(shows === "missing" ? this.notFound(t, id, skillWarning(skill.value)) : starting
        ? view.iconButton(`start-${id}`, svg("mods/workspace-chrome/spinner.svg").size(12).spin(900), `Starting the ${head.name}`, true)
        : view.iconButton(`start-${id}`, svg("mods/backlog-projects/play.svg").size(12), `Start the ${head.name}`, shown)
          .on_click((_e, cx) => { cx.stop_propagation(); this.start(head, group, cx); cx.notify(); }));
  }

  notFound(t, id, why) {
    return div().id(`missing-${id}`).flex_none().text_size(11).text_color(t.blocked).tooltip(why).accessibility_label(why).child("skill not found");
  }

  // A head's glyph, coloured as its row's title.
  icon(head, color) {
    return div().w(14).flex_none().text_color(color).child(svg(`mods/backlog-projects/${head.icon}.svg`).size(14));
  }
}
