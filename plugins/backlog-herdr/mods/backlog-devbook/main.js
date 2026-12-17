// The Devbook tab of the tool panes (layouts/backlog.json, design artboard Compact): one 40 px bar —
// the area menu, the search and the delivery-state filter — a folding "This session" strip, and one
// body under them: the picked area's chapter list (navigator.js: each row with its kind tag, status,
// built bar and open notes), or the open chapter under a back bar, drawn with TextView.markdown, or
// a view area's view — C4, or Quality's proof per boundary (./quality-proof-pane.js). Only the
// picked area's chapters are read; every path counts the others. Selecting words in a chapter opens a note box; Post note
// sends a Devbook note through the Herdr mods grant (devbook_post_note), which is where
// handle-remarks reads it.
//
// The tab follows the session the other tool panes follow (./devbook.js tabAddress): the one picked
// in the menu or Notifications (`backlog.selectedSession`), else the focused agent, else the one it
// shows while its terminal lives; its folder is the pane's cwd, else the terminal's. It reads that
// session's devbook from the Markdown in its worktree, the way the desktop app does: the
// chapters `git ls-files` lists under .devbook/, each read from the disk and parsed by devbook-source.js. Note counts
// stay the default branch's, from list_knowledge_chapters. A session with no worktree, or none
// with a .devbook/ folder, falls back to the app: the tree from list_knowledge_chapters, a chapter
// from read_knowledge_chapter, and "Default branch" in the footer. The repository is the
// worktree's GitHub remote. props: { build? } — "release" or "debug" to pin which Backlog app is
// asked.
//
// Between the search and the tree, "This session" lists the chapters related to that session
// (./session-list.js): those its Backlog entry references (the entry its transcript names, read
// with read_item), those its worktree changes against the default branch, and those an open note
// it posted is on — through devbook_post_note in its transcript, or from this tab, which records
// each note it posts in <appHome>/backlog/devbook-session-notes.json and passes the session's id.
// A plan session (execute-plan) counts as changed what its integration branch changes since it
// left the default branch and what each open entry branch changes against it, on the remote; a
// project manager reads the default branch's tree from the app, its list arc42 chapters 1, 2
// and 10. Every Backlog call fails after CALL_MS, so a hung one never leaves the tab reading.
//
// The reading pane frames every chapter the same way (./reading-header.js, design artboards Adr
// and Arc42): its path in mono, kind tag and title, a chip row — status, sync verdict, the
// session's reasons, open notes — then its body, and a LINKS row at the foot whose chips open
// their chapter in the tab, or an entry or the chapter itself in Backlog. A decision or debt record
// reads as the Adr artboard instead of its Markdown (./adr-view.js, ./adr-artboard.js), and the
// quality chapter as the Quality artboard (./quality-view.js, ./quality-artboard.js), and a model
// chapter as the Model artboard (./model-view.js, ./model-artboard.js). A Mermaid sequence or state
// diagram in any other chapter is drawn in place of its source (./diagram-block-view.js), and a
// class diagram too outside a model chapter. A section heading with open notes carries their orange
// count (./section-notes.js), and so does its row in the arc42 view's contents. The C4
// area, a C4 card's Open view and a C4 link chip open the C4 view in the pane instead
// (./c4-open.js, ./c4-artboard.js), held in this.c4 until a chapter opens.

import { mkdir } from "fs/promises";
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, TextView, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { agents, appHome, checking, exec, focused, home, panes, props, readTextFile, setShared, shared, spaces, terminals, theme, window as app, writeTextFile } from "herdr";
import { BacklogClient } from "./backlog.js";
import { badge, button as buttonStyle, colors, delivery as tones, fontWeight, fonts, message, palette, statusTones } from "./backlog-theme.js";
import { SELECTED, chapterName, noteBody, repositoryOfRemote, sessionKindOf, tabAddress, timedClient, WRITES } from "./devbook.js";
import { defaultCopy, noteTarget } from "./note-target.js";
import { HEADING_SIZES, notedRuns, sectionNoteCounts } from "./section-notes.js";
import { chapterOf, chapterPaths, devbookOf } from "./devbook-source.js";
import { chapterDelivery, deliveryContext, verdictsOf } from "./delivery-state.js";
import { AREAS, DEFAULT_AREA, GLYPH_SIZE, areaCounts, areaFor, areaGlyphOf, areaOf, isViewArea, navigatorOf } from "./navigator.js";
import { proofPane, proofReading, readProof } from "./quality-proof-pane.js";
import { backlogLinkOf, bodyStart, chapterVerdict, headerOf, linksOf } from "./reading-header.js";
import { recordOf } from "./adr-view.js";
import { adrArtboard, readRecordFacts, recordTile, recordTitle } from "./adr-artboard.js";
import { qualityArtboard, readQualityFacts } from "./quality-artboard.js";
import { isQualityChapter } from "./quality-view.js";
import { modelArtboard, readModelFacts } from "./model-artboard.js";
import { isModelChapter } from "./model-view.js";
import { diagramBody, readDiagramFacts, withDiagramContext } from "./diagram-block-view.js";
import { hasDrawnBlock, hasOwnView } from "./diagram-blocks.js";
import { requirementBody, requirementSwitch } from "./requirement-pane.js";
import { arc42Body, arc42Strip, arc42Switch } from "./arc42-pane.js";
import { c4Pane } from "./c4-artboard.js";
import { openC4Area, openC4Element } from "./c4-open.js";
import { sessionIdOf, transcriptAfter, transcriptOf } from "./claude-session.js";
import {
  RELATED_COLOUR, changedChapters, diffChanges, emptySessionFacts, foldSessionText, kindOf, managerChapters, noteIdOf, planBranches,
  postedNotesOf, relatedChapters, rowVerdict, sessionLine, withPostedNote, contentReport,
} from "./session-list.js";
import { CONTENT, reported } from "./tool-tabs.js";

// How often the followed session is looked at, and the tree read again for new note counts.
const TICK_MS = 2_000;
const TREE_MS = 30_000;
const REMOTE_MS = 60_000;
// How often the in-progress entries are listed again for the Building state: list_entries answers
// every entry of the repository, so not on every tree read.
const ENTRIES_MS = 300_000;
// How long a Backlog call may take before it counts as failed.
const CALL_MS = 20_000;

// How many chapter files are read at once.
const READS = 16;

// A terminal's Claude session is looked up again this often: /clear starts a new transcript.
const LOCATE_MS = 60_000;
// The notes this tab posted, per session, under herdr's app home.
const POSTED = "backlog/devbook-session-notes.json";
// At most this much of a transcript is decoded per read; a long one catches up over a few ticks.
const CHUNK = 4 * 1024 * 1024;

const failure = (e) => String(e?.message ?? e);
const baseName = (path) => String(path ?? "").replace(/[\\/]+$/, "").split(/[\\/]/).at(-1) ?? "";

// herdr stops a script turn that runs too long, and a stopped read never settles, so long
// synchronous work runs in slices of at most SLICE_MS, handing the turn back between them.
const SLICE_MS = 25;
// A read still busy after this long was stopped mid-way; the next tick starts again.
const STUCK_MS = 120_000;

async function inSlices(items, work, cx) {
  const out = [];
  let since = Date.now();
  for (const item of items) {
    if (cx && Date.now() - since > SLICE_MS) {
      await cx.sleep(0);
      since = Date.now();
    }
    out.push(work(item));
  }
  return out;
}

async function inBatches(items, size, read) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(read))));
  return out;
}

// The remote's default branch, as origin/HEAD names it, else origin/main.
async function defaultTarget(git) {
  const head = await git(["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]);
  return head?.code === 0 && head.stdout.trim() ? head.stdout.trim() : "origin/main";
}

export default class DevbookTab extends View {
  init(_props, cx) {
    // Reads time out after CALL_MS; a write such as devbook_post_note is never cut off (WRITES).
    // Timed with the latest tick's cx.sleep; a call made before the first tick is not timed.
    this.sleep = null;
    this.backlog = timedClient(new BacklogClient(props()?.build ?? null), CALL_MS, WRITES, (ms) => (this.sleep ? this.sleep(ms) : new Promise(() => {})));
    this.places = new Map(); // cwd → { root: the worktree or null, repository: owner/name or null, at }
    this.session = null; // the terminal address of the session this tab follows
    this.kind = { kind: "task", slug: null }; // what that session is: sessionKindOf's
    this.followed = null; // the session and kind the shown state belongs to
    this.cwd = null; // that session's folder, null while none is known
    this.root = null; // that session's worktree
    this.repository = null;
    this.source = null; // "worktree" when the tree is read from this.root's Markdown, "default" from the app
    this.chapters = null; // the tree's answer, list_knowledge_chapters' shape
    this.treeAt = 0;
    this.treeSeq = 0;
    this.collapsed = new Set(); // group keys the reader closed
    this.area = DEFAULT_AREA; // the area picked in the area menu; only its chapters are read
    this.areaPicked = false; // the reader picked it: the session's first related chapter no longer moves it
    this.areaRead = null; // the area this.local and this.delivery were read for
    this.paths = null; // every chapter path of the worktree, read with no file opened
    this.counts = null; // areaCounts(this.paths), for the area menu
    this.everything = null; // every chapter model, read only for a view that needs them (allModels)
    this.menuOpen = false; // the area menu
    this.filterOpen = false; // the delivery-state popover
    this.sessionOpen = false; // "This session" unfolded under its strip
    this.proof = null; // the Quality area: { root, answer, reading, selected, reason, pickOpen }
    this.off = new Set(); // the delivery states toggled off
    this.delivery = new Map(); // chapter path → chapterDelivery, from the worktree's Markdown
    this.verdicts = null; // deliveryContext's verdictsIn, for the reading pane's verdict badge
    this.entries = { repository: null, at: 0, list: [] }; // the in-progress entries, read_item's
    this.open = null; // { path, markdown, changedHere, model } of the chapter shown, markdown null while it is read
    this.selection = null; // { path, text, range, offset } the note box is about: range in the body, offset where it starts
    this.posting = false;
    this.said = null; // a line under the note box: what happened to the last note
    this.problem = null;
    this.busy = false;
    this.mine = null; // the session's own state: { address, sessionId, locatedAt, file, pos, facts }
    this.related = null; // { name, entryTitle, rows: [{ path, name, kind, reasons }], paths: Set, changed: Set, base, problem }
    this.only = false; // "Only these": the tree keeps the related chapters alone
    this.c4 = null; // the C4 view while it holds the reading pane (./c4-artboard.js)

    this.search = InputState.new({ placeholder: "Search chapters" });
    this.search.on("change", (_e, cx) => cx.notify());
    this.note = TextareaState.new({ placeholder: "Note on the highlighted words" });
    this.note.set_auto_grow(2, 6);

    if (checking()) return;
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    cx.timer.after(50, (cx) => this.tick(cx));
  }

  // The session this tab shows, followed as the other tool panes follow it (./devbook.js
  // tabAddress): the menu's or Notifications' pick, else the focused agent, else the one shown while
  // it lives. Another session's "This session" list is read afresh.
  address() {
    const live = new Set(terminals().map((t) => t.address));
    const agent = focused()?.agent ?? agents().find((a) => a.focused)?.address ?? null;
    const next = tabAddress(shared(SELECTED), agent, this.session, live);
    if (next !== this.session) {
      this.session = next;
      this.related = null;
      this.relatedAt = 0;
    }
    return this.session;
  }

  // What the followed session is: a project manager, a plan session with its slug, or a task. Its
  // tab's name is the agent's, else that of the tab its herdr.tab label names, as Changes reads it.
  kindOf(address) {
    if (!address) return { kind: "task", slug: null };
    const agent = agents().find((a) => a.address === address);
    const terminal = terminals().find((t) => t.address === address) ?? null;
    const tabId = agent?.tab ?? terminal?.labels?.["herdr.tab"] ?? null;
    const tab = tabId ? spaces().flatMap((s) => s.tabs ?? []).find((t) => t.id === tabId)?.name ?? null : null;
    return sessionKindOf(terminal, [agent?.tab_name, tab, agent?.title]);
  }

  // A session's folder: its pane's cwd, else the one its terminal reports; null when neither does.
  cwdOf(address) {
    if (!address) return null;
    return panes().find((p) => p.terminal === address)?.cwd ?? terminals().find((t) => t.address === address)?.cwd ?? null;
  }

  // The session's worktree and its repository, asked of git once per folder; a folder without
  // either is asked again after a minute, so a remote added or a slow git later is seen.
  async placeNow() {
    const cwd = this.cwdOf(this.session);
    this.cwd = cwd;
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
    if (app()?.visible === false) return;
    // The C4 area of a session just switched to opens its own checkout's view.
    if (this.area === "c4" && !this.c4 && !this.open && this.root && this.c4Last?.root !== this.root) openC4Area(this, cx);
    if (this.busy && Date.now() - this.busy < STUCK_MS) return;
    this.busy = Date.now();
    cx.spawn(async (cx) => {
      this.sleep = (ms) => cx.sleep(ms);
      try {
        if (await this.refresh(cx)) cx.notify();
      } catch (e) {
        this.backlog.forget();
        this.problem = failure(e);
        cx.notify();
      }
      // The session the list is read for: a switch while it is read is not reported under it.
      const startedOn = this.session ?? null;
      try {
        if (await this.relate()) cx.notify();
        this.report(startedOn);
      } catch (e) {
        this.backlog.forget();
        this.related = { ...(this.related ?? { rows: [], paths: new Set(), changed: new Set(), renamed: new Map() }), problem: failure(e) };
        cx.notify();
      } finally {
        this.busy = false;
      }
    });
  }

  // Answers whether anything shown changed.
  async refresh(cx) {
    const address = this.address();
    const kind = this.kindOf(address);
    const followed = `${address ?? ""}|${kind.kind}|${kind.slug ?? ""}`;
    if (followed !== this.followed) {
      // Another session: what the last one showed is cleared below, as a new root clears it. Its
      // area is its own first related chapter's again.
      Object.assign(this, { followed, kind, root: undefined, repository: undefined, areaPicked: false, areaFollowed: false });
      this.treeSeq++;
    }
    const { root, repository } = await this.placeNow();
    if (root !== this.root || repository !== this.repository) {
      Object.assign(this, { root, repository, c4: null, proof: null, source: null, countsProblem: null, chapters: null, local: null, paths: null, counts: null, everything: null, areaRead: null, related: null, delivery: new Map(), verdicts: null, treeAt: 0, open: null, selection: null, said: null, problem: null, modelState: null });
      if (!root && !repository) return true;
    }
    // The Quality area of a session just switched to reads its own checkout's proof.
    const proofDue = this.area === "quality" && root && this.proof?.root !== root;
    if (proofDue) await this.loadQuality();
    if ((!root && !repository) || Date.now() - this.treeAt < TREE_MS) return proofDue;
    await this.readTree(cx);
    return true;
  }

  // The worktree's chapter paths, and the chapters of one area read and parsed — every chapter
  // when `area` is null, none for a view area; { paths, files }, null when it has no worktree or
  // no chapter under .devbook/.
  async readWorktree(root, cx, area) {
    if (!root) return null;
    const out = await exec("git", ["-C", root, "-c", "core.quotePath=false", "ls-files", "--cached", "--others", "--exclude-standard", "--", ".devbook"], { timeout: 20_000 }).catch(() => null);
    const paths = out?.code === 0 ? chapterPaths(out.stdout) : [];
    if (paths.length === 0) return null;
    const wanted = area === null ? paths : paths.filter((p) => areaOf(p) === area);
    const read = await inBatches(wanted, READS, async (path) => {
      const markdown = await readTextFile(`${root}/${path}`).catch(() => null);
      return markdown === null ? null : { path, markdown };
    });
    // Parsed in slices: a whole devbook parsed in one turn is more than herdr lets a turn run.
    const files = await inSlices(read.filter(Boolean), ({ path, markdown }) => ({ chapter: chapterOf(path, markdown), markdown }), cx);
    return { paths, files };
  }

  // Every chapter model of the worktree, for what reaches across areas: an ADR's touches, the
  // quality chapter's journeys, the C4 view's chapters, the LINKS row's reverse scan. Read on the
  // first such need and held for ENTRIES_MS, so picking an area never reads the whole devbook.
  // Parsed in slices on the latest tick's sleep when no cx is at hand.
  async allModels(cx) {
    const { root } = this;
    if (this.source !== "worktree" || !root) return this.local ?? [];
    const held = this.everythingAt;
    if (this.everything && held?.root === root && Date.now() - held.at < ENTRIES_MS) return this.everything;
    // One read at a time: a second need waits on the first.
    if (this.everythingRead?.root === root) return this.everythingRead.promise;
    const promise = (async () => {
      const read = await this.readWorktree(root, cx ?? (this.sleep ? { sleep: this.sleep } : null), null).catch(() => null);
      if (root !== this.root) return this.local ?? [];
      this.everything = read?.files.map((f) => f.chapter) ?? null;
      this.everythingAt = { root, at: Date.now() };
      return this.everything ?? this.local ?? [];
    })();
    this.everythingRead = { root, promise };
    try {
      return await promise;
    } finally {
      if (this.everythingRead?.promise === promise) this.everythingRead = null;
    }
  }

  // What the delivery states are read against: this repository's sync verdicts, the in-progress
  // entries' Devbook references, and the files the worktree's branch changes. Each part that
  // cannot be read is left empty, so the states fall back to Built or Planned.
  async deliveryContextOf(root, repository) {
    const profile = String(home() ?? "").replace(/[\\/]+$/, "");
    const [verdictsText, changedFiles, entries] = await Promise.all([
      profile ? readTextFile(`${profile}/.claude/backlog/sync-verdicts.json`).catch(() => null) : null,
      this.changedFiles(root),
      this.inProgressEntries(repository),
    ]);
    return deliveryContext({ verdicts: verdictsOf(verdictsText, repository), entries, changedFiles });
  }

  // The paths the branch changes against the remote's default branch — else its upstream, which
  // a pushed branch would match itself — with its uncommitted and untracked files.
  async changedFiles(root) {
    const git = (args) => exec("git", ["-C", root, "-c", "core.quotePath=false", ...args], { timeout: 10_000 }).catch(() => null);
    const lines = (out) => (out?.code === 0 ? out.stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : []);
    const untracked = git(["ls-files", "--others", "--exclude-standard"]);
    for (const ref of ["origin/HEAD", "@{upstream}"]) {
      const base = await git(["merge-base", "HEAD", ref]);
      if (base?.code !== 0) continue;
      const diff = await git(["diff", "--name-only", base.stdout.trim()]);
      if (diff?.code === 0) return [...lines(diff), ...lines(await untracked)];
    }
    return lines(await untracked);
  }

  // The repository's in-progress entries with their Devbook references, read again every
  // ENTRIES_MS; none when Backlog does not answer.
  async inProgressEntries(repository) {
    if (!repository) return [];
    const held = this.entries;
    if (held.repository === repository && Date.now() - held.at < ENTRIES_MS) return held.list;
    try {
      const listed = await this.backlog.call("list_entries", { repository });
      const ids = (listed?.entries ?? []).filter((e) => /^in[_-]progress$/i.test(String(e.status ?? ""))).map((e) => e.id);
      const read = await inBatches(ids, READS, (id) => this.backlog.call("read_item", { id }).catch(() => null));
      const list = read.filter(Boolean);
      // Held only when every entry answered, so a Backlog that went away mid-read is asked again.
      if (list.length === read.length) this.entries = { repository, at: Date.now(), list };
      return list;
    } catch {
      // Not held, so the next tree read asks again once Backlog answers.
      this.backlog.forget();
      return held.repository === repository ? held.list : [];
    }
  }

  // Each read is numbered, so a slow answer never replaces a newer one. The worktree's Markdown
  // first; the app's listing for the note counts, and for the whole tree when there is none.
  async readTree(cx) {
    const { root, repository } = this;
    const seq = ++this.treeSeq;
    this.treeAt = Date.now();
    // The note counts are asked for at once, so a slow git or entry read never holds them up.
    const listing = repository
      ? this.backlog.call("list_knowledge_chapters", { repository }).then((answer) => ({ answer }), (error) => ({ error }))
      : Promise.resolve({ answer: null });
    // A project manager works from the default branch: the app's tree, never its checkout's. Only
    // the picked area's chapters are read; the paths count the others.
    const area = this.area;
    const read = this.kind.kind === "manager" ? null : await this.readWorktree(root, cx, area);
    const files = read?.files ?? null;
    const local = read ? files.map((f) => f.chapter) : null;
    let delivery = new Map();
    let verdicts = null;
    if (files) {
      const context = await this.deliveryContextOf(root, repository);
      delivery = new Map(await inSlices(files, (f) => [f.chapter.path, chapterDelivery(f.chapter.path, f.markdown, context)], cx));
      verdicts = context.verdictsIn;
      this.deliveryOf = { root, context };
    }
    const { answer: notes = null, error } = await listing;
    let problem = null;
    if (error) {
      if (!local) throw error;
      this.backlog.forget();
      problem = failure(error);
    }
    // A worktree read is the picked area's, so a pick made while it ran sets it aside.
    if (root !== this.root || repository !== this.repository || seq !== this.treeSeq || (read && area !== this.area)) return;
    this.source = local ? "worktree" : "default";
    const pathsArrived = !this.paths && Boolean(read);
    this.paths = read?.paths ?? null;
    this.counts = read ? areaCounts(read.paths) : null;
    this.areaRead = area;
    // A chapter open from another area keeps its delivery states.
    const open = this.open;
    if (open?.markdown && this.deliveryOf?.root === root && !delivery.has(open.path)) delivery.set(open.path, chapterDelivery(open.path, open.markdown, this.deliveryOf.context));
    // Quality read before the paths named every context: read its boundaries again with them.
    if (pathsArrived && this.proof?.root === root && this.proof.answer) this.proof = { ...this.proof, reading: proofReading(this.proof.answer, this.contextsOf()) };
    this.chapters = local ? devbookOf(local, notes) : notes;
    this.delivery = delivery;
    this.verdicts = verdicts;
    this.problem = null;
    this.countsProblem = problem;
    this.local = local;
    this.relatedAt = 0;
  }

  // Tells the Tool panes header whether this tab has content for its session
  // (backlog.toolContent, ./tool-tabs.js): a chapter "This session" lists; none when its folder has
  // no devbook; unknown until the list is read.
  report(startedOn) {
    const r = contentReport(startedOn, this.session ?? null, this.related, !this.root && !this.repository);
    if (!r) return;
    const next = reported(shared(CONTENT), "devbook", r.key, r.has);
    if (next) setShared(CONTENT, next);
  }

  // The related list, read on the tick after the tree is drawn, then every TREE_MS, or each tick
  // while the transcript still has a part unread; the open chapter's marks follow it. Answers
  // whether anything shown changed.
  async relate() {
    if (!this.chapters || (Date.now() - (this.relatedAt ?? 0) < TREE_MS && !this.mine?.behind)) return false;
    const { root, repository, treeSeq } = this;
    this.relatedAt = Date.now();
    const related = await this.readRelated();
    if (root !== this.root || repository !== this.repository || treeSeq !== this.treeSeq) return false;
    this.related = related;
    this.followArea();
    await this.markOpen();
    return true;
  }

  // Until the reader picks an area, the tab opens on the area of the session's first related
  // chapter, once per session; the tree is read again for it.
  followArea() {
    if (this.areaPicked || this.areaFollowed || !this.related) return;
    this.areaFollowed = true;
    // A chapter or view the reader opened meanwhile stays.
    if (this.open || this.c4) return;
    const area = areaFor((this.related.rows ?? []).map((r) => r.path));
    if (area !== this.area) this.setArea(area);
  }

  // Picks an area: its list, or its view, takes the body; a worktree reads its chapters afresh.
  setArea(area, cx = null) {
    Object.assign(this, { area, menuOpen: false, filterOpen: false, open: null, selection: null, said: null, c4: null, popoverAt: Date.now() });
    // A project manager's tree is the app's, every area at once; any other reads the area's files,
    // a read already under way for another area set aside.
    const reread = this.kind.kind !== "manager" && area !== this.areaRead;
    if (reread) {
      this.treeAt = 0;
      this.treeSeq++;
    }
    if (!cx) return;
    if (area === "c4") openC4Area(this, cx);
    else if (area === "quality") this.openQuality(cx);
    if (reread) this.tick(cx);
    cx.notify();
  }

  // The Quality area: the proof per boundary from the evidence branch's trace (./quality-proof.js),
  // read from the session's checkout, held per commit by readProof.
  openQuality(cx) {
    cx.spawn(async (cx) => {
      await this.loadQuality();
      cx.notify();
    });
  }

  // The bounded contexts, as their folders under domain/ name them.
  contextsOf() {
    return [...new Set(this.allPaths().map((p) => /^\.devbook\/domain\/([^/]+)\//.exec(p)?.[1]).filter(Boolean))];
  }

  // Reads the proof for this.root once per root; readProof holds the trace per evidence commit.
  async loadQuality() {
    const root = this.root;
    const held = this.proof?.root === root ? this.proof : null;
    if (held?.loading) return;
    this.proof = { root, answer: held?.answer ?? null, reading: held?.reading ?? null, selected: held?.selected ?? null, reason: null, pickOpen: false, loading: true };
    try {
      if (!root) throw new Error("This session has no git checkout to read the evidence branch from.");
      const answer = await readProof(root, exec, { readText: readTextFile });
      if (this.root !== root) return;
      const reading = proofReading(answer, this.contextsOf());
      this.proof = { ...this.proof, answer, reading, reason: answer?.trace ? null : answer?.reason ?? "No trace on the evidence branch.", loading: false };
    } catch (e) {
      if (this.root === root) this.proof = { ...this.proof, reason: failure(e), loading: false };
    }
  }

  // The open chapter read again from the worktree, with its "changed here" marks.
  async markOpen() {
    const open = this.open;
    if (!open || open.markdown === null || this.source !== "worktree") return;
    const { root, repository } = this;
    const markdown = await readTextFile(`${this.root}/${open.path}`).catch(() => open.markdown);
    const { headings: changedHere, base, onDefault } = await this.changedHere(this.root, open.path, markdown);
    const record = await this.recordFacts(open.path, markdown);
    const diagrams = await this.diagramFacts(open.path, markdown);
    const sectionNotes = await this.sectionNotesOf(open.path);
    if (this.open?.path !== open.path || this.root !== root || this.repository !== repository) return;
    // A selection's range is the body's: once the title or meta above it changed length, it no
    // longer points at the words the reader chose. A selection in one block of the arc42 view, or in
    // one run of Markdown between diagrams, holds while that text still stands at its offset.
    const sel = this.selection?.path === open.path ? this.selection : null;
    if (sel && (typeof sel.block === "string"
      ? markdown.slice(sel.offset, sel.offset + sel.block.length) !== sel.block
      : bodyStart(markdown) !== sel.offset)) this.selection = null;
    this.open = { ...this.open, markdown, changedHere, base, onDefault, record, diagrams, sectionNotes, model: chapterOf(open.path, markdown) };
  }

  // The open notes on each section of a chapter, for the badges on its headings: Map slug → count.
  // Asked only of a chapter the tree counts notes on, or one the branch renamed, whose notes are at
  // its default-branch path; an empty Map when Backlog does not answer.
  async sectionNotesOf(path) {
    const repository = this.repository;
    const was = this.source === "worktree" ? this.related?.renamed?.get(path) ?? null : null;
    if (!repository || (!was && !((this.treeChapter(path)?.openNotes ?? 0) > 0))) return new Map();
    try {
      const answer = await this.backlog.call("devbook_list_notes", { repository, address: was ?? path });
      return sectionNoteCounts(answer?.notes, [path, was]);
    } catch {
      this.backlog.forget();
      return new Map();
    }
  }

  // A decision or debt record's workflow state and merge-base copy (./adr-artboard.js), the
  // quality chapter's journeys and test references (./quality-artboard.js), a model chapter's
  // invariants pages (./model-artboard.js); null for any other.
  recordFacts(path, markdown) {
    const { backlog, repository, root, related } = this;
    const worktree = this.source === "worktree" ? root : null;
    // A record's touches reach across areas (./adr-artboard.js): every chapter is read for them.
    const facts = recordOf(path)
      ? this.allModels(null).then(() => readRecordFacts({ backlog, repository, root: worktree, related, path, markdown }))
      : isModelChapter(chapterOf(path, markdown))
        ? readModelFacts({ root: worktree, backlog, repository, path, markdown })
        : this.allModels(null).then((models) => readQualityFacts({ root: worktree, models, path, markdown }));
    return facts.catch(() => null);
  }

  // The diagram blocks of the open chapter's context, for DIAGRAMS IN THIS CONTEXT; null for a
  // chapter that draws no diagram, so no other chapter is read for it.
  diagramFacts(path, markdown) {
    if (hasOwnView(path) || !hasDrawnBlock(markdown, { model: isModelChapter(chapterOf(path, markdown)) })) return Promise.resolve(null);
    const root = this.source === "worktree" ? this.root : null;
    return readDiagramFacts({ root, paths: this.allPaths(), path, markdown }).catch(() => null);
  }

  // The session's Claude id and what its transcript says, read a new part at a time.
  async readSession() {
    const address = this.session;
    if (!address) return null;
    if (this.mine?.address !== address) this.mine = { address, sessionId: null, locatedAt: 0, file: null, pos: 0, facts: emptySessionFacts() };
    const s = this.mine;
    if (!s.sessionId || Date.now() - s.locatedAt > LOCATE_MS) {
      const id = await sessionIdOf(terminals().find((t) => t.address === address)).catch(() => null);
      s.locatedAt = Date.now();
      if (id !== s.sessionId) Object.assign(s, { sessionId: id, file: null, pos: 0, facts: emptySessionFacts() });
    }
    if (!s.sessionId) return s;
    if (!s.file) s.file = await transcriptOf(s.sessionId, this.cwdOf(address)).catch(() => null);
    if (!s.file) return s;
    // A part that is not UTF-8 is skipped rather than read again forever (./claude-files.js).
    let got = await transcriptAfter(s.file, s.pos, CHUNK);
    if (got?.text === null) {
      Object.assign(s, { pos: 0, facts: emptySessionFacts() });
      got = await transcriptAfter(s.file, 0, CHUNK);
    }
    if (!got) return s;
    if (got.text) foldSessionText(s.facts, got.text);
    s.pos = got.end;
    s.behind = got.more;
    return s;
  }

  // The chapters related to the session, each with its reasons.
  async readRelated() {
    const { root, repository, kind } = this;
    const name = agents().find((a) => a.address === this.session)?.title || (root ? baseName(root) : null);
    // Every chapter path, not only the picked area's: a session relates to chapters of any area.
    const paths = this.allPaths();
    if (kind.kind === "manager") return this.rowsOf({ kind, name, rows: managerChapters(paths) });
    const s = await this.readSession();
    const problems = [];
    let entryTitle = null;
    let references = [];
    let entry = null;
    if (s?.facts.entryId) {
      try {
        const item = await this.backlog.call("read_item", { id: s.facts.entryId });
        entryTitle = item?.title ?? null;
        references = Array.isArray(item?.devbookReferences) ? item.devbookReferences : [];
        entry = { id: item?.id ?? s.facts.entryId, title: entryTitle, devbookReferences: references };
      } catch (e) {
        this.backlog.forget();
        problems.push(failure(e));
      }
    }
    const { base, changed, renamed } = kind.kind === "plan" ? await this.readPlanChanged(root, kind.slug) : await this.readChanged(root);
    let noted = [];
    if (s?.sessionId && repository) {
      try {
        noted = await this.readNoted(repository, s);
      } catch (e) {
        this.backlog.forget();
        problems.push(failure(e));
      }
    }
    // A note posted to a renamed chapter's default-branch path counts for its worktree path.
    const renamedTo = new Map([...renamed].map(([path, was]) => [was, path]));
    noted = noted.map((p) => renamedTo.get(String(p).split("#")[0]) ?? p);
    const rows = relatedChapters({ references, changed, noted, paths });
    return this.rowsOf({ kind, name, rows, sessionId: s?.sessionId ?? null, entryTitle, entry, changed, renamed, base, problem: problems[0] ?? null });
  }

  // Every chapter path: the worktree's file list, else the app's tree.
  allPaths() {
    return this.paths ?? (this.chapters?.contexts ?? []).flatMap((f) => (f.chapters ?? []).map((c) => c.path));
  }

  // The chapter models known: every chapter once allModels read them, else the picked area's.
  knownModels() {
    return this.everything ?? this.local ?? [];
  }

  // The related list's state from its rows ([{ path, reasons }]), each row named and given its kind.
  rowsOf({ kind, name, rows, sessionId = null, entryTitle = null, entry = null, changed = [], renamed = new Map(), base = null, problem = null }) {
    const models = new Map(this.knownModels().map((c) => [c.path, c]));
    const named = rows.map((r) => {
      const model = models.get(r.path) ?? { path: r.path, folder: r.path.split("/")[1] ?? null, meta: null };
      return { ...r, name: chapterName(r.path), kind: kindOf(model) };
    });
    return {
      session: kind.kind, sessionId, name, entryTitle, entry, rows: named, paths: new Set(named.map((r) => r.path)),
      changed: new Set(changed), renamed, base, problem,
    };
  }

  // A plan's changed chapters, on the remote: what its integration branch changes since it left the
  // default branch, and what each open entry branch changes against the integration branch. The
  // branch names follow the checkout's .devbook/backlog-tools.json; the merge base and renames are
  // the integration branch's.
  async readPlanChanged(root, slug) {
    const none = { base: null, changed: [], renamed: new Map() };
    if (!root || !slug) return none;
    const git = (args) => exec("git", ["-C", root, "-c", "core.quotePath=false", ...args], { timeout: 20_000 }).catch(() => null);
    const [refs, conventions] = await Promise.all([
      git(["for-each-ref", "--format=%(refname:short)", "refs/remotes/origin"]),
      readTextFile(`${root}/.devbook/backlog-tools.json`).catch(() => null),
    ]);
    const { plan, entries } = planBranches(refs?.code === 0 ? refs.stdout : "", conventions, slug);
    if (!plan) return none;
    const merged = await git(["merge-base", plan, await defaultTarget(git)]);
    const base = merged?.code === 0 ? merged.stdout.trim() || null : null;
    const [diff, ...entryDiffs] = await Promise.all([
      base ? git(["diff", "--name-status", "-M", base, plan, "--", ".devbook"]) : null,
      ...entries.map((e) => git(["diff", "--name-only", `${plan}...${e}`, "--", ".devbook"])),
    ]);
    const { paths, renamed } = diffChanges(diff?.code === 0 ? diff.stdout : "");
    const fromEntries = entryDiffs.map((d) => (d?.code === 0 ? d.stdout : ""));
    return { base, changed: changedChapters(paths.join("\n"), ...fromEntries), renamed };
  }

  // The chapter files the worktree changes against where it left the default branch, committed or
  // not, untracked ones too; and that merge base, for the headings a chapter changes.
  async readChanged(root) {
    if (!root) return { base: null, changed: [], renamed: new Map() };
    const git = (args) => exec("git", ["-C", root, "-c", "core.quotePath=false", ...args], { timeout: 20_000 }).catch(() => null);
    const base = await this.defaultBase(root, git);
    const [diff, others] = await Promise.all([
      base ? git(["diff", "--name-status", "-M", base, "--", ".devbook"]) : null,
      git(["ls-files", "--others", "--exclude-standard", "--", ".devbook"]),
    ]);
    const { paths, renamed } = diffChanges(diff?.code === 0 ? diff.stdout : "");
    return { base, changed: changedChapters(paths.join("\n"), others?.code === 0 ? others.stdout : ""), renamed };
  }

  // The chapter paths an open note of this session is on: the ones its transcript posted and the
  // ones this tab posted for it, each still open in devbook_list_notes.
  async readNoted(repository, s) {
    const posted = postedNotesOf(await readTextFile(`${appHome()}/${POSTED}`).catch(() => null))[s.sessionId] ?? [];
    const mine = [...s.facts.notes, ...(Array.isArray(posted) ? posted : [])].filter((n) => n?.id && n?.address);
    if (mine.length === 0) return [];
    const ids = new Set(mine.map((n) => n.id));
    const chapters = [...new Set(mine.map((n) => String(n.address).split("#")[0]))];
    const open = await Promise.all(chapters.map(async (path) => {
      const answer = await this.backlog.call("devbook_list_notes", { repository, address: path });
      return (answer?.notes ?? []).some((n) => ids.has(n.id) && n.status === "open") ? path : null;
    }));
    return open.filter(Boolean);
  }

  openChapter(path, cx) {
    const wasC4 = Boolean(this.c4);
    // The back bar returns to the C4 view a chapter was opened from.
    if (wasC4) this.fromC4 = true;
    else if (this.open?.path !== path) this.fromC4 = false;
    this.c4 = null;
    if (this.open?.path === path) {
      if (wasC4) cx.notify();
      return;
    }
    // A diagram opened from DIAGRAMS IN THIS CONTEXT stays open only in the chapter it is in.
    if (this.diagramFocus?.path !== path) this.diagramFocus = null;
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
        const text = String(markdown ?? "");
        const { headings: changedHere, base, onDefault } = await this.changedHere(root, path, text);
        const record = await this.recordFacts(path, text);
        const diagrams = await this.diagramFacts(path, text);
        const sectionNotes = await this.sectionNotesOf(path);
        // A chapter of another area than the one read gets its delivery states here.
        if (current() && source === "worktree" && !this.delivery.has(path) && this.deliveryOf?.root === root) {
          this.delivery = new Map(this.delivery).set(path, chapterDelivery(path, text, this.deliveryOf.context));
        }
        if (current()) this.open = { path, markdown: text, changedHere, base, onDefault, record, diagrams, sectionNotes, model: chapterOf(path, text) };
      } catch (e) {
        this.backlog.forget();
        if (current()) this.open = { path, markdown: null, error: failure(e) };
      }
      cx.notify();
    });
  }

  // The headings the session's worktree added or renamed in a chapter, its merge-base copy, and
  // `onDefault` for noteTarget (./note-target.js defaultCopy), judged from the worktree itself:
  // its text against where HEAD left the default branch, committed, uncommitted or unpushed alike.
  // This session's Changed is not asked — a plan session's counts its pushed branches only, and it
  // is empty while it reloads — so a note never misses the warning. A chapter read from the app
  // (a project manager's, or a worktree with no .devbook) is the default branch's and not checked.
  async changedHere(root, path, markdown) {
    if (!root || this.source !== "worktree") return defaultCopy();
    const git = (args) => exec("git", ["-C", root, "-c", "core.quotePath=false", ...args], { timeout: 10_000 }).catch(() => null);
    const base = await this.defaultBase(root, git);
    if (!base) return defaultCopy();
    const show = async (p) => {
      const out = await git(["show", `${base}:${p}`]);
      return out?.code === 0 ? out.stdout : null;
    };
    let was = path;
    let shown = await show(path);
    if (shown === null) {
      // Not there at its path: a chapter renamed on the branch is there at its old one.
      const diff = await git(["diff", "--name-status", "-M", base, "--", ".devbook"]);
      const from = diffChanges(diff?.code === 0 ? diff.stdout : "").renamed.get(path);
      if (from) {
        was = from;
        shown = await show(from);
      }
    }
    return defaultCopy({ path, markdown, was, base, shown });
  }

  // Where the worktree's HEAD left the default branch, remembered per worktree and HEAD commit for
  // TREE_MS: a pull or rebase moves HEAD and so reads it afresh.
  async defaultBase(root, git) {
    const at = await git(["rev-parse", "HEAD"]);
    const commit = at?.code === 0 ? at.stdout.trim() : null;
    const kept = this.mergeBase;
    if (commit && kept?.root === root && kept.commit === commit && Date.now() - kept.at < TREE_MS) return kept.base;
    const merged = await git(["merge-base", "HEAD", await defaultTarget(git)]);
    const base = merged?.code === 0 ? merged.stdout.trim() || null : null;
    this.mergeBase = { root, commit, base, at: Date.now() };
    return base;
  }

  // Where a note on the selection lands on the default branch, and why when not where it was made.
  noteTargetOf(sel) {
    // The selection's range is the body's, which starts after the title and meta the header draws.
    const range = sel.range ? { start: sel.range.start + sel.offset, end: sel.range.end + sel.offset } : null;
    return noteTarget({ path: sel.path, markdown: this.open.markdown, range, onDefault: this.open.onDefault });
  }

  postNote(cx) {
    const sel = this.selection;
    const text = this.note.value().trim();
    if (!sel || !text || this.posting || !this.open?.markdown || !this.repository) return;
    this.posting = true;
    this.said = null;
    cx.notify();
    const repository = this.repository;
    const sessionId = this.mine?.address === this.session ? this.mine?.sessionId ?? null : null;
    cx.spawn(async (cx) => {
      try {
        const { address } = this.noteTargetOf(sel);
        const answer = await this.backlog.call("devbook_post_note", {
          repository,
          address,
          body: noteBody(sel.text, text),
          kind: "comment",
          ...(sessionId ? { sessionId } : {}),
        });
        const id = noteIdOf(answer);
        if (sessionId && id) await this.rememberNote(sessionId, { id, address }).catch(() => {});
        this.note.set_value("");
        this.selection = null;
        this.said = { ok: true, text: "Note posted: a session picks it up through handle-remarks." };
        this.treeAt = 0;
      } catch (e) {
        this.backlog.forget();
        this.said = { ok: false, text: `Not posted: ${failure(e)}` };
      } finally {
        this.posting = false;
        cx.notify();
      }
    });
  }

  // Records a note this tab posted for the session, so Noted finds it while it is open.
  async rememberNote(sessionId, note) {
    const file = `${appHome()}/${POSTED}`;
    const text = await readTextFile(file).catch(() => null);
    await mkdir(`${appHome()}/backlog`, { recursive: true });
    await writeTextFile(file, withPostedNote(text, sessionId, note), text);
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
    const s = statusTones[status.modifier] ?? statusTones[""];
    return div().px(6).h(18).flex().flex_none().items_center().rounded(3).text_size(11).text_color(s.ink)
      .when(Boolean(s.bg), (el) => el.bg(s.bg))
      .when(Boolean(s.line), (el) => el.border(1).border_color(s.line))
      .child(status.word);
  }

  // The 64px built / building bar, then built/total.
  bar(t, { built, building, total }) {
    const w = (n) => Math.round((64 * n) / total);
    const shown = w(built + building) - w(built);
    return h_flex().flex_none().gap(6).items_center().text_size(11).text_color(t.muted)
      .child(h_flex().w(64).h(6).rounded(3).overflow_hidden().bg(tones.track)
        .when(built > 0, (el) => el.child(div().h_full().w(w(built)).bg(tones.built)))
        .when(shown > 0, (el) => el.child(div().h_full().w(shown).bg(tones.building))))
      .child(`${built}/${total}`);
  }

  // The areas as the menu lists them: the navigator's, with their counts, else the bare list.
  areas(nav) {
    return nav?.areas ?? AREAS.map((a) => ({ ...a, view: Boolean(a.view), glyph: areaGlyphOf(a.key), count: null, selected: a.key === this.area }));
  }

  // The one 40 px bar (design artboard Compact): the area menu's button with the picked area and
  // its count, the search, and the delivery-state filter's button, badged with the states off.
  topBar(t, nav) {
    const picked = this.areas(nav).find((a) => a.selected) ?? this.areas(nav)[0];
    const list = !isViewArea(this.area);
    return h_flex().id("devbook-bar").flex_none().h(40).px(10).gap(6).items_center().border_b(1).border_color(t.border)
      .child(h_flex().id("area-menu-button").flex_none().h(28).px(10).gap(6).items_center().rounded(6).border(1).border_color(colors.primary)
        .cursor_pointer().hover((s) => s.bg(t.hover))
        .tooltip("Pick the area: only its chapters are read")
        .on_click((_e, cx) => { this.menuOpen = !this.menuOpen; this.filterOpen = false; cx.notify(); })
        .when(Boolean(picked.glyph), (el) => el.child(svg(picked.glyph).size(GLYPH_SIZE).flex_none()))
        .child(div().font_semibold().text_size(12).child(picked.label))
        .when(picked.count !== null && picked.count !== undefined, (el) => el.child(div().text_size(11).text_color(t.muted).child(String(picked.count))))
        .child(svg(`mods/backlog-devbook/chevron-${this.menuOpen ? "up" : "down"}.svg`).size(10).flex_none()))
      .child(div().flex_1().min_w(0).h(28).px(8).flex().items_center().rounded(6).border(1).border_color(t.strong).bg(t.chrome)
        .when(!list, (el) => el.opacity(0.5))
        .child(Input.new(this.search).flex_1().text_size(12)))
      .when(list, (el) => el.child(h_flex().id("state-filter-button").relative().flex_none().size(28).items_center().justify_center().rounded(6)
        .border(1).border_color(this.filterOpen ? colors.primary : t.strong).cursor_pointer().hover((s) => s.bg(t.hover))
        .tooltip("Show or hide chapters by delivery state")
        .on_click((_e, cx) => { this.filterOpen = !this.filterOpen; this.menuOpen = false; cx.notify(); })
        .child(svg("mods/backlog-devbook/filter.svg").size(14))
        .when(this.off.size > 0, (el) => el.child(div().id("state-filter-badge").absolute().top(-5).right(-5).min_w(14).h(14).px(3).rounded(7)
          .flex().items_center().justify_center().bg(tones.drift).text_color(colors.textInverse).text_size(9).font_semibold()
          .child(String(this.off.size))))));
  }

  // The area menu, over the body under the bar's left edge: each area with its count, a view
  // marked as one.
  areaMenu(t, nav) {
    const menu = v_flex().id("area-menu").absolute().top(46).left(10).w(240).p(4).gap(1).rounded(8).bg(t.chrome)
      .border(1).border_color(t.strong).shadow_lg();
    for (const a of this.areas(nav)) {
      menu.child(h_flex().id(`area-${a.key}`).h(30).px(8).gap(8).items_center().rounded(5).cursor_pointer()
        .when(a.selected, (el) => el.bg(t.selected))
        .when(!a.selected, (el) => el.hover((s) => s.bg(t.hover)))
        .on_click((_e, cx) => { this.areaPicked = true; this.setArea(a.key, cx); })
        .child(div().w(GLYPH_SIZE).flex_none().text_color(t.muted).when(Boolean(a.glyph), (el) => el.child(svg(a.glyph).size(GLYPH_SIZE))))
        .child(div().flex_1().text_size(12).child(a.label))
        .when(a.view, (el) => el.child(div().text_size(11).text_color(t.dim).child("view")))
        .when(a.count !== null && a.count !== undefined, (el) => el.child(div().w(30).text_size(11).text_color(t.muted).text_right().child(String(a.count)))));
    }
    return menu.child(div().mt(3).pt(6).px(8).pb(2).border_t(1).border_color(t.border).text_size(11).text_color(t.muted)
      .child(this.source === "worktree" ? "Counts come from the file list. Only the picked area is read." : "Read from the default branch in Backlog."));
  }

  // The delivery-state toggles, over the body under the filter button.
  stateFilter(t, nav) {
    const box = v_flex().id("state-filter").absolute().top(46).right(10).w(200).p(8).gap(2).rounded(8).bg(t.chrome)
      .border(1).border_color(t.strong).shadow_lg()
      .child(div().px(4).pb(4).text_size(11).text_color(t.muted).child("Show"));
    for (const s of nav?.states ?? []) {
      box.child(h_flex().id(`state-${s.key}`).h(28).px(6).gap(8).items_center().rounded(5).cursor_pointer().text_size(12)
        .text_color(s.on ? t.foreground : t.dim)
        .when(!s.on, (el) => el.line_through())
        .hover((x) => x.bg(t.hover))
        .on_click((_e, cx) => { if (s.on) this.off.add(s.key); else this.off.delete(s.key); this.popoverAt = Date.now(); cx.notify(); })
        .child(div().w(8).h(8).rounded(2).bg(s.on ? tones[s.key] : tones.off))
        .child(div().flex_1().child(s.label))
        .child(String(s.count)));
    }
    return box;
  }

  navigator() {
    const related = this.related?.paths ?? null;
    return navigatorOf(this.chapters, {
      delivery: this.delivery, query: this.search.value(), area: this.area, counts: this.counts, off: this.off, collapsed: this.collapsed,
      related, only: this.only && related !== null,
    });
  }

  // The picked area's chapters, filling the body; its scrollbar always shown.
  tree(t, nav) {
    const list = v_flex().id("devbook-tree").flex_1().min_h(0).gap(1).p(6).overflow_y_scrollbar().mode("always");
    if (this.source === "worktree" && this.areaRead !== this.area) {
      const label = AREAS.find((a) => a.key === this.area)?.label ?? this.area;
      return list.child(div().px(6).text_size(12).text_color(t.muted).child(`Reading the ${label} chapters…`));
    }
    if (!this.chapters) {
      // Read and answered with nothing: the app listed no devbook for the repository.
      const waiting = this.source ? "Backlog lists no devbook for this repository." : "Reading the devbook…";
      return list.child(div().px(6).text_size(12).text_color(t.muted).child(this.problem ? `Backlog: ${this.problem}` : waiting));
    }
    if (this.problem) list.child(div().px(6).text_size(12).text_color(t.muted).child(`Backlog: ${this.problem}`));
    else if (this.countsProblem) list.child(div().px(6).text_size(12).text_color(t.muted).child(`Note counts unavailable — Backlog: ${this.countsProblem}`));
    const query = this.search.value().trim();
    if (nav.rows.length === 0) {
      const why = query || this.only ? "No chapter matches." : this.off.size ? "No chapter in this area and these states." : "No chapter in this area.";
      return list.child(div().px(6).text_size(12).text_color(t.muted).child(why));
    }
    for (const r of nav.rows) {
      const indent = 8 + r.depth * 18;
      if (r.group) {
        list.child(h_flex().id(`group-${r.key}`).gap(8).h(26).pl(indent).pr(8).items_center().rounded(4).cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => {
            if (this.blocked(cx) || query) return; // a search holds every group open
            if (r.open) this.collapsed.add(r.key); else this.collapsed.delete(r.key);
            cx.notify();
          })
          .child(div().w(10).flex_none().child(svg(`mods/backlog-devbook/chevron-${r.open ? "down" : "right"}.svg`).size(10)))
          .when(Boolean(r.glyph), (el) => el.child(div().flex_none().text_color(t.muted).child(svg(r.glyph).size(GLYPH_SIZE))))
          .child(div().flex_1().truncate().font_weight(r.depth === 0 ? fontWeight.semibold : fontWeight.medium).child(r.label))
          .when(r.mine, (el) => el.child(this.mineDot()))
          .when(Boolean(r.bar), (el) => el.child(this.bar(t, r.bar)))
          .when(r.notes > 0, (el) => el.child(this.count(t, r.notes))));
        if (r.open && r.message) list.child(div().pl(indent + 18).text_size(12).text_color(t.muted).child(r.message));
        continue;
      }
      const on = this.open?.path === r.path;
      list.child(h_flex().id(`chapter-${r.path}`).gap(8).h(26).pl(indent).pr(8).items_center().rounded(4).cursor_pointer()
        .when(on, (el) => el.bg(t.selected))
        .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
        .tooltip(r.path)
        .on_click((_e, cx) => { if (!this.blocked(cx)) this.openChapter(r.path, cx); })
        .child(div().w(10).flex_none())
        .when(Boolean(r.tag), (el) => el.child(div().w(30).flex_none().text_size(10).font_weight(fontWeight.semibold).text_color(t.dim).child(r.tag)))
        .child(div().flex_1().truncate().text_color(on ? t.foreground : t.muted).child(r.label))
        .when(r.mine, (el) => el.child(this.mineDot()))
        .when(Boolean(r.bar), (el) => el.child(this.bar(t, r.bar)))
        .when(Boolean(r.status), (el) => el.child(this.status(t, r.status)))
        .when(r.notes > 0, (el) => el.child(this.count(t, r.notes))));
    }
    return list;
  }

  // The 7 px teal mark of a related chapter, and of each folder holding one.
  mineDot() {
    return div().size(7).rounded_full().bg(RELATED_COLOUR);
  }

  chip(reason) {
    return div().px(7).h(18).flex().items_center().rounded(9).border(1).border_color(reason.colour)
      .text_size(11).text_color(reason.colour).child(reason.label);
  }

  // "This session": a 30 px strip — the line and how many chapters relate — that unfolds into one
  // row per related chapter with a chip per reason.
  sessionList(t) {
    const r = this.related;
    const line = sessionLine(r?.name ?? null, r?.entryTitle ?? null);
    const n = r?.rows?.length ?? 0;
    const strip = [line, r ? `${n} chapter${n === 1 ? "" : "s"}` : null].filter(Boolean).join(" · ");
    const section = v_flex().id("devbook-session").flex_none().px(10).border_b(1).border_color(t.border)
      .when(this.sessionOpen, (el) => el.pb(8))
      .child(h_flex().h(30).gap(8).items_center()
        .child(h_flex().id("session-fold").flex_1().min_w(0).h_full().gap(8).items_center().cursor_pointer()
          .tooltip(this.sessionOpen ? "Fold the session's chapters" : "Show the session's chapters")
          .on_click((_e, cx) => { if (this.blocked(cx)) return; this.sessionOpen = !this.sessionOpen; cx.notify(); })
          .child(div().size(7).rounded_full().flex_none().bg(RELATED_COLOUR))
          .child(div().flex_none().font_semibold().text_size(12).child("This session"))
          .child(div().id("session-line").flex_1().min_w(0).truncate().text_size(12).text_color(t.muted).when(Boolean(line), (el) => el.tooltip(line)).child(strip))
          .child(svg(`mods/backlog-devbook/chevron-${this.sessionOpen ? "up" : "down"}.svg`).size(10).flex_none()))
        .child(div().id("session-only").flex_none().px(8).h(22).flex().items_center().rounded(4).cursor_pointer().text_size(12)
          .when(this.only, (el) => el.bg(t.selected).text_color(t.foreground))
          .when(!this.related, (el) => el.opacity(0.5))
          .when(!this.only, (el) => el.text_color(t.muted).hover((s) => s.bg(t.hover)))
          .tooltip(this.only ? "Show the whole tree" : "Narrow the tree to these chapters")
          .on_click((_e, cx) => { if (this.blocked(cx)) return; this.only = !this.only; cx.notify(); })
          .child("Only these")));
    if (!this.sessionOpen) return section;
    const quiet = (text) => section.child(div().px(8).py(4).text_size(12).text_color(t.muted).child(text));
    if (!r) return quiet(this.problem && !this.chapters ? `Backlog: ${this.problem}` : "Reading what relates to this session…");
    if (r.problem && !r.rows?.length) return quiet(`Backlog: ${r.problem}`);
    if (r.problem && r.rows?.length) section.child(div().px(8).text_size(12).text_color(t.muted).child(`Backlog: ${r.problem} — Referenced and Noted may be missing.`));
    if (!r.rows.length && r.session === "manager") return quiet("This repository's devbook has no arc42 chapter 1, 2 or 10 for the project manager to read.");
    if (!r.rows.length && r.session === "plan") return quiet("Nothing in the devbook changes on the plan's branch or its entries' yet.");
    if (!r.rows.length) return quiet(r.sessionId ? "Nothing in the devbook relates to this session yet." : "No Claude session found in this terminal: only its changes count.");
    const rows = v_flex().id("devbook-session-rows").gap(1).max_h(168).overflow_y_scrollbar().mode("always");
    const models = new Map(this.knownModels().map((c) => [c.path, c]));
    for (const row of r.rows) {
      const on = this.open?.path === row.path;
      // The chapter's sync verdict as a dot, the header badge's ink; none when it has no verdict.
      const verdict = rowVerdict(this.verdicts, row.path, models.get(row.path) ?? null);
      rows.child(h_flex().id(`session-${row.path}`).gap(8).h(26).px(8).items_center().rounded(4).cursor_pointer()
        .when(on, (el) => el.bg(t.selected))
        .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
        .tooltip(row.path)
        .on_click((_e, cx) => { if (!this.blocked(cx)) this.openChapter(row.path, cx); })
        .child(div().w(34).text_size(10).font_semibold().text_color(t.muted).child(row.kind))
        .child(div().flex_1().min_w(0).truncate().child(row.name))
        .when(Boolean(verdict), (el) => el.child(div().id(`session-verdict-${row.path}`).flex_none().size(8).rounded_full().bg(verdict.ink)
          .tooltip(`Sync verdict: ${verdict.label}`)))
        .children(row.reasons.map((reason) => this.chip(reason))));
    }
    return section.child(rows);
  }

  noteBox(t) {
    const sel = this.selection;
    const { warning } = this.noteTargetOf(sel);
    const box = v_flex().gap(8).p(10).rounded(8).bg(t.chrome).border(1).border_color(t.accent)
      .child(div().text_size(12).text_color(t.muted).truncate().child(`Note on “${sel.text}”`))
      .when(Boolean(warning), (el) => el.child(div().id("note-target").text_size(12).text_color(t.foreground).child(warning)))
      .child(div().rounded(6).border(1).border_color(t.strong).bg(t.background).p(6).child(Textarea.new(this.note)))
      .child(h_flex().gap(8).justify_end()
        .child(this.button(t, "note-cancel", "Cancel", false, !this.posting, (cx) => { this.selection = null; this.note.set_value(""); cx.notify(); }))
        .child(this.button(t, "note-post", this.posting ? "Posting…" : "Post note", true, !this.posting, (cx) => this.postNote(cx))));
    return box;
  }

  // The body under the bar and the strip: the C4 view, the open chapter under its back bar, the
  // Quality proof, or the picked area's list — one at a time, so each has the panel's height.
  content(t, nav) {
    if (this.c4) return c4Pane(this, t);
    if (this.open) return v_flex().id("devbook-reading").flex_1().min_h(0).child(this.backBar(t)).child(this.chapter(t));
    if (this.area === "quality") return this.qualityBody(t);
    if (this.area === "c4") {
      return v_flex().flex_1().min_h(0).p(14).gap(10).child(div().text_size(12).text_color(t.muted).child("The C4 view is closed."))
        .child(this.button(t, "c4-reopen", "Open the C4 view", true, true, (cx) => openC4Area(this, cx)));
    }
    return this.tree(t, nav);
  }

  // Over an open chapter: back to the area it was opened from, and the chapter's name.
  backBar(t) {
    const label = AREAS.find((a) => a.key === this.area)?.label ?? "Back";
    const path = this.open.path;
    return h_flex().id("devbook-back-bar").flex_none().h(30).px(10).gap(8).items_center().border_b(1).border_color(t.border)
      .child(h_flex().id("devbook-back").flex_none().h(24).px(8).gap(4).items_center().rounded(5).border(1).border_color(t.strong)
        .cursor_pointer().hover((s) => s.bg(t.hover))
        .tooltip(`Back to the ${label} ${isViewArea(this.area) ? "view" : "list"}`)
        .on_click((_e, cx) => this.closeChapter(cx))
        .child(svg("mods/backlog-devbook/chevron-left.svg").size(10))
        .child(div().text_size(12).child(label)))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.muted).tooltip(path).child(chapterName(path)));
  }

  closeChapter(cx) {
    if (this.blocked(cx)) return;
    const back = this.area === "c4" || this.fromC4;
    Object.assign(this, { open: null, selection: null, said: null, diagramFocus: null, fromC4: false });
    if (back) openC4Area(this, cx);
    cx.notify();
  }

  // herdr draws a popover over the body but hands a press on it to what lies under it too, so a
  // press while a popover is open, or just after a popover row took one, only closes the popovers.
  blocked(cx) {
    const open = this.menuOpen || this.filterOpen || Boolean(this.proof?.pickOpen);
    if (!open && Date.now() - (this.popoverAt ?? 0) > 250) return false;
    this.menuOpen = false;
    this.filterOpen = false;
    if (this.proof?.pickOpen) this.proof = { ...this.proof, pickOpen: false };
    cx.notify();
    return true;
  }

  // The Quality area: a boundary picker over the proof pane (./quality-proof-pane.js).
  qualityBody(t) {
    const p = this.proof;
    if (!p || p.root !== this.root) return v_flex().flex_1().min_h(0).p(14).child(div().text_size(12).text_color(t.muted).child("Reading the claims and their proof…"));
    const boundaries = p.reading?.boundaries ?? [];
    const picked = boundaries.find((b) => b.key === p.selected) ?? boundaries.find((b) => b.key === p.reading?.opening) ?? boundaries[0] ?? null;
    const body = v_flex().id("devbook-quality").flex_1().min_h(0).relative();
    if (picked) {
      body.child(h_flex().id("quality-boundary-bar").flex_none().h(36).px(10).gap(8).items_center().border_b(1).border_color(t.border)
        .child(div().text_size(12).text_color(t.muted).child("Boundary"))
        .child(h_flex().id("quality-boundary-button").flex_1().min_w(0).h(26).px(10).gap(8).items_center().rounded(6).border(1).border_color(t.strong)
          .cursor_pointer().hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => { if (!p.pickOpen && this.blocked(cx)) return; this.proof = { ...this.proof, pickOpen: !p.pickOpen }; cx.notify(); })
          .child(div().flex_1().min_w(0).truncate().font_semibold().text_size(12).child(picked.label))
          .when(picked.blockingCount > 0, (el) => el.child(this.count(t, picked.blockingCount)))
          .child(svg(`mods/backlog-devbook/chevron-${p.pickOpen ? "up" : "down"}.svg`).size(10))));
    }
    body.child(proofPane(t, { reading: p.reading, selected: picked?.key ?? null, reason: p.reason }, { onOpenClaim: (claim, cx) => { if (!this.blocked(cx)) this.openClaim(claim, cx); } }));
    if (picked && p.pickOpen) {
      const list = v_flex().id("quality-boundaries").absolute().top(36).left(70).w(260).max_h(420).p(4).gap(1).rounded(8).bg(t.chrome)
        .border(1).border_color(t.strong).shadow_lg().overflow_y_scrollbar().mode("always");
      for (const b of boundaries) {
        const on = b.key === picked.key;
        list.child(h_flex().id(`quality-boundary-${b.key}`).flex_none().h(26).px(8).gap(8).items_center().rounded(5).cursor_pointer()
          .when(on, (el) => el.bg(t.selected))
          .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
          .on_click((_e, cx) => { this.proof = { ...this.proof, selected: b.key, pickOpen: false }; this.popoverAt = Date.now(); cx.notify(); })
          .child(div().flex_1().min_w(0).truncate().text_size(12).child(b.label))
          .child(div().text_size(11).text_color(t.muted).child(String(b.blockingCount))));
      }
      body.child(list);
    }
    return body;
  }

  // A claim opens its chapter at its rule: the Requirement view picks the rule and shows its card.
  openClaim(claim, cx) {
    if (!claim?.path) return;
    this.requirementView = { path: claim.path, section: null, rule: claim.anchor ?? null, asText: false };
    this.openChapter(claim.path, cx);
  }

  chapter(t) {
    const pane = v_flex().id("devbook-chapter").flex_1().min_h(0).p(16).gap(12).overflow_y_scrollbar().mode("always");
    if (this.open.error) return pane.child(message(h_flex(), { marker: div() })
      .child(div().flex_1().min_w(0).child(`Backlog: ${this.open.error}`)));
    if (this.open.markdown === null) return pane.child(div().text_size(12).text_color(t.muted).child("Reading the chapter…"));
    const path = this.open.path;
    const md = this.open.markdown;
    const offset = bodyStart(md);
    // A requirements or invariants chapter opens as the Requirement view (./requirement-pane.js).
    const ruled = requirementBody(this, t, path);
    // The quality chapter has an artboard of its own (below), so it is no arc42 view.
    const quality = !ruled && Boolean(this.open.model) && isQualityChapter(this.open.model, md);
    // A sequence, state or class diagram draws in place of its source (./diagram-block-view.js): inside the
    // arc42 view's blocks, else across the body; one opened from DIAGRAMS IN THIS CONTEXT alone.
    const diagrams = { path, base: this.open.base, facts: this.open.diagrams ?? null };
    const asText = this.arc42View?.path === path && this.arc42View.asText;
    const focused = !ruled && !hasOwnView(path) && !asText && this.diagramFocus?.path === path;
    // A numbered arc42 chapter opens as the arc42 view (./arc42-pane.js), its blocks selectable.
    let arc42 = ruled || quality || focused ? null : arc42Body(this, t, path, diagrams);
    if (arc42) arc42 = withDiagramContext(this, t, arc42, diagrams);
    const drawn = !ruled && !arc42 && !asText && !hasOwnView(path)
      ? diagramBody(this, t, { ...diagrams, body: md.slice(offset), offset })
      : null;
    // Markdown whose section headings carry open notes is drawn a section at a time, each noted
    // heading with its badge.
    const noted = !ruled && !arc42 && !drawn ? this.notedBody(t, path, md.slice(offset), offset) : null;
    let view = ruled ?? arc42 ?? drawn ?? noted ?? this.body(t, path, md.slice(offset), offset);
    const range = this.selection?.path === path ? this.selection.range : null;
    if (range && !ruled && !arc42 && !drawn && !noted) view = view.highlight_range(range.start, range.end, t.selection);
    // A decision or debt record reads as the Adr artboard, its whole text behind a toggle.
    if (!ruled && recordOf(path) && this.open.model) view = adrArtboard(this, t, { path, markdown: md, model: this.open.model, facts: this.open.record ?? null, text: view });
    // The quality chapter reads as the Quality artboard, one card per scenario.
    else if (quality) view = qualityArtboard(this, t, { path, markdown: md, model: this.open.model, facts: this.open.record ?? null, text: view });
    // A model chapter reads as the Model artboard: Diagram, Fields, Invariants and Source.
    else if (!ruled && !arc42 && isModelChapter(this.open.model)) view = modelArtboard(this, t, { path, markdown: md, facts: this.open.record ?? null, text: view });
    const ruleSwitch = requirementSwitch(this, t, path) ?? (quality ? null : arc42Switch(this, t, path));
    const strip = quality ? null : arc42Strip(this, t, path);
    // An archived repository's devbook is read-only: Backlog refuses a note there. A worktree with
    // no GitHub remote has no devbook in Backlog to post one to.
    const archived = this.chapters?.archived === true || !this.repository;
    const changedHere = this.open.changedHere ?? [];
    return pane
      .when(Boolean(strip), (el) => el.child(strip))
      .child(this.header(t, path, this.open.model ?? null))
      .when(Boolean(ruleSwitch), (el) => el.child(ruleSwitch))
      .when(changedHere.length > 0, (el) => el.child(v_flex().gap(4)
        .children(changedHere.map((h) => h_flex().gap(8).items_center().text_size(12)
          .child(div().px(7).h(18).flex().items_center().rounded(9).border(1).border_color(RELATED_COLOUR)
            .text_size(11).text_color(RELATED_COLOUR).child("changed here"))
          .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(h.text))))))
      .child(view)
      .when(this.selection?.path === path && !ruled && !archived, (el) => el.child(this.noteBox(t)))
      .when(this.selection?.path === path && !ruled && archived, (el) => el.child(div().text_size(12).text_color(t.muted)
        .child(this.repository ? "This repository is archived: its devbook takes no new notes." : "This worktree has no GitHub remote, so a note has nowhere to go.")))
      .when(Boolean(this.said) && this.said.ok, (el) => el.child(div().text_size(12).text_color(t.done).child(this.said.text)))
      .when(Boolean(this.said) && !this.said.ok, (el) => el.child(message(h_flex(), { marker: div() })
        .child(div().flex_1().min_w(0).child(this.said.text))))
      .child(this.links(t, path, this.open.model ?? null));
  }

  // The chapter's body below its header, as Markdown — a requirements or invariants chapter opens
  // as requirement-pane.js's view instead; a selection's range is the body's, `offset` where the
  // body starts in the file. The arc42 view (arc42-pane.js) and a body drawn around its diagrams
  // (diagram-block-view.js) call it once per block, `block` true: each block its own id, and its
  // selection keeps the block's text.
  body(_t, path, markdown, offset, block = false) {
    const id = block ? `devbook-md-${path}@${offset}` : `devbook-md-${path}`;
    return TextView.markdown(id, markdown).selectable(true).on_selection_change((s, cx) => {
      if (s?.text) {
        this.selection = { path, text: s.text, range: s.range ?? null, offset, ...(block ? { block: markdown } : {}) };
        this.said = null;
        cx.notify();
      }
    });
  }

  // The body with each section heading that has open notes drawn as a row — its text at its
  // level's size and the orange count badge — and the Markdown between them as selectable blocks
  // (body with `block` true), so a note still lands at its words; null when no heading has a note.
  notedBody(t, path, body, offset) {
    const runs = notedRuns(body, this.open?.sectionNotes);
    if (!runs) return null;
    const sel = this.selection?.path === path ? this.selection : null;
    const pane = v_flex().id(`devbook-noted-${path}`).gap(8).w_full();
    for (const r of runs) {
      if (r.heading) {
        const n = r.heading.notes;
        pane.child(h_flex().id(`section-notes-${r.heading.slug}`).gap(8).items_center().pt(r.heading.level <= 2 ? 6 : 2)
          .child(div().flex_1().min_w(0).text_size(HEADING_SIZES[r.heading.level] ?? 13).font_weight(fontWeight.semibold).child(r.heading.text))
          .child(div().id(`section-notes-count-${r.heading.slug}`).flex_none().tooltip(`${n} open note${n === 1 ? "" : "s"} on this section`)
            .child(this.count(t, n))));
      }
      const text = body.slice(r.start, r.end);
      if (!text.trim()) continue;
      const at = offset + r.start;
      let run = this.body(t, path, text, at, true);
      if (sel?.range && sel.offset === at) run = run.highlight_range(sel.range.start, sel.range.end, t.selection);
      pane.child(run);
    }
    return pane;
  }

  // The tree's chapter row for a path: its open notes and status, the default branch's counts.
  treeChapter(path) {
    for (const f of this.chapters?.contexts ?? []) {
      const c = (f.chapters ?? []).find((x) => x.path === path);
      if (c) return c;
    }
    return null;
  }

  // The header: the path in mono 11 px, the kind tag and the title, then the chip row — status,
  // verdict, the session's reasons and the open notes.
  header(t, path, model) {
    const row = this.treeChapter(path);
    const h = headerOf(path, model, row?.status ?? null);
    const record = recordOf(path);
    const verdict = this.verdicts ? chapterVerdict(this.verdicts(path), model?.headings?.find((x) => x.level === 1)?.slug ?? null) : null;
    const reasons = this.related?.rows?.find((r) => r.path === path)?.reasons ?? [];
    const notes = row?.openNotes ?? 0;
    const chips = h_flex().id("devbook-header-chips").flex_wrap().gap(6).items_center()
      .when(Boolean(h.status), (el) => el.child(this.status(t, h.status)))
      .when(Boolean(verdict), (el) => el.child(div().id("devbook-verdict").px(7).h(18).flex().items_center().rounded(3).text_size(11)
        .bg(verdict.bg).text_color(verdict.ink).tooltip("The latest sync verdict on this chapter").child(verdict.label)))
      .children(reasons.map((reason) => this.chip(reason)))
      .when(notes > 0, (el) => el.child(h_flex().gap(5).items_center().text_size(11).text_color(t.muted)
        .child(this.count(t, notes)).child(notes === 1 ? "open note" : "open notes")));
    return v_flex().id("devbook-header").gap(8)
      .child(div().font_family(fonts.mono).text_size(11).text_color(t.muted).truncate().tooltip(path).child(path))
      .child(h_flex().gap(10).items_center()
        .when(Boolean(record), (el) => el.child(recordTile(record)))
        .when(Boolean(h.tag) && !record, (el) => el.child(div().flex_none().text_size(10).font_weight(fontWeight.semibold).text_color(t.dim).child(h.tag)))
        .child(div().flex_1().min_w(0).text_size(record ? 19 : 22).font_weight(fontWeight.medium).child(record ? recordTitle(h.title) : h.title)))
      .child(chips);
  }

  // The LINKS row at the chapter's foot: each chip opens its chapter in the tab, an entry in
  // Backlog, and "Open in Backlog" this chapter in the app's Devbook.
  links(t, path, model) {
    const entries = [...(this.entries.repository === this.repository ? this.entries.list : []), ...(this.related?.entry ? [this.related.entry] : [])];
    // The app's tree has no Markdown: its chapters are paths alone, so related and depends-on
    // still open, while the reverse scan and the C4 lookups need the worktree's models.
    const models = this.everything ?? this.local ?? (this.chapters?.contexts ?? []).flatMap((f) => (f.chapters ?? []).map((c) => ({ path: c.path, meta: null })));
    const chips = linksOf(model, { models, entries });
    const row = h_flex().id("devbook-links-row").flex_wrap().gap(6);
    for (const c of chips) {
      const live = Boolean(c.path || c.entryId || (c.element && this.root));
      row.child(div().id(`link-${c.key}`).px(8).py(2).rounded(4).border(1).text_size(12)
        .border_color(c.kind === "c4" ? colors.primary : t.border)
        .text_color(c.kind === "c4" ? colors.primary : t.foreground)
        .when(!live, (el) => el.opacity(0.6))
        .when(live, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.follow(c, cx)))
        .tooltip(c.tooltip)
        .child(c.label));
    }
    const repository = this.repository;
    row.child(div().id("link-open-in-backlog").px(8).py(2).rounded(4).border(1).text_size(12)
      .border_color(t.border).text_color(t.muted)
      .when(!repository, (el) => el.opacity(0.6))
      .when(Boolean(repository), (el) => el.cursor_pointer().hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => this.openInBacklog(backlogLinkOf("devbook", [["chapter", path], ["scope", repository]]), cx)))
      .tooltip(repository ? "Open this chapter in the Backlog app's Devbook" : "This worktree has no GitHub remote, so Backlog has no devbook for it.")
      .child("Open in Backlog"));
    return v_flex().id("devbook-links").gap(6).pt(10).border_t(1).border_color(t.border)
      .child(div().text_size(11).font_weight(fontWeight.semibold).text_color(t.muted).child("LINKS"))
      .child(row);
  }

  follow(chip, cx) {
    // The C4 view reads the worktree's workspace; the app's fallback tree opens the chapter instead.
    if (chip.element && this.root) openC4Element(this, chip.element, cx);
    else if (chip.path) this.openChapter(chip.path, cx);
    else if (chip.entryId) this.openInBacklog(backlogLinkOf("tasks", [["entry", chip.entryId]]), cx);
  }

  // Hands a backlog:// link to the system, which opens it in the installed app; a failure says so
  // under the chapter.
  openInBacklog(link, cx) {
    try {
      cx.open_url(link);
    } catch (e) {
      this.said = { ok: false, text: `Not opened in Backlog: ${failure(e)}` };
      cx.notify();
    }
  }

  render(_cx) {
    const t = palette(theme());
    const root = v_flex().id("backlog-devbook").size_full().bg(t.background).font_family(fonts.base).text_size(13).text_color(t.foreground);
    if (!this.repository && !this.root) {
      return root.p(14).child(div().text_size(12).text_color(t.muted)
        .child(!this.session ? "Pick a session in the menu, or focus a Claude tab."
          : !this.cwd ? "No folder known for this session yet."
            : "This session's folder is no git worktree, so it has no devbook."));
    }
    if (!this.repository && this.source === "default") {
      return root.p(14).child(div().text_size(12).text_color(t.muted)
        .child("This worktree has no .devbook/ folder and no GitHub remote, so it has no devbook."));
    }
    const where = this.source === "worktree" ? `worktree ${baseName(this.root)}` : this.source === "default" ? "Default branch" : null;
    const nav = this.chapters ? this.navigator() : null;
    const footer = [this.repository ?? baseName(this.root), where, "notes reach a session through handle-remarks"].filter(Boolean).join(" · ");
    return root.relative()
      .child(this.topBar(t, nav))
      .child(this.sessionList(t))
      .child(this.content(t, nav))
      .child(div().flex_none().h(30).px(12).flex().items_center().border_t(1).border_color(t.border).text_size(11).text_color(t.muted)
        .child(div().truncate().child(footer)))
      // The popovers last, so they draw over the body.
      .when(this.menuOpen, (el) => el.child(this.areaMenu(t, nav)))
      .when(this.filterOpen && !isViewArea(this.area), (el) => el.child(this.stateFilter(t, nav)));
  }
}
