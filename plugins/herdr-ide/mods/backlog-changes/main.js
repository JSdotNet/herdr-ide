// backlog-changes: Power Tools Git Diff as the Backlog layout's Changes tab (CHANGES.md). It follows
// the session selected in the menu (shared `backlog.selectedSession`), else the focused tab's agent,
// in the checkout that session works in now — its transcript's latest cwd, else its
// ~/.claude/sessions file's, else its pane's — and switches between what it has not committed and
// its branch against its base (the pull request's, else the plan branch it was started from, else
// origin's HEAD, else origin/main), each with its file count; a plan session also its plan's integration branch on origin, and a project
// manager none, saying so. A click on an uncommitted line leaves a note there, kept in a file of
// this mod's own under herdr's app home (change-note.js, change-notes.mjs); Send to session tells the
// session which command reads it. Nothing here calls Backlog. Everything below is the original's.
//
// The diff pane: what the Git panel's selection changed, file by file, beside the terminals.
// One a tab (props { tab }). What it shows is asked for through shared `backlog-changes.open`:
//   { tab, root, on, source, path, group, at }
// `source` is { kind: "work" } (what is not committed), { kind: "commit", sha, parent, title,
// sub }, { kind: "branch", branch, base } (two full refs) or { kind: "stash", sha, title, sub }. `path` is the file to show first, and `group`
// which list it is in when there are two: "staged" or "unstaged", "untracked" in a stash.
//
//   take()      a request: reads the lists of files (lists(), read()), then their diffs (readDocs())
//   put()       keeps one file's diff and makes its rows (diff.js)
//   planNow()   lays every file's rows out as one list (stack.js), and table() draws it
//   mark()      a file as viewed, which folds it; a mark goes when the file changes again
//
// Only the explicit hunk actions in a working-tree diff change the Git index.
//
// Keys, while the pane has the keyboard: J/K or ↓/↑ the next and the previous file, V viewed
// (and on to the next one not viewed), S side by side or not, W the whole file, O the editor, F a
// file by name.
// The mouse's back and forward buttons, over the pane: the previous and the next file.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Popover, Scrollbar, v_virtual_list, VirtualListScrollHandle } from "gpui-base";
import { readFile, readdir, exists } from "fs/promises";
import { spaces, panes, terminals, focused, agents, appHome, exec, hc, home, readTextFile, watchFolder, theme, settings, props, openOverlay, run, shared, setShared, nextCommand, checking, fonts as installedFonts, window as app } from "herdr";
import * as diff from "./diff.js";
import * as review from "./review.js";
import * as syntax from "./syntax.js";
import * as wrap from "./wrap.js";
import {
  GAP, HEAD, LOG, ROW, ago, fileAt, fileId, fileItems, fileStart, inGitOrder, inTreeOrder, keepPlace, monoFace, parseLog,
  sections, stack, startFolded, treeRows, withoutHeaders,
} from "./stack.js";
import { planBaseOfHead } from "./plan-base.js";
import { guard } from "./git-guard.js";
import FilePicker, { FILE_PICK } from "./file-picker.js";
import ReviewNotes from "./notes.js";
import ChangeNote from "./change-note.js";
import OwnRemark from "./own-remark.js";
import { fonts, message, palette } from "./backlog-theme.js";
import {
  SELECTED, repositoryOf, choicesOf,
  followedSession, worktreeOf, latestCwd, sessionCwd, baseRefOf, branchSource, countStatus, partsOf,
  MANAGER_NOTE, planBranchOf, planBaseOf, planSource, hasContent, REVIEW_CHANGES, reviewOf, reviewShown,
  REVIEW_JUMP, rowMarked, withRemark,
} from "./changes.js";
import { NOTES_CHANGED, countText, deliveryText, notesFile, notesFor, scriptOf } from "./change-notes.js";
import { CONTENT, reported } from "./tool-tabs.js";
import { unexpectedOf } from "./unexpected.js";

// Reports a bug of this mod that one of its catch blocks holds.
const unexpected = unexpectedOf("backlog-changes", { appHome, checking, exec, readTextFile });

const MOD = "backlog-changes";
// The pane's name: a mod pane's own title is its folder's name.
const TITLE = "Changes";
const OPEN = `${MOD}.open`;
const EDITOR = "file-editor";
const ICON = (name) => `mods/${MOD}/${name}.svg`;
const CHROME = (name) => `mods/workspace-chrome/${name}.svg`;
// A read writes nothing under .git: the pane watches that folder. And a path is that file and
// no other: without `--literal-pathspecs` git reads `*`, `[` and a first `:` as a pattern.
const READ = ["--no-optional-locks", "--literal-pathspecs", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false"];
const DIFF = ["diff", "--no-ext-diff", "--no-textconv", "--no-color", "--no-renames"];
const PATCH = [...DIFF, "--full-index", "--src-prefix=a/", "--dst-prefix=b/", "--line-prefix=", "--submodule=short"];
const patchArgs = (range, context, path) => [...PATCH, `-U${context}`, ...range, "--", path];
// These scripts take data as arguments on the checkout's machine.
const APPLY = 'patch=$1; shift; printf "%s" "$patch" | git -c apply.ignoreWhitespace=no apply --cached --whitespace=nowarn "$@" -';
const READ_CONTEXT = `git cat-file blob "$1" | LC_ALL=C awk -v first="$2" -v last="$3" 'NR >= first {print substr($0, 1, 8004)} NR == last {exit}'`;
const INDEX_CHANGED = "git-panel.index-changed";
const staging = new Set();
// A request older than this was left by a window that closed before taking it.
const FRESH = 10000;
// The code's size, a character's width at that size, and the room left of it: the edge's stripe and
// two line numbers of NUMBER px. The width is the installed face's; planNow() sets NUMBER.
const SIZE = 12, STRIPE = 3, AFTER = 14;
// The room of a hunk's Stage button.
const STAGE = 92;
let CHAR = 7.2, MONO = null, NUMBER = 36;
function face() {
  if (MONO) return MONO;
  const found = monoFace(installedFonts(), fonts.mono);
  CHAR = SIZE * found.advance;
  return MONO = found.face;
}
// The files beside the diff: their width, the most drawn, and the pane's width under which they show
// in the diff's place instead, when asked for.
const LIST = 280, FILES = 500, NARROW = 700;
// Lines around a change, and "all of them" for the whole file.
const CONTEXT = 3, WHOLE = 100000;
// How many files' diffs one git process reads, how long making rows may take before the window gets a
// turn, and how long the width has to rest before a long list is wrapped to it again.
const BATCH = 20, TURN = 12, REST = 120, LONG_LIST = 3000;
// The most commits of a branch that are listed.
const COMMITS = 200;
const GAP_LINES = 80, EXPANDED_LINES = 640;
// How much comparing of words one file gets (the lengths of two lines, multiplied, summed).
const WORDS = 6000000;
const COLOR_CHARS = 18000;
// Uncommitted files are read again when the folder changes, at most this often, and on a
// timer on another machine, whose folder can't be watched.
const TICK = 2000, THERE_EVERY = 8000;
const VIEWED_MOST = 800;
// The followed session's checkout and its parts' counts are looked at again this often; the pull
// request's base, through gh, at most this often per checkout and branch.
const LOCATE = 15000, PR_BASE_EVERY = 300000;
// How much of a transcript's end is read for its latest cwd.
const TAIL = 256 * 1024;
const CLAUDE = () => `${home()}/.claude`;

// UTF-8 bytes as a string (this runtime's Buffer can't decode, and there's no TextDecoder).
function utf8(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  try { return decodeURIComponent(escape(bin)); } catch { return ""; }
}

const base = (path) => path.slice(path.lastIndexOf("/") + 1);
const parent = (path) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
const markColor = (t, mark) => (mark === "A" || mark === "U" ? t.successText : mark === "D" || mark === "!" ? t.errorText : t.blocked);
const toneColor = { keyword: "ansi5", string: "ansi2", number: "ansi6", comment: "muted" };
// A row of code of a file drawn side by side, whatever the pane's own layout.
const isSplit = (row) => row?.left !== undefined || row?.right !== undefined;
const lineKey = (line) => line.pair == null ? line.text : `${line.text}\0${line.pair}`;
// A space the text element can't drop at the start or the end of a piece of a line.
const hard = (text) => text.replace(/ /g, " ");
const sourceKey = (s) => (s.kind === "work" ? "work" : s.sha);

export default class GitDiff extends View {
  init(_props, cx) {
    const p = props() ?? {};
    if (p.reviewNotes) {
      this.notes = new ReviewNotes();
      this.notes.init(p, (args) => this.gitOf(p.reviewNotes, args), cx);
      return;
    }
    if (p.changeNote) {
      this.note = new ChangeNote();
      this.note.init(p, cx);
      return;
    }
    if (p.ownRemark) {
      this.own = new OwnRemark();
      this.own.init(p, cx);
      return;
    }
    if (p.filePicker) {
      this.picker = new FilePicker();
      this.picker.init(p, cx);
      return;
    }
    this.tab = p.tab ?? null;
    this.pending = {};
    this.handle = cx.focus_handle();
    this.scroll = VirtualListScrollHandle.new();
    this.seen = 0; this.req = null; this.commits = []; this.branchSrc = null; this.closedDirs = new Set(); this.planBases = new Map();
    this.clear();
    this.mode = localStorage.getItem("mode") === "split" ? "split" : "unified";
    this.beside = localStorage.getItem("files") !== "false";
    this.wrap = localStorage.getItem("wrap") !== "false";
    try { this.viewed = JSON.parse(localStorage.getItem("viewed") ?? "{}") ?? {}; } catch { this.viewed = {}; }
    if (checking()) return;
    // What it showed before the app was closed.
    try {
      const last = JSON.parse(localStorage.getItem("last") ?? "null");
      if (last?.root && last?.source) this.take(last, cx);
    } catch (e) { unexpected("restore view", e); /* nothing to restore */ }
    cx.timer.every(TICK, (cx) => this.tick(cx));
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "focus") this.handle.focus();
        else this.command(c, cx);
        cx.notify();
      }
    });
  }

  // Nothing listed, read, folded or scrolled: what is shown next is something else.
  clear() {
    this.groups = []; this.cur = null; this.loaded = false; this.range = null;
    this.docs = new Map(); this.folds = new Map(); this.long = new Set(); this.wholes = new Set();
    this.segments = new Map(); this.plan = null; this.goal = { top: true };
  }

  // Something to remember, written at the next draw: after an `await`, `localStorage` may be
  // another copy's, the one that drew last.
  remember(name, value) { this.pending[name] = value; }

  async close() {
    this.watched?.cancel?.();
  }

  // Whether this pane's tab is the one on screen. A layout block has no tab: it is on screen.
  shown() {
    if (!this.tab) return true;
    return spaces().some((s) => s.active && s.tabs.some((t) => t.active && t.id === this.tab));
  }

  git(args) {
    return exec("git", [...READ, ...args], { cwd: this.req.root, on: this.req.on });
  }

  // The same for the request `req`, which may no longer be the one shown when it answers.
  gitOf(req, args) {
    return exec("git", [...READ, ...args], { cwd: req.root, on: req.on });
  }

  // ---- the followed session

  // The menu's selection, else the focused tab's agent, followed: its checkout is found (locate())
  // when it changes and every LOCATE after, and what it has not committed, or its branch, shown.
  // With nothing picked and no agent focused — this pane has the focus — the session shown stays.
  follow(cx) {
    if (checking()) return;
    const picked = reviewOf(shared(SELECTED));
    if (picked) { this.followReview(picked, cx); return; }
    const rows = terminals();
    const agent = focused()?.agent ?? agents().find((a) => a.focused)?.address ?? null;
    const kept = this.session?.terminal && rows.some((t) => t.address === this.session.terminal) ? this.session.terminal : null;
    const session = followedSession(shared(SELECTED), agent ?? kept, panes(), rows, this.titleOf());
    const key = session ? JSON.stringify([session.terminal, session.tab ?? null]) : null;
    if (key !== this.followed) {
      // Another session: the last one's diff goes, unless this is the first look after a restart.
      // A project manager's goes even then: it has none of its own.
      if (this.followed !== undefined || session?.role === "manager") { this.req = null; this.clear(); this.reviewKey = null; this.commits = []; this.branchSrc = null; }
      this.followed = key; this.located = 0; this.part = null; this.parts = null; this.shownPart = null;
      this.session = session; this.sessionError = session?.role === "manager" ? MANAGER_NOTE : null;
    }
    // A project manager only reads and dispatches: its clone's diff is not its work.
    if (session?.role === "manager") this.sessionError = MANAGER_NOTE;
    this.report();
    if (session?.role === "manager") return;
    if (!session || this.locating || Date.now() - (this.located ?? 0) < LOCATE) return;
    this.locating = true; this.located = Date.now();
    cx.spawn(async (cx) => {
      await null;
      try { await this.locate(session, key, cx); }
      catch (e) { unexpected("find session folder", e); if (this.followed === key) { this.session = { ...this.session, ...session }; this.sessionError = String(e?.message ?? e); } }
      this.locating = false;
      this.report();
      cx.notify();
    });
  }

  // A pull request's page: its head, fetched by the page, against its base, else what the page says
  // instead (fetching, not cloned, a failure). Reported as content under the page's key, r:<pick>,
  // so the Tool panes header draws Changes for it whatever it shows.
  followReview(picked, cx) {
    const shown = reviewShown(picked, shared(REVIEW_CHANGES));
    const key = JSON.stringify(["review", picked, shown.note ?? null, shown.root ?? null, shown.source?.branch ?? null, shown.source?.base ?? null, shown.parts?.parts[0]?.count ?? null, shown.sha ?? null]);
    if (key !== this.followed) {
      this.req = null; this.clear(); this.reviewKey = null; this.commits = []; this.branchSrc = null;
      this.followed = key; this.part = null; this.shownPart = null;
      if (this.mark?.review !== picked) { this.mark = null; }
      this.session = { terminal: null, review: picked, root: shown.root ?? null, repository: picked.split("#")[0] };
      this.sessionError = shown.note ?? null;
      this.parts = shown.parts ?? null;
      if (shown.source) { this.shownPart = "branch"; this.take({ root: shown.root, on: null, source: shown.source }, cx); }
    }
    const next = reported(shared(CONTENT), "changes", `r:${picked}`, true);
    if (next) setShared(CONTENT, next);
  }

  // The title of a terminal's tab, where execute-plan writes `<tag>:execute-plan`: the agent's
  // reported tab name, else the name of the tab its herdr.tab label names.
  titleOf() {
    const reported = new Map(agents().map((a) => [a.address, a]));
    const tabs = new Map(spaces().flatMap((s) => s.tabs ?? []).map((t) => [t.id, t]));
    return (t) => reported.get(t.address)?.tab_name ?? tabs.get(reported.get(t.address)?.tab ?? t.labels?.["herdr.tab"])?.name ?? null;
  }

  // Tells the Tool panes header whether this tab has content for the session followed
  // (backlog.toolContent, ./tool-tabs.js): files uncommitted or on the branch; none when its folder
  // is no checkout; unknown until the checkout is read.
  report() {
    const key = this.session?.terminal ?? null;
    const has = this.parts ? hasContent(this.parts) : this.sessionError ? false : null;
    const next = reported(shared(CONTENT), "changes", key, has);
    if (next) setShared(CONTENT, next);
  }

  // The followed session's checkout now — the git top level of its current folder — its
  // repository, and its parts; the part shown follows the person's pick, else the parts' own.
  async locate(session, key, cx) {
    const id = session.claudeSession;
    const folder = worktreeOf({ transcriptCwd: await this.transcriptCwd(id), sessionCwd: await this.sessionFileCwd(id), paneCwd: session.cwd });
    if (!folder) throw new Error("This session's folder is not known yet");
    const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: folder });
    if (top.code !== 0) throw new Error("This session's folder is not a git checkout");
    const root = top.stdout.trim().replace(/\\/g, "/");
    const moved = root !== this.session?.root;
    let repository = moved ? null : this.session?.repository ?? null;
    if (moved) {
      const remote = await exec("git", ["remote", "get-url", "origin"], { cwd: root });
      repository = remote.code === 0 ? repositoryOf(remote.stdout) : null;
    }
    const parts = await this.partsFor(root, session.plan);
    if (this.followed !== key) return;
    this.session = { ...session, root, repository };
    this.sessionError = null;
    this.parts = parts;
    this.showPart(this.part && parts.parts.some((p) => p.kind === this.part) ? this.part : parts.preferred, moved, cx);
  }

  // Shows one part of the followed session: "work", "branch" or a plan's "plan". `again`: take it
  // even when it is the part shown, the checkout having moved.
  showPart(kind, again, cx) {
    const root = this.session?.root, parts = this.parts;
    if (!root || !parts) return;
    const picked = kind === "branch" ? parts.source : kind === "plan" ? parts.planSource : null;
    const source = picked ?? { kind: "work" };
    const part = picked ? kind : "work", tips = parts.tips?.[part] ?? null;
    // One of the branch's commits, picked beside the diff, is still that branch.
    const commit = this.req?.source.kind === "commit", shown = commit ? this.branchSrc : this.req?.source;
    const same = !again && this.req?.root === root && this.shownPart === part
      && (source.kind === "work" || (shown?.branch === source.branch && shown.base === source.base));
    const moved = same && picked && !commit && this.tips !== tips;
    this.shownPart = part;
    if (same && !moved) return;
    this.tips = tips;
    this.take({ root, on: null, source, ...(moved ? { scope: this.scope } : {}) }, cx);
  }

  // The person's pick of a part, kept while the same session is followed.
  pickPart(kind, cx) {
    this.part = kind;
    this.showPart(kind, false, cx);
  }

  // The parts of a checkout: its uncommitted files, counted, and its branch against its base from
  // their merge base, counted, unless it is on the base or detached. For a plan session (`plan`,
  // its slug) also the plan's integration branch on origin against origin's HEAD, else origin/main,
  // from their merge base, counted, once that branch exists.
  async partsFor(root, plan = null) {
    const git = (args) => exec("git", [...READ, ...args], { cwd: root });
    const [status, head, originHead] = await Promise.all([
      git(["status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all"]),
      git(["symbolic-ref", "-q", "--short", "HEAD"]),
      git(["symbolic-ref", "-q", "refs/remotes/origin/HEAD"]),
    ]);
    const work = status.code === 0 ? countStatus(status.stdout) : 0;
    const branchName = head.code === 0 ? head.stdout.trim() || null : null;
    const pr = branchName ? await this.pullRequest(root, branchName) : null, prBase = pr?.base ?? null;
    const origin = originHead.code === 0 ? originHead.stdout.trim() || null : null;
    const candidates = [prBase ? `refs/remotes/origin/${prBase}` : null, origin, "refs/remotes/origin/main"].filter(Boolean);
    const resolved = await Promise.all(candidates.map((ref) => git(["rev-parse", "-q", "--verify", "--end-of-options", `${ref}^{commit}`])));
    const ok = new Set(candidates.filter((_ref, i) => resolved[i].code === 0));
    const trunk = baseRefOf({ originHead: origin, exists: (ref) => ok.has(ref) });
    let config = null;
    try { config = JSON.parse(await readFile(`${root}/.devbook/backlog-tools.json`, "utf8")); } catch { config = null; }
    if (!this.planBases.has(root)) this.planBases.set(root, new Map());
    const planBase = branchName && !(prBase && ok.has(candidates[0]))
      ? await planBaseOfHead(git, { base: trunk, config, memo: this.planBases.get(root) }) : null;
    if (planBase) ok.add(planBase);
    const base = baseRefOf({ prBase, planBase, originHead: origin, exists: (ref) => ok.has(ref) });
    const source = branchSource({ head: branchName, base });
    let branch = null;
    if (source) {
      const fork = await git(["merge-base", base, "HEAD"]);
      const names = fork.code === 0 ? await git([...DIFF, "--name-only", "-z", fork.stdout.trim(), "HEAD", "--"]) : null;
      if (names?.code === 0) branch = names.stdout.split("\0").filter(Boolean).length;
    }
    const planned = plan ? await this.planPart(git, config, plan, planBaseOf({ originHead: origin, exists: (ref) => ok.has(ref) })) : null;
    // Which commits each branch part is between, so one that moved is read again.
    const tipsOf = async (of) => (of ? (await git(["rev-parse", of.branch, of.base])).stdout : null);
    return {
      tips: { branch: await tipsOf(source), plan: await tipsOf(planned?.source) },
      pr,
      ...partsOf({ work, branch, base: branch === null ? null : base, plan: planned?.count ?? null }),
      source: branch === null ? null : source,
      planSource: planned?.source ?? null,
    };
  }

  // A plan's part: its integration branch — named by the checkout's .devbook/backlog-tools.json
  // when that overrides plan/{slug} — against `base`, counted; null until the branch is on origin.
  async planPart(git, config, slug, base) {
    const source = planSource({ branch: planBranchOf(slug, config), base });
    if (!source) return null;
    const tip = await git(["rev-parse", "-q", "--verify", "--end-of-options", `${source.branch}^{commit}`]);
    if (tip.code !== 0) return null;
    const fork = await git(["merge-base", base, source.branch]);
    const names = fork.code === 0 ? await git([...DIFF, "--name-only", "-z", fork.stdout.trim(), source.branch, "--"]) : null;
    return names?.code === 0 ? { source, count: names.stdout.split("\0").filter(Boolean).length } : null;
  }

  // The pull request whose head is `branch`, as { base, number, state, url }, through gh in the
  // checkout, asked at most every PR_BASE_EVERY; null with no pull request, no gh, or a failure.
  async pullRequest(root, branch) {
    if (!this.prs) this.prs = new Map();
    const key = `${root}\0${branch}`, held = this.prs.get(key);
    if (held && Date.now() - held.at < PR_BASE_EVERY) return held.pr;
    const answer = await exec("gh", ["pr", "view", branch, "--json", "baseRefName,number,state,url"], { cwd: root, timeout: 15000 }).catch(() => null);
    let pr = null;
    try {
      const said = answer?.code === 0 ? JSON.parse(answer.stdout) : null;
      if (said) pr = { base: said.baseRefName || null, number: said.number, state: said.state, url: said.url };
    } catch { pr = null; }
    this.prs.set(key, { at: Date.now(), pr });
    return pr;
  }

  // The latest main-thread cwd of the session's transcript (~/.claude/projects/*/<id>.jsonl), read
  // from its last TAIL bytes; null without one.
  async transcriptCwd(id) {
    if (!id) return null;
    if (!this.transcripts) this.transcripts = new Map();
    let file = this.transcripts.get(id);
    if (!file) {
      for (const dir of await readdir(`${CLAUDE()}/projects`).catch(() => [])) {
        const guess = `${CLAUDE()}/projects/${dir}/${id}.jsonl`;
        if (await exists(guess)) { file = guess; break; }
      }
      if (!file) return null;
      this.transcripts.set(id, file);
    }
    const bytes = await readFile(file).catch(() => null);
    if (!bytes) return null;
    const from = Math.max(0, bytes.length - TAIL);
    // Whole lines only: from the first line that starts inside the tail.
    const start = from === 0 ? 0 : bytes.indexOf(10, from) + 1;
    return start > 0 || from === 0 ? latestCwd(utf8(bytes.subarray(start))) : null;
  }

  // The cwd Claude Code records for the session in ~/.claude/sessions/<pid>.json; null without one.
  async sessionFileCwd(id) {
    if (!id) return null;
    const folder = `${CLAUDE()}/sessions`;
    const names = (await readdir(folder).catch(() => [])).filter((f) => f.endsWith(".json"));
    const files = await Promise.all(names.map(async (name) => {
      try { return JSON.parse(await readFile(`${folder}/${name}`, "utf8")); } catch { return null; }
    }));
    return sessionCwd(files, id);
  }

  // A click on a line of the selected session's diff: the editor for a note on it.
  changeNote(row, split) {
    const s = this.session, f = this.file();
    if (!s?.root || !f || this.req?.root !== s.root) return;
    const choices = choicesOf(row, split);
    if (!choices.length) return;
    openOverlay({ mod: MOD, kind: "dialog", width: 550, height: 240, props: {
      changeNote: { choices, path: f.path, head: { branch: this.workHead?.branch ?? null, commit: this.workHead?.refs[0][1] ?? null },
        session: { terminal: s.terminal, claudeSession: s.claudeSession, entry: s.entry, root: s.root, repository: s.repository } },
    } });
  }

  // The notes as the file has them now, read again on the timer, so a note the session resolved shows
  // as resolved. A file that cannot be read keeps the last list and says so.
  async readNotes(cx) {
    if (this.readingNotes) { this.rereadNotes = true; return; }
    this.readingNotes = true;
    let fresh = false, error = null;
    try {
      const file = notesFile(appHome());
      const text = await exists(file) ? await readFile(file, "utf8") : "[]";
      if (text !== this.notesText) {
        const list = JSON.parse(text);
        if (!Array.isArray(list)) throw new Error("it holds no list");
        this.changeNotes = list; this.notesText = text; fresh = true;
      }
    } catch (e) { unexpected("read notes", e); error = "The notes could not be read: " + String(e?.message ?? e); }
    this.readingNotes = false;
    if (fresh || error !== (this.notesError ?? null)) { this.notesError = error; cx.notify(); }
    if (this.rereadNotes) { this.rereadNotes = false; await this.readNotes(cx); }
  }

  // Send to session: types where the note is into the session shown, through `hc send`, which waits
  // for a person's unfinished draft and refuses a session blocked on a question.
  send(note, cx) {
    const terminal = this.session?.terminal;
    if (this.sending || !terminal) return;
    this.sending = note.id; this.actionError = null;
    cx.spawn(async (cx) => {
      try {
        const r = await hc(["send", terminal, deliveryText(note, appHome())]);
        if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().split("\n", 1)[0] || "The session could not be reached.");
        const kept = await exec("node", [scriptOf(appHome()), "sent", "--id", note.id, "--app-home", appHome()]).catch((e) => ({ code: 1, stderr: String(e?.message ?? e) }));
        if (kept.code !== 0) this.actionError = "Sent, but not marked as sent: " + kept.stderr.trim();
        setShared(NOTES_CHANGED, Date.now());
      } catch (e) {
        unexpected("send note", e);
        this.actionError = "Not sent: " + String(e?.message ?? e);
      }
      this.sending = null;
      cx.notify();
    });
  }

  notesBar(t) {
    const s = this.session;
    // A pull request's diff: a click adds a remark of the person's own, kept in its Remarks tab.
    if (s?.review && this.all().length) return h_flex().flex_none().px(8).py(6).gap(8).items_center().border_t(1).border_color(t.border).text_size(11.5).text_color(t.dim)
      .child(div().flex_1().min_w(0).truncate().child("Click a line to add a remark of your own."));
    if (!s?.terminal) return div();
    const notes = notesFor(this.changeNotes, s);
    if (!notes.length && !this.notesError && this.req?.source.kind !== "work") return div();
    const done = (n) => n.state === "resolved" || n.sentAt;
    return v_flex().flex_none().max_h(220).px(8).pt(6).pb(8).gap(6).border_t(1).border_color(t.border)
      .child(div().id("bc-notes").flex_none().max_h(170).overflow_y_scroll().child(v_flex().gap(6).children(notes.map((n) =>
        v_flex().flex_none().p(9).gap(6).rounded(8).bg(t.surface).border_1().border_color(done(n) ? t.border : t.accent)
          .child(div().text_size(12.5).child(n.body))
          .child(h_flex().gap(8).items_center()
            .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(`Note · ${n.path} · line ${n.line}${n.side === "old" ? " (removed)" : ""}`))
            .child(done(n)
              ? div().flex_none().text_size(11).text_color(n.state === "resolved" ? t.successText : t.dim).child(n.state === "resolved" ? "Resolved" : "Sent")
              : div().id("bc-send-" + n.id).flex_none().px(10).py(4).rounded(6).bg(t.accent).text_color(t.background).text_size(12).font_semibold()
                .cursor_pointer().on_click((_e, cx) => { cx.stop_propagation(); this.send(n, cx); cx.notify(); })
                .child(this.sending === n.id ? "Sending…" : "Send to session")))))))
      .child(h_flex().gap(8).items_center().text_size(11.5).text_color(t.dim)
        .child(div().flex_1().min_w(0).truncate().when(Boolean(this.notesError), (e) => e.text_color(t.errorText))
          .child(this.notesError ?? (notes.length ? countText(notes) : "Click a line to leave the session a note"))));
  }

  // A request from the Git panel, or the one kept from last time.
  take(o, cx) {
    const s = o.source, was = this.req?.source;
    const same = this.req && this.req.root === o.root && (this.req.on ?? null) === (o.on ?? null) && was.kind === s.kind
      && (s.kind === "branch" ? was.branch === s.branch && was.base === s.base : sourceKey(was) === sourceKey(s));
    this.req = { root: o.root, on: o.on ?? null, source: s };
    if (s.kind === "branch") this.branchSrc = s;
    this.scope = o.scope ?? "auto"; this.error = null;
    this.actionError = null;
    this.reviewKey = s.kind === "branch" ? review.storeKey(this.req) : null;
    this.want = { path: o.path ?? null, group: o.group ?? null };
    this.remember("last", JSON.stringify({ ...this.req, path: o.path ?? null, group: o.group ?? null }));
    if (!same) this.clear();
    this.lists(cx);
    this.watch(cx);
  }

  // One of the branch's commits by itself, or with null all of them again.
  pickCommit(commit, cx) {
    if (!this.branchSrc) return;
    const { root, on } = this.req;
    this.take({ root, on, source: commit ? { kind: "commit", sha: commit.sha, parent: commit.parent, title: commit.title, sub: commit.author } : this.branchSrc }, cx);
  }

  watch(cx) {
    const root = this.req?.source.kind === "work" && !this.req.on ? this.req.root : null;
    if (this.watching === root) return;
    this.watched?.cancel?.();
    this.watching = root;
    if (root) cx.spawn(async () => {
      try {
        while (this.watching === root) {
          this.watched = watchFolder(root);
          await this.watched;
          this.stale = true;
        }
      } catch { if (this.watching === root) this.watching = null; }
    });
  }

  tick(cx) {
    // The followed session is looked at on the timer too: a branch view is not redrawn by itself.
    if (this.shown() && app()?.active !== false) this.follow(cx);
    // Also while another app is in front: the session resolves a note then too.
    if (this.shown()) cx.spawn((cx) => this.readNotes(cx));
    if (this.req?.source.kind !== "work" || !this.shown()) return;
    // While Herdr is not the active app the lists aren't read: a watch only marks them stale,
    // and the first tick with Herdr active again reads at once. A request (`take()`) still
    // reads at once. `app` is Herdr's `window()`, as in the Git panel.
    if (app()?.active === false) { this.away = true; return; }
    if (this.away) { this.away = false; this.stale = true; }
    // A reading that took long is not started again at once: in a big repository an agent at
    // work changes files all the time, and the readings would run back to back.
    if (Date.now() - (this.listedAt ?? 0) < (this.cost ?? 0) * 4) return;
    if (this.stale || (this.req.on && Date.now() - (this.listedAt ?? 0) > THERE_EVERY)) { this.stale = false; this.lists(cx); }
  }

  // The files of what is shown, in one list or two.
  lists(cx) {
    // One at a time: asked again meanwhile, it starts over when this one ends.
    if (this.listing) { this.relist = true; return; }
    const req = this.req, s = req.source;
    this.listing = true; this.listedAt = Date.now();
    cx.spawn(async (cx) => {
      try { await this.read(cx, req, s); }
      catch (e) { unexpected("read changes", e); if (this.req === req) this.error = String(e?.message ?? e); }
      this.cost = Date.now() - this.listedAt;
      // Whatever happened above, the next one can start: a request for another commit ends
      // this one early, and must not leave the pane waiting for ever.
      this.listing = false;
      if (this.relist) { this.relist = false; this.lists(cx); }
      cx.notify();
    });
  }

  async read(cx, req, s) {
    const files = async (label, id, args) => {
      const [names, stats] = await Promise.all([this.gitOf(req, [...DIFF, "--name-status", "-z", ...args]), this.gitOf(req, [...DIFF, "--numstat", "-z", ...args])]);
      if (names.code !== 0) throw new Error(names.stderr.trim() || "git diff failed");
      const counts = diff.parseNumstat(stats.stdout);
      // Only what `--numstat` lists too: without refreshing the index (which a read must not
      // do), `--name-status` also names files that were only touched.
      return { id, label, files: diff.parseNameStatus(names.stdout).filter((f) => counts[f.path] || f.mark === "U").map((f) => ({ ...f, mark: f.mark === "U" ? "!" : f.mark, ...(counts[f.path] ?? {}) })) };
    };
    let groups, from = null, range = null, head = null, commits = this.commits;
    if (s.kind === "work") {
      const [staged, unstaged, fresh, branch, tip] = await Promise.all([
        files("Staged", "staged", ["--cached"]), files("Not staged", "unstaged", []),
        this.gitOf(req, ["ls-files", "--others", "--exclude-standard", "-z"]),
        this.gitOf(req, ["symbolic-ref", "-q", "HEAD"]),
        this.gitOf(req, ["rev-parse", "-q", "--verify", "HEAD"]),
      ]);
      head = { branch: branch.code === 0 ? branch.stdout.trim().replace(/^refs\/heads\//, "") : null,
        refs: [["HEAD", tip.code === 0 ? tip.stdout.trim() : null]] };
      for (const path of fresh.stdout.split("\0").filter(Boolean)) unstaged.files.push({ path, mark: "U" });
      if (!staged.files.length) unstaged.label = "Changes";
      groups = [staged, unstaged]; commits = [];
    } else if (s.kind === "branch") {
      const git = (args) => this.gitOf(req, args);
      range = await review.range(git, s, shared(review.storeKey(req))?.checkpoint ?? null, this.scope);
      from = range.from;
      const args = [from, range.tip, "--"];
      const [raw, stats, full, log] = await Promise.all([
        git([...DIFF, "--raw", "--no-abbrev", "-z", ...args]), git([...DIFF, "--numstat", "-z", ...args]),
        range.incremental ? git([...DIFF, "--raw", "--no-abbrev", "-z", range.fork, range.tip, "--"]) : null,
        git(["log", `--max-count=${COMMITS}`, `--format=${LOG}`, `${s.base}..${range.tip}`, "--"]),
      ]);
      commits = log.code === 0 ? parseLog(log.stdout) : [];
      if (raw.code || stats.code || full?.code) throw new Error(raw.stderr.trim() || stats.stderr.trim() || full?.stderr.trim() || "Could not compare the branch.");
      const fullFiles = full ? review.rawFiles(full.stdout) : null;
      const counts = diff.parseNumstat(stats.stdout);
      groups = [{ id: "files", label: "Files", files: [...review.rawFiles(raw.stdout)].map(([path, info]) => ({ path, ...info, full: fullFiles?.get(path), ...counts[path] })) }];
    } else {
      from = s.kind === "stash" ? `${s.sha}^1` : s.parent;
      // A first commit is compared with nothing: git's empty tree.
      if (!from) from = (await this.gitOf(req, ["hash-object", "-t", "tree", "/dev/null"])).stdout.trim();
      groups = [await files("Files", "files", [from, s.sha])];
      if (s.kind === "stash") {
        // The files git didn't have yet are in a commit of their own, when there were any.
        const extra = await this.gitOf(req, ["rev-parse", "-q", "--verify", `${s.sha}^3`]);
        if (extra.code === 0) {
          const list = await this.gitOf(req, ["ls-tree", "-r", "-z", "--name-only", `${s.sha}^3`]);
          groups.push({ id: "untracked", label: "Untracked", files: list.stdout.split("\0").filter(Boolean).map((path) => ({ path, mark: "U" })) });
        }
      }
    }
    if (this.req !== req) return;
    this.from = from; this.range = range; this.workHead = head; this.commits = commits;
    this.reviewState = this.reviewKey ? shared(this.reviewKey) : null;
    groups = groups.filter((g) => g.files.length).map((g) => ({ ...g, files: inTreeOrder(g.files) }));
    this.groups = groups; this.error = null; this.loaded = true;
    const all = this.all();
    this.long = startFolded(all);
    this.prune();
    // The file asked for, else the one shown, else the first.
    const want = this.want;
    this.want = null;
    const found = (w) => (w?.path ? all.find((f) => f.path === w.path && (!w.group || f.group === w.group)) ?? all.find((f) => f.path === w.path) : null);
    const asked = found(want), next = asked ?? found(this.cur) ?? all[0] ?? null;
    this.cur = next && { group: next.group, path: next.path };
    if (asked && asked !== all[0]) this.goal = { id: fileId(asked) };
    for (const id of [...this.docs.keys()]) if (!all.some((f) => fileId(f) === id)) this.docs.delete(id);
    cx.notify();
    await this.readDocs(cx, all.filter((f) => !this.folded(f)));
  }

  // Every file, in the order drawn, each with its group.
  all() {
    return this.groups.flatMap((g) => g.files.map((f) => ({ ...f, group: g.id })));
  }

  file() {
    return this.cur ? this.all().find((f) => f.path === this.cur.path && f.group === this.cur.group) ?? null : null;
  }

  // The diff of a file, once it is read.
  docOf(f) { return f ? this.docs.get(fileId(f)) ?? null : null; }

  // Whether a file shows its header alone: as the person left it, else when it is viewed or very long.
  folded(f) { return this.folds.get(fileId(f)) ?? (this.isViewed(f) || this.long.has(fileId(f))); }

  // Reads the diffs of `files`, the file shown and those after it first. An uncommitted file is read
  // every time, since the same line can be edited twice and the list would look the same.
  async readDocs(cx, files) {
    const req = this.req, at = { from: this.from, tip: this.range?.tip ?? req.source.sha, expect: this.workHead };
    const here = Math.max(0, files.findIndex((f) => f.path === this.cur?.path && f.group === this.cur?.group));
    const ordered = [...files.slice(here), ...files.slice(0, here)];
    const mine = () => this.req === req && this.from === at.from && this.workHead === at.expect;
    let since = Date.now();
    for (const group of new Set(ordered.map((f) => f.group))) {
      const list = ordered.filter((f) => f.group === group);
      for (let i = 0; i < list.length; i += BATCH) {
        const batch = list.slice(i, i + BATCH), read = await this.patches(req, group, batch, at);
        if (!mine()) return;
        for (const f of batch) {
          this.put(f, read.get(f), at.expect);
          if (Date.now() - since < TURN) continue;
          await cx.sleep(0);
          if (!mine()) return;
          since = Date.now();
        }
        cx.notify();
      }
    }
  }

  // What git, or the disk, says about each of a group's `files`: Map(file → { raw, text } or
  // { note }), `text` for a file git does not have yet. One git process for all it can.
  async patches(req, group, files, { from, tip }) {
    const s = req.source, out = new Map();
    const range = s.kind === "work" ? (group === "staged" ? ["--cached"] : []) : [from, tip];
    const whole = (f) => this.wholes.has(fileId(f));
    const together = inGitOrder(files.filter((f) => f.mark !== "U" && f.mark !== "!" && group !== "untracked" && !whole(f)));
    if (together.length > 1) {
      const paths = together.map((f) => f.path);
      const r = await this.gitOf(req, [...PATCH, `-U${CONTEXT}`, ...range, "--", ...paths]);
      (r.code === 0 && sections(r.stdout, paths) || []).forEach((raw, i) => out.set(together[i], { raw }));
    }
    const one = async (f) => {
      try {
        if (s.kind === "work" && f.mark === "U") {
          const raw = await readTextFile(`${req.root}/${f.path}`, { on: req.on });
          return raw === null ? { note: "This file can't be shown (too large, or gone)" } : { raw, text: true };
        }
        if (group === "untracked") {
          const r = await this.gitOf(req, ["show", `${s.sha}^3:${f.path}`]);
          return r.code !== 0 ? { note: "This file can't be read" } : { raw: r.stdout, text: true };
        }
        const r = await this.gitOf(req, patchArgs(range, whole(f) ? WHOLE : CONTEXT, f.path));
        if (r.code !== 0) throw new Error(r.stderr.trim() || "git diff failed");
        return { raw: r.stdout };
      } catch (e) {
        unexpected("show diff", e);
        return { note: `This diff can't be shown: ${String(e?.message ?? e)}` };
      }
    };
    const rest = files.filter((f) => !out.has(f));
    for (let i = 0; i < rest.length; i += 4) {
      const some = rest.slice(i, i + 4), read = await Promise.all(some.map(one));
      some.forEach((f, j) => out.set(f, read[j]));
    }
    return out;
  }

  // Keeps what was read of a file as its diff, unless it is the diff it has.
  put(f, { raw = "", text = false, note = null }, expect) {
    const id = fileId(f), s = this.req.source, whole = this.wholes.has(id), state = JSON.stringify(expect), old = this.docs.get(id);
    if (old && old.raw === raw && old.said === note && old.whole === whole && old.state === state) return;
    const editable = s.kind === "work" && !whole && f.mark !== "U" && f.mark !== "!";
    let parsed = note !== null ? { note } : text ? (raw.includes("\0") ? { binary: true } : diff.added(raw)) : diff.parse(raw, s.kind === "branch", editable);
    if (parsed.conflict) parsed = { note: "This file is in conflict: open it in the editor to resolve it" };
    // `sum` is of what changed, the same with three lines around it or the whole file: a tick is kept
    // with it. A file marked as viewed that changed since is to be looked at again.
    const sum = diff.changes(parsed), key = this.key(f), seen = this.viewed[key];
    if (seen && s.kind === "work" && seen.h != null && seen.h !== sum) { delete this.viewed[key]; this.keep(); }
    const hunks = parsed.hunks ?? [];
    const doc = { id, path: f.path, group: f.group, raw, said: note, sum, whole, state, binary: Boolean(parsed.binary), cut: Boolean(parsed.cut), note: parsed.note ?? null,
      hunks, oldBlob: parsed.oldBlob, expanded: new Map(), baseWidth: diff.widest({ hunks }), styles: new Map(),
      last: hunks.reduce((n, h) => Math.max(n, h.old + h.oldCount, h.next + h.nextCount), 0),
      oneSided: f.mark === "A" || f.mark === "D" || f.mark === "U",
      grammar: syntax.language(f.path), colorLeft: COLOR_CHARS };
    const patches = editable ? hunks.map((_, i) => diff.hunkPatch(parsed, i)) : [];
    if (expect && patches.some(Boolean)) doc.stage = { patches, raw, expect, staged: f.group === "staged" };
    this.buildRows(doc);
    // Which words changed, for the lines that replaced others: worked out here, not while
    // drawing, and only as far as the budget goes. Past it a changed line is all one color.
    this.styleRows(doc);
    if (s.kind === "branch") doc.anchors = review.anchors({ hunks });
    this.docs.set(id, doc);
  }

  // Folds a file to its header, or unfolds it and reads it when it was not.
  fold(f, folded, cx) {
    this.folds.set(fileId(f), folded);
    if (!folded && !this.docOf(f)) this.readMore(f, cx);
    cx.notify();
  }

  readMore(f, cx) {
    cx.spawn(async (cx) => { await this.readDocs(cx, [f]); cx.notify(); });
  }

  // A walkthrough step clicked on a pull request's page (REVIEW_JUMP): its file shown, scrolled to
  // its lines on their side and those marked. Taken once the page's diff is listed; a file the diff
  // does not list says so.
  jumped(cx) {
    const j = shared(REVIEW_JUMP);
    const review = this.session?.review;
    // The same jump republished with the remark's new decision or words: redrawn, not scrolled again.
    if (j && j.at === this.jumpSeen && j.remark && this.mark?.remark?.id === j.remark.id && JSON.stringify(j.remark) !== JSON.stringify(this.mark.remark)) this.mark = { ...this.mark, remark: j.remark };
    if (!j || j.at === this.jumpSeen || !review || j.review !== review || !this.loaded || this.req?.root !== this.session.root) return;
    this.jumpSeen = j.at;
    // A jump left from before, met by a pane that started following later, is not replayed.
    if (Date.now() - j.at > FRESH) return;
    const f = this.all().find((x) => x.path === j.file);
    if (f && this.req.source.kind === "commit") { this.jumpSeen = null; this.pickCommit(null, cx); return; }
    // A remark's pick carries the remark, drawn under its line (withRemark).
    this.mark = f && j.start ? { review, path: j.file, start: j.start, end: j.end, side: j.side === "old" ? "old" : "new", ...(j.remark ? { remark: j.remark } : {}) } : null;
    if (!f) { this.actionError = `${j.file} is not in this pull request's diff.`; return; }
    this.actionError = null;
    this.select(f, cx);
    if (this.mark) this.goal = { id: fileId(f), mark: this.mark };
  }

  // Whether the mark is on this file.
  marks(doc) { return Boolean(this.mark) && doc.path === this.mark.path; }

  buildRows(doc) {
    const patches = doc.stage?.patches ?? null;
    doc.unified = withoutHeaders(diff.unified(doc, doc.expanded), patches);
    doc.split = withoutHeaders(diff.split(doc, doc.expanded), patches);
    doc.widest = doc.baseWidth;
    for (const lines of doc.expanded.values()) {
      for (const line of lines) doc.widest = Math.max(doc.widest, line.length);
    }
  }

  styleRows(doc) {
    let spent = 0;
    for (const row of doc.unified) {
      if (typeof row.text !== "string" || doc.styles.has(lineKey(row))) continue;
      let marks = null, colors = [];
      if (row.pair != null) {
        spent += Math.min(row.text.length, 600) * Math.min(row.pair.length, 600);
        if (spent <= WORDS) marks = diff.words(row.text, row.pair);
      }
      if (doc.grammar && row.text.length <= 400 && row.text.length <= doc.colorLeft) {
        doc.colorLeft -= row.text.length;
        colors = syntax.spans(row.text, doc.grammar);
      }
      doc.styles.set(lineKey(row), syntax.colorPieces(row.text, marks, colors));
    }
  }

  expand(doc, row, cx) {
    if (this.docs.get(doc.id) !== doc || !doc.oldBlob || this.gapBusy) return;
    this.actionError = null;
    const rebuild = () => {
      this.buildRows(doc);
      this.styleRows(doc);
      cx.notify();
    };
    if (row.action === "hide") { doc.expanded.delete(row.hunk); rebuild(); return; }
    const visible = doc.expanded.get(row.hunk) ?? [];
    const used = [...doc.expanded.values()].reduce((total, lines) => total + lines.length, 0);
    const count = Math.min(row.count - visible.length, GAP_LINES, EXPANDED_LINES - used);
    if (count <= 0) { this.actionError = "Collapse an expanded gap to show more context."; cx.notify(); return; }
    const last = row.old + row.count - visible.length - 1, first = last - count + 1, req = this.req;
    this.gapBusy = { doc, hunk: row.hunk };
    cx.spawn(async (cx) => {
      try {
        const result = await exec("sh", ["-c", READ_CONTEXT, "git-diff-context", doc.oldBlob, String(first), String(last)], { cwd: req.root, on: req.on });
        const lines = result.stdout.replace(/\n$/, "").split("\n");
        if (result.code !== 0 || lines.length !== count) throw new Error("Could not read the unchanged lines from Git.");
        if (this.docs.get(doc.id) !== doc || this.req !== req) return;
        doc.expanded.set(row.hunk, [...lines.map((line) => diff.showLine(line.replace(/\r$/, ""))), ...visible]);
        rebuild();
      } catch (e) {
        unexpected("expand lines", e);
        if (this.docs.get(doc.id) === doc && this.req === req) this.actionError = String(e?.message ?? e);
      } finally {
        this.gapBusy = null;
        cx.notify();
      }
    });
  }

  stageHunk(doc, index, cx) {
    const req = this.req, stage = doc.stage, patch = stage?.patches[index];
    if (this.docs.get(doc.id) !== doc || doc.whole || req?.source.kind !== "work" || !patch || this.hunkBusy) return;
    const key = JSON.stringify([req.on, req.root]);
    if (staging.has(key)) { this.actionError = "A hunk is already being staged in this checkout."; cx.notify(); return; }
    const staged = doc.group === "staged";
    const git = (args) => this.gitOf(req, args);
    this.actionError = null;
    this.hunkBusy = { doc, index };
    staging.add(key);
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const why = await guard(req.root, req.on, git, stage.expect);
        if (why) throw new Error(why);
        const now = await git(patchArgs(staged ? ["--cached"] : [], CONTEXT, doc.path));
        if (now.code !== 0 || now.stdout !== stage.raw) throw new Error("The file changed. Review the refreshed diff and try again.");
        const result = await exec("sh", ["-c", APPLY, "git-diff-apply", patch, ...(staged ? ["--reverse"] : [])], { cwd: req.root, on: req.on });
        if (result.code !== 0) throw new Error(result.stderr.trim() || "Git could not apply the hunk to the index.");
        setShared(INDEX_CHANGED, { root: req.root, on: req.on, at: Date.now() });
      } catch (e) {
        unexpected("stage hunk", e);
        if (this.req === req) this.actionError = String(e?.message ?? e);
      } finally {
        this.hunkBusy = null;
        staging.delete(key);
        if (this.req === req) this.lists(cx);
        cx.notify();
      }
    });
  }

  // Shows a file: its diff under the bar, unfolded unless it was viewed.
  select(f, cx) {
    if (!f) return;
    this.cur = { group: f.group, path: f.path }; this.actionError = null; this.filesOver = false;
    this.goal = { id: fileId(f) };
    this.remember("last", JSON.stringify({ ...this.req, path: f.path, group: f.group }));
    if (!this.isViewed(f) || this.folds.get(fileId(f)) === false) this.fold(f, false, cx);
    cx.notify();
  }

  step(by, cx) {
    const all = this.all(), at = all.findIndex((f) => f.path === this.cur?.path && f.group === this.cur?.group);
    if (all.length) this.select(all[(Math.max(0, at) + by + all.length) % all.length], cx);
  }

  // ---- viewed

  key(f) {
    const r = this.req;
    return `${r.on ?? ""}|${r.root}|${sourceKey(r.source)}|${f.group}|${f.path}`;
  }

  // A commit never changes; an uncommitted file is still as it was viewed while it adds and
  // removes as many lines (open() looks closer, at the text, when the file is shown).
  isViewed(f) {
    if (this.range && this.reviewKey) return this.reviewState?.viewed?.[this.reviewFileKey(f)] === f.signature;
    const v = this.viewed[this.key(f)];
    if (!v) return false;
    return this.req.source.kind !== "work" || (v.a === (f.add ?? 0) && v.d === (f.del ?? 0));
  }

  keep() {
    const keys = Object.keys(this.viewed);
    for (const k of keys.slice(0, Math.max(0, keys.length - VIEWED_MOST))) delete this.viewed[k];
    this.remember("viewed", JSON.stringify(this.viewed));
  }

  // Marks of uncommitted files that changed since go, so the list says so at once.
  prune() {
    if (this.req.source.kind !== "work") return;
    let any = false;
    for (const f of this.all()) {
      const k = this.key(f), v = this.viewed[k];
      if (v && (v.a !== (f.add ?? 0) || v.d !== (f.del ?? 0))) { delete this.viewed[k]; any = true; }
    }
    if (any) this.keep();
  }

  // Marks a file viewed, or takes the mark back; `onward`: then shows the next one not viewed.
  mark(f, cx, onward) {
    if (!f) return;
    // A viewed file folds and one to look at again unfolds, whatever it was before.
    this.folds.delete(fileId(f));
    if (this.range) {
      const state = shared(this.reviewKey) ?? {}, viewed = { ...state.viewed }, key = this.reviewFileKey(f);
      const had = viewed[key] === f.signature;
      if (had) delete viewed[key]; else viewed[key] = f.signature;
      if (this.range.incremental) {
        const fullKey = JSON.stringify(["full", f.path]);
        if (!had) review.markSince(viewed, f, fullKey);
        else if (viewed[fullKey] === f.full?.signature) delete viewed[fullKey];
      }
      this.updateReview({ ...state, viewed });
      if (!had && onward) this.nextUnread(f, cx);
      if (had) this.unviewed(f, cx);
      return;
    }
    const k = this.key(f);
    if (this.isViewed(f)) { delete this.viewed[k]; this.keep(); this.unviewed(f, cx); return; }
    this.viewed[k] = this.req.source.kind === "work" ? { a: f.add ?? 0, d: f.del ?? 0, h: this.docOf(f)?.sum ?? null } : 1;
    this.keep();
    if (onward) this.nextUnread(f, cx);
  }

  unviewed(f, cx) {
    if (!this.docOf(f) && !this.folded(f)) this.readMore(f, cx);
  }

  nextUnread(f, cx) {
    // On to the next file not viewed yet, when there is one.
    const all = this.all(), at = all.findIndex((x) => x.path === f.path && x.group === f.group);
    const next = [...all.slice(at + 1), ...all.slice(0, at)].find((x) => !this.isViewed(x));
    if (next) this.select(next, cx);
  }

  reviewFileKey(f) {
    return JSON.stringify([this.range.incremental ? "since" : "full", f.path]);
  }

  updateReview(state) {
    this.reviewState = state;
    setShared(this.reviewKey, state);
  }

  checkpoint(cx) {
    const range = this.range, state = shared(this.reviewKey) ?? {};
    if (!range || state.checkpoint?.tip === range.tip && state.checkpoint.fork === range.fork) return;
    if (JSON.stringify(state.checkpoint ?? null) !== JSON.stringify(range.checkpoint ?? null)) {
      this.take({ ...this.req, path: this.cur?.path }, cx);
      return;
    }
    const checkpoint = { tip: range.tip, fork: range.fork };
    this.updateReview({ ...state, checkpoint });
    this.take({ ...this.req, path: this.cur?.path, scope: "full" }, cx);
  }

  reviewNotes(choices) {
    if (!this.range) return;
    const { root, on, source } = this.req, { tip, fork, from } = this.range;
    const file = this.file();
    openOverlay({ mod: MOD, kind: "dialog", width: 550, height: choices ? 215 : 400, props: {
      reviewNotes: { key: this.reviewKey, root, on, source, tip, fork, from,
        ...(choices ? { choices, path: file.path, signature: file.signature } : {}) },
    } });
  }

  // A click on a line of a pull request's diff, while its page is shown: a remark of the person's own,
  // never a Backlog change note.
  ownRemark(row, split) {
    const f = this.file(), review = this.session?.review;
    if (!review || !f) return;
    const choices = choicesOf(row, split);
    if (!choices.length) return;
    const changes = shared(REVIEW_CHANGES);
    openOverlay({ mod: MOD, kind: "dialog", width: 550, height: 280, props: {
      ownRemark: { choices, path: f.path, review, head: changes?.review === review ? changes.headSha ?? null : null },
    } });
  }

  noteLine(row, split) {
    if (row?.kind === "remark") return;
    // One commit's lines are not the branch's: a remark or a note on them would name another line.
    if (this.req?.source.kind === "commit") return;
    if (this.session?.review) { this.ownRemark(row, split); return; }
    if (this.req?.source.kind === "work") { this.changeNote(row, split); return; }
    const anchors = this.docOf(this.file())?.anchors;
    if (!this.range || !row || !anchors) return;
    const choices = [];
    if (split) {
      if (row.left?.kind === "-") choices.push(anchors.get("old" + row.left.n));
      if (row.right?.kind === "+") choices.push(anchors.get("new" + row.right.n));
    } else if (row.kind === "-") choices.push(anchors.get("old" + row.old));
    else if (row.kind === "+") choices.push(anchors.get("new" + row.next));
    const usable = choices.filter(Boolean);
    if (usable.length) this.reviewNotes(usable);
  }

  // ---- commands

  // The pane's width in its own pixels: the size comes in the window's, which at a zoom are
  // more of them.
  width() { return (this.size?.width ?? 0) / (Number(settings()?.zoom) || 1); }

  narrow() { return this.size ? this.width() < NARROW : false; }

  command(name, cx) {
    if (name === "review-refresh" || name === "review-scope") {
      if (!this.reviewKey) return;
      const scope = name === "review-refresh" ? "auto" : this.range?.incremental ? "full" : "since";
      this.take({ ...this.req, path: this.cur?.path, scope }, cx);
    } else if (name === "checkpoint" && this.range) this.checkpoint(cx);
    else if (name === "review-notes") this.reviewNotes();
    else if (name === "next") this.step(1, cx);
    else if (name === "prev") this.step(-1, cx);
    else if (name === "viewed") this.mark(this.file(), cx, true);
    else if (name === "files") this.pickFile();
    else if (name === "wrap") {
      this.wrap = !this.wrap;
      this.remember("wrap", String(this.wrap));
    } else if (name === "mode") {
      this.mode = this.mode === "split" ? "unified" : "split";
      this.remember("mode", this.mode);
    } else if (name === "beside") {
      if (this.narrow()) this.filesOver = !this.filesOver;
      else { this.beside = !this.beside; this.remember("files", String(this.beside)); }
    } else if (name === "fold-all" || name === "unfold-all") {
      const folded = name === "fold-all", all = this.all();
      for (const f of all) this.folds.set(fileId(f), folded || (this.long.has(fileId(f)) && !this.docOf(f)));
      const unread = all.filter((f) => !this.folded(f) && !this.docOf(f));
      if (unread.length) cx.spawn(async (cx) => { await this.readDocs(cx, unread); cx.notify(); });
    } else if (name === "whole") {
      const f = this.file();
      if (!f) return;
      if (!this.wholes.delete(fileId(f))) this.wholes.add(fileId(f));
      this.folds.set(fileId(f), false);
      this.readMore(f, cx);
    } else if (name === "edit") this.edit();
    else if (name === "part-work" || name === "part-branch" || name === "part-plan") this.pickPart(name.slice(5), cx);
  }

  pickFile() {
    const files = this.groups.flatMap((g) => g.files.map((f) => ({ path: f.path, group: g.id, label: g.id === "files" ? "" : g.label })));
    if (!files.length) return;
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2);
    this.fileChoice = { id, req: this.req };
    openOverlay({ mod: MOD, kind: "dialog", width: 500, height: 386, props: {
      filePicker: { id, files, current: this.cur },
    } });
  }

  filePicked(cx) {
    const choice = this.fileChoice, result = choice && shared(FILE_PICK);
    if (!result || result.target !== choice.id) return;
    this.fileChoice = null;
    cx.spawn(async (cx) => {
      await null;
      if (shared(FILE_PICK)?.target === choice.id) setShared(FILE_PICK, null);
      if (choice.req === this.req) this.select(this.all().find((file) => file.path === result.path && file.group === result.group), cx);
      cx.notify();
    });
  }

  // The file as it is now, in the tab's editor, at the first line that changed.
  edit() {
    const f = this.file(), r = this.req;
    // A pull request's page shows refs fetched into the clone: its working tree is another branch.
    if (!f || !this.tab || this.session?.review) return;
    const here = panes().filter((p) => p.tab === this.tab), editor = here.find((p) => p.mod === EDITOR);
    const me = here.find((p) => p.mod === MOD) ?? here[0];
    if (!editor && !me) return;
    const first = this.docOf(f)?.unified.find((row) => row.kind === "+" || row.kind === "-");
    const line = first?.next ?? null;
    setShared(`${EDITOR}.open`, { tab: this.tab, path: `${r.root}/${f.path}`, on: r.on ?? null, at: Date.now(), ...(line && r.source.kind === "work" ? { select: { line, start: 0, end: 0 } } : {}) });
    if (editor) run("pane.focus", { pane: editor.pane });
    else run("pane.split", { pane: me.pane, direction: "down", mod: EDITOR, props: { tab: this.tab } });
  }

  // Names the pane TITLE, once, when it has no name: a name someone gave it stays. From render(),
  // so a step later (a command is not run inside the draw).
  title(cx) {
    if (this.titled || !this.tab || checking()) return;
    const me = panes().find((p) => p.mod === MOD && p.tab === this.tab);
    if (!me) return;
    this.titled = true;
    if (!me.name) cx.spawn(async () => { await null; run("pane.rename", { pane: me.pane, name: TITLE }); });
  }

  // What the Git panel left in shared state, for this tab's pane.
  requests(cx) {
    const o = shared(OPEN);
    if (!o || o.tab !== this.tab || o.at === this.seen || typeof o.root !== "string" || !o.source) return;
    this.seen = o.at; this.branchSrc = null; this.commits = [];
    cx.spawn(async (cx) => {
      await null;
      if (shared(OPEN)?.at === o.at) setShared(OPEN, null);
      if (Date.now() - o.at < FRESH) this.take(o, cx);
      cx.notify();
    });
  }

  // The pane became the focused one: Herdr gives a mod pane no keyboard by that, so it is
  // taken here, a moment later.
  arrived(cx) {
    const me = panes().find((p) => p.mod === MOD && p.tab === this.tab);
    const now = Boolean(me?.focused);
    if (now && !this.wasFocused) cx.timer.after(60, () => this.handle.focus());
    this.wasFocused = now;
  }

  // ---- drawing

  button(t, id, icon, tip, name, o = {}) {
    return h_flex().id(id).flex_none().h(24).px(o.label ? 7 : 5).gap(4).items_center().rounded(6).text_size(12).tooltip(tip).cursor_pointer()
      .text_color(o.on ? t.foreground : t.muted).when(Boolean(o.on), (e) => e.bg(t.selected))
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => { cx.stop_propagation(); this.command(name, cx); this.handle.focus(); cx.notify(); })
      .when(Boolean(icon), (e) => e.child(svg(icon).size(14).flex_none()))
      .when(Boolean(o.label), (e) => e.child(div().child(o.label)));
  }

  // What is compared, as "base → branch" with the branch's pull request, then the pane's own buttons.
  head(t) {
    const s = this.req?.source, all = this.all(), seen = all.filter((f) => this.isViewed(f)).length;
    const mine = this.session?.root && this.req?.root === this.session.root;
    // A pull request's page names the pull request and its base, not the review refs it was fetched into.
    const page = mine && this.session.review ? this.parts?.parts?.[0] ?? null : null;
    const src = s?.kind === "commit" ? this.branchSrc : s?.kind === "branch" ? s : null;
    const from = page ? page.label.replace(/^Pull request vs | · \d+$/g, "") : src ? review.branchName(src.base) : null;
    const to = page ? `#${this.session.review.split("#")[1]}` : src ? review.branchName(src.branch) : !s ? "Changes" : s.kind === "work" ? "Uncommitted changes" : s.title || s.sha.slice(0, 7);
    const repository = this.session?.repository?.split("/")[1] ?? (this.req ? base(this.req.root) : null);
    const pr = mine && !page && this.shownPart === "branch" ? this.parts?.pr ?? null : null;
    const parts = mine ? this.parts?.parts ?? [] : [], wide = !this.narrow();
    return v_flex().flex_none().border_b(1).border_color(t.border)
      .child(h_flex().h(40).pl(12).pr(8).gap(8).items_center()
        .when(wide && Boolean(repository), (e) => e.child(div().flex_none().text_color(t.muted).child(repository)))
        .child(h_flex().id("gd-compared").flex_1().min_w(0).gap(6).items_center().tooltip(from ? `${from} → ${to}` : to)
          .when(Boolean(from), (e) => e.child(div().flex_none().max_w("45%").truncate().child(from)).child(div().flex_none().text_color(t.muted).child("→")))
          .child(div().min_w(0).truncate().child(to))
          .when(Boolean(pr), (e) => e.child(h_flex().id("gd-pr").flex_none().ml(6).gap(4).items_center().cursor_pointer().tooltip("Open the pull request on GitHub")
            .text_color(pr.state === "OPEN" ? t.successText : t.muted).hover((x) => x.text_color(t.foreground))
            .on_click((_e, cx) => { cx.stop_propagation(); cx.open_url(pr.url); })
            .child(svg(ICON("pull-request")).size(13).flex_none()).child(`#${pr.number}`))))
        .when(all.length > 0, (e) => e
          .child(div().flex_none().text_size(11).text_color(seen === all.length ? t.successText : t.dim).child(`${seen} / ${all.length} viewed`))
          .child(this.button(t, "gd-mode", ICON(this.mode === "split" ? "split" : "unified"), this.mode === "split" ? "Show one column (S)" : "Show side by side (S)", "mode"))
          .child(this.button(t, "gd-beside", CHROME("panel-right"), this.showsFiles() ? "Hide the files" : "Show the files", "beside", { on: this.showsFiles() }))
          .child(this.menu(t))))
      .when(parts.length > 1, (e) => e.child(h_flex().px(10).pb(8).gap(2)
        .children(parts.map((p) => this.button(t, `gd-part-${p.kind}`, null, p.tip, `part-${p.kind}`, { label: p.label, on: this.shownPart === p.kind })))));
  }

  // The rest of what the pane can do, behind ⋯.
  menu(t) {
    const r = this.range, state = this.reviewState ?? {}, count = (state.notes ?? []).length;
    const marked = r && state.checkpoint?.tip === r.tip && state.checkpoint.fork === r.fork;
    const f = this.file(), check = (on) => (on ? "✓" : "");
    const items = [
      ["wrap", "Wrap long lines", check(this.wrap)],
      ["mode", "Side by side", check(this.mode === "split")],
      f ? ["whole", `Whole file: ${base(f.path)}`, check(this.wholes.has(fileId(f)))] : false,
      ["files", "Find a file…", "F"], ["fold-all", "Fold all files", ""], ["unfold-all", "Unfold all files", ""],
      ...(this.reviewKey ? [null,
        ["review-refresh", "Refresh", ""],
        Boolean(r?.since) && ["review-scope", r.incremental ? "Show whole branch" : "Since my last review", ""],
        Boolean(r && !marked) && ["checkpoint", "Mark this revision reviewed", ""],
        Boolean(r) && ["review-notes", count ? `Notes (${count})` : "Notes", ""]] : []),
    ].filter((item) => item === null || Array.isArray(item));
    return Popover.new("gd-menu").anchor("top_right").open(this.menuOpen === true)
      .on_open_change((open, cx) => { this.menuOpen = open; cx.notify(); })
      .trigger(div().id("gd-more").flex_none().w(26).h(24).flex().items_center().justify_center().rounded(6).cursor_pointer()
        .text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip("More").child("⋯"))
      .content(v_flex().w(250).p(4).gap(1).mt(4).rounded(8).bg(t.popover).border(1).border_color(t.border)
        .children(items.map((item, i) => (item === null ? div().h(1).mx(4).my(3).bg(t.border)
          : h_flex().id(`gd-menu-${i}`).h(26).px(8).gap(8).items_center().rounded(5).cursor_pointer().text_size(12.5).text_color(t.foreground).hover((s) => s.bg(t.border))
            .on_click((_e, cx) => { this.menuOpen = false; this.command(item[0], cx); cx.notify(); })
            .child(div().flex_1().min_w(0).truncate().child(item[1])).child(div().flex_none().text_color(t.muted).child(item[2]))))));
  }

  // Why the range is not the whole branch, or that it is and why.
  rangeNote(t) {
    const r = this.range, words = [r.incremental ? "Since your last review" : "", r.notice].filter(Boolean).join(" · ");
    return words ? div().flex_none().px(12).py(5).border_b(1).border_color(t.border).text_size(11).text_color(t.muted).child(words) : div();
  }

  // ---- the files and commits beside the diff

  showsFiles() { return this.all().length + this.commits.length > 0 && (this.narrow() ? this.filesOver === true : this.beside); }

  files(t) {
    const out = [];
    let n = 0;
    for (const g of this.groups) {
      if (this.groups.length > 1 || g.id !== "files") out.push(div().h(26).flex_none().px(8).flex().items_center().text_size(11).text_color(t.dim).child(`${g.label} · ${g.files.length}`));
      const closed = new Set([...this.closedDirs].filter((k) => k.startsWith(`${g.id}\0`)).map((k) => k.slice(g.id.length + 1)));
      for (const row of treeRows(g.files, closed)) {
        if (++n > FILES) break;
        const line = h_flex().id(`gd-f-${g.id}-${n}`).h(28).flex_none().pl(8 + row.depth * 12).pr(8).gap(6).items_center().rounded(6).cursor_pointer().hover((s) => s.bg(t.hover));
        if (row.kind === "dir") {
          const key = `${g.id}\0${row.path}`;
          out.push(line.on_click((_e, cx) => { if (!this.closedDirs.delete(key)) this.closedDirs.add(key); cx.notify(); })
            .child(svg(CHROME(row.open ? "chevron-down" : "chevron-right")).size(10).flex_none().text_color(t.muted))
            .child(div().flex_1().min_w(0).truncate().child(row.name)));
          continue;
        }
        const file = { ...row.file, group: g.id }, viewed = this.isViewed(file);
        out.push(line.tooltip(file.path).when(this.cur?.path === file.path && this.cur.group === g.id, (e) => e.bg(t.selected))
          .on_click((_e, cx) => { this.select(file, cx); this.handle.focus(); cx.notify(); })
          .child(viewed ? svg(CHROME("check")).size(11).flex_none().text_color(t.successText)
            : div().w(11).flex_none().text_size(11).text_color(markColor(t, file.mark)).child(file.mark))
          .child(div().flex_1().min_w(0).truncate().text_color(viewed ? t.muted : t.foreground).child(row.name))
          .child(this.counts(t, file)));
      }
    }
    if (n > FILES) out.push(div().px(8).h(24).text_size(11).text_color(t.dim).child(`Only the first ${FILES} rows are shown; press F to find a file`));
    const narrow = this.narrow();
    return v_flex().h_full().min_h(0).when(narrow, (e) => e.flex_1().min_w(0)).when(!narrow, (e) => e.w(LIST).flex_none().border_l(1).border_color(t.border))
      .child(div().flex_1().min_h(0).relative()
        .child(v_flex().id("gd-files").absolute().inset_0().overflow_y_scroll().p(6).children(out))
        .child(Scrollbar.vertical("gd-files").absolute().inset_0()))
      .when(this.commits.length > 0, (e) => e.child(this.commitList(t)));
  }

  commitList(t) {
    const shown = this.req?.source.kind === "commit" ? this.req.source.sha : null, now = Date.now();
    const row = (id, on, pick) => v_flex().id(id).flex_none().px(8).py(5).gap(2).rounded(6).cursor_pointer().when(on, (e) => e.bg(t.selected)).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { if (!on) this.pickCommit(pick, cx); this.handle.focus(); cx.notify(); });
    return v_flex().flex_none().border_t(1).border_color(t.border)
      .child(h_flex().h(34).px(14).items_center().child(div().flex_1().child("Commits")).child(div().text_size(11).text_color(t.dim).child(this.commits.length === COMMITS ? `${COMMITS}+` : String(this.commits.length))))
      .child(div().id("gd-commits").max_h(200).overflow_y_scroll().px(6).pb(6).child(v_flex().gap(1)
        .child(row("gd-commit-all", !shown, null).child("All changes"))
        .children(this.commits.map((c) => row(`gd-commit-${c.sha}`, shown === c.sha, c).tooltip(c.title)
          .child(div().w_full().truncate().child(c.title))
          .child(div().w_full().truncate().text_size(11).text_color(t.dim).child(`${c.sha.slice(0, 9)} · ${c.author} · ${ago(c.at, now)}`))))));
  }

  counts(t, file) {
    return h_flex().flex_none().gap(3).items_center().text_size(12)
      .when(file.add > 0, (e) => e.child(div().text_color(t.successText).child(`+${file.add}`)))
      .when(file.del > 0, (e) => e.child(div().text_color(t.errorText).child(`−${file.del}`)));
  }

  // ---- the diffs

  // A file's header: folded or not, its name and folder, how much changed, viewed or not. In the list
  // it has no handlers of its own (press() tells its circle from the rest); over the list, as `bar`,
  // it has.
  header(t, f, bar = false) {
    const viewed = this.isViewed(f), dir = parent(f.path);
    const circle = div().flex_none().w(24).h(24).flex().items_center().justify_center()
      .child(viewed ? svg(CHROME("circle-check")).size(15).text_color(t.successText) : div().w(13).h(13).rounded(7).border(1.5).border_color(t.muted));
    const line = h_flex().w_full().h(HEAD).flex_none().pl(10).pr(8).gap(7).items_center().bg(t.surface).font_family(fonts.base).text_size(12.5)
      .child(svg(CHROME(this.folded(f) ? "chevron-right" : "chevron-down")).size(11).flex_none().text_color(t.muted))
      .child(div().flex_none().max_w("60%").truncate().text_color(t.foreground).child(base(f.path)))
      .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(dir))
      .child(this.counts(t, f));
    if (!bar) return line.child(circle);
    return line.id("gd-bar").cursor_pointer().tooltip(f.path)
      .on_click((_e, cx) => { this.fold(f, !this.folded(f), cx); this.handle.focus(); })
      .when(Boolean(this.tab) && f.mark !== "D" && !this.session?.review, (e) => e.child(this.button(t, "gd-edit", ICON("edit"), "Open the file in the editor (O)", "edit")))
      .child(circle.id("gd-viewed").rounded(6).cursor_pointer().tooltip(viewed ? "Viewed: click to take the mark back (V)" : "Mark as viewed (V)").hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { cx.stop_propagation(); this.mark(f, cx); cx.notify(); }));
  }

  // The text of one line: in pieces where words changed, so those are colored stronger.
  text(doc, line, t, part, ends) {
    if (part > 0 && (!ends || part >= ends.length)) return div();
    const strong = line.kind === "+" ? t.successText + "50" : t.errorText + "50";
    let pieces = doc.styles.get(lineKey(line));
    const start = ends?.[part - 1] ?? 0, end = ends?.[part] ?? line.text.length;
    if (!pieces) return div().flex_none().whitespace_nowrap().child(hard(line.text.slice(start, end)) || " ");
    if (ends) pieces = wrap.clipPieces(pieces, start, end);
    return h_flex().flex_none().children(pieces.map((p) => div().flex_none().whitespace_nowrap()
      .when(Boolean(p.tone), (e) => e.text_color(t[toneColor[p.tone]]))
      .when(p.marked, (e) => e.bg(strong).rounded(2)).child(hard(p.text))));
  }

  // The unchanged lines between two hunks, a click on which shows them, and the hunk's Stage or
  // Unstage at the right (press()).
  gap(doc, row, t) {
    const hide = row.action === "hide", staging = this.hunkBusy?.doc === doc && this.hunkBusy.index === row.stage;
    const reading = !hide && this.gapBusy?.doc === doc && this.gapBusy.hunk === row.hunk;
    const count = hide ? row.showing : row.count - row.showing;
    const words = row.kind === "hunk" ? "" : reading ? "Reading…" : `${hide ? "Hide " : ""}${count} unmodified line${count === 1 ? "" : "s"}`;
    return h_flex().w_full().h(GAP).flex_none().px(10).gap(8).items_center().font_family(fonts.base).text_size(12).text_color(t.muted)
      .when(row.stage !== undefined || Boolean(doc.oldBlob), (e) => e.cursor_pointer())
      .child(div().flex_1().min_w(0).truncate().child(words))
      .when(row.stage !== undefined, (e) => e.child(div().flex_none().w(STAGE).h(20).flex().items_center().justify_center().rounded(5).bg(t.raised).text_size(11)
        .text_color(staging ? t.muted : t.foreground).child(staging ? "Updating…" : doc.stage?.staged ? "Unstage hunk" : "Stage hunk")));
  }

  // An added or removed line's background and the ink of its edge.
  tint(kind, t) { return kind === "+" ? `${t.successText}26` : kind === "-" ? `${t.errorText}26` : null; }
  edge(kind, t) { return kind === "+" ? t.successText : kind === "-" ? t.errorText : null; }

  // A walkthrough step's lines (REVIEW_JUMP): the accent, faint, over whatever the line was.
  lit(t) { return `${t.accent}38`; }

  // A picked remark's rows under its line: the head (kind, line, decision), then its words.
  remarkRow(row, t) {
    const ink = row.decision === "approved" ? t.successText : row.decision === "rejected" ? t.muted : t.blocked;
    return h_flex().w_full().h(ROW).flex_none().items_center().bg(t.raised).border_l(3).border_color(t.accent)
      .pl(NUMBER).pr(10).font_family(fonts.base).text_size(11.5)
      .child(div().min_w(0).truncate().text_color(row.head ? ink : t.foreground).when(row.head, (e) => e.font_semibold())
        .when(!row.head && row.decision === "rejected", (e) => e.line_through()).child(hard(row.words)));
  }

  // A file's rows: a picked remark's put under its line, kept while the same rows and mark show.
  shownRows(doc, side) {
    const rows = side ? doc.split : doc.unified;
    if (!this.marks(doc) || !this.mark.remark) return rows;
    const columns = Math.max(40, Math.floor((this.room() - NUMBER - 20) / CHAR));
    const c = this.remarkRows;
    if (c?.rows === rows && c.mark === this.mark && c.columns === columns) return c.out;
    const out = withRemark(rows, this.mark, side, columns);
    this.remarkRows = { rows, mark: this.mark, columns, out };
    return out;
  }

  number(n, t, kind) {
    return div().w(NUMBER).flex_none().pr(6).text_right().text_size(11).text_color(this.edge(kind, t) ?? t.dim).child(n === undefined || n === null ? "" : String(n));
  }

  // One line of code, or half of a row side by side: its edge, its numbers, its text.
  line(el, doc, line, t, part, ends, lit, numbers) {
    const bg = lit ? this.lit(t) : this.tint(line.kind, t), edge = this.edge(line.kind, t);
    return el.items_center().when(Boolean(bg), (e) => e.bg(bg))
      .child(div().w(STRIPE).h_full().flex_none().when(Boolean(edge), (e) => e.bg(edge)))
      .children(numbers.map((n) => this.number(part ? null : n, t, line.kind)))
      .child(div().w(AFTER).flex_none()).child(this.text(doc, line, t, part, ends));
  }

  codeRow(doc, { row, part, ends }, t) {
    if (row.kind === "remark") return this.remarkRow(row, t);
    if (row.kind === "gap" || row.kind === "hunk") return this.gap(doc, row, t);
    const marks = this.marks(doc);
    if (!isSplit(row)) return this.line(h_flex().w_full().h(ROW).flex_none(), doc, row, t, part, ends?.[0], marks && rowMarked(row, this.mark, false), [row.old, row.next]);
    // A jump's lines are on one side: the left half for removed code, the right one else.
    const half = (side, cuts, old) => {
      const el = h_flex().flex_1().flex_basis(0).min_w(0).h_full().overflow_hidden();
      if (!side) return el.bg(t.raised + "50");
      return this.line(el, doc, side, t, part, cuts, marks && (this.mark.side === "old") === old && rowMarked(row, this.mark, true), [side.n]);
    };
    return h_flex().w_full().h(ROW).flex_none().child(half(row.left, ends?.[0], true)).child(div().w(1).h_full().flex_none().bg(t.border)).child(half(row.right, ends?.[1], false));
  }

  // The width the diff has.
  room() { return this.width() - (!this.narrow() && this.showsFiles() ? LIST : 0); }

  // A file's items (stack.js), kept while its diff, its rows and the room for them are the same.
  segment(f) {
    const id = fileId(f), doc = this.docOf(f), folded = this.folded(f);
    const side = this.mode === "split" && Boolean(doc) && !doc.oneSided;
    let rows = null, say = null, room = HEAD, columns = null;
    if (!folded && !doc) { say = "Reading…"; room = ROW * Math.min((f.add ?? 0) + (f.del ?? 0) + 6, 400); }
    else if (!folded) {
      rows = doc.note || doc.binary ? null : this.shownRows(doc, side);
      if (doc.note) say = doc.note;
      else if (doc.binary) say = "A binary file: there are no lines to compare";
      else if (!rows.length) say = f.mark === "D" ? "The file was deleted, and it was empty" : "No lines changed (only the file's mode, or it is empty)";
      else if (doc.cut) say = `Only the first ${diff.MOST} lines are shown`;
      if (this.wrap) {
        const code = side ? (this.room() - 1) / 2 - NUMBER : this.room() - NUMBER * 2;
        columns = Math.max(10, Math.floor((code - STRIPE - AFTER - 10) / CHAR));
      }
    }
    const held = this.segments.get(id);
    if (held && held.doc === doc && held.rows === rows && held.say === say && held.room === room && held.columns === columns) return held;
    const made = { id, doc, rows, say, room, columns, items: fileItems({ rows, say, split: side, columns, room }) };
    this.segments.set(id, made);
    return made;
  }

  // Every file's rows as one list. Laid out anew, it keeps the line the reader is on, or goes to the
  // file or the lines asked for (this.goal).
  planNow() {
    const files = this.all();
    const digits = [...this.docs.values()].reduce((n, doc) => Math.max(n, String(doc.last).length), 3);
    NUMBER = Math.ceil(digits * CHAR) + 10;
    const made = files.map((f) => this.segment(f)), was = this.plan;
    const same = was && was.made.length === made.length && was.made.every((s, i) => s === made[i]);
    const plan = this.plan = same ? was : { ...stack(made), made, docs: new Map(made.map((m) => [m.id, m.doc])) };
    const goal = this.goal;
    if (goal?.top) { this.goal = null; this.scrollTo(plan, 0); }
    else if (goal) {
      const start = fileStart(plan, goal.id), ready = this.docs.has(goal.id);
      if (start >= 0 && (!goal.mark || ready)) {
        let to = start;
        if (goal.mark) {
          for (let i = start; plan.ids[i] === goal.id; i++) if (rowMarked(plan.items[i].row, goal.mark, isSplit(plan.items[i].row))) { to = Math.max(start, i - 2); break; }
        }
        this.goal = null;
        this.scrollTo(plan, to);
      }
    } else if (!same) {
      const to = keepPlace(was, plan, this.y());
      if (to >= 0) this.scrollTo(plan, to);
    }
    return plan;
  }

  // Where the list is scrolled to: where it was last sent, until it has been drawn there.
  y() { return this.sentTo ?? this.scroll.offset().y; }

  scrollTo(plan, index) {
    if (!plan.items.length) return;
    this.sentTo = plan.tops[index];
    this.scroll.scroll_to_item(index, "top");
  }

  // The list was scrolled by hand: a moment later, when it has moved, the bar names the file at its
  // top and the tree marks it.
  scrolled(cx) {
    if (this.looking) return;
    this.looking = true;
    cx.timer.after(60, (cx) => {
      this.looking = false;
      const id = this.plan ? fileAt(this.plan, this.y()) : null, f = id && this.all().find((x) => fileId(x) === id);
      if (!f || (id === this.topId && fileId(this.cur ?? {}) === id)) return;
      this.cur = { group: f.group, path: f.path };
      cx.notify();
    });
  }

  // A click on an item of the list. Its parts have no handlers of their own, so where the button went
  // down says which one it was.
  press(plan, index, cx) {
    const item = plan.items[index], f = this.all().find((x) => fileId(x) === plan.ids[index]), doc = plan.docs.get(plan.ids[index]);
    if (plan !== this.plan || !item || !f) return;
    this.handle.focus();
    if (item.kind === "head") {
      if (this.fromRight <= 36) this.mark(f, cx); else this.fold(f, !this.folded(f), cx);
    } else if (item.kind === "row" && doc) {
      const row = item.row;
      if (row.stage !== undefined && (row.kind === "hunk" || this.fromRight <= STAGE + 14)) this.stageHunk(doc, row.stage, cx);
      else if (row.kind === "gap") this.expand(doc, row, cx);
      else if (row.kind !== "hunk") { this.cur = { group: f.group, path: f.path }; this.noteLine(row, isSplit(row)); }
    }
    cx.notify();
  }

  table(t, cx) {
    const say = (text) => div().p(16).text_color(t.dim).child(text);
    const files = this.all();
    if (!files.length) return say(this.sessionError ?? this.error ?? (!this.req ? "Pick a session in the menu, or focus a Claude tab, to see what it changed" : this.loaded ? "Nothing changed here" : "Reading…"));
    const plan = this.planNow(), byId = new Map(files.map((f) => [fileId(f), f]));
    this.topId = fileAt(plan, this.y());
    const top = byId.get(this.topId) ?? files[0];
    const lines = v_virtual_list("gd-rows", plan.items.length, plan.sizes, (i) => String(i), (range) => {
      this.sentTo = null;
      const out = [];
      for (let i = range.start; i < range.end; i++) {
        const item = plan.items[i], f = byId.get(plan.ids[i]);
        out.push(item.kind === "head" ? this.header(t, f)
          : item.kind === "space" ? div().w_full().h(item.height)
          : item.kind === "say" ? div().w_full().h(item.height).px(14).pt(9).font_family(fonts.base).text_size(12).text_color(t.dim).child(item.words)
          : this.codeRow(plan.docs.get(plan.ids[i]), item, t));
      }
      return out;
    }).track_scroll(this.scroll).size_full().on_item_click((key, cx) => this.press(plan, Number(key), cx));
    const widest = this.wrap ? 0 : Math.max(0, ...[...this.docs.values()].filter((d) => this.mode !== "split" || d.oneSided).map((d) => d.widest));
    const width = widest ? NUMBER * 2 + STRIPE + AFTER + (widest + 2) * CHAR : 0;
    return v_flex().size_full().min_h(0)
      .child(this.header(t, top, true))
      .child(div().id("gd-lines").flex_1().min_h(0).relative().font_family(MONO).text_size(SIZE)
        .on_mouse_down("left", (e) => { this.fromRight = e.bounds ? (e.bounds.x + e.bounds.width - e.position.x) / (Number(settings()?.zoom) || 1) : Infinity; })
        .on_mouse_up("left", (_e, cx) => this.scrolled(cx))
        .on_scroll_wheel((_e, cx) => this.scrolled(cx))
        .child(width ? div().id("gd-x").size_full().overflow_x_scrollbar().child(div().w_full().min_w(width).h_full().child(lines)) : lines)
        .child(Scrollbar.vertical("gd-rows").viewport_from_layout().absolute().inset_0()));
  }

  // The pane's size as it is dragged: a long list is laid out again only once the size rests.
  resized(size, cx) {
    this.next = size;
    if (!this.size || (this.plan?.items.length ?? 0) < LONG_LIST) { this.size = size; cx.notify(); return; }
    if (this.resting) return;
    this.resting = true;
    const rest = (cx) => {
      const last = this.next;
      cx.timer.after(REST, (cx) => {
        if (this.next !== last) { rest(cx); return; }
        this.resting = false; this.size = last;
        cx.notify();
      });
    };
    rest(cx);
  }

  render(cx) {
    if (this.picker) return this.picker.render(cx);
    if (this.notes) return this.notes.render(cx);
    if (this.note) return this.note.render(cx);
    if (this.own) return this.own.render(cx);
    this.reviewState = this.reviewKey ? shared(this.reviewKey) : null;
    face();
    this.title(cx);
    for (const [name, value] of Object.entries(this.pending)) localStorage.setItem(name, value);
    this.pending = {};
    this.requests(cx);
    this.follow(cx);
    this.jumped(cx);
    // A note saved or sent: read at once, not on the next tick.
    if (shared(NOTES_CHANGED) !== this.notesSeen) { this.notesSeen = shared(NOTES_CHANGED); cx.spawn((cx) => this.readNotes(cx)); }
    this.filePicked(cx);
    this.arrived(cx);
    const t = palette(theme()), files = this.showsFiles(), over = files && this.narrow();
    return v_flex().id("git-diff").size_full().min_h(0).bg(t.background).font_family(fonts.base).text_color(t.foreground).text_size(12.5)
      .track_focus(this.handle)
      .on_size_change((size, cx) => this.resized(size, cx))
      // The mouse's side buttons: back to the file before, forward to the next one.
      .on_mouse_down("back", (_e, cx) => { this.command("prev", cx); cx.notify(); })
      .on_mouse_down("forward", (_e, cx) => { this.command("next", cx); cx.notify(); })
      .on_key_down((e, cx) => {
        const m = e.modifiers ?? {};
        if (m.control || m.alt || m.platform) return;
        const name = { j: "next", down: "next", k: "prev", up: "prev", v: "viewed", s: "mode", w: "whole", o: "edit", f: "files" }[e.key];
        if (!name) return;
        this.command(name, cx);
        cx.stop_propagation();
        cx.notify();
      })
      .child(this.head(t))
      .when(Boolean(this.reviewKey && this.range), (e) => e.child(this.rangeNote(t)))
      .child(h_flex().flex_1().min_h(0).items_stretch()
        .when(!over, (e) => e.child(v_flex().flex_1().min_w(0).min_h(0)
          .when(Boolean(this.actionError), (e) => e.child(message(h_flex().flex_none().mx(10).my(5), { marker: div() })
            .child(div().flex_1().min_w(0).child(this.actionError))
            .child(div().id("gd-dismiss-error").cursor_pointer().text_color(t.muted).tooltip("Dismiss")
              .on_click((_e, cx) => { this.actionError = null; cx.notify(); }).child("×"))))
          .child(div().flex_1().min_h(0).child(this.table(t, cx)))))
        .when(files, (e) => e.child(this.files(t))))
      .child(this.notesBar(t));
  }
}
