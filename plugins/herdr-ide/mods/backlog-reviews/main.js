// Reviews: the Menu's Reviews mode (backlog-area's menu-modes.js), the team members' open pull
// requests in the shown repositories of the person's list (./repositories.js) — also when nobody
// asked for the person's review. The document is reviews.mjs's, read through gh as the account chosen per
// repository, published by the top bar's poll as backlog.reviews (./reviews-poll.js) and kept on
// disk, so the mode never needs the Backlog app, and draws the kept list after a herdr start
// until the first read answers.
//
// - Two filters, a project and a team member, hidden while there is nothing to filter.
// - One foldable group per project, named by its alias, with the number waiting on the person; a
//   group that could not be read keeps its last rows and offers Try again, which reads it alone;
//   one whose repository has more open pull requests than are read says the list is not complete.
// - A row: the title; the author and number, "checks failing" in red, and its place ("asked 2d
//   ago", "changed 1d ago", "open 3d", "waiting on author", "approved"). A click opens its page.
// - Opening the mode on a list older than STALE_MS reads it again. The mode raises no toast.
//
// With props.view "review" it is instead a pull request's page, the Session area's `review` view
// (./review-page.js): the one a row's click picked (backlog.selectedReview). On a new pick it runs
// review.mjs once — the overview through gh, and the head fetched into the repository's clone folder
// the list keeps — and publishes what the Changes tab shows (backlog.reviewChanges).
//
// The page's Overview holds the Walkthrough and Review cards (./review-session.js): one Claude session
// per pull request, started in the clone, read-only and unable to post (the launcher's
// --backlog-review and the plugin's hooks/review-policy.mjs), labelled
// backlog.review=<owner/name>#<number>, followed on the cards and ended when the pull request is
// merged or closed (review-session.mjs cleanup, run by the mode after a Reviews read).
//
// Its Walkthrough tab (./walkthrough-tab.js) draws the stored walkthrough.json, read again with the
// session's status, so it shows finished once the file is saved. A step's click publishes
// backlog.reviewJump and opens the Changes tab, which shows the step's lines, and the step shown is
// marked; opening the tab on a finished walkthrough shows its first step. Ask sends a question to the
// session and opens its chat.
//
// Its Remarks tab (./remarks-tab.js) draws the stored remarks.json, read with the same status: Approve,
// Reject and Edit change it through remarks.mjs, which writes through the store the skills write
// through (./remarks-store.mjs), and a remark's pick shows its line in Changes with the remark under
// it. In the mode, each row says "3 to decide" or "reviewing" (review-session.mjs marks). The bar
// under the remarks posts the approved ones as one GitHub review through post-review.mjs — only a press
// on Comment only, Request changes or Approve pull request runs it, one at a time. It is drawn once a
// review is finished and whenever a remark waits to be posted (remarksTabOf `bar`).

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Input, InputState, Popover, Textarea, TextareaState } from "gpui-base";
import { randomUUID } from "crypto";
import { mkdir } from "fs/promises";
import { theme, props, shared, setShared, checking, layout, exec, run, appHome, hc, agents, terminals, spaces, home, readTextFile, writeTextFile, window as app } from "herdr";
import { launchProfile, profileArguments } from "./agent-settings.js";
import { button as buttonStyle, fonts, message as messageStyle, palette, row as rowStyle } from "./backlog-theme.js";
import { REPOSITORIES_CHANGED, REPOSITORIES_TAB, SETTINGS_ASK, folderOf, readList } from "./repositories.js";
import { REVIEWS, isStale, readKept, readReviews } from "./reviews-poll.js";
import { NO_MATCH, UNREAD, listNote, listedIn, shownIn, viewOf } from "./reviews.js";
import { OPEN_PAGE, PICKED_REVIEW, REVIEW_CHANGES, SELECTED, changesOf, pageOf, pickOf, reviewKey, rowOf } from "./review-page.js";
import { FIND_MS, NO_CLONE_CARD, REPORT_MS, keyParts, accountOf, cardsOf, deliveryOf, openedTab, recordOf, sessionKey, sessionLabels, sessionTabName, sessionTerminal, sessionsToEnd, skillMessage, startArguments, startRefusal, startedTerminal, undoStart } from "./review-session.js";
import { ASK_LABEL, REVIEW_JUMP, askText, jumpOf, openJumpOf, placeOf, restLabel, walkTabOf } from "./walkthrough-tab.js";
import { ALL_DECIDED, MESSAGE_LABEL, REMARKS_CHANGED, REVIEW_AGAIN, postAnswerOf, postBarOf, remarkJumpOf, remarksOf, remarksTabOf, rowNoteOf, tabNoteOf } from "./remarks-tab.js";
import { POST_TIMEOUT_MS, afterPost, failureToShow, mayPost, postArgv, pressQueue } from "./remark-actions.js";
import { unexpectedOf } from "./unexpected.js";

// Reports a bug of this mod that one of its catch blocks holds.
const unexpected = unexpectedOf("backlog-reviews", { appHome, checking, exec, readTextFile });

// The mod's folder under the app home's mods.
const CHILD = "backlog-reviews";
const TICK_MS = 1_000;
// How often the rows' ages redraw.
const AGES_MS = 30_000;

const findNode = (node, id) => {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const hit = findNode(child, id);
    if (hit) return hit;
  }
  return null;
};

const slashed = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
// One review.mjs run: gh's 30 s and a fetch that may take minutes.
const PAGE_TIMEOUT_MS = 480_000;
// How often the page re-reads its session's record and outputs while it shows.
const STATUS_MS = 5_000;
// The least time between two clean-ups of merged or closed pull requests.
const CLEANUP_MS = 600_000;
const NEEDS_YOU = "backlog.needsYou";
// A clean-up asks gh once per stored pull request, up to 30 s each.
const CLEANUP_TIMEOUT_MS = 1_200_000;
// The closed pull requests whose sessions are still to end, kept across window restarts.
const CLOSED = "backlog-reviews.closed";
function readClosed() {
  try {
    const list = JSON.parse(localStorage.getItem(CLOSED) ?? "[]");
    return new Set(Array.isArray(list) ? list.filter((k) => typeof k === "string") : []);
  } catch {
    return new Set();
  }
}
function keepClosed(set) {
  try {
    localStorage.setItem(CLOSED, JSON.stringify([...set]));
  } catch {
    // Kept in memory for this window.
  }
}
// How long the top bar's poll is given to answer a changed repository list before the mode reads itself:
// with the bar off nothing else would.
const CHANGED_MS = 20_000;
// The person's repository list (./repositories.js), and when its file last changed through the dialog.
const readRepositories = () => readList({ read: (path) => readTextFile(path), appHome: appHome() });
const listChangedAt = () => shared(REPOSITORIES_CHANGED)?.at ?? 0;
const VIEWS = "views";
const sessionScript = (home) => `${home}/mods/${CHILD}/review-session.mjs`;
// How often the mode re-reads what its rows say of each pull request's review ("3 to decide").
const MARKS_MS = 5_000;
// How long an edit waits after the last key before it is saved.
const EDIT_MS = 400;
// The entry sessions' launch profile and the repository's account: what a review session starts under.
const entryProfile = (repository) => launchProfile("entries", {
  appHome: appHome(),
  home: home(),
  who: "entries",
  repository,
  read: (path) => readTextFile(path),
  write: (path, text, previous) => writeTextFile(path, text, previous),
  mkdir: (folder) => mkdir(folder, { recursive: true }),
});
// One review-session.mjs command; its JSON document, or null.
async function sessionCommand(args, timeout = 120_000) {
  const home = slashed(appHome());
  const r = await exec("node", [sessionScript(home), ...args, "--app-home", home], { timeout }).catch(() => null);
  try { return r && r.code === 0 ? JSON.parse(String(r.stdout).trim()) : null; } catch { return null; }
}
// A shared value as compared: keys sorted, so a host that hands objects back reordered is no change.
const sorted = (v) => JSON.stringify(v ?? null, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));

export default class Reviews extends View {
  init(_props, cx) {
    if (props()?.view === "review") return this.initPage(cx);
    this.picked = { project: null, person: null };
    this.folded = {};
    this.drop = null;
    this.reading = null;
    this.failed = false;
    this.wasShown = false;
    // The list kept on disk, drawn until a document is published: UNREAD until it has been looked for.
    this.kept = UNREAD;
    // The repository list, null until read, and the change it was last read after.
    this.list = null;
    this.listSeen = null;
    // Clean-up: the read it last ran after, when it last ran, and the closed pull requests whose
    // sessions are still to end once idle.
    this.cleanedAfter = 0;
    this.cleanedAt = 0;
    this.closed = readClosed();
    // What each listed pull request's row says of its review: review-session.mjs marks, by key.
    this.marks = {};
    this.marksAt = 0;
    this.marksReading = false;
    if (checking()) return;
    cx.spawn(async (cx) => {
      this.kept = await readKept({ read: (path) => readTextFile(path), appHome: appHome() });
      cx.notify();
    });
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    cx.timer.every(AGES_MS, (cx) => { if (app()?.visible !== false && this.wasShown) cx.notify(); });
  }

  // Opening the mode on a list older than STALE_MS reads it again.
  tick(cx) {
    this.endClosed();
    this.cleanup(cx);
    if (app()?.visible === false) return;
    const shown = shownIn(layout());
    const changed = listChangedAt();
    if (shown && (this.listSeen !== changed || !this.wasShown)) {
      this.listSeen = changed;
      cx.spawn(async (cx) => { this.list = await readRepositories(); cx.notify(); });
    }
    const readAt = shared(REVIEWS)?.readAt ?? 0;
    const behind = changed > readAt && Date.now() - changed > CHANGED_MS && this.readFor !== changed;
    if (shown && ((!this.wasShown && isStale(shared(REVIEWS), Date.now())) || behind)) {
      if (behind && !this.reading) this.readFor = changed;
      this.read(cx);
    }
    if (shown) this.readMarks(cx);
    this.wasShown = shown;
  }

  // While the mode shows, every MARKS_MS, and at once after a remark changed: what each listed pull
  // request's review stands at, for its row's "3 to decide" or "reviewing".
  readMarks(cx) {
    const changed = shared(REMARKS_CHANGED)?.at ?? 0;
    if (this.marksReading || (Date.now() - this.marksAt < MARKS_MS && changed <= this.marksAt)) return;
    const keys = (shared(REVIEWS)?.projects ?? []).flatMap((p) => (p.rows ?? []).map((r) => sessionKey(p.repository, r.number))).filter(Boolean);
    this.marksAt = Date.now();
    if (!keys.length) { this.marks = {}; return; }
    this.marksReading = true;
    cx.spawn(async (cx) => {
      try {
        const doc = await sessionCommand(["marks", "--keys", keys.join(",")]);
        if (doc?.marks) this.marks = doc.marks;
      } catch (e) {
        unexpected("read marks", e);
        throw e;
      } finally {
        this.marksReading = false;
        cx.notify();
      }
    });
  }

  // The row's note on its review: { text, tone } or null.
  rowNote(repository, number) {
    const key = sessionKey(repository, number);
    const terminal = key ? sessionTerminal(terminals(), key) : null;
    const agent = terminal ? agents().find((a) => a.address === terminal.address) ?? null : null;
    return rowNoteOf(this.marks[key], terminal ? { live: true, status: agent?.status ?? terminal.status ?? null } : null);
  }

  // After a Reviews read, at most every CLEANUP_MS: the stored pull requests it no longer lists are
  // asked about, and the merged or closed ones lose their refs and stored folder (review-session.mjs
  // cleanup); their sessions end once idle (endClosed). One whose clone folder the list does
  // not name is kept for a later pass; the script logs why (its `errors`) to
  // backlog/reviews-cleanup.log under the app home.
  cleanup(cx) {
    const doc = shared(REVIEWS);
    const now = Date.now();
    if (this.cleaning || !Number.isFinite(doc?.readAt) || doc.readAt <= this.cleanedAfter || now - this.cleanedAt < CLEANUP_MS) return;
    this.cleaning = true;
    this.cleanedAfter = doc.readAt;
    this.cleanedAt = now;
    cx.spawn(async (cx) => {
      try {
        // Only a project this read reached: one never read (readAt 0) or failing says nothing.
        const read = (doc.projects ?? []).filter((p) => p && !p.error && p.readAt > 0).map((p) => p.repository);
        const open = (doc.projects ?? []).flatMap((p) => (p.rows ?? []).map((r) => sessionKey(p.repository, r.number))).filter(Boolean);
        const args = ["cleanup", "--open", open.join(","), "--read", read.join(",")];
        const { repositories } = await readRepositories();
        for (const repository of read) {
          const clone = folderOf(repositories, repository);
          if (clone) args.push("--clone", `${repository}=${clone}`);
        }
        const out = await sessionCommand(args, CLEANUP_TIMEOUT_MS);
        for (const key of out?.closed ?? []) this.closed.add(key);
        keepClosed(this.closed);
        this.endClosed();
      } catch (e) {
        unexpected("clean up reviews", e);
        throw e;
      } finally {
        this.cleaning = false;
        cx.notify();
      }
    });
  }

  // Ends the idle sessions of merged or closed pull requests; one still working is ended on a later
  // tick, and a key whose session is gone is done with.
  endClosed() {
    if (this.closed.size === 0) return;
    const all = terminals();
    for (const step of sessionsToEnd(all, agents(), [...this.closed])) run(step.command, step.args);
    const was = this.closed.size;
    for (const key of [...this.closed]) if (!sessionTerminal(all, key)) this.closed.delete(key);
    if (this.closed.size !== was) keepClosed(this.closed);
  }

  // Reads every repository, or `only` one for its Try again, and publishes what the script answers.
  read(cx, only = null) {
    if (this.reading) return;
    this.reading = only ?? "all";
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const doc = await readReviews({ exec, appHome: appHome(), read: (path) => readTextFile(path), only });
        if (doc) setShared(REVIEWS, doc);
        this.failed = doc === null;
      } catch (e) {
        unexpected("read reviews", e);
        this.failed = true;
      } finally {
        this.reading = null;
        cx.notify();
      }
    });
  }

  // A filter: a chip that opens its choices, as the settings dialog's account chips do.
  filter(t, id, label, choices, value, pick) {
    const open = this.drop === id;
    const chip = h_flex().id(`reviews-${id}-chip`).w_full().min_w(0).h(28).px(6).gap(4).items_center().rounded(6)
      .border(1).border_color(open ? t.accent : t.border).bg(t.background).cursor_pointer().text_size(12)
      .tooltip(label)
      .child(div().flex_1().min_w(0).truncate().child(value))
      .child(div().flex_none().text_color(t.dim).child("▾"));
    return div().flex_1().min_w(0).child(Popover.new(`reviews-${id}`).anchor("top_left")
      .open(open)
      .on_open_change((o, cx) => { this.drop = o ? id : null; cx.notify(); })
      .trigger(chip)
      .content(v_flex().w(200).p(4).gap(1).mt(4).rounded(8).bg(t.popover).border(1).border_color(t.border)
        .children(choices.map((c, i) => h_flex().id(`reviews-${id}-${i}`).px(8).h(26).items_center().rounded(5).text_size(12).cursor_pointer()
          .text_color(c === value ? t.foreground : t.muted)
          .when(c === value, (el) => el.bg(t.selected))
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => { pick(c); this.drop = null; cx.notify(); })
          .child(div().min_w(0).truncate().child(c))))));
  }

  tryAgain(t, id, only) {
    const busy = this.reading !== null;
    return buttonStyle(div().id(id)).flex_none().cursor_pointer()
      .when(busy, (el) => el.opacity(0.6))
      .on_click((_e, cx) => { cx.stop_propagation(); this.read(cx, only); })
      .child(busy && (this.reading === "all" || this.reading === only) ? "Reading…" : "Try again");
  }

  group(t, g) {
    const fold = (cx) => { this.folded = { ...this.folded, [g.repository]: g.open }; cx.notify(); };
    return v_flex().id(`reviews-group-${g.repository}`).flex_none().gap(2).mb(8)
      .child(h_flex().id(`reviews-head-${g.repository}`).h(28).px(8).gap(6).items_center().rounded(6).cursor_pointer()
        .text_color(t.foreground).font_semibold().hover((s) => s.bg(t.hover))
        .tooltip(g.count ? `${g.alias}, ${g.count} for you` : g.alias)
        .on_click((_e, cx) => fold(cx))
        .child(svg(`mods/${CHILD}/${g.open ? "chevron-down" : "chevron-right"}.svg`).size(12).flex_none())
        .child(div().flex_1().min_w(0).truncate().child(g.alias))
        .when(g.count > 0, (el) => el.child(div().flex_none().text_size(11).text_color(t.blocked).child(String(g.count)))))
      .when(g.open && g.error !== null, (el) => el.child(h_flex().id(`reviews-error-${g.repository}`).pl(26).pr(8).gap(8).items_center()
        .child(div().flex_1().min_w(0).text_size(11).text_color(t.errorText).tooltip(g.why ?? g.error).child(g.error))
        .child(this.tryAgain(t, `reviews-retry-${g.repository}`, g.repository))))
      .when(g.open, (el) => el.children(g.rows.map((r) => ({ ...r, note: r.warn ? null : this.rowNote(g.repository, r.number) })).map((r) => rowStyle(v_flex().id(`reviews-pr-${g.repository}-${r.number}`), {})
        .h_auto().py(6).pl(26).gap(2).items_start().cursor_pointer()
        .tooltip(r.title)
        .when(this.isPicked(g.repository, r.number), (el) => el.bg(t.selected))
        .on_click((_e, cx) => this.pick(g, r, cx))
        .child(div().w_full().truncate().child(r.title))
        .child(h_flex().w_full().gap(6).items_center().text_size(11).text_color(t.muted)
          .child(div().flex_none().child(`${r.author} #${r.number}`))
          .child(div().flex_1().min_w(0).truncate().text_color(r.warn ? t.errorText : r.note?.tone === "working" ? t.working ?? t.accent : t.blocked).child(r.warn ?? r.note?.text ?? ""))
          .child(div().flex_none().text_color(r.forYou ? t.blocked : t.muted).child(r.state))))))
      .when(g.open && g.cut !== null, (el) => el.child(div().id(`reviews-cut-${g.repository}`).pl(26).pr(8).py(4).text_size(11).text_color(t.muted).child(g.cut)));
  }

  // A row's click: the pull request picked, the tool panes following none — the Changes tab shows its
  // diff — and backlog-area's command showing the page.
  pick(group, row, cx) {
    const { pick, selected } = pickOf(group, row);
    setShared(PICKED_REVIEW, pick);
    setShared(SELECTED, selected);
    run(OPEN_PAGE);
    cx.notify();
  }

  // Whether the row is the pull request the page shows.
  isPicked(repository, number) {
    const views = findNode(layout(), "views");
    const p = shared(PICKED_REVIEW);
    return views?.active === "review" && p?.repository === repository && p?.number === number;
  }

  // ---- the page

  initPage(cx) {
    this.doc = null;
    this.key = null;
    this.reading = false;
    // The pick's clone folder: a folder, null when the list names none.
    this.clone = undefined;
    this.listSeen = listChangedAt();
    // The pick's session: { key, doc } — review-session.mjs status — and when it was last read.
    this.status = null;
    this.statusAt = 0;
    this.statusReading = false;
    // A card's start or send under way ({ key, id }), and the last one that failed ({ key, id, text }).
    this.busy = null;
    this.failure = null;
    this.notice = null;
    // The tab shown, the walkthrough's folded `rest` list, and the Ask box.
    this.tab = "overview";
    this.restOpen = false;
    // True from the Walkthrough tab's opening until its first step was shown in Changes (followWalk).
    this.walkOpening = false;
    this.ask = InputState.new({ placeholder: "What does this change do to…" });
    this.ask.on("submit", (_e, cx) => { if (cx) this.sendAsk(cx); });
    // The Remarks tab: the remark picked and the one being edited, its box, the words typed and not yet
    // saved ({ key, id, text, at }), the decisions pressed and not yet saved, whether one is, and the
    // last change that failed.
    this.remarkPicked = null;
    this.editing = null;
    this.editBox = TextareaState.new({ placeholder: "The remark, as the author will read it" });
    this.editBox.on("change", (_e, cx) => {
      const key = this.pickedKey();
      // set_value opening the box is no edit.
      if (key && this.editing && !this.filling) this.dirty = { key, id: this.editing, text: this.editBox.value(), at: Date.now() };
      cx?.notify();
    });
    this.dirty = null;
    this.decisions = pressQueue();
    this.remarkBusy = false;
    this.remarkError = null;
    this.remarksSeen = shared(REMARKS_CHANGED)?.at ?? 0;
    // The bar under the remarks: the message box, the words kept per pull request while another is
    // shown, a post under way, and post-review.mjs's last answer ({ key, doc }).
    this.postMessage = TextareaState.new({ placeholder: "" });
    this.postMessage.on("change", (_e, cx) => cx?.notify());
    this.messages = {};
    this.messageKey = null;
    this.posting = false;
    this.postLast = null;
    if (checking()) return;
    cx.timer.every(TICK_MS, (cx) => { this.followList(cx); this.followPick(cx); this.followSession(cx); this.saveEdit(cx); this.followRemarks(); this.followWalk(cx); });
    cx.timer.every(AGES_MS, (cx) => { if (app()?.visible !== false) cx.notify(); });
  }

  // A clone folder set or changed while the page shows: the pick is read again with it.
  followList(cx) {
    const changed = listChangedAt();
    if (changed === this.listSeen || this.reading) return;
    this.listSeen = changed;
    const pick = shared(PICKED_REVIEW);
    if (!pick || this.clone === undefined) return;
    cx.spawn(async () => {
      if (folderOf((await readRepositories()).repositories, pick.repository) !== this.clone) this.key = null;
    });
  }

  // A new pick — another pull request, or the same one picked again — is read once.
  followPick(cx) {
    const pick = shared(PICKED_REVIEW) ?? null;
    const key = reviewKey(pick) ? `${reviewKey(pick)}@${pick.at ?? 0}` : null;
    const changes = changesOf(pick, this.doc);
    if (sorted(shared(REVIEW_CHANGES)) !== sorted(changes)) setShared(REVIEW_CHANGES, changes);
    if (key === this.key || this.reading || !key) return;
    this.key = key;
    if (!(this.doc?.repository === pick.repository && this.doc?.number === pick.number)) {
      this.doc = null;
      this.clone = undefined;
      this.status = null;
      this.statusAt = 0;
      this.tab = "overview";
      this.walkOpening = false;
      this.restOpen = false;
      // Words typed for the pull request left are still saved, under its own key.
      if (this.dirty) cx.spawn(async (cx) => { await this.flushEdit(cx); });
      this.remarkPicked = null;
      this.editing = null;
      this.remarkError = null;
      this.keepMessage(reviewKey(pick));
    }
    this.reading = true;
    setShared(REVIEW_CHANGES, changesOf(pick, this.doc));
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const clone = folderOf((await readRepositories()).repositories, pick.repository);
        if (shared(PICKED_REVIEW)?.repository === pick.repository && shared(PICKED_REVIEW)?.number === pick.number) this.clone = clone;
        const home = slashed(appHome());
        const args = [`${home}/mods/${CHILD}/review.mjs`, "--app-home", home, "--repository", pick.repository, "--number", String(pick.number)];
        if (clone) args.push("--clone", clone);
        const r = await exec("node", args, { timeout: PAGE_TIMEOUT_MS }).catch(() => null);
        let doc = null;
        try { doc = r && r.code === 0 ? JSON.parse(String(r.stdout).trim()) : null; } catch { doc = null; }
        const now = shared(PICKED_REVIEW);
        if (doc?.v === 1 && now?.repository === pick.repository && now?.number === pick.number) this.doc = doc;
        else if (now?.repository === pick.repository && now?.number === pick.number) {
          this.doc = { v: 1, repository: pick.repository, number: pick.number, error: r && r.code === 0 ? "review.mjs answered something this page cannot read." : "review.mjs gave no answer: is Node on PATH, and the mods up to date?", pr: null, changes: { state: "failed", error: "The pull request could not be fetched." } };
        }
      } catch (e) {
        unexpected("open review", e);
        throw e;
      } finally {
        this.reading = false;
        cx.notify();
      }
    });
  }

  // ---- the review session

  // The key of the pull request the page shows, or null.
  pickedKey() {
    const pick = shared(PICKED_REVIEW);
    return pick ? sessionKey(pick.repository, pick.number) : null;
  }

  // While the page shows, its session's record, outputs and the installed skills are read again every
  // STATUS_MS (review-session.mjs status). The repository's account is handed over as the one a first
  // start runs under; for a recorded conversation the script reads the account that conversation
  // resumes under instead (its statusConfigDir), so the policy told is the next delivery's.
  followSession(cx) {
    const key = this.pickedKey();
    const shown = findNode(layout(), VIEWS)?.active === "review" && app()?.visible !== false;
    if (!key || !shown || this.statusReading || (this.status?.key === key && Date.now() - this.statusAt < STATUS_MS)) return;
    this.statusReading = true;
    const pick = shared(PICKED_REVIEW);
    cx.spawn(async (cx) => {
      try {
        const { configDir } = await entryProfile(pick.repository).catch(() => ({ configDir: null }));
        const doc = await sessionCommand(["status", "--repository", pick.repository, "--number", String(pick.number), ...(configDir ? ["--config-dir", configDir] : [])]);
        if (this.pickedKey() === key) {
          this.status = { key, doc };
          this.statusAt = Date.now();
        }
      } catch (e) {
        unexpected("read review status", e);
        throw e;
      } finally {
        this.statusReading = false;
        cx.notify();
      }
    });
  }

  // The live terminal of the picked pull request's session and herdr's status for it.
  sessionNow(key) {
    const terminal = key ? sessionTerminal(terminals(), key) : null;
    const agent = terminal ? agents().find((a) => a.address === terminal.address) ?? null : null;
    return { terminal, agent, session: terminal ? { live: true, status: agent?.status ?? terminal.status ?? null } : null };
  }

  cards(key) {
    const doc = this.status?.key === key ? this.status.doc : null;
    const { session } = this.sessionNow(key);
    const record = recordOf(doc?.record);
    const waiting = Boolean(record.transcriptId) && (shared(NEEDS_YOU)?.sessions ?? []).includes(record.transcriptId);
    return cardsOf({
      skills: doc?.skills ?? [], clone: this.clone, ready: Boolean(doc), policy: doc ? doc.policy === true : true, record: doc?.record ?? null, outputs: doc?.outputs ?? {}, outputsAt: doc?.outputsAt ?? {}, session, waiting,
      busy: this.busy?.key === key ? this.busy.id : null, error: this.failure?.key === key ? this.failure : null,
    });
  }

  // A card's button: start (or send, or resume), Show progress / Open, Stop.
  act(id, action, cx) {
    const key = this.pickedKey();
    if (!key) return;
    if (action === "start") return this.startSkill(key, id, cx);
    const { terminal } = this.sessionNow(key);
    if (!terminal) return;
    if (action === "show") return this.showSession(key, terminal);
    if (action === "stop") {
      const pick = shared(PICKED_REVIEW);
      cx.spawn(async (cx) => {
        // Esc, not `hc interrupt`: that presses Ctrl+C for Claude, and a second one quits it. A stop
        // that did not reach the session leaves the card running.
        const r = await hc(["keys", terminal.address, "esc"]).catch((e) => ({ code: 1, stderr: String(e?.message ?? e) }));
        if (r?.code !== 0) {
          this.failure = { key, id, text: `Stop did not reach the session: ${String(r?.stderr ?? "").trim() || `exit ${r?.code}`}` };
          cx.notify();
          return;
        }
        await sessionCommand(["record", "--repository", pick.repository, "--number", String(pick.number), "--set", JSON.stringify({ stopped: { [id]: Date.now() } })]);
        this.statusAt = 0;
        cx.notify();
      });
    }
  }

  // Show progress: the session's chat in the Session area, picked in the menu's place, with the
  // Session header's way back to this page (backlog-area's scope.js backToReview).
  showSession(key, terminal) {
    setShared(SELECTED, { terminal: terminal.address, tab: terminal.labels?.["herdr.tab"] ?? null, from: "review", review: key, at: Date.now() });
    run("layout.select", { stack: VIEWS, child: "chat" });
    run("agent.focus", { terminal: terminal.address });
  }

  // Sends a skill to the pull request's session, adopting a restored terminal or resuming its
  // conversation when its own terminal is gone, or starts the session with it. A live terminal that
  // is not held read-only is stopped and its conversation resumed marked, never sent to. A failed start or
  // resume says why and leaves nothing behind: its tab closed, its record dropped. `ask`, the
  // question Ask sends instead of a skill: not recorded as a skill sent, and its chat shown after.
  startSkill(key, id, cx, ask = null) {
    if (this.busy) return;
    const pick = shared(PICKED_REVIEW);
    const clone = this.clone;
    const doc = this.status?.key === key ? this.status.doc : null;
    // Never from a record not read yet: a start would replace a session that is there.
    if (!doc) return;
    const record = recordOf(doc.record);
    const { terminal } = this.sessionNow(key);
    const way = deliveryOf({ record, terminal, terminals: terminals() });
    if (!clone && way.how !== "send" && way.how !== "adopt") {
      if (ask) { this.failure = { key, id, text: NO_CLONE_CARD }; cx.notify(); }
      return;
    }
    // A question is no skill run: nothing is recorded as sent, and while it is delivered (busy "ask")
    // the cards wait for it as for a start. A skill's time is taken before the launch, so it stays
    // earlier than the file the run writes (skillState's rerun rule).
    const sent = ask ? {} : { sent: { [id]: Date.now() } };
    this.busy = { key, id };
    this.failure = null;
    this.notice = null;
    cx.notify();
    const number = String(pick.number);
    const remember = (set) => sessionCommand(["record", "--repository", pick.repository, "--number", number, "--set", JSON.stringify(set)]);
    const label = async (address, transcriptId) => {
      const labelled = await hc(["label", address, ...sessionLabels(key, transcriptId)]).catch((e) => ({ code: 1, stderr: String(e?.message ?? e) }));
      if (labelled.code !== 0) throw new Error(`The session's terminal could not be labelled: ${String(labelled.stderr ?? "").trim() || `exit ${labelled.code}`}`);
    };
    cx.spawn(async (cx) => {
      let opened = null;
      let tab = null;
      let fresh = false;
      const name = sessionTabName(pick.alias, pick.repository, pick.number);
      try {
        const message = ask ?? skillMessage(id, pick.repository, pick.number);
        // Never a session that could not be held read-only: an installed plugin without the review
        // hook, or a launcher that would hand --backlog-review to claude. Nothing was started or
        // sent, so nothing is undone and a recorded conversation stays.
        const launcher = props()?.launcher ?? `${appHome()}/bin/start-claude.ps1`;
        const launcherText = await Promise.resolve().then(() => readTextFile(launcher)).catch(() => null);
        const refusal = startRefusal({ policy: doc.policy, launcherText });
        if (refusal) throw new Error(refusal);
        if (way.how === "send" || way.how === "adopt") {
          if (way.how === "adopt") await label(way.address, way.transcriptId);
          const r = await hc(["send", way.address, message]).catch((e) => ({ code: 1, stderr: String(e?.message ?? e) }));
          if (r.code !== 0) throw new Error(`The message could not be sent to the session: ${String(r.stderr ?? "").trim() || `exit ${r.code}`}`);
          if (!ask) await remember({ sent: { [id]: Date.now() } });
          else this.asked(key, sessionTerminal(terminals(), key) ?? { address: way.address, labels: {} });
          return;
        }
        if (way.how === "restart") {
          run(way.stop.command, way.stop.args);
          const since = Date.now();
          while (terminals().some((t) => t.address === way.address && t.state === "live")) {
            if (Date.now() - since > FIND_MS) throw new Error("This pull request's session is not held read-only and could not be stopped, so nothing was sent to it.");
            await cx.sleep(500);
          }
        }
        fresh = true;
        const resume = way.how === "resume" || (way.how === "restart" && Boolean(way.transcriptId));
        const launch = await entryProfile(pick.repository);
        if (launch.warning) this.notice = launch.warning;
        const transcriptId = resume ? way.transcriptId : randomUUID();
        const account = accountOf(record, launch, resume);
        const args = startArguments({
          clone, launcher, transcriptId, message, resume, name,
          profileArgs: profileArguments(launch.profile, { pluginCacheFile: resume ? null : launch.pluginCacheFile, ...account }),
        });
        const saved = await remember({ transcriptId, configDir: account.configDir, ...sent });
        if (!saved) throw new Error("The session's record could not be written: is Node on PATH, and the mods up to date?");
        const before = spaces().flatMap((sp) => (sp.tabs ?? []).map((t) => t.id));
        const since = Date.now();
        run("tab.new", args);
        while (!opened) {
          tab = tab ?? openedTab(spaces().flatMap((sp) => sp.tabs ?? []), before, name);
          if (Date.now() - since > FIND_MS) throw new Error(`Claude's terminal did not open in ${clone}.`);
          await cx.sleep(500);
          opened = startedTerminal(terminals(), transcriptId);
        }
        tab = opened.labels?.["herdr.tab"] ?? tab;
        await label(opened.address, transcriptId);
        while (!agents().some((a) => a.address === opened.address)) {
          if (Date.now() - since > REPORT_MS) throw new Error(`Claude did not start in ${clone}: check the launcher and the account it runs under.`);
          const now = terminals().find((t) => t.address === opened.address);
          if (!now || now.state !== "live") throw new Error(`Claude ended as it started in ${clone}${resume ? ": its conversation could not be resumed, so the next start begins a new one" : ""}.`);
          await cx.sleep(1_000);
        }
        if (ask) this.asked(key, sessionTerminal(terminals(), key) ?? opened);
      } catch (e) {
        unexpected("start review", e);
        if (fresh) {
          const undo = undoStart({ terminal: opened, tab, created: true });
          for (const step of undo.steps) run(step.command, step.args);
          if (undo.forget) await sessionCommand(["forget", "--repository", pick.repository, "--number", number]);
        }
        this.failure = { key, id, text: String(e?.message ?? e) };
      } finally {
        this.busy = null;
        this.statusAt = 0;
        cx.notify();
      }
    });
  }

  // Ask: the question typed goes to the pull request's session, and its chat opens, where the
  // answer appears.
  sendAsk(cx) {
    const key = this.pickedKey();
    const text = askText(this.ask.value());
    if (!key || !text) return;
    this.startSkill(key, "ask", cx, text);
  }

  // A question delivered: the box emptied and the session's chat shown.
  asked(key, terminal) {
    this.ask.set_value("");
    this.showSession(key, terminal);
  }

  // A walkthrough step's click: the Changes tab shows its file, at its lines (REVIEW_JUMP).
  jump(key, step) {
    const jump = jumpOf(key, step);
    if (!jump) return;
    setShared(REVIEW_JUMP, jump);
    run("layout.select", { stack: "tool-tabs", child: "changes" });
  }

  // A page tab's click. The Walkthrough tab opened shows its first step in Changes (followWalk).
  openTab(id, cx) {
    this.tab = id;
    this.walkOpening = id === "walk";
    this.followWalk(cx);
    cx.notify();
  }

  // The Walkthrough tab as drawn (./walkthrough-tab.js walkTabOf), its steps marked by the jump published.
  walkView(key, cards) {
    const status = this.status?.key === key ? this.status.doc : null;
    return walkTabOf({
      card: status ? cards.find((c) => c.id === "walk") : null, stored: status?.walkthrough ?? null,
      head: this.doc?.pr?.head ?? this.doc?.changes?.headSha ?? null, files: this.doc?.changes?.files ?? null,
      reviewCard: cards.find((c) => c.id === "review") ?? null, review: key, jump: shared(REVIEW_JUMP) ?? null,
    });
  }

  // Once per opening of the Walkthrough tab, when its walkthrough is there — at the click, or on the
  // tick that finds the file saved: Changes shows the first step, unless a step is shown already.
  followWalk(cx) {
    const key = this.pickedKey();
    if (!this.walkOpening || this.tab !== "walk" || !key) return;
    const view = this.walkView(key, this.cards(key));
    if (!view.walk) return;
    this.walkOpening = false;
    const jump = openJumpOf(view, key);
    if (!jump) return;
    setShared(REVIEW_JUMP, jump);
    run("layout.select", { stack: "tool-tabs", child: "changes" });
    cx.notify();
  }

  // The tab's buttons: the Walkthrough card's (start, Stop, Show progress) and the one beside Ask.
  walkAct(key, id, cx, page) {
    if (id === "start") return this.startSkill(key, "walk", cx);
    if (id === "ask") return this.sendAsk(cx);
    if (id === "stop" || id === "show") return this.act("walk", id, cx);
    if (id === "review") return this.startSkill(key, "review", cx);
    if (id === "show-review") return this.act("review", "show", cx);
    // See remarks: the Remarks tab.
    if (id === "remarks") this.openTab(page.tabs.some((x) => x.id === "remarks") ? "remarks" : "overview", cx);
  }

  // ---- the Remarks tab

  // A remark saved elsewhere — one of the person's own from the Changes tab — reads the status again.
  followRemarks() {
    const at = shared(REMARKS_CHANGED)?.at ?? 0;
    if (at > this.remarksSeen) { this.remarksSeen = at; this.statusAt = 0; }
  }

  // One remarks.mjs command for the pull request `key`; its answer replaces the remarks shown while
  // that pull request is the one picked.
  remarkCommand(key, args, cx) {
    const pr = keyParts(key);
    if (!pr) return Promise.resolve(false);
    const home = slashed(appHome());
    const argv = [`${home}/mods/${CHILD}/remarks.mjs`, ...args, "--repository", pr.repository, "--number", String(pr.number), "--app-home", home];
    return exec("node", argv, { timeout: 30_000 }).catch((e) => ({ code: 1, stderr: String(e?.message ?? e) })).then((r) => {
      let doc = null;
      try { doc = r?.code === 0 ? JSON.parse(String(r.stdout).trim()) : null; } catch { doc = null; }
      if (!doc?.remarks) {
        this.remarkError = `The remark could not be saved: ${String(r?.stderr ?? "").trim() || "remarks.mjs gave no answer."}`;
      } else {
        this.remarkError = null;
        if (this.status?.key === key && this.status.doc) this.status = { key, doc: { ...this.status.doc, remarks: { list: doc.remarks } } };
        setShared(REMARKS_CHANGED, { review: key, at: Date.now() });
        // The remark Changes draws under its line follows its decision and words.
        const jump = shared(REVIEW_JUMP);
        const now = jump?.review === key && jump.remark ? remarksOf({ list: doc.remarks }).list.find((r) => r.id === jump.remark.id) : null;
        if (now) setShared(REVIEW_JUMP, { ...remarkJumpOf(key, now), at: jump.at });
        this.remarksSeen = shared(REMARKS_CHANGED)?.at ?? this.remarksSeen;
      }
      cx?.notify();
      return Boolean(doc?.remarks);
    });
  }

  // Approve or Reject; the one already chosen, pressed again, takes the decision back. A press made
  // while another is saved waits its turn (this.decisions), and a save that failed stays said after
  // the presses behind it saved, while its pull request is the one shown.
  decide(key, remark, decision, cx) {
    this.remarkBusy = true;
    this.remarkPicked = remark.id;
    cx.spawn(async (cx) => {
      try {
        await this.decisions.push(async () => {
          await this.flushEdit(cx);
          return (await this.remarkCommand(key, ["decide", "--id", remark.id, "--decision", decision], cx)) ? null : this.remarkError;
        }, key);
      } finally {
        this.remarkBusy = this.decisions.size > 0;
        const failed = failureToShow({ waiting: this.decisions.size, failure: this.decisions.failureOf(key), key, shown: this.pickedKey() });
        if (failed) this.remarkError = failed;
        cx.notify();
      }
    });
  }

  // Edit opens the remark's box with its words; Done (Edit again) saves what is left and closes it.
  toggleEdit(key, remark, cx) {
    this.remarkPicked = remark.id;
    if (this.editing === remark.id) {
      cx.spawn(async (cx) => { await this.flushEdit(cx); this.editing = null; cx.notify(); });
      return;
    }
    cx.spawn(async (cx) => {
      await this.flushEdit(cx);
      this.editing = remark.id;
      this.filling = true;
      try { this.editBox.set_value(remark.text); } finally { this.filling = false; }
      this.editBox.focus?.();
      cx.notify();
    });
  }

  // Words typed are saved EDIT_MS after the last key, without a button; the decision stays.
  saveEdit(cx) {
    if (this.dirty && !this.remarkBusy && !this.editSaving && Date.now() - this.dirty.at >= EDIT_MS) cx.spawn(async (cx) => { await this.flushEdit(cx); cx.notify(); });
  }

  // One save at a time, so an older one never lands after a newer one.
  async flushEdit(cx) {
    while (this.editSaving) await cx.sleep(50);
    const d = this.dirty;
    if (!d) return;
    this.dirty = null;
    if (!d.text.trim()) return;
    this.editSaving = true;
    try {
      await this.remarkCommand(d.key, ["edit", "--id", d.id, "--text", d.text], cx);
    } finally {
      this.editSaving = false;
    }
  }

  // A remark's pick: Changes shows its line with the remark under it.
  pickRemark(key, remark, cx) {
    this.remarkPicked = remark.id;
    const jump = remarkJumpOf(key, remark);
    if (jump) {
      setShared(REVIEW_JUMP, jump);
      run("layout.select", { stack: "tool-tabs", child: "changes" });
    }
    cx.notify();
  }

  // The message box holds the words of the pull request shown; another's are kept until it shows again.
  keepMessage(key) {
    if (this.messageKey === key) return;
    if (this.messageKey) this.messages[this.messageKey] = this.postMessage.value();
    this.messageKey = key;
    this.postMessage.set_value(this.messages[key] ?? "");
  }

  // A press of the bar: post-review.mjs posts the approved remarks as one review at the page's head.
  // The buttons are off while it runs, so a second press posts nothing. Posted: the remarks read again,
  // the message cleared. Anything else keeps every remark and the message, and says why.
  postReview(key, event, head, cx) {
    if (!mayPost({ posting: this.posting, key, head })) return;
    const pr = keyParts(key);
    this.posting = true;
    this.postLast = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await this.flushEdit(cx);
        const r = await exec("node", postArgv({ home: slashed(appHome()), repository: pr.repository, number: pr.number, event, head, message: this.postMessage.value() }), { timeout: POST_TIMEOUT_MS })
          .catch((e) => ({ code: null, stderr: String(e?.message ?? e) }));
        const doc = postAnswerOf(r);
        const after = afterPost(doc);
        this.postLast = { key, doc };
        if (after.remarks && this.status?.key === key && this.status.doc) this.status = { key, doc: { ...this.status.doc, remarks: { list: after.remarks } } };
        if (after.posted) {
          if (this.messageKey === key) this.postMessage.set_value("");
          delete this.messages[key];
          this.statusAt = 0;
          setShared(REMARKS_CHANGED, { review: key, at: Date.now() });
          this.remarksSeen = shared(REMARKS_CHANGED)?.at ?? this.remarksSeen;
        }
      } catch (e) {
        unexpected("post review", e);
        throw e;
      } finally {
        this.posting = false;
        cx.notify();
      }
    });
  }

  remarksAct(key, id, cx) {
    if (id === "start") return this.startSkill(key, "review", cx);
    if (id === "stop" || id === "show") return this.act("review", id, cx);
  }

  // The bar under the remarks: what will be posted and to whose pull request, the message, and the
  // three buttons (./remarks-tab.js postBarOf).
  postBar(t, key, view) {
    const head = this.doc?.pr?.head ?? this.doc?.changes?.headSha ?? null;
    const last = this.postLast?.key === key ? this.postLast.doc : null;
    const bar = postBarOf({
      list: remarksOf(this.status?.key === key ? this.status.doc?.remarks : null)?.list ?? [], message: this.postMessage.value(),
      author: this.doc?.pr?.author ?? null, busy: this.posting, moved: view.state === "outdated", head, last, prUrl: this.doc?.pr?.url ?? null,
    });
    const press = (a) => buttonStyle(div().id(`review-post-${a.id}`), { primary: a.id === "APPROVE" && !a.disabled }).flex_none().cursor_pointer()
      .when(Boolean(a.disabled), (el) => el.opacity(0.6).tooltip(a.disabled))
      .on_click((_e, cx) => { if (!a.disabled) this.postReview(key, a.id, head, cx); })
      .child(a.label);
    const [comment, ...right] = bar.actions;
    return v_flex().id("review-post").gap(8).pt(12).border_t_1().border_color(t.border)
      .child(div().id("review-post-line").child(bar.line))
      .child(div().text_size(12).text_color(t.muted).child(MESSAGE_LABEL))
      .child(Textarea.new(this.postMessage).w_full().min_h(56).px(8).py(6).rounded(8).border_1().border_color(t.input ?? t.border).bg(t.background))
      .child(h_flex().gap(8).items_center().child(press(comment)).child(div().flex_1()).children(right.map(press)))
      .when(Boolean(bar.note), (el) => el.child(messageStyle(h_flex().id("review-post-note").gap(8).items_center(), { tone: bar.note.tone })
        .child(div().flex_1().min_w(0).child(bar.note.text))
        .when(Boolean(bar.note.url), (el) => el.child(buttonStyle(div().id("review-post-open")).flex_none().cursor_pointer().tooltip(bar.note.url)
          .on_click((_e, cx) => cx.open_url(bar.note.url)).child("Open on GitHub")))
        .when(Boolean(bar.note.again), (el) => el.child(buttonStyle(div().id("review-post-again"), { primary: true }).flex_none().cursor_pointer()
          .on_click((_e, cx) => this.startSkill(key, "review", cx)).child(REVIEW_AGAIN)))));
  }

  remarksTab(t, key, cards) {
    const status = this.status?.key === key ? this.status.doc : null;
    const view = remarksTabOf({
      card: cards.find((c) => c.id === "review") ?? null, stored: status?.remarks ?? null, reviewed: status?.reviewed ?? null,
      head: this.doc?.pr?.head ?? this.doc?.changes?.headSha ?? null, files: this.doc?.changes?.files ?? null, ready: Boolean(status),
    });
    const button = (a, id) => buttonStyle(div().id(id), { primary: a.primary }).flex_none().cursor_pointer()
      .when(Boolean(a.disabled), (el) => el.opacity(0.6).tooltip(a.disabled))
      .on_click((_e, cx) => { if (!a.disabled) this.remarksAct(key, a.id, cx); })
      .child(a.label);
    const choice = (id, label, on, ink, fill, act) => div().id(id).flex_none().h(26).px(10).rounded(6).flex().items_center().cursor_pointer().text_size(12)
      .border(1).border_color(on ? ink : t.border).bg(on ? fill : t.background).text_color(on ? ink : t.foreground)
      .hover((s) => s.bg(on ? fill : t.hover))
      .on_click((_e, cx) => { cx.stop_propagation(); act(cx); })
      .child(label);
    const kindInk = (k) => (k === "Problem" ? t.errorText : k === "Question" ? t.working ?? t.accent : t.muted);
    const shownText = (r) => (this.editing === r.id && this.dirty?.id === r.id ? this.dirty.text : r.text);
    return v_flex().id("review-remarks").gap(12)
      .when(view.state === "running" || view.state === "unreadable" || (view.remarks.length === 0 && Boolean(view.text)), (el) => el.child(h_flex().id("review-remarks-state").gap(8).items_center()
        .when(view.state === "running", (el) => el.child(div().size(8).rounded(4).flex_none().bg(t.working ?? t.accent)))
        .child(div().id("review-remarks-text").flex_1().min_w(0).text_color(view.state === "unreadable" ? t.errorText : t.foreground).child(view.text))))
      .when(!view.note && view.actions.length > 0, (el) => el.child(h_flex().gap(8).children(view.actions.map((a) => button(a, `review-remarks-${a.id}`)))))
      .when(!view.note && Boolean(view.disabled), (el) => el.child(div().id("review-remarks-off").text_size(12).text_color(t.muted).child(view.disabled)))
      .when(Boolean(view.note), (el) => el.child(messageStyle(h_flex().id("review-remarks-outdated").gap(8).items_center(), { tone: "warning" })
        .child(v_flex().flex_1().min_w(0).gap(2).child(div().child(view.note))
          .when(Boolean(view.disabled), (el) => el.child(div().id("review-remarks-again-off").text_size(12).text_color(t.muted).child(view.disabled))))
        .children(view.actions.map((a) => button(a, `review-remarks-again-${a.id}`)))))
      .child(v_flex().id("review-remarks-list").gap(6).children(view.remarks.map((r) => v_flex().id(`review-remark-${r.id}`)
        .px(12).py(10).gap(8).rounded(8).bg(this.remarkPicked === r.id ? t.selected : t.surface ?? t.background)
        .child(v_flex().id(`review-remark-${r.id}-pick`).gap(4).cursor_pointer().tooltip(`${r.tip}: show it in Changes`)
          .on_click((_e, cx) => this.pickRemark(key, r, cx))
          .child(h_flex().gap(10).text_size(12)
            .child(div().flex_none().font_semibold().text_color(kindInk(r.kind)).child(r.kind))
            .child(div().flex_1().min_w(0).truncate().text_color(t.muted).font_family(fonts.mono ?? fonts.base).child(r.place))
            .when(Boolean(r.older), (el) => el.child(div().flex_none().text_color(t.blocked).child(r.older)))
            .when(r.from === "person", (el) => el.child(div().flex_none().text_color(t.muted).child("yours"))))
          .child(div().text_color(r.struck ? t.muted : t.foreground).when(r.struck, (el) => el.line_through()).child(shownText(r))))
        .when(this.editing === r.id, (el) => el.child(Textarea.new(this.editBox).w_full().min_h(56).px(8).py(6).rounded(6).border_1().border_color(t.input ?? t.border).bg(t.background)))
        .when(Boolean(r.posted), (el) => el.child(h_flex().id(`review-remark-${r.id}-posted`).gap(6).items_center().text_size(12).text_color(t.successText)
          .child(div().child(r.posted?.label ?? ""))
          .when(Boolean(r.posted?.url), (el) => el.child(div().id(`review-remark-${r.id}-posted-link`).cursor_pointer().text_color(t.muted).hover((s) => s.text_color(t.foreground))
            .tooltip(r.posted?.url ?? "").on_click((_e, cx) => { cx.stop_propagation(); cx.open_url(r.posted.url); }).child("Show the review on GitHub")))))
        .when(!r.posted, (el) => el.child(h_flex().gap(6).items_center()
          .child(choice(`review-remark-${r.id}-approve`, r.approve.label, r.approve.on, t.successText, t.success, (cx) => this.decide(key, r, "approved", cx)))
          .child(choice(`review-remark-${r.id}-reject`, r.reject.label, r.reject.on, t.errorText, t.error, (cx) => this.decide(key, r, "rejected", cx)))
          .child(div().id(`review-remark-${r.id}-edit`).flex_none().h(26).px(8).flex().items_center().cursor_pointer().text_size(12).text_color(t.muted)
            .hover((s) => s.text_color(t.foreground))
            .on_click((_e, cx) => { cx.stop_propagation(); this.toggleEdit(key, r, cx); })
            .child(this.editing === r.id ? "Done" : "Edit")))))))
      .when(view.bar, (el) => el.child(this.postBar(t, key, view)))
      .when(Boolean(this.remarkError), (el) => el.child(messageStyle(div().id("review-remarks-save-error"), { tone: "error" }).child(div().flex_1().child(this.remarkError))))
      .when(Boolean(view.error), (el) => el.child(messageStyle(div().id("review-remarks-error"), { tone: "error" }).child(div().flex_1().child(view.error))));
  }

  walkTab(t, key, page, cards) {
    const view = this.walkView(key, cards);
    const askError = this.failure?.key === key && this.failure.id === "ask" ? this.failure.text : null;
    const button = (a, id) => buttonStyle(div().id(id), { primary: a.primary }).flex_none().cursor_pointer()
      .when(Boolean(a.disabled), (el) => el.opacity(0.6).tooltip(a.disabled))
      .on_click((_e, cx) => { if (!a.disabled) this.walkAct(key, a.id, cx, page); })
      .child(a.label);
    const w = view.walk;
    return v_flex().id("review-walk").gap(14)
      .when(!w, (el) => el.child(h_flex().id("review-walk-state").gap(8).items_center()
        .when(view.state === "running", (el) => el.child(div().size(8).rounded(4).flex_none().bg(t.working ?? t.accent)))
        .child(div().id("review-walk-text").flex_1().min_w(0).text_color(view.state === "unreadable" ? t.errorText : t.foreground).child(view.text))))
      .when(!w && view.actions.length > 0, (el) => el.child(h_flex().gap(8).children(view.actions.map((a) => button(a, `review-walk-${a.id}`)))))
      .when(!w && Boolean(view.disabled), (el) => el.child(div().id("review-walk-off").text_size(12).text_color(t.muted).child(view.disabled)))
      .when(Boolean(view.note), (el) => el.child(messageStyle(h_flex().id("review-walk-outdated").gap(8).items_center(), { tone: "warning" })
        .child(v_flex().flex_1().min_w(0).gap(2).child(div().child(view.note))
          .when(Boolean(view.disabled), (el) => el.child(div().id("review-walk-again-off").text_size(12).text_color(t.muted).child(view.disabled))))
        .children(view.actions.map((a) => button(a, `review-walk-again-${a.id}`)))))
      .when(Boolean(w), (el) => el
        .child(div().id("review-walk-gist").child(w.gist))
        .child(v_flex().id("review-walk-steps").gap(4).children(w.steps.map((step) => h_flex().id(`review-walk-step-${step.no}`)
          .px(10).py(8).gap(12).items_start().rounded(8).cursor_pointer()
          .when(step.on, (el) => el.bg(t.selected))
          .when(!step.on, (el) => el.hover((s) => s.bg(t.hover)))
          .tooltip(step.start ? `Show ${placeOf(step)} in Changes` : `Show ${step.file} in Changes`)
          .on_click((_e, cx) => { this.walkOpening = false; this.jump(key, step); cx.notify(); })
          .child(div().w(16).flex_none().text_color(t.muted).child(String(step.no)))
          .child(v_flex().flex_1().min_w(0).gap(4)
            .child(div().font_semibold().child(step.title))
            .child(div().child(step.text))
            .child(div().text_size(12).text_color(t.muted).font_family(fonts.mono ?? fonts.base).truncate().child(placeOf(step)))))))
        .when(w.rest.length > 0, (el) => el.child(v_flex().id("review-walk-rest").gap(4)
          .child(h_flex().id("review-walk-rest-head").gap(6).items_center().cursor_pointer().text_color(t.muted)
            .on_click((_e, cx) => { this.restOpen = !this.restOpen; cx.notify(); })
            .child(svg(`mods/${CHILD}/${this.restOpen ? "chevron-down" : "chevron-right"}.svg`).size(12).flex_none())
            .child(div().child(restLabel(w.rest))))
          .when(this.restOpen, (el) => el.children(w.rest.map((r, i) => v_flex().id(`review-walk-rest-${i}`).pl(18).gap(2)
            .child(div().text_size(12).font_family(fonts.mono ?? fonts.base).truncate().child(r.file))
            .child(div().text_size(12).text_color(t.muted).child(r.why)))))))
        .child(v_flex().id("review-walk-ask").gap(6).pt(6)
          .child(div().text_size(12).text_color(t.muted).child(ASK_LABEL))
          .child(h_flex().gap(8).items_center()
            .child(div().flex_1().min_w(0).child(Input.new(this.ask).w_full().h(32).px(8).rounded(8).border_1().border_color(t.input ?? t.border).bg(t.background)))
            .child(button({ id: "ask", label: "Ask", primary: false, disabled: this.busy ? "Waits for the start to finish." : null }, "review-walk-ask-send"))
            .when(Boolean(view.next), (el) => el.child(button({ ...view.next, primary: true }, `review-walk-${view.next.id}`))))
          .when(Boolean(askError), (el) => el.child(messageStyle(div().id("review-walk-ask-error"), { tone: "error" }).child(div().flex_1().child(askError))))))
      .when(Boolean(view.error), (el) => el.child(messageStyle(div().id("review-walk-error"), { tone: "error" }).child(div().flex_1().child(view.error))));
  }

  card(t, c) {
    return v_flex().id(`review-card-${c.id}`).py(14).gap(6).border_b(1).border_color(t.border)
      .child(h_flex().gap(16).items_center()
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(h_flex().gap(10).items_center()
            .child(div().font_semibold().child(c.title))
            .child(div().text_size(12).text_color(t.muted).font_family(fonts.mono ?? fonts.base).child(c.command))
            .child(div().text_size(12).text_color(c.waiting ? t.blocked : t.muted).child(c.state === "done" ? "Done" : c.state === "running" ? (c.waiting ? "Waiting on you" : "Running") : "Not started")))
          .child(div().text_color(c.waiting ? t.blocked : t.muted).child(c.text)))
        .children(c.actions.map((a) => buttonStyle(div().id(`review-card-${c.id}-${a.id}`), { primary: a.primary }).flex_none().cursor_pointer()
          .on_click((_e, cx) => this.act(c.id, a.id, cx))
          .child(a.label))))
      .when(Boolean(c.disabled), (el) => el.child(div().id(`review-card-${c.id}-off`).text_size(12).text_color(t.muted).child(c.disabled)))
      .when(Boolean(c.error), (el) => el.child(messageStyle(div().id(`review-card-${c.id}-error`), { tone: "error" }).child(div().flex_1().child(c.error))));
  }

  renderPage(t) {
    const pick = shared(PICKED_REVIEW) ?? null;
    const page = pageOf(pick, this.doc, rowOf(shared(REVIEWS), pick), Date.now());
    const o = page.overview;
    const key = this.pickedKey();
    const shown = page.tabs.some((x) => x.id === this.tab) ? this.tab : "overview";
    const cards = key ? this.cards(key) : [];
    const walkRuns = cards.some((c) => c.id === "walk" && c.state === "running");
    const status = key && this.status?.key === key ? this.status.doc : null;
    const remarksNote = tabNoteOf(cards.find((c) => c.id === "review") ?? null, status?.remarks ?? null);
    return v_flex().id("review-page").size_full().bg(t.background).font_family(fonts.base).text_size(13).text_color(t.foreground)
      .when(Boolean(page.title), (el) => el.child(v_flex().id("review-head").flex_none().px(20).pt(16).gap(4)
        .child(div().id("review-title").text_size(20).font_semibold().child(page.title))
        .when(Boolean(page.ask), (el) => el.child(div().id("review-ask").text_size(12).text_color(t.muted).child(page.ask)))))
      .when(Boolean(page.title), (el) => el.child(h_flex().id("review-tabs").flex_none().px(20).pt(10).gap(20).border_b(1).border_color(t.border)
        .children(page.tabs.map((tab) => {
          const on = shown === tab.id;
          return h_flex().id(`review-tab-${tab.id}`).h(32).gap(6).items_center().cursor_pointer()
            .when(on, (el) => el.border_b_2().border_color(t.accent).font_semibold())
            .when(!on, (el) => el.text_color(t.muted).hover((s) => s.text_color(t.foreground)))
            .on_click((_e, cx) => this.openTab(tab.id, cx))
            .child(tab.text)
            .when(tab.id === "walk" && walkRuns, (el) => el.child(div().text_size(11).text_color(t.muted).child("running")))
            .when(tab.id === "remarks" && Boolean(remarksNote), (el) => el.child(div().text_size(11).text_color(remarksNote === "running" || remarksNote === ALL_DECIDED ? t.muted : t.blocked).child(remarksNote)));
        }))))
      .when(shown === "walk" && Boolean(o) && Boolean(key), (el) => el.child(v_flex().id("review-walk-pane").flex_1().min_h(0).px(20).pt(18).pb(20).overflow_y_scrollbar()
        .child(this.walkTab(t, key, page, cards))))
      .when(shown === "remarks" && Boolean(o) && Boolean(key), (el) => el.child(v_flex().id("review-remarks-pane").flex_1().min_h(0).px(20).pt(18).pb(20).overflow_y_scrollbar()
        .child(this.remarksTab(t, key, cards))))
      .when((shown !== "walk" && shown !== "remarks") || !o || !key, (el) => el.child(v_flex().id("review-overview").flex_1().min_h(0).px(20).pt(18).pb(20).gap(18).overflow_y_scrollbar()
        .when(Boolean(page.message), (el) => el.child(div().id("review-message").text_color(t.muted).child(page.message)))
        .when(Boolean(page.error), (el) => el.child(messageStyle(div().id("review-error"), { tone: "warning" }).child(div().flex_1().child(page.error))))
        .when(Boolean(o?.about), (el) => el.child(div().id("review-about").child(o.about)))
        .when((o?.rows ?? []).length > 0, (el) => el.child(v_flex().id("review-facts").gap(8)
          .children(o.rows.map((r, i) => h_flex().id(`review-fact-${i}`).gap(8).items_start()
            .child(div().w(150).flex_none().text_color(t.muted).child(r.label))
            .child(div().flex_1().min_w(0).text_color(r.tone === "error" ? t.errorText : t.foreground).child(r.text))))))
        .when(Boolean(o) && Boolean(this.pickedKey()), (el) => el.child(v_flex().id("review-cards").border_t(1).border_color(t.border)
          .children(this.cards(this.pickedKey()).map((c) => this.card(t, c)))
          .when(Boolean(this.notice), (el) => el.child(messageStyle(div().id("review-cards-notice"), { tone: "warning" }).child(div().flex_1().child(this.notice))))))
        .when(Boolean(o?.url), (el) => el.child(h_flex().child(buttonStyle(div().id("review-open")).cursor_pointer()
          .tooltip(o.url)
          .on_click((_e, cx) => cx.open_url(o.url))
          .child("Open on GitHub"))))));
  }

  render() {
    const t = palette(theme());
    if (props()?.view === "review") return this.renderPage(t);
    const view = viewOf(listedIn(shared(REVIEWS) ?? null, this.list), this.picked, this.folded, Date.now(), this.failed, this.kept);
    const f = view.filters;
    const note = listNote(this.list);
    return v_flex()
      .id("backlog-reviews")
      .size_full()
      .px(4)
      .pb(8)
      .gap(2)
      .bg(t.chrome)
      .font_family(fonts.base)
      .text_size(13)
      .text_color(t.foreground)
      .when(note !== null, (el) => el.child(v_flex().id("reviews-list-note").flex_none().p(4).pb(8).gap(8)
        .child(messageStyle(h_flex().id("reviews-list-note-text"), { tone: "info", marker: div() }).child(div().flex_1().min_w(0).child(note)))
        .child(h_flex().child(buttonStyle(div().id("reviews-repositories")).flex_none().cursor_pointer()
          .on_click(() => { setShared(SETTINGS_ASK, { tab: REPOSITORIES_TAB, at: Date.now() }); run("mod.open", { name: "backlog-area" }); })
          .child("Choose repositories…")))))
      .when(f.shown && view.failure === null, (el) => el.child(h_flex().id("reviews-filters").flex_none().px(4).pb(10).gap(6)
        .child(this.filter(t, "project", "Project", f.projects, f.project, (v) => { this.picked = { ...this.picked, project: v }; }))
        .child(this.filter(t, "person", "Team member", f.people, f.person, (v) => { this.picked = { ...this.picked, person: v }; }))))
      .when(view.failure !== null, (el) => el.child(v_flex().id("reviews-failure").flex_none().p(4).gap(8)
        .child(messageStyle(div().id("reviews-failure-text"), { tone: "warning" }).child(div().flex_1().child(view.failure)))
        .child(h_flex().child(this.tryAgain(t, "reviews-retry", null)))))
      .when(view.failure === null, (el) => el.child(v_flex().id("reviews-rows").flex_1().min_h(0).overflow_y_scrollbar()
        .when(view.message !== null && (note === null || view.message === NO_MATCH), (el) => el.child(div().px(8).py(4).text_color(t.muted).child(view.message)))
        .children(view.groups.map((g) => this.group(t, g)))));
  }
}
