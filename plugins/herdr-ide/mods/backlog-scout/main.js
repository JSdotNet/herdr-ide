// The tool panes' Scout tab (layouts/backlog.json): what a repository's scout suggested and what the person
// answered, shown while the followed session is that scout. It reads the scout's memory file and never
// writes it: a button types the line the person would type into the scout's session, and the state here
// changes once the scout stored it. Any other session reports no content, so the Tool panes header leaves
// the tab out. What it draws is decided in ./scout.js.

import { View, div } from "gpui-kit";
import { v_flex, h_flex, Input, InputState } from "gpui-base";
import { readdir } from "fs/promises";
import { agents, appHome, checking, exec, focused, hc, readTextFile, run, setShared, shared, terminals, theme, window as app } from "herdr";
import { button, design, fonts, message, palette, state as stateColors } from "./backlog-theme.js";
import { SELECTED, answerLine, emptyText, followedAddress, groupsOf, isScout, notNow, outcomeOf, readMemory, repositoryOf, sentAnswer, shapingTerminal } from "./scout.js";
import { CONTENT, TOOLS_STARTED, currentReports, reported } from "./tool-tabs.js";
import { unexpectedOf } from "./unexpected.js";

const unexpected = unexpectedOf("backlog-scout", { appHome, checking, exec, readTextFile });

// How often the followed session is looked at and its scout's memory read again.
const TICK_MS = 2_000;

const reads = { list: (folder) => readdir(folder), read: (file) => readTextFile(file) };
const statusOf = (address) => agents().find((a) => a.address === address)?.status;

export default class ScoutTab extends View {
  init(_props, cx) {
    // { address, scout, repository, read }; read is null until the first answer.
    this.shown = null;
    this.busy = false;
    // The status the buttons were drawn for.
    this.status = undefined;
    // Per scout's address: the answer on its way (./scout.js sentAnswer), and what went wrong with one.
    this.sent = new Map();
    this.notes = new Map();
    // The folded lists the person opened, and the suggestion whose Drop asks for a reason.
    this.opened = new Set();
    this.dropping = null;
    if (checking()) return;
    this.reason = InputState.new({ placeholder: "Reason, if you want to give one" });
    this.reason.on("submit", (_e, cx) => { if (this.dropping !== null) this.answer("drop", this.dropping, cx); });
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    cx.timer.after(50, (cx) => this.tick(cx));
  }

  // The session followed now, or null: { address, scout, repository }.
  followed() {
    const all = terminals();
    const live = new Set(all.map((t) => t.address));
    const agent = focused()?.agent ?? (agents().find((a) => a.focused)?.address ?? null);
    // With nothing picked and no agent focused — this pane has the focus — the session shown stays.
    const kept = live.has(this.shown?.address) ? this.shown.address : null;
    const address = followedAddress(shared(SELECTED), agent ?? kept, live);
    if (!address) return null;
    const terminal = all.find((t) => t.address === address);
    return { address, scout: isScout(terminal), repository: repositoryOf(terminal) };
  }

  tick(cx) {
    if (app()?.visible === false) return;
    const now = this.followed();
    const same = ["address", "scout", "repository"].every((k) => now?.[k] === this.shown?.[k]);
    if (!same) {
      this.shown = now && { ...now, read: null };
      this.dropping = null;
      cx.notify();
    }
    this.report();
    const s = this.shown;
    if (!s?.scout) return;
    const status = statusOf(s.address);
    if (status !== this.status) {
      this.status = status;
      cx.notify();
    }
    if (this.busy || !s.repository) return;
    this.busy = true;
    cx.spawn(async (cx) => {
      try {
        const { error, ...read } = await readMemory(reads, appHome(), s.repository);
        if (error) unexpected("read memory", error);
        const changed = JSON.stringify(read) !== JSON.stringify(s.read);
        s.read = read;
        // What went wrong with an answer is said until something new is stored.
        if (changed) this.notes.delete(s.address);
        const settled = this.settle(s);
        // The pick may have moved meanwhile: that answer belongs to a scout no longer shown.
        if ((changed || settled) && this.shown === s) cx.notify();
      } finally {
        this.busy = false;
      }
    });
  }

  // Tells the Tool panes header the tab has content for a scout alone (./tool-tabs.js).
  report() {
    if (!this.shown) return;
    const next = reported(currentReports(shared(CONTENT), shared(TOOLS_STARTED)), "scout", this.shown.address, this.shown.scout);
    if (next) setShared(CONTENT, next);
  }

  // Forgets the answer on its way once the scout stored it, or ended its turn without. Whether it did.
  settle({ address, read }) {
    const sent = this.sent.get(address);
    const outcome = sent && outcomeOf(sent, read.suggestions, statusOf(address), Date.now());
    if (!outcome || outcome === "waiting") return false;
    this.sent.delete(address);
    if (outcome === "ignored") this.notes.set(address, { tone: "warning", text: `The scout stored nothing for “${sent.line}”. Its session says why.` });
    return true;
  }

  // Why no button sends anything now, or null.
  held(address) {
    const sent = this.sent.get(address);
    if (sent) return sent.at === null ? `Typing “${sent.line}” into the scout's session…` : `Sent “${sent.line}”. The scout has not stored it yet.`;
    return notNow(statusOf(address));
  }

  // Types an answer into the scout's session, as the person would. `hc send` waits for their unfinished
  // draft there, and refuses a session that asks something.
  answer(kind, n, cx) {
    const s = this.shown;
    if (!s?.scout || !s.read?.suggestions || this.held(s.address)) return;
    const { address } = s;
    const sent = sentAnswer(s.read.suggestions, n, answerLine(kind, n, this.reason.value()));
    this.sent.set(address, sent);
    this.notes.delete(address);
    this.dropping = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const r = await hc(["send", address, sent.line]);
        if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().split("\n", 1)[0] || "the scout's session could not be reached");
        sent.at = Date.now();
      } catch (e) {
        unexpected("send answer", e);
        this.sent.delete(address);
        this.notes.set(address, { tone: "error", text: `“${sent.line}” was not sent: ${String(e?.message ?? e)}` });
      }
      cx.notify();
    });
  }

  askReason(n, cx) {
    this.dropping = n;
    this.reason.set_value("");
    this.reason.focus();
    cx.notify();
  }

  // Opens a session the way a pick in the menu does (backlog-shaping open()).
  openSession({ address, labels }) {
    setShared(SELECTED, { terminal: address, tab: labels?.["herdr.tab"] ?? null, from: "scout" });
    run("agent.focus", { terminal: address });
  }

  // --- drawing

  render(_cx) {
    const t = palette(theme());
    const root = v_flex().id("backlog-scout").size_full().bg(t.background).font_family(fonts.base).text_size(design.bodySize).text_color(t.foreground);
    const say = (text) => div().px(16).py(14).text_size(12).text_color(t.muted).child(text);
    const s = this.shown;
    if (!s?.scout) return root.child(say("The Scout tab shows a repository's scout. Pick one in the menu."));
    if (!s.repository) return root.child(say("This scout's session does not name its repository, so its suggestions cannot be found."));
    if (!s.read) return root.child(say("Loading the scout's suggestions…"));
    const held = this.held(s.address);
    const note = this.notes.get(s.address);
    root.child(this.header(t, s, held)).when(Boolean(note), (el) => el.child(this.note(note)));
    if (s.read.problem) return root.child(this.note({ tone: "error", text: s.read.problem }));
    const empty = emptyText(s.read, s.repository);
    return root.child(v_flex().id("scout-lists").flex_1().min_h(0).overflow_y_scrollbar().pb(14)
      .when(Boolean(empty), (el) => el.child(say(empty)))
      .children(groupsOf(s.read.suggestions).map((group) => this.group(t, group, held))));
  }

  note({ tone, text }) {
    return message(h_flex().flex_none().mx(16).mt(12), { tone, marker: div() }).child(div().flex_1().min_w(0).child(text));
  }

  header(t, s, held) {
    return v_flex().id("scout-head").flex_none().px(16).pt(14).pb(12).gap(4).border_b(1).border_color(t.border)
      .child(h_flex().gap(8).items_center()
        .child(div().flex_none().font_family(fonts.heading).font_semibold().text_size(design.headingSize).child("Scout"))
        .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(s.repository)))
      .when(Boolean(held), (el) => el.child(div().id("scout-held").text_size(12).text_color(t.muted).child(held)));
  }

  // One list: its heading with the count, which folds a list that starts folded, and its suggestions.
  group(t, { id, title, folded, rows }, held) {
    const open = !folded || this.opened.has(id);
    const heading = h_flex().id(`scout-group-${id}`).flex_none().px(16).pt(14).pb(6).gap(6).items_center()
      .text_size(design.labelSize).font_semibold().text_color(t.muted)
      .when(folded, (el) => el.cursor_pointer().hover((s) => s.text_color(t.foreground))
        .accessibility_label(`${open ? "Hide" : "Show"} ${title}`)
        .on_click((_e, cx) => { if (!this.opened.delete(id)) this.opened.add(id); cx.notify(); })
        .child(div().w(10).child(open ? "▾" : "▸")))
      .child(div().child(title)).child(div().child(String(rows.length)));
    return v_flex().id(`scout-list-${id}`).flex_none().child(heading)
      .when(open, (el) => el.child(v_flex().px(16).gap(8).children(rows.map((row) => this.suggestion(t, row, held)))));
  }

  suggestion(t, row, held) {
    const ink = row.status === "open" ? stateColors.needsYou : row.status === "shaping" ? stateColors.working : t.muted;
    const small = (text) => div().text_size(12).line_height(1.4).text_color(t.muted).child(text);
    return v_flex().id(`scout-${row.n}`).flex_none().p(12).gap(6).rounded(design.cardRadius).border(1).border_color(t.border).bg(t.chrome)
      .child(h_flex().gap(8).items_start()
        .child(div().flex_none().font_family(fonts.mono).text_color(t.muted).child(String(row.n)))
        .child(div().flex_1().min_w(0).font_medium().child(row.title)))
      .child(h_flex().flex_wrap().gap(8).items_center().text_size(design.labelSize)
        .when(row.insight, (el) => el.child(div().id(`scout-insight-${row.n}`).flex_none().px(6).rounded(4).border(1).border_color(stateColors.working).text_color(stateColors.working)
          .tooltip("The scout lacks the data to judge something, and asks for it").child("Asks for data")))
        .child(div().min_w(0).text_color(ink).child(row.state)))
      .child(small(row.evidence))
      .when(Boolean(row.decision), (el) => el.child(small(`Decides: ${row.decision}`)))
      .when(row.links.length > 0, (el) => el.child(h_flex().flex_wrap().gap(10).text_size(12)
        .children(row.links.map(({ url, label }, i) => div().id(`scout-link-${row.n}-${i}`).cursor_pointer().text_color(t.accent)
          .hover((s) => s.underline()).tooltip(url).on_click((_e, cx) => cx.open_url(url)).child(label)))))
      .when(row.status === "open", (el) => el.child(this.dropping === row.n ? this.reasonRow(t, row, held) : this.answers(t, row, held)))
      .when(Boolean(row.session), (el) => el.child(this.session(t, row)));
  }

  // A button that sends nothing while `held` says why.
  sends(t, id, label, held, press) {
    const el = button(div().id(id)).child(label);
    return held ? el.text_color(t.dim).hover((s) => s.bg("#00000000")).tooltip(held) : el.cursor_pointer().on_click((_e, cx) => press(cx));
  }

  answers(t, { n }, held) {
    return h_flex().pt(2).gap(8)
      .child(this.sends(t, `scout-shape-${n}`, "Shape", held, (cx) => this.answer("shape", n, cx)))
      .child(this.sends(t, `scout-later-${n}`, "Later", held, (cx) => this.answer("later", n, cx)))
      .child(this.sends(t, `scout-drop-${n}`, "Drop", held, (cx) => this.askReason(n, cx)));
  }

  // Drop, pressed: the reason, which may stay empty, and Drop again. Enter in the box does the same.
  reasonRow(t, { n }, held) {
    return h_flex().pt(2).gap(8).items_center()
      .child(h_flex().flex_1().min_w(0).h(design.buttonHeight).px(8).items_center().rounded(design.rowRadius).border(1).border_color(t.strong)
        .child(Input.new(this.reason).flex_1().text_size(12).text_color(t.foreground)))
      .child(this.sends(t, `scout-drop-now-${n}`, "Drop", held, (cx) => this.answer("drop", n, cx)))
      .child(this.sends(t, `scout-drop-cancel-${n}`, "Cancel", null, (cx) => { this.dropping = null; cx.notify(); }));
  }

  session(t, { n, session }) {
    const there = shapingTerminal(terminals(), session);
    if (!there) return div().text_size(12).text_color(t.muted).child("No open tab carries its Shaping session.");
    return h_flex().pt(2).child(this.sends(t, `scout-open-${n}`, "Open session", null, () => this.openSession(there)));
  }
}
