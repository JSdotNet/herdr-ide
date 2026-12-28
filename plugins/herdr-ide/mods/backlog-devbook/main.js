// The Devbook tab of the tool panes (layouts/backlog.json, design artboard Compact): one 40 px bar —
// the area menu, the search and the delivery-state filter — a folding "This session" strip, and one
// body under them: the picked area's chapter list (navigator.js: each row with its kind tag, status,
// built bar and open notes), or the open chapter under a back bar, drawn with TextView.markdown, or
// a view: C4, opened from the Architecture list, the Quality area's proof per boundary
// (./quality-proof-pane.js), or a context's Behaviour view (./behaviour-pane.js), its features,
// requirements and journeys. Only the picked area's chapters are read; every path counts the
// others. Selecting words in a chapter opens a note box; Save note keeps a note for the session on
// that section, in the list the Changes tab keeps its notes in (./change-notes.js, run through
// backlog-changes' change-notes.mjs), and the notes bar's Send to session types into the session
// the commands that read and resolve it.
//
// The tab follows the session the other tool panes follow (./devbook.js tabAddress): the one picked
// in the menu or Notifications (`backlog.selectedSession`), else the focused agent, else the one it
// shows while its terminal lives; its folder is the pane's cwd, else the terminal's. It reads that
// session's devbook from the Markdown in its worktree: the chapters `git ls-files` lists under
// .devbook/, each read from the disk and parsed by devbook-source.js. A project manager, and a
// worktree with no .devbook/ folder, read the remote default branch's from git instead, as last
// fetched (./default-branch.js), and the footer says so. The repository is the worktree's GitHub
// remote. Nothing here calls the Backlog app; where it is installed, a link opens it.
//
// Between the search and the tree, "This session" lists the chapters related to that session
// (./session-list.js): those its entry references (the entry its transcript names, with the
// references its transcript last read), those its worktree changes against the default branch, and
// those an open note left for it here is on. It draws the ones in the picked area (navigator.js).
// A plan session (execute-plan) counts as changed what its integration branch changes since it
// left the default branch and what each open entry branch changes against it, on the remote; a
// project manager's list is arc42 chapters 1, 2 and 10. The entries of every session open in herdr
// on this repository mark the chapters they reference as Building (./session-facts.js).
//
// The reading pane frames every chapter the same way (./reading-header.js, design artboards Adr
// and Arc42): its path in mono, kind tag and title, a chip row — status, sync verdict, the
// session's reasons, open notes — then its body, and a LINKS row at the foot. A vertical line stands
// beside each part the session's worktree added (green) or changed (amber), and in the area menu and
// the lists beside what holds one (./change-lines.js). The LINKS chips open
// their chapter in the tab, or, where the Backlog app is installed, an entry or the chapter itself
// there. A decision or debt record
// reads as the Adr artboard instead of its Markdown (./adr-view.js, ./adr-artboard.js), and the
// quality chapter as the Quality artboard (./quality-view.js, ./quality-artboard.js), and a model
// chapter as the Model artboard (./model-view.js, ./model-artboard.js). A Mermaid sequence or state
// diagram in any other chapter is drawn in place of its source (./diagram-block-view.js), and a
// class diagram too outside a model chapter. A section heading with open notes carries their orange
// count (./section-notes.js), and so does its row in the arc42 view's contents; a section's meta
// block reads as a row of its fields (./section-meta.js). The C4
// row, a C4 card's Open view and a C4 link chip open the C4 view in the pane instead
// (./c4-open.js, ./c4-artboard.js), held in this.c4 until a chapter opens.

import { exists } from "fs/promises";
import os from "os";
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle, TextView, InputState, Input, Popup, TextareaState, Textarea } from "gpui-base";
import { agents, appHome, checking, exec, focused, hc, home, panes, readTextFile, setShared, shared, spaces, terminals, theme, window as app } from "herdr";
import { backlogInstalled } from "./backlog-app.js";
import { badge, button as buttonStyle, colors, delivery as tones, fontWeight, fonts, message, palette, statusTones } from "./backlog-theme.js";
import { NOTES_CHANGED, chapterArgs, countText, deliveryText, notesFile, notesFor, scriptOf } from "./change-notes.js";
import { DefaultBranch, defaultLabel } from "./default-branch.js";
import { SELECTED, chapterName, noteSection, repositoryOfRemote, sessionKindOf, tabAddress } from "./devbook.js";
import { defaultCopy } from "./default-copy.js";
import { changeIn, changeRuns, changedBlocks, chapterChanges, isC4Source, sectionChanges } from "./change-lines.js";
import { withGutterLine, withLine } from "./change-line-view.js";
import { HEADING_SIZES, chapterNoteCount, chapterNoteCounts, notedRuns, openChapterNotes, sectionNoteCounts } from "./section-notes.js";
import { chapterOf, chapterPaths, devbookOf, folderOf } from "./devbook-source.js";
import { canonicalPath, chapterDelivery, deliveryContext, verdictsOf } from "./delivery-state.js";
import { AREAS, DEFAULT_AREA, GLYPH_SIZE, areaCounts, areaFor, areaGlyphOf, areaOf, behaviourFilesOf, isViewArea, navigatorOf, placeLabel, relatedIn } from "./navigator.js";
import { rowsOf } from "./behaviour.js";
import { LINES, behaviourPane, readBehaviour } from "./behaviour-pane.js";
import { beginProofRead, proofReadDue, withContexts } from "./quality-proof.js";
import { proofPane, proofReading, readProof } from "./quality-proof-pane.js";
import { backlogLinkOf, bodyStart, chapterVerdict, headerOf, linksOf } from "./reading-header.js";
import { metaRunsOf, sectionMetaOf } from "./section-meta.js";
import { openBacklogLink } from "./open-link.js";
import { recordOf } from "./adr-view.js";
import { adrArtboard, readRecordFacts, recordTile, recordTitle } from "./adr-artboard.js";
import { qualityArtboard, readQualityFacts } from "./quality-artboard.js";
import { isQualityChapter } from "./quality-view.js";
import { modelArtboard, readModelFacts } from "./model-artboard.js";
import { isModelChapter } from "./model-view.js";
import { diagramBody, readDiagramFacts, readyDiagrams, withDiagramContext } from "./diagram-block-view.js";
import { hasDrawnBlock, hasOwnView } from "./diagram-blocks.js";
import { requirementBody, requirementSwitch } from "./requirement-pane.js";
import { readyRules, ruleKindOf } from "./requirement-view.js";
import { arc42Body, arc42Switch, readyArc42 } from "./arc42-pane.js";
import { c4Pane } from "./c4-artboard.js";
import { openC4Area, openC4Element } from "./c4-open.js";
import { sessionIdOf, transcriptAfter, transcriptOf } from "./claude-session.js";
import { SessionFacts } from "./session-facts.js";
import { defaultRef } from "./c4-source.js";
import {
  RELATED_COLOUR, changedChapters, diffChanges, entryOf, kindOf, managerChapters, planBranches,
  relatedChapters, rowVerdict, sessionLine, contentReport,
} from "./session-list.js";
import { CONTENT, TOOLS_STARTED, currentReports, reported } from "./tool-tabs.js";
import { unexpectedOf } from "./unexpected.js";

// Reports a bug of this mod that one of its catch blocks holds.
const unexpected = unexpectedOf("backlog-devbook", { appHome, checking, exec, readTextFile });

// How often the followed session is looked at, and the tree read again for new note counts.
const TICK_MS = 2_000;
const TREE_MS = 30_000;
const REMOTE_MS = 60_000;
// How often the transcript of another open session is read again for its entry, and how long one
// tick may spend on them: the rest wait for the next.
const ENTRIES_MS = 300_000;
const ENTRIES_BUDGET_MS = 1_000;
// How long every chapter's model is held.
const MODELS_MS = 300_000;

// How many chapter files are read at once.
const READS = 16;

const failure = (e) => String(e?.message ?? e);
const baseName = (path) => String(path ?? "").replace(/[\\/]+$/, "").split(/[\\/]/).at(-1) ?? "";

// herdr stops a script turn that runs too long, and a stopped read never settles, so long
// synchronous work runs in slices of at most SLICE_MS, handing the turn back between them.
const SLICE_MS = 10;
// A read still busy after this long was stopped mid-way; the next tick starts again.
const STUCK_MS = 120_000;

async function inSlices(items, work, cx) {
  const out = [];
  // What ran before this in the same turn counts too, so the slices start on a fresh one.
  if (cx) await cx.sleep(0);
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

// The remote's default branch, the one the default-branch listing reads (./c4-source.js defaultRef);
// origin/main when there is none, so the merge base asked of it fails.
async function defaultTarget(root) {
  return (await defaultRef(root, exec)) ?? "origin/main";
}

export default class DevbookTab extends View {
  init(_props, cx) {
    // Timed with the latest tick's cx.sleep; a call made before the first tick is not timed.
    this.sleep = null;
    this.notes = []; // every note kept on this computer (./change-notes.js), read again each tick
    this.notesText = null; // the file's text they were read from
    this.notesError = null; // why the file could not be read, the last time it could not
    this.notesSeen = undefined; // the NOTES_CHANGED value last read for
    this.sending = null; // the id of the note Send to session is typing
    this.sendError = null; // why the last Send to session failed, shown in the notes bar
    this.backlogInstalled = null; // the Backlog app is installed here, so its links are drawn; null until known
    this.installedAt = 0;
    this.defaultBranch = new DefaultBranch(exec);
    this.sessions = new SessionFacts({ sessionIdOf, transcriptOf, transcriptAfter });
    this.places = new Map(); // cwd → { root: the worktree or null, repository: owner/name or null, at }
    this.session = null; // the terminal address of the session this tab follows
    this.kind = { kind: "task", slug: null }; // what that session is: sessionKindOf's
    this.followed = null; // the session and kind the shown state belongs to
    this.cwd = null; // that session's folder, null while none is known
    this.root = null; // that session's worktree
    this.repository = null;
    this.source = null; // "worktree" when the chapters are this.root's files, "default" when its remote default branch's
    this.listing = null; // the default branch's listing (./default-branch.js), null when read from the worktree
    this.chapters = null; // the tree, devbookOf's answer
    this.treeAt = 0;
    this.treeSeq = 0;
    this.keptBy = new Map(); // what kept() holds, by name
    this.collapsed = new Set(); // group keys the reader closed
    this.area = DEFAULT_AREA; // the area picked in the area menu; only its chapters are read
    this.view = null; // the picked area's view in place of its list, a VIEWS key
    this.areaPicked = false; // the reader picked the area or a view: the session's first related chapter no longer moves it
    this.areaRead = null; // the area this.local and this.delivery were read for
    this.paths = null; // every chapter path, read with no file opened
    this.counts = null; // areaCounts(this.paths), for the area menu
    this.everything = null; // every chapter model, read only for a view that needs them (allModels)
    this.menuOpen = false; // the area menu
    this.filterOpen = false; // the delivery-state popover
    this.sessionOpen = false; // "This session" unfolded under its strip
    this.proof = null; // the Quality area: { root, reading, selected, reason, pickOpen, loadingSince }
    this.behaviour = null; // the Behaviour view held: { context, label, root, unfolded, rung, from, graph, problem }
    this.behaviourSeq = 0;
    this.behaviourScroll = ScrollHandle.new();
    this.off = new Set(); // the delivery states toggled off
    this.delivery = new Map(); // chapter path → chapterDelivery
    this.verdicts = null; // deliveryContext's verdictsIn, for the reading pane's verdict badge
    this.entries = { repository: null, root: null, list: [] }; // the open sessions' entries on this repository (entryOf)
    this.open = null; // { path, markdown, changedHere, blocks, sections, model } of the chapter shown, markdown null while it is read
    this.selection = null; // { path, text, range, offset } the note box is about: range in the body, offset where it starts
    this.posting = false;
    this.said = null; // a line under the note box: what happened to the last note
    this.problem = null;
    this.busy = false;
    this.mine = null; // the session's own state (./session-facts.js)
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

  // The session's worktree and its repository.
  async placeNow() {
    this.cwd = this.cwdOf(this.session);
    return this.placeOf(this.cwd);
  }

  // A folder's worktree and repository, asked of git once; a folder without either is asked again
  // after a minute, so a remote added or a slow git later is seen.
  async placeOf(cwd) {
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
    // The C4 view of a session just switched to opens its own checkout's view.
    if (this.view === "c4" && !this.c4 && !this.open && this.root && this.c4Last?.root !== this.root) openC4Area(this, cx);
    // A note the session resolved shows within a tick, whatever the reads below are busy with.
    if (!this.readingNotes) {
      this.readingNotes = true;
      cx.spawn(async (cx) => {
        try {
          if (await this.readNotes()) cx.notify();
        } finally {
          this.readingNotes = false;
        }
      });
    }
    if (this.busy && Date.now() - this.busy < STUCK_MS) return;
    this.busy = Date.now();
    cx.spawn(async (cx) => {
      this.sleep = (ms) => cx.sleep(ms);
      try {
        if (await this.refresh(cx)) cx.notify();
      } catch (e) {
        unexpected("refresh", e);
        this.problem = failure(e);
        cx.notify();
      }
      // The session the list is read for: a switch while it is read is not reported under it.
      const startedOn = this.session ?? null;
      try {
        if (await this.relate()) cx.notify();
        this.report(startedOn);
      } catch (e) {
        unexpected("read related chapters", e);
        this.related = { ...(this.related ?? { rows: [], paths: new Set(), changed: new Set(), renamed: new Map() }), problem: failure(e) };
        cx.notify();
      }
      await this.checkInstalled();
      try {
        // Found or gone entries change the Building marks: the tree is read again for them.
        if (await this.readOpenEntries(cx)) this.treeAt = 0;
      } catch (e) {
        unexpected("read open entries", e);
        // Marks only: the next tick asks again.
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
      Object.assign(this, { root, repository, c4: null, proof: null, behaviour: null, source: null, listing: null, chapters: null, local: null, paths: null, counts: null, everything: null, areaRead: null, related: null, delivery: new Map(), verdicts: null, treeAt: 0, open: null, selection: null, said: null, problem: null, modelState: null });
      if (!root && !repository) return true;
    }
    // The Quality area of a session just switched to reads its own checkout's proof, and a read
    // that was stopped mid-way starts again.
    const proofDue = this.area === "quality" && root && proofReadDue(this.proof, root, Date.now(), STUCK_MS);
    if (proofDue) await this.loadQuality(cx);
    if ((!root && !repository) || Date.now() - this.treeAt < TREE_MS) return proofDue;
    await this.readTree(cx);
    if (this.behaviour) await this.loadBehaviour(cx);
    return true;
  }

  // The chapter paths where this session's devbook is read, and how each is read: { source, listing,
  // paths, read(path) }. The worktree's files; the remote default branch's for a project manager,
  // which works from that branch and never its checkout's, and for a worktree with no chapter under
  // .devbook/.
  async readPaths(root) {
    if (root && this.kind.kind !== "manager") {
      const out = await exec("git", ["-C", root, "-c", "core.quotePath=false", "ls-files", "--cached", "--others", "--exclude-standard", "--", ".devbook"], { timeout: 20_000 }).catch(() => null);
      // A failed listing is not an empty one: the default branch would stand in for the worktree's.
      if (out?.code !== 0) throw new Error("git could not list this worktree's .devbook/ folder.");
      const paths = chapterPaths(out.stdout);
      if (paths.length) return { source: "worktree", listing: null, paths, read: this.reader("worktree", root, null) };
    }
    const listing = root ? await this.defaultBranch.list(root) : null;
    return { source: "default", listing, paths: [...(listing?.blobs.keys() ?? [])].sort(), read: this.reader("default", root, listing) };
  }

  // read(path) → a chapter's text, null when it is not there: from the worktree's disk, or from the
  // default branch's listing.
  reader(source = this.source, root = this.root, listing = this.listing) {
    return source === "worktree" ? (path) => readTextFile(`${root}/${path}`) : (path) => this.defaultBranch.read(listing, path);
  }

  // The chapters of one area read and parsed — every chapter when `area` is null:
  // [{ chapter, markdown }].
  async readChapters({ paths, read }, cx, area) {
    const wanted = area === null ? paths : paths.filter((p) => areaOf(p) === area);
    const texts = await inBatches(wanted, READS, async (path) => {
      const markdown = await read(path).catch(() => null);
      return markdown === null ? null : { path, markdown };
    });
    // Parsed in slices: a whole devbook parsed in one turn is more than herdr lets a turn run.
    return inSlices(texts.filter(Boolean), ({ path, markdown }) => {
      const chapter = chapterOf(path, markdown);
      // canonicalPath keeps each answer, so the render that asks for all of them finds them ready.
      for (const p of [path].concat(chapter.meta?.related ?? [])) canonicalPath(p);
      return { chapter, markdown };
    }, cx);
  }

  // Every chapter model, for what reaches across areas: an ADR's touches, the
  // quality chapter's journeys, the C4 view's chapters, the LINKS row's reverse scan. Read on the
  // first such need and held for MODELS_MS, so picking an area never reads the whole devbook.
  // Parsed in slices on the latest tick's sleep when no cx is at hand.
  async allModels(cx) {
    const { root, source, listing, paths } = this;
    if (!root || !paths) return this.local ?? [];
    // The default branch's models hold while its commit does; the worktree's for MODELS_MS.
    const key = `${root}|${source}|${listing?.commit ?? ""}`;
    const held = this.everythingAt;
    if (this.everything && held?.key === key && Date.now() - held.at < MODELS_MS) return this.everything;
    // One read at a time: a second need waits on the first.
    if (this.everythingRead?.key === key) return this.everythingRead.promise;
    const promise = (async () => {
      const files = await this.readChapters({ paths, read: this.reader(source, root, listing) }, cx ?? (this.sleep ? { sleep: this.sleep } : null), null).catch((e) => (unexpected("read chapters", e), null));
      if (root !== this.root || source !== this.source) return this.local ?? [];
      this.everything = files?.map((f) => f.chapter) ?? null;
      this.everythingAt = { key, at: Date.now() };
      return this.everything ?? this.local ?? [];
    })();
    this.everythingRead = { key, promise };
    try {
      return await promise;
    } finally {
      if (this.everythingRead?.promise === promise) this.everythingRead = null;
    }
  }

  // What the delivery states are read against: this repository's sync verdicts, the Devbook
  // references of the entries open sessions work on, and the files the worktree's branch changes —
  // none for the default branch's chapters. Each part that cannot be read is left empty, so the
  // states fall back to Built or Planned.
  async deliveryContextOf(source, root, repository) {
    const profile = String(home() ?? "").replace(/[\\/]+$/, "");
    const [verdictsText, changedFiles] = await Promise.all([
      profile ? readTextFile(`${profile}/.claude/backlog/sync-verdicts.json`).catch(() => null) : null,
      source === "worktree" ? this.changedFiles(root) : [],
    ]);
    return deliveryContext({ verdicts: verdictsOf(verdictsText, repository), entries: this.openEntries(), changedFiles });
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

  // The open sessions' entries, when they were read for the repository shown.
  openEntries() {
    const { repository, root } = this.entries;
    return (repository ? repository === this.repository : root === this.root) ? this.entries.list : [];
  }

  // Reads what is new in the transcripts of the agents open in herdr on this repository, at most
  // ENTRIES_BUDGET_MS of it a tick, and keeps the entries they work on. Answers whether those changed.
  async readOpenEntries(cx) {
    const { root, repository } = this;
    const live = agents().map((a) => a.address);
    this.sessions.keep(new Set([...live, this.session].filter(Boolean)));
    const here = [];
    for (const address of live) {
      const place = await this.placeOf(this.cwdOf(address));
      if (repository ? place.repository === repository : root && place.root === root) here.push(address);
    }
    const until = Date.now() + ENTRIES_BUDGET_MS;
    for (const address of here) {
      if (Date.now() > until) break;
      const terminal = terminals().find((t) => t.address === address);
      if (!terminal || !this.sessions.due(address, ENTRIES_MS)) continue;
      await this.sessions.read(terminal, this.cwdOf(address), () => cx.sleep(0));
      await cx.sleep(0);
    }
    if (root !== this.root || repository !== this.repository) return false;
    const list = this.sessions.entries(here);
    const changed = JSON.stringify(list) !== JSON.stringify(this.openEntries());
    this.entries = { repository, root, list };
    return changed;
  }

  // The notes as the file has them now (./change-notes.js), so a note a session resolved shows as
  // resolved; answers whether they changed. A file that cannot be read keeps the last list and says
  // so in the notes bar.
  async readNotes() {
    let text;
    try {
      const file = notesFile(appHome());
      text = (await exists(file)) ? await readTextFile(file) : "[]";
      if (text === this.notesText) {
        const was = this.notesError;
        this.notesError = null;
        return was !== null;
      }
      const list = JSON.parse(text);
      if (!Array.isArray(list)) throw new Error("it holds no list");
      Object.assign(this, { notes: list, notesText: text, notesError: null });
    } catch (e) {
      unexpected("read notes", e);
      const error = `The notes could not be read: ${failure(e)}`;
      const changed = error !== this.notesError;
      this.notesError = error;
      return changed;
    }
    // A line note, or another repository's chapter note, changes nothing this tab shows but the bar.
    const mine = JSON.stringify(this.openNotes().map((n) => [n.id, n.path, n.section]));
    if (mine !== this.openNotesKey) {
      this.openNotesKey = mine;
      if (this.local) this.chapters = devbookOf(this.local, this.noteCountOf());
      this.relatedAt = 0;
    }
    return true;
  }

  // The open chapter notes on this repository's devbook (./section-notes.js).
  openNotes() {
    return openChapterNotes(this.notes, { repository: this.repository, worktree: this.root });
  }

  // A chapter's open notes, for the tree and the header.
  noteCountOf() {
    const counts = chapterNoteCounts(this.openNotes());
    return (path) => chapterNoteCount(counts, path);
  }

  // The session followed, as a note names it: { terminal, claudeSession, entry, root, repository }.
  noteSession() {
    const mine = this.mine?.address === this.session ? this.mine : null;
    return { terminal: this.session, claudeSession: mine?.sessionId ?? null, entry: entryOf(mine?.facts)?.id ?? null, root: this.root, repository: this.repository };
  }

  // The chapter notes left for the session followed: open first, then the resolved.
  sessionNotes() {
    return this.session && this.root ? notesFor(this.notes, this.noteSession(), "chapter") : [];
  }

  // Whether the Backlog app is installed, looked at again every TREE_MS: its links are drawn then.
  async checkInstalled() {
    if (Date.now() - this.installedAt < TREE_MS) return;
    this.installedAt = Date.now();
    this.backlogInstalled = await backlogInstalled().catch(() => false);
  }

  // Each read is numbered, so a slow answer never replaces a newer one. Only the picked area's
  // chapters are read; the paths count the others.
  async readTree(cx) {
    const { root, repository, area } = this;
    const seq = ++this.treeSeq;
    this.treeAt = Date.now();
    const at = await this.readPaths(root);
    const files = await this.readChapters(at, cx, area);
    const context = await this.deliveryContextOf(at.source, root, repository);
    const delivery = new Map(await inSlices(files, (f) => [f.chapter.path, chapterDelivery(f.chapter.path, f.markdown, context, f.chapter.headings)], cx));
    // The read is the picked area's, so a pick made while it ran sets it aside.
    if (root !== this.root || repository !== this.repository || seq !== this.treeSeq || area !== this.area) return;
    this.deliveryOf = { root, context };
    this.source = at.source;
    this.listing = at.listing;
    const pathsArrived = !this.paths;
    this.paths = at.paths;
    this.counts = areaCounts(at.paths);
    this.areaRead = area;
    // A chapter open from another area keeps its delivery states.
    const open = this.open;
    if (open?.markdown && !delivery.has(open.path)) delivery.set(open.path, chapterDelivery(open.path, open.markdown, context));
    // Quality read before the paths named every context: its boundaries are listed again with them.
    if (pathsArrived && this.proof?.root === root && this.proof.reading) this.proof = { ...this.proof, reading: withContexts(this.proof.reading, this.contextsOf()) };
    this.local = files.map((f) => f.chapter);
    this.chapters = devbookOf(this.local, this.noteCountOf());
    this.delivery = delivery;
    this.verdicts = context.verdictsIn;
    this.problem = null;
    this.relatedAt = 0;
  }

  // Tells the Tool panes header whether this tab has content for its session
  // (backlog.toolContent, ./tool-tabs.js): a chapter "This session" lists; none when its folder has
  // no devbook; unknown until the list is read.
  report(startedOn) {
    const r = contentReport(startedOn, this.session ?? null, this.related, !this.root && !this.repository);
    if (!r) return;
    const next = reported(currentReports(shared(CONTENT), shared(TOOLS_STARTED)), "devbook", r.key, r.has);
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
    if (this.open || this.c4 || this.behaviour) return;
    const area = areaFor((this.related.rows ?? []).map((r) => r.path));
    if (area !== this.area || this.view) this.setArea(area);
  }

  // Picks an area: its list, or its view, takes the body; the area's chapters are read afresh.
  setArea(area, cx = null) {
    Object.assign(this, { area, view: null, menuOpen: false, filterOpen: false, open: null, selection: null, said: null, c4: null, behaviour: null });
    // A read already under way for another area is set aside.
    const reread = area !== this.areaRead;
    if (reread) {
      this.treeAt = 0;
      this.treeSeq++;
    }
    if (!cx) return;
    if (area === "quality") this.openQuality(cx);
    if (reread) this.tick(cx);
    cx.notify();
  }

  // Opens a view of the picked area (navigator.js VIEWS) in place of its list.
  openView(view, cx) {
    Object.assign(this, { view, areaPicked: true, filterOpen: false, open: null, selection: null, said: null, c4: null, fromC4: false });
    openC4Area(this, cx);
    cx.notify();
  }

  // Back from a view to what it was opened over: a C4 view to the chapter, Behaviour or Quality
  // view it was opened over, else a view to its area's list.
  closeView(cx) {
    if (this.blocked(cx)) return;
    if (this.c4 && (this.open || this.view !== "c4")) Object.assign(this, { c4: null, selection: null, said: null });
    else Object.assign(this, { view: null, c4: null, selection: null, said: null, fromC4: false });
    cx.notify();
  }

  // A context's Behaviour row: its view takes the body until the back bar closes it.
  openBehaviour(context, label, cx) {
    this.behaviour = { context, label, root: "features", unfolded: new Set(), rung: null, from: 0, graph: null, problem: null };
    this.behaviourScroll.scroll_to_item(0);
    cx.notify();
    cx.spawn(async (cx) => {
      await this.loadBehaviour(cx);
      cx.notify();
    });
  }

  // Reads the open Behaviour view's graph, again with every tree read. Each read is numbered, so a
  // slow answer never replaces a newer one; a failed one keeps the graph shown and says why.
  async loadBehaviour(cx) {
    const { root, source, listing } = this;
    const { context } = this.behaviour;
    const seq = ++this.behaviourSeq;
    const current = () => this.behaviour?.context === context && this.root === root && this.behaviourSeq === seq;
    const committed = source === "worktree"
      ? (file) => readTextFile(`${root}/${file}`)
      : async (file) => {
        const out = listing?.commit ? await exec("git", ["-C", root, "show", `${listing.commit}:${file}`], { timeout: 10_000 }) : null;
        return out?.code === 0 ? out.stdout : null;
      };
    try {
      const graph = await readBehaviour({
        root, paths: behaviourFilesOf(this.allPaths(), context), read: this.reader(source, root, listing), readCommitted: committed,
        readText: readTextFile, exec, inSlices: (items, work) => inSlices(items, work, cx),
      });
      if (!current()) return;
      this.behaviour = { ...this.behaviour, graph, problem: null };
      this.behaviourRows();
    } catch (e) {
      unexpected("read behaviour", e);
      if (current()) this.behaviour = { ...this.behaviour, problem: failure(e) };
    }
  }

  // The lines the Behaviour view draws. What changes them asks for them first, so a render, which
  // herdr allows the least time, finds them ready.
  behaviourRows() {
    const { graph, root, unfolded, rung } = this.behaviour;
    return graph ? this.kept("behaviour-rows", [graph, root, unfolded, rung], () => rowsOf(graph, { root, unfolded, rung })) : null;
  }

  // The Behaviour view under a bar back to the area's list.
  behaviourBody(t) {
    const b = this.behaviour;
    const change = (patch, cx) => {
      this.behaviour = { ...this.behaviour, ...patch };
      this.behaviourRows();
      cx.notify();
    };
    const guarded = (act) => (...args) => { if (!this.blocked(args.at(-1))) act(...args); };
    const files = behaviourFilesOf(this.allPaths(), b.context).map((path) => ({
      path, name: chapterName(path), notes: this.treeChapter(path)?.openNotes ?? 0, mine: Boolean(this.related?.paths?.has(path)), change: this.related?.changes?.get(path) ?? null,
    }));
    const on = {
      set: guarded((patch, cx) => {
        // Another root, mark or page starts at its top.
        if ("root" in patch || "rung" in patch || "from" in patch) this.behaviourScroll.scroll_to_item(0);
        change("root" in patch || "rung" in patch ? { from: 0, ...patch } : patch, cx);
      }),
      toggle: guarded((id, cx) => {
        const unfolded = new Set(this.behaviour.unfolded);
        if (!unfolded.delete(id)) unfolded.add(id);
        change({ unfolded }, cx);
      }),
      show: guarded((root, ids, cx) => {
        change({ root, rung: null, unfolded: new Set([...this.behaviour.unfolded, ...ids]) }, cx);
        const rows = this.behaviourRows();
        const at = Math.max(0, rows.findIndex((r) => r.id === ids.at(-1)));
        const from = Math.floor(at / LINES) * LINES;
        const shown = { ...this.behaviour, from };
        this.behaviour = shown;
        this.behaviourScroll.scroll_to_item(at - from);
        // Shown at the pane's foot it would hide what it holds: a few lines past it come in too.
        cx.timer.after(60, (cx) => { if (this.behaviour !== shown) return; this.behaviourScroll.scroll_to_item(Math.min(at - from + 5, Math.min(LINES, rows.length - from) - 1)); cx.notify(); });
      }),
      openFile: guarded((path, cx) => this.openChapter(path, cx)),
      openRule: guarded((path, anchor, cx) => this.openClaim({ path, anchor }, cx)),
    };
    const back = placeLabel(this.area);
    return v_flex().id("devbook-behaviour").flex_1().min_h(0)
      .child(this.backTo(t, back, `Back to the ${back} list`, `${b.label} · Behaviour`, null, (cx) => { if (!this.blocked(cx)) { this.behaviour = null; cx.notify(); } }))
      .child(behaviourPane(t, b, this.behaviourRows(), files, on, this.behaviourScroll));
  }

  // The Quality area: the proof per boundary from the evidence branch's trace (./quality-proof.js),
  // read from the session's checkout, held per commit by readProof.
  openQuality(cx) {
    cx.spawn(async (cx) => {
      await this.loadQuality(cx);
    });
  }

  // The bounded contexts, as their folders under domain/ name them.
  contextsOf() {
    return [...new Set(this.allPaths().map((p) => /^\.devbook\/domain\/([^/]+)\//.exec(p)?.[1]).filter(Boolean))];
  }

  // Reads the proof for this.root; readProof holds the trace per evidence commit. A read under way
  // is not begun twice, and only the latest one begun writes its answer.
  async loadQuality(cx) {
    const root = this.root;
    const begun = beginProofRead(this.proof, root, Date.now(), STUCK_MS);
    if (!begun) return;
    this.proof = begun;
    cx.notify();
    const latest = () => this.root === root && this.proof?.root === root && this.proof.loadingSince === begun.loadingSince;
    try {
      if (!root) throw new Error("This session has no git checkout to read the evidence branch from.");
      const answer = await readProof(root, exec, { readText: readTextFile });
      if (!latest()) return;
      const reading = await proofReading(answer, (items, work) => inSlices(items, work, cx));
      if (!latest()) return;
      this.proof = { ...this.proof, reading: withContexts(reading, this.contextsOf()), reason: answer?.trace ? null : answer?.reason ?? "No trace on the evidence branch.", loadingSince: null };
    } catch (e) {
      unexpected("read proof", e);
      if (latest()) this.proof = { ...this.proof, reason: failure(e), loadingSince: null };
    }
    cx.notify();
  }

  // The open chapter read again, with its change lines.
  async markOpen() {
    const open = this.open;
    if (!open || open.markdown === null) return;
    const { root, repository } = this;
    const markdown = (await this.reader()(open.path).catch(() => null)) ?? open.markdown;
    const { headings: changedHere, base } = await this.changedHere(this.root, open.path, markdown);
    const record = await this.recordFacts(open.path, markdown);
    const diagrams = await this.diagramFacts(open.path, markdown);
    const model = chapterOf(open.path, markdown);
    await this.readyLinks(model, markdown, base);
    const meta = await this.readMeta(model, markdown);
    const lines = await this.readLines(markdown, base);
    if (this.open?.path !== open.path || this.root !== root || this.repository !== repository) return;
    // A selection's range is the body's: once the title or meta above it changed length, it no
    // longer points at the words the reader chose. A selection in one block of the arc42 view, or in
    // one run of Markdown between diagrams or meta rows, holds while that text still stands at its
    // offset; one in an undivided body goes once a meta block or a change line divides it.
    const sel = this.selection?.path === open.path ? this.selection : null;
    if (sel && (typeof sel.block === "string"
      ? markdown.slice(sel.offset, sel.offset + sel.block.length) !== sel.block
      : bodyStart(markdown) !== sel.offset || meta.some((b) => b.start >= sel.offset)
        || (changeRuns(markdown.slice(sel.offset), sel.offset, lines.blocks)?.length ?? 1) > 1)) this.selection = null;
    this.open = { ...this.open, markdown, changedHere, base, record, diagrams, model, meta, ...lines };
  }

  // The open notes on each section of a chapter: Map slug → count (./section-notes.js).
  sectionNotesOf(path) {
    return sectionNoteCounts(this.openNotes(), [path]);
  }

  // A decision or debt record's merge-base copy (./adr-artboard.js), the
  // quality chapter's journeys and test references (./quality-artboard.js), a model chapter's
  // invariants pages (./model-artboard.js); null for any other.
  recordFacts(path, markdown) {
    const { root, related } = this;
    const worktree = this.source === "worktree" ? root : null;
    // A record's touches reach across areas (./adr-artboard.js): every chapter is read for them.
    const facts = recordOf(path)
      ? this.allModels(null).then(() => readRecordFacts({ root: worktree, related, path, markdown, pause: () => (this.sleep ? this.sleep(0) : Promise.resolve()) }))
      : isModelChapter(chapterOf(path, markdown))
        ? readModelFacts({ read: this.reader(), path, markdown })
        : this.allModels(null).then((models) => readQualityFacts({ root: worktree, models, path, markdown }));
    return facts.catch((e) => (unexpected("read record facts", e), null));
  }

  // The diagram blocks of the open chapter's context, for DIAGRAMS IN THIS CONTEXT; null for a
  // chapter that draws no diagram, so no other chapter is read for it.
  diagramFacts(path, markdown) {
    if (hasOwnView(path) || !hasDrawnBlock(markdown, { model: isModelChapter(chapterOf(path, markdown)) })) return Promise.resolve(null);
    const root = this.source === "worktree" ? this.root : null;
    const slices = (items, work) => inSlices(items, work, this.sleep ? { sleep: this.sleep } : null);
    return readDiagramFacts({ root, paths: this.allPaths(), path, markdown, inSlices: slices }).catch((e) => (unexpected("read diagram facts", e), null));
  }

  // The session's Claude id and what its transcript says, read a new part at a time; null when its
  // terminal is gone.
  async readSession() {
    const terminal = terminals().find((t) => t.address === this.session);
    return terminal ? this.sessions.read(terminal, this.cwdOf(this.session), this.sleep ? () => this.sleep(0) : undefined) : null;
  }

  // The chapters related to the session, each with its reasons.
  async readRelated() {
    const { root, repository, kind } = this;
    const name = agents().find((a) => a.address === this.session)?.title || (root ? baseName(root) : null);
    // Every chapter path, not only the picked area's: a session relates to chapters of any area.
    const paths = this.allPaths();
    if (kind.kind === "manager") return this.rowsOf({ kind, name, rows: managerChapters(paths) });
    const s = await this.readSession();
    if (s?.address === this.session) this.mine = s;
    const entry = entryOf(s?.facts);
    const { base, changed, added, renamed, c4 } = kind.kind === "plan" ? await this.readPlanChanged(root, kind.slug) : await this.readChanged(root);
    const noted = this.sessionNotes().filter((n) => n.state !== "resolved").map((n) => n.path);
    const rows = relatedChapters({ references: entry?.devbookReferences ?? [], changed, noted, paths });
    return this.rowsOf({ kind, name, rows, sessionId: s?.sessionId ?? null, entryTitle: entry?.title ?? null, entry, changed, added, renamed, base, c4 });
  }

  // Every chapter path, the picked area's or not.
  allPaths() {
    return this.paths ?? [];
  }

  // The chapter models known: every chapter once allModels read them, else the picked area's.
  knownModels() {
    return this.everything ?? this.local ?? [];
  }

  // The related list's state from its rows ([{ path, reasons }]), each row named and given its kind.
  rowsOf({ kind, name, rows, sessionId = null, entryTitle = null, entry = null, changed = [], added = [], renamed = new Map(), base = null, c4 = false, problem = null }) {
    const models = new Map(this.knownModels().map((c) => [c.path, c]));
    const named = rows.map((r) => {
      const model = models.get(r.path) ?? { path: r.path, folder: folderOf(r.path)?.key ?? null, meta: null };
      return { ...r, name: chapterName(r.path), kind: kindOf(model) };
    });
    return {
      session: kind.kind, sessionId, name, entryTitle, entry, rows: named, paths: new Set(named.map((r) => r.path)),
      changed: new Set(changed), changes: chapterChanges(changed, added), renamed, base, c4, problem,
    };
  }

  // A plan's changed chapters, on the remote: what its integration branch changes since it left the
  // default branch, and what each open entry branch changes against the integration branch. The
  // branch names follow the checkout's .devbook/backlog-tools.json; the merge base and renames are
  // the integration branch's.
  async readPlanChanged(root, slug) {
    const none = { base: null, changed: [], added: [], renamed: new Map() };
    if (!root || !slug) return none;
    const git = (args) => exec("git", ["-C", root, "-c", "core.quotePath=false", ...args], { timeout: 20_000 }).catch(() => null);
    const [refs, conventions] = await Promise.all([
      git(["for-each-ref", "--format=%(refname:short)", "refs/remotes/origin"]),
      readTextFile(`${root}/.devbook/backlog-tools.json`).catch(() => null),
    ]);
    const { plan, entries } = planBranches(refs?.code === 0 ? refs.stdout : "", conventions, slug);
    if (!plan) return none;
    const merged = await git(["merge-base", plan, await defaultTarget(root)]);
    const base = merged?.code === 0 ? merged.stdout.trim() || null : null;
    const [diff, ...entryDiffs] = await Promise.all([
      base ? git(["diff", "--name-status", "-M", base, plan, "--", ".devbook"]) : null,
      ...entries.map((e) => git(["diff", "--name-status", "-M", `${plan}...${e}`, "--", ".devbook"])),
    ]);
    const { paths, added, renamed } = diffChanges(diff?.code === 0 ? diff.stdout : "");
    const fromEntries = entryDiffs.map((d) => diffChanges(d?.code === 0 ? d.stdout : ""));
    const all = [...paths, ...fromEntries.flatMap((d) => d.paths)];
    return { base, changed: changedChapters(all.join("\n")), added: [...added, ...fromEntries.flatMap((d) => d.added)], renamed, c4: all.some(isC4Source) };
  }

  // The chapter files the worktree changes against where it left the default branch, committed or
  // not, untracked ones too; and that merge base, for the headings a chapter changes.
  async readChanged(root) {
    if (!root) return { base: null, changed: [], added: [], renamed: new Map() };
    const git = (args) => exec("git", ["-C", root, "-c", "core.quotePath=false", ...args], { timeout: 20_000 }).catch(() => null);
    const base = await this.defaultBase(root, git);
    const [diff, others] = await Promise.all([
      base ? git(["diff", "--name-status", "-M", base, "--", ".devbook"]) : null,
      git(["ls-files", "--others", "--exclude-standard", "--", ".devbook"]),
    ]);
    const { paths, added, renamed } = diffChanges(diff?.code === 0 ? diff.stdout : "");
    const untracked = others?.code === 0 ? others.stdout.split(/\r?\n/).filter(Boolean) : [];
    return {
      base, changed: changedChapters(paths.join("\n"), untracked.join("\n")), added: [...added, ...untracked], renamed,
      c4: [...paths, ...untracked].some(isC4Source),
    };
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
    const read = this.reader();
    const current = () => this.repository === repository && this.root === root && this.source === source && this.open?.path === path;
    this.open = { path, markdown: null };
    this.selection = null;
    this.said = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const text = await read(path);
        if (text === null) throw new Error(`${path} could not be read${source === "worktree" ? "" : ` from ${this.listing?.ref ?? "the default branch"}`}.`);
        const { headings: changedHere, base } = await this.changedHere(root, path, text);
        const record = await this.recordFacts(path, text);
        const diagrams = await this.diagramFacts(path, text);
        const model = chapterOf(path, text);
        // A chapter of another area than the one read gets its delivery states here.
        if (current() && !this.delivery.has(path) && this.deliveryOf?.root === root) {
          this.delivery = new Map(this.delivery).set(path, chapterDelivery(path, text, this.deliveryOf.context, model.headings));
        }
        await this.readyLinks(model, text, base);
        const meta = await this.readMeta(model, text);
        const lines = await this.readLines(text, base);
        if (current()) this.open = { path, markdown: text, changedHere, base, record, diagrams, model, meta, ...lines };
      } catch (e) {
        unexpected("open chapter", e);
        if (current()) this.open = { path, markdown: null, error: failure(e) };
      }
      cx.notify();
    });
  }

  // The headings the session's worktree added or renamed in a chapter and its merge-base copy
  // (./default-copy.js), judged from the worktree itself: its text against where HEAD left the
  // default branch, committed, uncommitted or unpushed alike. This session's Changed is not asked —
  // a plan session's counts its pushed branches only, and it is empty while it reloads. A chapter
  // read from the default branch (a project manager's, or a worktree with no .devbook) is not
  // checked.
  async changedHere(root, path, markdown) {
    if (!root || this.source !== "worktree") return defaultCopy();
    const git = (args) => exec("git", ["-C", root, "-c", "core.quotePath=false", ...args], { timeout: 10_000 }).catch(() => null);
    const base = await this.defaultBase(root, git);
    if (!base) return defaultCopy();
    const show = async (p) => {
      const out = await git(["show", `${base}:${p}`]);
      return out?.code === 0 ? out.stdout : null;
    };
    let shown = await show(path);
    if (shown === null) {
      // Not there at its path: a chapter renamed on the branch is there at its old one.
      const diff = await git(["diff", "--name-status", "-M", base, "--", ".devbook"]);
      const from = diffChanges(diff?.code === 0 ? diff.stdout : "").renamed.get(path);
      if (from) shown = await show(from);
    }
    return defaultCopy({ markdown, base, shown });
  }

  // Where the worktree's HEAD left the default branch, remembered per worktree and HEAD commit for
  // TREE_MS: a pull or rebase moves HEAD and so reads it afresh.
  async defaultBase(root, git) {
    const at = await git(["rev-parse", "HEAD"]);
    const commit = at?.code === 0 ? at.stdout.trim() : null;
    const kept = this.mergeBase;
    if (commit && kept?.root === root && kept.commit === commit && Date.now() - kept.at < TREE_MS) return kept.base;
    const merged = await git(["merge-base", "HEAD", await defaultTarget(root)]);
    const base = merged?.code === 0 ? merged.stdout.trim() || null : null;
    this.mergeBase = { root, commit, base, at: Date.now() };
    return base;
  }

  // The section a note on the selection is left on: { section, heading }, both null for the chapter.
  sectionOf(sel) {
    // The selection's range is the body's, which starts after the title and meta the header draws.
    const range = sel.range ? { start: sel.range.start + sel.offset, end: sel.range.end + sel.offset } : null;
    return noteSection(this.open.markdown, range);
  }

  // Save note: keeps the note for the session followed, through change-notes.mjs, and tells both
  // tabs to read the list again (NOTES_CHANGED).
  saveNote(cx) {
    const sel = this.selection;
    const body = this.note.value().trim();
    if (!sel || !body || this.posting || !this.open?.markdown || !this.session || !this.root) return;
    this.posting = true;
    this.said = null;
    cx.notify();
    const session = this.noteSession();
    const { section, heading } = this.sectionOf(sel);
    cx.spawn(async (cx) => {
      try {
        const git = (args) => exec("git", ["-C", session.root, ...args], { timeout: 10_000 }).catch(() => null);
        const [branch, commit] = await Promise.all([git(["branch", "--show-current"]), git(["rev-parse", "HEAD"])]);
        const head = { branch: branch?.code === 0 ? branch.stdout.trim() : null, commit: commit?.code === 0 ? commit.stdout.trim() : null };
        const args = chapterArgs({ session, path: sel.path, section, heading, quote: sel.text, body, head });
        const r = await exec("node", [scriptOf(appHome()), ...args, "--app-home", appHome()], { timeout: 20_000 });
        if (r.code !== 0) throw new Error(r.stderr.trim() || `exit ${r.code}`);
        this.note.set_value("");
        this.selection = null;
        this.said = { ok: true, text: "Note saved: Send to session, in the notes bar, tells the session." };
        setShared(NOTES_CHANGED, Date.now());
      } catch (e) {
        unexpected("save note", e);
        this.said = { ok: false, text: `Not saved: ${failure(e)}` };
      } finally {
        this.posting = false;
        cx.notify();
      }
    });
  }

  // Send to session: types where the note is into the session followed, through `hc send`, which
  // waits for a person's unfinished draft and refuses a session blocked on a question; then marks it
  // sent.
  send(note, cx) {
    const terminal = this.session;
    if (this.sending || !terminal) return;
    this.sending = note.id;
    this.sendError = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const r = await hc(["send", terminal, deliveryText(note, appHome())]);
        if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().split("\n", 1)[0] || "The session could not be reached.");
        const kept = await exec("node", [scriptOf(appHome()), "sent", "--id", note.id, "--app-home", appHome()], { timeout: 20_000 }).catch((e) => ({ code: 1, stderr: failure(e) }));
        if (kept.code !== 0) this.sendError = `Sent, but not marked as sent: ${kept.stderr.trim()}`;
        setShared(NOTES_CHANGED, Date.now());
      } catch (e) {
        unexpected("send note", e);
        this.sendError = `Not sent: ${failure(e)}`;
      } finally {
        this.sending = null;
        cx.notify();
      }
    });
  }

  // The notes bar over the footer: the chapter notes left for the session followed, each with Send
  // to session until it is sent, then Sent or Resolved; a click on a note's place opens its chapter.
  // Nothing while it has none.
  notesBar(t) {
    const notes = this.sessionNotes();
    if (!notes.length && !this.notesError && !this.sendError) return div();
    const done = (n) => n.state === "resolved" || n.sentAt;
    const where = (n) => `${chapterName(n.path)}${n.heading ? ` § ${n.heading}` : ""}`;
    return v_flex().id("devbook-notes").flex_none().max_h(220).px(10).pt(6).pb(8).gap(6).border_t(1).border_color(t.border)
      .child(div().id("devbook-notes-list").flex_none().max_h(170).overflow_y_scroll().child(v_flex().gap(6).children(notes.map((n) =>
        v_flex().id(`devbook-note-${n.id}`).flex_none().p(9).gap(6).rounded(8).bg(t.chrome).border(1).border_color(done(n) ? t.border : t.accent)
          .child(div().text_size(12.5).child(n.body))
          .child(h_flex().gap(8).items_center()
            .child(div().id(`devbook-note-where-${n.id}`).flex_1().min_w(0).truncate().text_size(11).text_color(t.muted)
              .cursor_pointer().hover((s) => s.text_color(t.foreground)).tooltip(n.path)
              .on_click((_e, cx) => { if (!this.blocked(cx)) this.openChapter(n.path, cx); })
              .child(`Note · ${where(n)}`))
            .child(done(n)
              ? div().flex_none().text_size(11).text_color(n.state === "resolved" ? t.successText : t.muted).child(n.state === "resolved" ? "Resolved" : "Sent")
              : this.button(t, `devbook-send-${n.id}`, this.sending === n.id ? "Sending…" : "Send to session", true, !this.sending, (cx) => this.send(n, cx))))))))
      .child(div().text_size(11).text_color(this.notesError || this.sendError ? t.errorText : t.muted).truncate()
        .child(this.notesError ?? this.sendError ?? countText(notes)));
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
    return nav?.areas ?? AREAS.map((a) => ({ ...a, glyph: areaGlyphOf(a.key), count: null, selected: a.key === this.area }));
  }

  // The one 40 px bar (design artboard Compact): the area menu's button with the picked area and
  // its count, the search, and the delivery-state filter's button, badged with the states off. A
  // Popup, unlike an absolute element, keeps the pointer from the rows its menu covers; the gap
  // above a menu is padding, since a margin falls outside what the Popup blocks.
  topBar(t, nav) {
    const picked = this.areas(nav).find((a) => a.selected) ?? this.areas(nav)[0];
    const list = !this.view && !this.c4 && !isViewArea(this.area);
    return h_flex().id("devbook-bar").flex_none().h(40).px(10).gap(6).items_center().border_b(1).border_color(t.border)
      .child(Popup.new("area-menu-popup", h_flex().id("area-menu-button").flex_none().h(28).px(10).gap(6).items_center().rounded(6).border(1).border_color(colors.primary)
        .cursor_pointer().hover((s) => s.bg(t.hover))
        .tooltip("Pick the area: only its chapters are read")
        .on_click((_e, cx) => { this.menuOpen = !this.menuOpen; this.filterOpen = false; this.closePicker(); cx.notify(); })
        .when(Boolean(picked.glyph), (el) => el.child(svg(picked.glyph).size(GLYPH_SIZE).flex_none()))
        .child(div().font_semibold().text_size(12).child(picked.label))
        .when(picked.count !== null && picked.count !== undefined, (el) => el.child(div().text_size(11).text_color(t.muted).child(String(picked.count))))
        .child(svg(`mods/backlog-devbook/chevron-${this.menuOpen ? "up" : "down"}.svg`).size(10).flex_none()))
        .flex_none().anchor("top_left").when(this.menuOpen, (el) => el.content(div().pt(12).child(this.areaMenu(t, nav)))))
      .child(div().flex_1().min_w(0).h(28).px(8).flex().items_center().rounded(6).border(1).border_color(t.strong).bg(t.chrome)
        .when(!list, (el) => el.opacity(0.5))
        .child(Input.new(this.search).flex_1().text_size(12)))
      .when(list, (el) => el.child(Popup.new("state-filter-popup", h_flex().id("state-filter-button").relative().flex_none().size(28).items_center().justify_center().rounded(6)
        .border(1).border_color(this.filterOpen ? colors.primary : t.strong).cursor_pointer().hover((s) => s.bg(t.hover))
        .tooltip("Show or hide chapters by delivery state")
        .on_click((_e, cx) => { this.filterOpen = !this.filterOpen; this.menuOpen = false; cx.notify(); })
        .child(svg("mods/backlog-devbook/filter.svg").size(14))
        .when(this.off.size > 0, (el) => el.child(div().id("state-filter-badge").absolute().top(-5).right(-5).min_w(14).h(14).px(3).rounded(7)
          .flex().items_center().justify_center().bg(tones.drift).text_color(colors.textInverse).text_size(9).font_semibold()
          .child(String(this.off.size)))))
        .flex_none().anchor("top_right").when(this.filterOpen, (p) => p.content(div().pt(12).child(this.stateFilter(t, nav))))));
  }

  // The area menu, under its button: each area with its count.
  areaMenu(t, nav) {
    const menu = v_flex().id("area-menu").w(240).p(4).gap(1).rounded(8).bg(t.chrome)
      .border(1).border_color(t.strong).shadow_lg();
    for (const a of this.areas(nav)) {
      menu.child(withLine(h_flex().id(`area-${a.key}`), `area-${a.key}`, a.change).h(30).px(8).gap(8).items_center().rounded(5).cursor_pointer()
        .when(a.selected, (el) => el.bg(t.selected))
        .when(!a.selected, (el) => el.hover((s) => s.bg(t.hover)))
        .on_click((_e, cx) => { this.areaPicked = true; this.setArea(a.key, cx); })
        .child(div().w(GLYPH_SIZE).flex_none().text_color(t.muted).when(Boolean(a.glyph), (el) => el.child(svg(a.glyph).size(GLYPH_SIZE))))
        .child(div().flex_1().text_size(12).child(a.label))
        .when(a.count !== null && a.count !== undefined, (el) => el.child(div().w(30).text_size(11).text_color(t.muted).text_right().child(String(a.count)))));
    }
    return menu.child(div().mt(3).pt(6).px(8).pb(2).border_t(1).border_color(t.border).text_size(11).text_color(t.muted)
      .child("Counts come from the file list. Only the picked area is read."));
  }

  // The delivery-state toggles, under the filter button.
  stateFilter(t, nav) {
    const box = v_flex().id("state-filter").w(200).p(8).gap(2).rounded(8).bg(t.chrome)
      .border(1).border_color(t.strong).shadow_lg()
      .child(div().px(4).pb(4).text_size(11).text_color(t.muted).child("Show"));
    for (const s of nav?.states ?? []) {
      box.child(h_flex().id(`state-${s.key}`).h(28).px(6).gap(8).items_center().rounded(5).cursor_pointer().text_size(12)
        .text_color(s.on ? t.foreground : t.dim)
        .when(!s.on, (el) => el.line_through())
        .hover((x) => x.bg(t.hover))
        .on_click((_e, cx) => { if (s.on) this.off.add(s.key); else this.off.delete(s.key); cx.notify(); })
        .child(div().w(8).h(8).rounded(2).bg(s.on ? tones[s.key] : tones.off))
        .child(div().flex_1().child(s.label))
        .child(String(s.count)));
    }
    return box;
  }

  navigator() {
    const related = this.related?.paths ?? null;
    const inputs = [this.chapters, this.delivery, this.search.value(), this.area, this.counts, [...this.off].join("|"), [...this.collapsed].join("|"), related, this.only, this.related];
    return this.kept("navigator", inputs, () => navigatorOf(this.chapters, {
      delivery: this.delivery, query: this.search.value(), area: this.area, counts: this.counts, off: this.off, collapsed: this.collapsed,
      related, only: this.only && related !== null, changes: this.related?.changes, c4Change: this.related?.c4 ? "changed" : null,
    }));
  }

  // `work()`'s answer, kept under `name` while `inputs` are the same: what a render draws from but
  // need not work out each time, within the one script turn herdr gives it.
  kept(name, inputs, work) {
    const held = this.keptBy.get(name);
    if (held && held.inputs.length === inputs.length && held.inputs.every((x, i) => x === inputs[i])) return held.value;
    const value = work();
    this.keptBy.set(name, { inputs, value });
    return value;
  }

  // The LINKS row's chips for a chapter's model (./reading-header.js linksOf).
  linkChips(model) {
    const entries = [...this.openEntries(), ...(this.related?.entry ? [this.related.entry] : [])];
    const models = this.knownModels();
    return this.kept("links", [model, models, JSON.stringify(entries)], () => linksOf(model, { models, entries }));
  }

  // Works the LINKS row, a requirements or invariants chapter's rules, an arc42 chapter's
  // sections and blocks, and its diagrams, out on script turns of their own, ahead of the render
  // that first draws them.
  async readyLinks(model, markdown, base) {
    const pause = async () => { if (this.sleep) await this.sleep(0); };
    await pause();
    if (ruleKindOf(model)) {
      readyRules(model, markdown);
      await pause();
    }
    await readyArc42(this, model.path, markdown, pause);
    await readyDiagrams(model, markdown, base, pause);
    this.linkChips(model);
    await pause();
  }

  // The chapter's meta blocks (./section-meta.js), read on a script turn of their own: a long
  // requirements chapter has more than one render may parse.
  async readMeta(model, markdown) {
    if (this.sleep) await this.sleep(0);
    return sectionMetaOf(model.path, markdown, model.headings);
  }

  // What the change lines are drawn from: { blocks, sections } (./change-lines.js), each on a script
  // turn of its own.
  async readLines(markdown, base) {
    if (this.sleep) await this.sleep(0);
    const blocks = changedBlocks(markdown, base);
    if (this.sleep && blocks.length) await this.sleep(0);
    return { blocks, sections: sectionChanges(markdown, blocks) };
  }

  // What the session's worktree did to a part of the open chapter: by its offsets; by its text, from
  // its first line to its last, null for one the chapter does not hold; and to a section, by its anchor.
  changeAt(from, to) {
    return changeIn(this.open?.blocks, from, to);
  }

  changeOf(text) {
    const markdown = this.open?.markdown ?? "";
    const lines = String(text ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
    const from = lines.length ? markdown.indexOf(lines[0]) : -1;
    return from < 0 ? null : this.changeAt(from, Math.max(from, markdown.indexOf(lines.at(-1), from)) + 1);
  }

  sectionChange(anchor) {
    return this.open?.sections?.get(anchor) ?? null;
  }

  // The picked area's chapters, filling the body; its scrollbar always shown.
  tree(t, nav) {
    const list = v_flex().id("devbook-tree").flex_1().min_h(0).gap(1).p(6).overflow_y_scrollbar().mode("always");
    if (this.source && this.areaRead !== this.area) {
      const label = placeLabel(this.area);
      return list.child(div().px(6).text_size(12).text_color(t.muted).child(`Reading the ${label} chapters…`));
    }
    if (!this.chapters) return list.child(div().px(6).text_size(12).text_color(t.muted).child(this.problem ?? "Reading the devbook…"));
    if (this.problem) list.child(div().px(6).text_size(12).text_color(t.muted).child(this.problem));
    const query = this.search.value().trim();
    for (const r of nav.rows.filter((x) => x.view)) list.child(this.viewRow(t, r));
    const rows = nav.rows.filter((x) => !x.view);
    if (rows.length === 0) {
      const why = query || this.only ? "No chapter matches." : this.off.size ? "No chapter in this area and these states." : "No chapter in this area.";
      return list.child(div().px(6).text_size(12).text_color(t.muted).child(why));
    }
    for (const r of rows) {
      const indent = 8 + r.depth * 18;
      if (r.group) {
        list.child(withLine(h_flex().id(`group-${r.key}`), `group-${r.key}`, r.change).gap(8).h(26).pl(indent).pr(8).items_center().rounded(4).cursor_pointer()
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
      list.child(withLine(h_flex().id(`chapter-${r.key}`), `chapter-${r.key}`, r.change).gap(8).h(26).pl(indent).pr(8).items_center().rounded(4).cursor_pointer()
        .when(on, (el) => el.bg(t.selected))
        .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
        .tooltip(r.path ?? "Features, requirements with their proof, and journeys, as one graph")
        .on_click((_e, cx) => {
          if (this.blocked(cx)) return;
          if (r.behaviour) this.openBehaviour(r.behaviour, r.context, cx); else this.openChapter(r.path, cx);
        })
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

  // A view's row at the top of its area's list, marked as one.
  viewRow(t, r) {
    return withLine(h_flex().id(`view-${r.view}`), `view-${r.view}`, r.change).gap(8).h(26).pl(8).pr(8).items_center().rounded(4).cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .tooltip(`Open the ${r.label} view`)
      .on_click((_e, cx) => { if (!this.blocked(cx)) this.openView(r.view, cx); })
      .child(div().w(10).flex_none())
      .child(div().flex_1().truncate().font_weight(fontWeight.semibold).child(r.label))
      .child(div().flex_none().text_size(11).text_color(t.dim).child("view"));
  }

  // The 7 px teal mark of a related chapter, and of each folder holding one.
  mineDot() {
    return div().size(7).rounded_full().bg(RELATED_COLOUR);
  }

  chip(reason) {
    return div().px(7).h(18).flex().items_center().rounded(9).border(1).border_color(reason.colour)
      .text_size(11).text_color(reason.colour).child(reason.label);
  }

  // "This session": a 30 px strip — the line and how many of the related chapters are in the picked
  // area — that unfolds into one row per chapter of that area with a chip per reason.
  sessionList(t) {
    const r = this.related;
    const line = sessionLine(r?.name ?? null, r?.entryTitle ?? null);
    const total = r?.rows?.length ?? 0;
    const { rows: shown, elsewhere } = relatedIn(r?.rows, this.area);
    const count = `${shown.length === total ? "" : `${shown.length} of `}${total} chapter${total === 1 ? "" : "s"}`;
    const strip = [line, r ? count : null].filter(Boolean).join(" · ");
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
    if (!r) return quiet(this.problem && !this.chapters ? this.problem : "Reading what relates to this session…");
    if (r.problem && !r.rows?.length) return quiet(r.problem);
    if (r.problem && r.rows?.length) section.child(div().px(8).text_size(12).text_color(t.muted).child(`${r.problem} This list may be out of date.`));
    if (!r.rows.length && r.session === "manager") return quiet("This repository's devbook has no arc42 chapter 1, 2 or 10 for the project manager to read.");
    if (!r.rows.length && r.session === "plan") return quiet("Nothing in the devbook changes on the plan's branch or its entries' yet.");
    if (!r.rows.length) return quiet(r.sessionId ? "Nothing in the devbook relates to this session yet." : "No Claude session found in this terminal: only its changes count.");
    if (!shown.length) {
      const label = placeLabel(this.area);
      return quiet(`Nothing under ${label} relates to this session${elsewhere.length ? `: ${elsewhere.map((e) => `${e.count} in ${e.label}`).join(", ")}` : ""}.`);
    }
    const rows = v_flex().id("devbook-session-rows").gap(1).max_h(168).overflow_y_scrollbar().mode("always");
    const models = new Map(this.knownModels().map((c) => [c.path, c]));
    for (const row of shown) {
      const on = this.open?.path === row.path;
      // The chapter's sync verdict as a dot, the header badge's ink; none when it has no verdict.
      const verdict = rowVerdict(this.verdicts, row.path, models.get(row.path) ?? null);
      rows.child(withLine(h_flex().id(`session-${row.path}`), `session-${row.path}`, r.changes?.get(row.path)).gap(8).h(26).px(8).items_center().rounded(4).cursor_pointer()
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
    const { heading } = this.sectionOf(sel);
    const box = v_flex().gap(8).p(10).rounded(8).bg(t.chrome).border(1).border_color(t.accent)
      .child(div().text_size(12).text_color(t.muted).truncate().child(`Note for the session on “${sel.text}”`))
      .child(div().id("note-section").text_size(12).text_color(t.muted).truncate()
        .child(heading ? `On the section “${heading}”` : "On the chapter as a whole"))
      .child(div().rounded(6).border(1).border_color(t.strong).bg(t.background).p(6).child(Textarea.new(this.note)))
      .child(h_flex().gap(8).items_center()
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.muted).child("Kept on this computer, outside the repository"))
        .child(this.button(t, "note-cancel", "Cancel", false, !this.posting, (cx) => { this.selection = null; this.note.set_value(""); cx.notify(); }))
        .child(this.button(t, "note-post", this.posting ? "Saving…" : "Save note", true, !this.posting, (cx) => this.saveNote(cx))));
    return box;
  }

  // The body under the bar and the strip: the C4 view, the open chapter or a Behaviour view,
  // each under a back bar, or the Quality proof or the picked area's list — one at a time, so each
  // has the panel's height.
  content(t, nav) {
    if (this.c4) return this.viewBody(t, c4Pane(this, t));
    if (this.open) return v_flex().id("devbook-reading").flex_1().min_h(0).child(this.backBar(t)).child(this.chapter(t));
    if (this.behaviour) return this.behaviourBody(t);
    if (this.area === "quality") return this.qualityBody(t);
    if (this.view === "c4") {
      return this.viewBody(t, v_flex().flex_1().min_h(0).p(14).gap(10).child(div().text_size(12).text_color(t.muted).child("The C4 view is closed."))
        .child(this.button(t, "c4-reopen", "Open the C4 view", true, true, (cx) => openC4Area(this, cx))));
    }
    return this.tree(t, nav);
  }

  // What lies under an open chapter or C4 view, as a back button's [label, tooltip]: the Behaviour
  // view, else the area's view or list.
  underneath() {
    if (this.behaviour) return ["Behaviour", `Back to ${this.behaviour.label}'s Behaviour view`];
    const label = placeLabel(this.area, this.view);
    return [label, `Back to the ${label} ${this.view || isViewArea(this.area) ? "view" : "list"}`];
  }

  // The C4 view under its back bar, which names what closeView returns to.
  viewBody(t, body) {
    const area = placeLabel(this.area);
    const chapter = this.open ? chapterName(this.open.path) : null;
    const [label, tooltip] = this.c4 && chapter ? [chapter, `Back to the ${chapter} chapter`]
      : this.view === "c4" ? [area, `Back to the ${area} list`] : this.underneath();
    return v_flex().id("devbook-view").flex_1().min_h(0)
      .child(this.backTo(t, label, tooltip, "C4", null, (cx) => this.closeView(cx)))
      .child(body);
  }

  // Over an open chapter: back to the list or view it was opened from, and the chapter's name.
  backBar(t) {
    const [label, tooltip] = this.fromC4 ? ["C4", "Back to the C4 view"] : this.underneath();
    const path = this.open.path;
    return this.backTo(t, label, tooltip, chapterName(path), path, (cx) => this.closeChapter(cx));
  }

  // The 30 px bar over a view: a button back, and what is shown.
  backTo(t, label, tooltip, title, path, onBack) {
    return h_flex().id("devbook-back-bar").flex_none().h(30).px(10).gap(8).items_center().border_b(1).border_color(t.border)
      .child(h_flex().id("devbook-back").flex_none().h(24).px(8).gap(4).items_center().rounded(5).border(1).border_color(t.strong)
        .cursor_pointer().hover((s) => s.bg(t.hover))
        .tooltip(tooltip)
        .on_click((_e, cx) => onBack(cx))
        .child(svg("mods/backlog-devbook/chevron-left.svg").size(10))
        .child(div().text_size(12).child(label)))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.muted).when(Boolean(path), (el) => el.tooltip(path)).child(title));
  }

  closeChapter(cx) {
    if (this.blocked(cx)) return;
    const back = this.view === "c4" || this.fromC4;
    Object.assign(this, { open: null, selection: null, said: null, diagramFocus: null, fromC4: false });
    if (back) openC4Area(this, cx);
    cx.notify();
  }

  // A press beside an open menu only closes it.
  blocked(cx) {
    if (!this.menuOpen && !this.filterOpen && !this.proof?.pickOpen) return false;
    this.menuOpen = false;
    this.filterOpen = false;
    this.closePicker();
    cx.notify();
    return true;
  }

  closePicker() {
    if (this.proof?.pickOpen) this.proof = { ...this.proof, pickOpen: false };
  }

  // The Quality view: a boundary picker over the proof pane (./quality-proof-pane.js).
  qualityBody(t) {
    const p = this.proof;
    if (!p || p.root !== this.root) return v_flex().flex_1().min_h(0).p(14).child(div().text_size(12).text_color(t.muted).child("Reading the claims and their proof…"));
    const boundaries = p.reading?.boundaries ?? [];
    const picked = boundaries.find((b) => b.key === p.selected) ?? boundaries.find((b) => b.key === p.reading?.opening) ?? boundaries[0] ?? null;
    const body = v_flex().id("devbook-quality").flex_1().min_h(0);
    if (picked) {
      body.child(h_flex().id("quality-boundary-bar").flex_none().h(36).px(10).gap(8).items_center().border_b(1).border_color(t.border)
        .child(div().text_size(12).text_color(t.muted).child("Boundary"))
        .child(Popup.new("quality-boundary-popup", h_flex().id("quality-boundary-button").w_full().min_w(0).h(26).px(10).gap(8).items_center().rounded(6).border(1).border_color(t.strong)
          .cursor_pointer().hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => { if (!p.pickOpen && this.blocked(cx)) return; this.proof = { ...this.proof, pickOpen: !p.pickOpen }; cx.notify(); })
          .child(div().flex_1().min_w(0).truncate().font_semibold().text_size(12).child(picked.label))
          .when(picked.blockingCount > 0, (el) => el.child(this.count(t, picked.blockingCount)))
          .child(svg(`mods/backlog-devbook/chevron-${p.pickOpen ? "up" : "down"}.svg`).size(10)))
          .flex_1().min_w(0).anchor("top_left").when(Boolean(p.pickOpen), (el) => el.content(this.boundaryMenu(t, boundaries, picked)))));
    }
    body.child(proofPane(t, { reading: p.reading, selected: picked?.key ?? null, reason: p.reason }, { onOpenClaim: (claim, cx) => { if (!this.blocked(cx)) this.openClaim(claim, cx); } }));
    return body;
  }

  // The boundary picker's menu, under its button: each boundary with its blocking count.
  boundaryMenu(t, boundaries, picked) {
    const list = v_flex().id("quality-boundaries").max_h(420).p(4).gap(1).rounded(8).bg(t.chrome)
      .border(1).border_color(t.strong).shadow_lg().overflow_y_scrollbar().mode("always");
    for (const b of boundaries) {
      const on = b.key === picked.key;
      list.child(h_flex().id(`quality-boundary-${b.key}`).flex_none().h(26).px(8).gap(8).items_center().rounded(5).cursor_pointer()
        .when(on, (el) => el.bg(t.selected))
        .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
        .on_click((_e, cx) => { this.proof = { ...this.proof, selected: b.key, pickOpen: false }; cx.notify(); })
        .child(div().flex_1().min_w(0).truncate().text_size(12).child(b.label))
        .child(div().text_size(11).text_color(t.muted).child(String(b.blockingCount))));
    }
    return v_flex().w(260).pt(5).child(list);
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
      .child(div().flex_1().min_w(0).child(this.open.error)));
    if (this.open.markdown === null) return pane.child(div().text_size(12).text_color(t.muted).child("Reading the chapter…"));
    const path = this.open.path;
    const md = this.open.markdown;
    const offset = bodyStart(md);
    // A requirements or invariants chapter opens as the Requirement view (./requirement-pane.js).
    const ruled = requirementBody(this, t, path);
    // The quality chapter has an artboard of its own (below), so it is no arc42 view.
    const quality = !ruled && Boolean(this.open.model) && isQualityChapter(this.open.model, md);
    // A sequence, state or class diagram or flowchart draws in place of its source (./diagram-block-view.js): inside the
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
    let view = ruled ?? arc42 ?? drawn ?? noted ?? this.words(t, path, md.slice(offset), offset);
    // A decision or debt record reads as the Adr artboard, its whole text behind a toggle.
    if (!ruled && recordOf(path) && this.open.model && this.open.record?.read) view = adrArtboard(this, t, { path, model: this.open.model, facts: this.open.record, text: view });
    // The quality chapter reads as the Quality artboard, one card per scenario.
    else if (quality) view = qualityArtboard(this, t, { path, markdown: md, model: this.open.model, facts: this.open.record ?? null, text: view });
    // A model chapter reads as the Model artboard: Diagram, Fields, Invariants and Source.
    else if (!ruled && !arc42 && isModelChapter(this.open.model)) view = modelArtboard(this, t, { path, markdown: md, facts: this.open.record ?? null, text: view });
    const ruleSwitch = requirementSwitch(this, t, path) ?? (quality ? null : arc42Switch(this, t, path));
    // A note is for a session, kept with its terminal and worktree: with none followed it has no one.
    const noOne = !this.session || !this.root;
    const links = this.links(t, path, this.open.model ?? null);
    return pane
      .child(this.header(t, path, this.open.model ?? null))
      .when(Boolean(ruleSwitch), (el) => el.child(ruleSwitch))
      .child(view)
      .when(this.selection?.path === path && !ruled && !noOne, (el) => el.child(this.noteBox(t)))
      .when(this.selection?.path === path && !ruled && noOne, (el) => el.child(div().text_size(12).text_color(t.muted)
        .child("Follow a session in a worktree to leave it a note.")))
      .when(Boolean(this.said) && this.said.ok, (el) => el.child(div().text_size(12).text_color(t.done).child(this.said.text)))
      .when(Boolean(this.said) && !this.said.ok, (el) => el.child(message(h_flex(), { marker: div() })
        .child(div().flex_1().min_w(0).child(this.said.text))))
      .when(Boolean(links), (el) => el.child(links));
  }

  // The chapter's body below its header, as Markdown — a requirements or invariants chapter opens
  // as requirement-pane.js's view instead; a selection's range is the body's, `offset` where the
  // body starts in the file. words calls it once per run, `block` true where the body is split: each
  // block its own id, and its selection keeps the block's text.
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

  // A run of the chapter's Markdown, its selection marked, with each section's meta block drawn as a
  // row (./section-meta.js) and the words between them as selectable blocks of their own. The one
  // way the pane draws a chapter's words: the whole body, and each block of the views that split it.
  // Where the session's worktree changed some of them, they are split there too, each changed run
  // with its line.
  words(t, path, markdown, offset, block = false) {
    const runs = changeRuns(markdown, offset, this.open.blocks);
    if (!runs) return this.plainWords(t, path, markdown, offset, block);
    if (runs.length === 1) return withGutterLine(div().w_full().child(this.plainWords(t, path, markdown, offset, block)), `words-${path}@${offset}`, runs[0].change);
    return v_flex().id(`devbook-lines-${path}@${offset}`).gap(8).w_full()
      .children(runs.map((r) => withGutterLine(
        div().w_full().child(this.plainWords(t, path, markdown.slice(r.start - offset, r.end - offset), r.start, true)),
        `words-${path}@${r.start}`, r.change,
      )));
  }

  plainWords(t, path, markdown, offset, block) {
    const text = (source, at, own) => {
      const view = this.body(t, path, source, at, own);
      const sel = this.selection;
      return sel?.path === path && sel.offset === at && sel.range ? view.highlight_range(sel.range.start, sel.range.end, t.selection) : view;
    };
    const runs = metaRunsOf(markdown, offset, this.open.meta ?? []);
    if (!runs) return text(markdown, offset, block);
    return v_flex().id(`devbook-words-${path}@${offset}`).gap(8).w_full()
      .children(runs.map((r) => (r.kind === "meta"
        ? this.metaRow(t, path, r)
        : text(markdown.slice(r.start - offset, r.end - offset), r.start, true))));
  }

  // One section's meta: its rating or status and its plain fields on a line, then a line per field
  // that names chapters, each chip opening its chapter. A chip into this chapter opens nothing.
  metaRow(t, path, { start, row }) {
    const id = `devbook-meta-${path}@${start}`;
    const models = this.knownModels();
    const known = this.kept("modelPaths", [models], () => new Map(models.map((m) => [canonicalPath(m.path).toLowerCase(), m.path])));
    const key = (word) => div().flex_none().text_size(11).text_color(t.muted).child(word);
    const el = v_flex().id(id).gap(5).w_full().px(10).py(7).rounded(6).bg(colors.backgroundAlt);
    if (row.status || row.facts.length) {
      el.child(h_flex().flex_wrap().gap(10).items_center()
        .when(Boolean(row.status), (e) => e.child(this.status(t, row.status)))
        .children(row.facts.map((f) => h_flex().id(`${id}-${f.key}`).gap(5).items_center().min_w(0).tooltip(f.tooltip)
          .child(key(f.key)).child(div().min_w(0).text_size(12).child(f.value)))));
    }
    for (const link of row.links) {
      el.child(h_flex().id(`${id}-${link.key}`).flex_wrap().gap(6).items_center()
        .child(key(link.key))
        .children(link.chips.map((c, i) => {
          const target = known.get(c.target) ?? null;
          const live = Boolean(target) && !c.here;
          return div().id(`${id}-${link.key}-${i}`).px(7).py(1).rounded(4).border(1).border_color(t.border).text_size(12)
            .when(!live && !c.here, (e) => e.opacity(0.6))
            .when(live, (e) => e.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.openChapter(target, cx)))
            .tooltip(c.tooltip)
            .child(c.label);
        })));
    }
    return el;
  }

  // The body with each section heading that has open notes drawn as a row — its text at its
  // level's size and the orange count badge — and the Markdown between them as selectable blocks
  // (words with `block` true), so a note still lands at its words; null when no heading has a note.
  notedBody(t, path, body, offset) {
    const runs = notedRuns(body, this.sectionNotesOf(path));
    if (!runs) return null;
    const pane = v_flex().id(`devbook-noted-${path}`).gap(8).w_full();
    for (const r of runs) {
      if (r.heading) {
        const n = r.heading.notes;
        const at = offset + r.start; // the heading's own line ends here
        pane.child(withGutterLine(h_flex().id(`section-notes-${r.heading.slug}`), `heading-${r.heading.slug}`, this.changeAt(at - 1, at)).gap(8).items_center().pt(r.heading.level <= 2 ? 6 : 2)
          .child(div().flex_1().min_w(0).text_size(HEADING_SIZES[r.heading.level] ?? 13).font_weight(fontWeight.semibold).child(r.heading.text))
          .child(div().id(`section-notes-count-${r.heading.slug}`).flex_none().tooltip(`${n} open note${n === 1 ? "" : "s"} on this section`)
            .child(this.count(t, n))));
      }
      const text = body.slice(r.start, r.end);
      if (!text.trim()) continue;
      pane.child(this.words(t, path, text, offset + r.start, true));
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
  // verdict, the session's reasons but Changed, which its line says, and the open notes.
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
      .children(reasons.filter((reason) => reason.key !== "changed").map((reason) => this.chip(reason)))
      .when(notes > 0, (el) => el.child(h_flex().gap(5).items_center().text_size(11).text_color(t.muted)
        .child(this.count(t, notes)).child(notes === 1 ? "open note" : "open notes")));
    // The whole chapter's line, as its row in the list has it, in place of a Changed chip.
    const { base } = this.open;
    const change = base === undefined ? this.related?.changes?.get(path) : base === null ? "added" : "changed";
    return withGutterLine(v_flex().id("devbook-header"), "header", change).gap(8)
      .child(div().font_family(fonts.mono).text_size(11).text_color(t.muted).truncate().tooltip(path).child(path))
      .child(h_flex().gap(10).items_center()
        .when(Boolean(record), (el) => el.child(recordTile(record)))
        .when(Boolean(h.tag) && !record, (el) => el.child(div().flex_none().text_size(10).font_weight(fontWeight.semibold).text_color(t.dim).child(h.tag)))
        .child(div().flex_1().min_w(0).text_size(record ? 19 : 22).font_weight(fontWeight.medium).child(record ? recordTitle(h.title) : h.title)))
      .child(chips);
  }

  // The LINKS row at the chapter's foot: each chip opens its chapter in the tab; where the Backlog
  // app is installed, an entry opens there, and "Open in Backlog" this chapter in its Devbook. null
  // when it holds nothing.
  links(t, path, model) {
    const chips = this.linkChips(model);
    const row = h_flex().id("devbook-links-row").flex_wrap().gap(6);
    for (const c of chips) {
      const live = Boolean(c.path || (c.entryId && this.backlogInstalled) || (c.element && this.root));
      row.child(div().id(`link-${c.key}`).px(8).py(2).rounded(4).border(1).text_size(12)
        .border_color(c.kind === "c4" ? colors.primary : t.border)
        .text_color(c.kind === "c4" ? colors.primary : t.foreground)
        .when(!live, (el) => el.opacity(0.6))
        .when(live, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.follow(c, cx)))
        .tooltip(c.tooltip)
        .child(c.label));
    }
    const repository = this.repository;
    if (!chips.length && !this.backlogInstalled) return null;
    if (this.backlogInstalled) row.child(div().id("link-open-in-backlog").px(8).py(2).rounded(4).border(1).text_size(12)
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
    if (chip.element && this.root) openC4Element(this, chip.element, cx);
    else if (chip.path) this.openChapter(chip.path, cx);
    else if (chip.entryId && this.backlogInstalled) this.openInBacklog(backlogLinkOf("tasks", [["entry", chip.entryId]]), cx);
  }

  // Opens a backlog:// link in the installed app; a failure says so under the chapter.
  openInBacklog(link, cx) {
    cx.spawn(async (cx) => {
      try {
        await openBacklogLink({ exec, platform: os.platform() }, link);
      } catch (e) {
        unexpected("open in backlog", e);
        this.said = { ok: false, text: `Not opened in Backlog: ${failure(e)}` };
        cx.notify();
      }
    });
  }

  render(cx) {
    const t = palette(theme());
    // A note saved or sent here or in the Changes tab is read at once, not on the next tick.
    if (shared(NOTES_CHANGED) !== this.notesSeen) {
      this.notesSeen = shared(NOTES_CHANGED);
      if (!checking()) cx.spawn(async (cx) => { if (await this.readNotes()) cx.notify(); });
    }
    const root = v_flex().id("backlog-devbook").size_full().bg(t.background).font_family(fonts.base).text_size(13).text_color(t.foreground);
    if (!this.repository && !this.root) {
      return root.p(14).child(div().text_size(12).text_color(t.muted)
        .child(!this.session ? "Pick a session in the menu, or focus a Claude tab."
          : !this.cwd ? "No folder known for this session yet."
            : "This session's folder is no git worktree, so it has no devbook."));
    }
    if (this.source === "default" && !this.listing && this.paths) {
      return root.p(14).child(div().text_size(12).text_color(t.muted)
        .child("This checkout has no remote default branch (origin/HEAD or origin/main) to read the devbook from: fetch it."));
    }
    if (this.source === "default" && !this.paths?.length) {
      return root.p(14).child(div().text_size(12).text_color(t.muted).child(this.kind.kind === "manager"
        ? "This repository's default branch has no .devbook/ folder here, as last fetched."
        : "Neither this worktree nor its remote's default branch, as last fetched, has a .devbook/ folder."));
    }
    const where = this.source === "worktree" ? `worktree ${baseName(this.root)}` : this.source === "default" ? defaultLabel(this.listing) : null;
    const nav = this.chapters ? this.navigator() : null;
    const footer = [this.repository ?? baseName(this.root), where].filter(Boolean).join(" · ");
    return root
      .child(this.topBar(t, nav))
      .child(this.sessionList(t))
      .child(this.content(t, nav))
      .child(this.notesBar(t))
      .child(div().flex_none().h(30).px(12).flex().items_center().border_t(1).border_color(t.border).text_size(11).text_color(t.muted)
        .child(div().truncate().child(footer)));
  }
}
