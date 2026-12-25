// The Activity pane (design artboard SessionSidebar): the `activity` block pinned on the right of
// the Session column's views (layouts/backlog.json), shown and hidden by the Activity button at the
// right of the Session header (backlog-area), the facts of the session that header names — its
// Backlog entry with type and status, its branch and worktree, its pull request, its task list,
// what its context holds, and the artifacts it published. It follows the header's rule
// (./session.js followedSessionAddress): the session picked in the menu (`backlog.selectedSession`)
// while focus stays on its tab, else the focused tab's agent. backlog-area hides the pane on the
// Notifications page. From a switch until the new session's transcript is read the pane is empty
// (./session.js paneShows), so it never shows one session's facts under another's name.
// It sits flat on the session's canvas;
// the layout's divider on its left is its edge and its drag handle.
//
// The task list, context, artifacts, branch and worktree come from the session's Claude Code
// transcript (~/.claude/projects/<folder>/<session>.jsonl), read a new part at a time
// (./session.js folds it). So does the entry: what Backlog last answered about it in the session,
// else the pasted entry's title, else the terminal's `backlog.entry` label. This mod never asks
// Backlog, so a status is only as fresh as that answer and is shown with its time. The context's
// window also reads the Claude Code settings files —
// the settings.json of the Claude folder the session runs under (~/.claude, or its account's) and
// the session folder's .claude/settings.json and settings.local.json —
// once a minute. The pull requests it names are also read off the session's sub-agent
// transcripts (<session>/subagents/*.jsonl, for them alone). GitHub says the rest through gh: `gh pr
// list --head <branch>` in the session's checkout for the branch's own, at most once a minute per
// checkout and branch, at once after a push or gh pr create, and quietly nothing when gh is missing
// or fails; the ones the transcripts name, else the one the entry's text links, are
// asked by url as often, until they are merged. The Changes section at the bottom has a
// row per pull request, and one for work none of them carries: the checkout's lines added and
// removed against the branch's pull request's base (else origin's default branch) with
// `git diff --shortstat` from the merge base, every 10 s, with Create PR, which asks the session
// for the pull request through `hc send`. A click on those lines, or on a pull request's number and
// lines, opens the Changes tab. A pull request's Auto-fix and Auto-archive (./pull-request-options.js)
// are watched for every session, shown or not, while the window is hidden too. The
// orchestrator and a project manager change no repository, so they have no Changes section. props: { contextWindow? } — the window to
// measure the context against, over anything the settings or the transcript say.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Popover } from "gpui-base";
import { readFile, readdir, exists } from "fs/promises";
import os from "os";
import { agents, appHome, checking, exec, focused, hc, home, layout, panes, props, readTextFile, run, setShared, shared, terminals, theme, window as app } from "herdr";
import { claudeFoldersReader } from "./agent-settings.js";
import { claudeFiles, sessionFolders, transcriptIn } from "./claude-files.js";
import { design, fonts, hoverButton, hoverItem, message, palette } from "./backlog-theme.js";
import {
  SELECTED, branchPullRequest, changesNothing, contextBreakdown, emptyFacts, followedSessionFrom, foldSubagentText, foldText, formatShare, formatTokens,
  ASK_GITHUB_MS, COUNT_CHANGES_MS, changesFromShortstat, checksLook, createPrState, createPrText, diffBase, formatCount, ghArguments, githubTarget, labelledSession, linesFromGrep, looseChanges, paneShows,
  prLook, prOpened, pullRequestFromGh, resolveWindow, samePullRequest, sessionEntry, shouldAskGitHub, shownPullRequests, taskLook, windowLabel, worktreeText,
} from "./session.js";
import {
  OPTIONS, archiveCommand, autoMergeArguments, fixText, hasBusyChild, mergeMethodArguments, mergeWhenReady, optionsFor, toldOf, watchStep, watchedPullRequests, withOptions,
} from "./pull-request-options.js";
import { tabCommands } from "./tab-commands.js";

const CLAUDE = `${home()}/.claude`;
// Every Claude folder a session may run under: ~/.claude, then each account's in the Backlog agent
// settings (./agent-settings.js claudeFoldersReader, backlog-agents' copy), read again at most every 30 s.
const claudeFoldersNow = claudeFoldersReader({ read: (path) => readFile(path, "utf8"), appHome, home: home() });
// Those folders' files, an account's outside home included (./claude-files.js, backlog-agents' copy).
const claudeFs = claudeFiles({ fs: { readdir, readFile, exists }, readTextFile, exec, home: home() });
// How often the shown session's transcript is looked at.
const TICK_MS = 2_000;
const IDLE_MS = 15_000;
// A terminal's session is looked up again this often: /clear starts a new transcript.
const LOCATE_MS = 60_000;
// At most this much of a transcript is decoded per read; a long one takes several reads.
const CHUNK = 4 * 1024 * 1024;
// The sub-agent transcripts are looked at again at least this often while the main one is quiet.
const SUBAGENTS_MS = 10_000;
// How long a pull request that appeared while the pane watched stays marked as just opened.
const OPENED_MS = 10 * 60_000;
// How often the pull requests with Auto-fix or Auto-archive on are looked at; GitHub is still asked
// about each at most every ASK_GITHUB_MS.
const WATCH_MS = 15_000;
// How long a Create PR, an Auto-fix or a Merge when ready that failed says so.
const ERROR_MS = 60_000;
// At most this many files git does not track yet have their lines counted.
const MAX_NEW_FILES = 200;
// How long a copy button shows its tick.
const COPIED_MS = 1_500;

// The process tree, parent pid → [{ pid }], as backlog-chat reads it.
async function children() {
  const win = /^win/.test(os.platform());
  const r = win
    ? await exec("powershell", ["-NoProfile", "-Command", "Get-CimInstance Win32_Process | ForEach-Object { '{0}|{1}' -f $_.ProcessId, $_.ParentProcessId }"])
    : await exec("ps", ["-A", "-o", "pid=,ppid="]);
  const map = new Map();
  for (const line of r.stdout.split("\n")) {
    const m = /^(\d+)\D+(\d+)/.exec(line.trim());
    if (m) map.set(Number(m[2]), [...(map.get(Number(m[2])) ?? []), Number(m[1])]);
  }
  return map;
}

// The transcript id of the Claude running under a terminal: its sessions/<pid>.json, found by
// walking the terminal's process tree.
async function sessionUnder(address) {
  const got = await hc(["get", address, "--json"]);
  if (got.code !== 0) return null;
  const shell = JSON.parse(got.stdout)?.pid;
  if (!Number.isFinite(shell)) return null;
  // pid → the Claude folder whose sessions/ holds it.
  const known = await sessionFolders(claudeFs, await claudeFoldersNow());
  const tree = known.has(shell) ? null : await children();
  const queue = [shell];
  while (queue.length) {
    const pid = queue.shift();
    if (known.has(pid)) {
      const file = JSON.parse(await claudeFs.readText(`${known.get(pid)}/sessions/${pid}.json`));
      return typeof file?.sessionId === "string" ? file.sessionId : null;
    }
    queue.push(...(tree?.get(pid) ?? []));
  }
  return null;
}

// A shown session's state that is read from its files and from GitHub, before any is read.
// `read`: its transcript was read to the end once; `primed`: GitHub and the checkout were asked once
// too. `problem` is what to say instead, its tone "info" for a terminal with no session or transcript
// yet, "error" for a failure.
const unread = () => ({ read: false, problem: null, problemTone: "error", entry: null, side: new Map(), sideAt: 0, nudgesSeen: 0, github: null, prUrls: [], primed: false, opened: null, changes: null, changesSeen: 0 });

// A session's transcript, under whichever Claude folder it ran in.
async function transcriptOf(sessionId, cwd) {
  return transcriptIn(claudeFs, await claudeFoldersNow(), sessionId, cwd);
}

// A settings file's JSON, or null when it is missing or does not parse.
async function settingsAt(file) {
  try {
    const text = await claudeFs.readText(file);
    if (!text) return null;
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

// The Claude folder a transcript is under: <folder>/projects/<project>/<session>.jsonl.
const claudeOf = (file) => (file ? file.split("/").slice(0, -3).join("/") || CLAUDE : CLAUDE);

// The settings files that can set the auto-compact window, the most specific first: the session
// folder's, then the settings.json of the Claude folder the session runs under (`claude`).
async function settingsFor(cwd, claude = CLAUDE) {
  const files = cwd ? [`${cwd}/.claude/settings.local.json`, `${cwd}/.claude/settings.json`] : [];
  files.push(`${claude}/settings.json`);
  return (await Promise.all(files.map(settingsAt))).filter(Boolean);
}

// The merged purple GitHub and Claude Desktop use: the tokens hold no such hue.
const MERGED = "#A78BFA";

const failure = (e) => String(e?.message ?? e);
// The first line a failed command wrote.
const firstLine = (r) => String(r.stderr || r.stdout || "").trim().split("\n", 1)[0];

// Each Context category's colour in the bar and before its row, from the palette's names — none
// of the needs-you or error colours, so the bar never reads as a warning.
const CATEGORY_COLOR = {
  systemTools: "idle", mcpTools: "working", messages: "accent", memory: "done", systemPrompt: "unknown",
  skills: "muted", mcpInstructions: "strong", agents: "light", buffer: "dim",
};
// The rows that open in place to what they count.
const EXPANDS = new Set(["mcpTools", "memory", "skills", "agents"]);
const SOURCE_WORDS = { layout: "the layout's contextWindow", settings: "the Claude Code settings", compaction: "where the session last compacted", auto: "Claude Code's auto setting for this model" };
const ESTIMATE_TIP = "Estimated: counted from characters and scaled to the measured total";

export default class SessionSidebar extends View {
  init(_props, cx) {
    // The terminal shown and what is known of it: { address, sessionId, locatedAt, file, pos, facts,
    // settings, … } (follow, unread). A read holds on to the one it began with, so a read that ends
    // after a switch changes nothing of the session shown by then.
    this.shown = null;
    // The `shown` being read, null while none is.
    this.busy = null;
    // The Context rows opened in place, by key.
    this.open = new Set();
    // The Context section folded to its heading; it opens expanded.
    this.contextCollapsed = false;
    // What GitHub last said: { at, pr }, per pull request's url in lower case, and per checkout and
    // branch ("<root>\0<branch>") with `answered`, whether it ever did.
    this.github = new Map();
    // A session folder's git top level, once asked: folder → root or null.
    this.roots = new Map();
    // What the checkout last counted against its base, per checkout and base: { at, changes }.
    this.changes = new Map();
    // The Changes section folded to its heading, and the id of its menu that is open.
    this.changesCollapsed = false;
    this.menu = null;
    // The last Create PR per terminal: { at }, null while it is being sent; and what went wrong.
    this.asked = new Map();
    this.askErrors = new Map();
    // The same per pull request, by url in lower case; and those whose Merge when ready is being set.
    this.prErrors = new Map();
    this.merging = new Set();
    this.watching = false;
    // When Auto-fix or Auto-archive was last tried, per session and pull request.
    this.tried = new Map();
    // The copy button that just copied: { id }, until its tick times out.
    this.copied = null;
    // The id of the hovered fact or pull request row, whose button shows (./backlog-theme.js hoverItem).
    this.hovered = null;
    if (checking()) return;
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    cx.timer.after(50, (cx) => this.tick(cx));
    cx.timer.every(WATCH_MS, (cx) => this.watch(cx));
  }

  address() {
    return followedSessionFrom(shared(SELECTED), focused(), agents());
  }

  // Drops what was shown for the session at `address`, or for none. Answers whether it was another.
  follow(address) {
    if ((this.shown?.address ?? null) === address) return false;
    // `settings`: the Claude Code settings read for the session's folder.
    this.shown = address && { address, sessionId: null, locatedAt: 0, file: null, pos: 0, facts: emptyFacts(), settings: { cwd: undefined, at: 0, list: [] }, ...unread() };
    this.menu = null;
    return true;
  }

  tick(cx) {
    if (app()?.visible === false) return;
    if (this.follow(this.address())) cx.notify();
    const s = this.shown;
    // One read at a time per session; a slow one for the session left behind holds nothing up.
    if (!s || this.busy === s) return;
    this.busy = s;
    cx.spawn(async (cx) => {
      const draw = () => {
        if (this.shown === s) cx.notify();
      };
      try {
        if (await this.refresh(s, draw)) draw();
      } catch (e) {
        s.problem = failure(e);
        s.problemTone = "error";
        draw();
      } finally {
        if (this.busy === s) this.busy = null;
      }
    });
  }

  // Reads what is new of the session `s`; `draw` shows it before GitHub is asked, on its first read.
  // Answers whether anything shown changed.
  async refresh(s, draw) {
    const { address } = s;
    let changed = false;
    if (!s.sessionId || Date.now() - s.locatedAt > LOCATE_MS) {
      const terminal = terminals().find((t) => t.address === address);
      const id = labelledSession(terminal) ?? (await sessionUnder(address).catch(() => null));
      s.locatedAt = Date.now();
      if (id !== s.sessionId) {
        Object.assign(s, { sessionId: id, file: null, pos: 0, facts: emptyFacts(), ...unread() });
        changed = true;
      }
      if (!id) {
        if (s.problem === null) changed = true;
        s.problem = "No Claude session runs in this terminal.";
        s.problemTone = "info";
        return changed;
      }
    }
    if (!s.file) {
      const pane = panes().find((p) => p.terminal === address);
      s.file = await transcriptOf(s.sessionId, pane?.cwd ?? null);
      if (!s.file) {
        s.problem = "No transcript yet: the session has not said anything.";
        s.problemTone = "info";
        return true;
      }
    }
    if (await this.readSettings(s, s.facts.cwd || panes().find((p) => p.terminal === address)?.cwd || null, claudeOf(s.file))) changed = true;
    // A whole transcript is read as bytes to find its new part, so an idle session whose herdr
    // state has not changed is read only every IDLE_MS.
    const agent = agents().find((a) => a.address === address);
    const stamp = `${agent?.status ?? "?"}:${agent?.since ?? ""}`;
    if (s.read && agent?.status !== "working" && stamp === s.stamp && Date.now() - s.readAt < IDLE_MS) return (await this.settle(s, address)) || changed;
    s.stamp = stamp;
    s.readAt = Date.now();
    const shownFacts = (f) => JSON.stringify([f.tasks, f.context, f.artifacts, f.entryId, f.pullRequests, f.cwd, f.branch, f.contextRevision]);
    const before = shownFacts(s.facts);
    let grew = false;
    let more = true;
    while (more) {
      let got = await claudeFs.readAfter(s.file, s.pos, CHUNK);
      if (got?.text === null) {
        Object.assign(s, { pos: 0, facts: emptyFacts(), ...unread() });
        got = await claudeFs.readAfter(s.file, 0, CHUNK);
      }
      // Another session is shown by now: the rest of this one is not needed.
      if (this.shown !== s) return false;
      if (!got) throw new Error(`The transcript cannot be read: ${s.file}`);
      grew ||= got.end > s.pos;
      if (got.text) foldText(s.facts, got.text);
      more = got.more && got.end > s.pos;
      s.pos = got.end;
    }
    if (s.problem !== null) changed = true;
    s.problem = null;
    if (!s.read) {
      s.entry = sessionEntry(s.facts, terminals().find((t) => t.address === address));
      s.read = true;
      draw();
    }
    // Once a pull request is named the sub-agents are read at leisure: another may still open one.
    if ((grew && !s.facts.pullRequest) || Date.now() - s.sideAt > SUBAGENTS_MS) await this.readSubagents(s);
    changed = changed || before !== shownFacts(s.facts);
    return (await this.settle(s, address)) || changed;
  }

  // After the transcripts: the entry they name, what GitHub says of the pull request, and whether
  // it just appeared. The session is primed once this ends. Answers whether anything shown changed.
  async settle(s, address) {
    const was = JSON.stringify(s.entry);
    s.entry = sessionEntry(s.facts, terminals().find((t) => t.address === address));
    const entry = was !== JSON.stringify(s.entry);
    const idle = this.changesNothing(s);
    const cleared = idle && (s.github !== null || s.changes !== null);
    if (cleared) Object.assign(s, { github: null, changes: null });
    const github = !idle && await this.readGitHub(s, address);
    const counted = !idle && await this.readChanges(s, address);
    let changed = entry || cleared || github || counted || !s.primed;
    const prs = idle ? [] : this.pullRequests(s);
    const urls = prs.map((pr) => pr.url);
    if (JSON.stringify(urls) !== JSON.stringify(s.prUrls)) {
      const linked = !s.facts.pullRequests.length && !branchPullRequest(s.github?.pr, s.facts.startedAt);
      const url = prOpened({ primed: s.primed, before: s.prUrls, after: prs, linked });
      if (url) s.opened = { url, at: Date.now() };
      s.prUrls = urls;
      changed = true;
    }
    s.primed = true;
    return changed;
  }

  // The sub-agents' transcripts, beside the session's (<session>/subagents/*.jsonl), folded for the
  // pull request alone, each from where it was last read.
  async readSubagents(s) {
    s.sideAt = Date.now();
    const folder = `${s.file.replace(/\.jsonl$/, "")}/subagents`;
    const names = (await claudeFs.list(folder)).filter((f) => f.endsWith(".jsonl"));
    for (const name of names) {
      const file = `${folder}/${name}`;
      let got = await claudeFs.readAfter(file, s.side.get(file) ?? 0);
      if (got?.text === null) got = await claudeFs.readAfter(file, 0);
      if (!got) continue;
      if (got.text) foldSubagentText(s.facts, got.text);
      s.side.set(file, got.end);
    }
  }

  // Whether the session `s` is an agent that changes no repository.
  changesNothing(s) {
    return changesNothing(terminals().find((t) => t.address === s.address));
  }

  // The rows' pull requests, with what GitHub said of each.
  pullRequests(s) {
    return shownPullRequests({ named: s.facts.pullRequests, branchPr: branchPullRequest(s.github?.pr, s.facts.startedAt), entry: s.entry?.pr, askedOf: (url) => this.github.get(url.toLowerCase())?.pr });
  }

  // Asks GitHub through gh: for the branch's own pull request, in its checkout, at most once a minute
  // and at once after a push or gh pr create, then about the others shown, by url, as often — and no
  // more once one is merged. A missing gh, a failure or no answer changes nothing shown.
  // Answers whether what is shown changed.
  async readGitHub(s, address) {
    const was = JSON.stringify([s.github, this.pullRequests(s)]);
    const { folder, branch } = githubTarget(s.facts, panes().find((p) => p.terminal === address));
    const root = folder ? await this.rootOf(folder) : null;
    const key = `${root}\0${branch}`;
    const nudged = s.facts.nudges !== s.nudgesSeen;
    s.nudgesSeen = s.facts.nudges;
    const held = this.github.get(key);
    if (shouldAskGitHub({ now: Date.now(), last: held?.at ?? null, root, branch, nudged })) {
      const answer = await exec("gh", ghArguments({ branch }), { cwd: root, timeout: 15_000 }).catch(() => null);
      const answered = answer?.code === 0;
      const pr = answered ? pullRequestFromGh(answer.stdout) : held?.pr ?? null;
      this.github.set(key, { at: Date.now(), answered: answered || held?.answered === true, pr });
      if (answered && pr) this.github.set(pr.url.toLowerCase(), { at: Date.now(), pr });
    }
    s.github = this.github.get(key) ?? null;
    await Promise.all(this.pullRequests(s).map(async ({ url }) => {
      if (samePullRequest({ url }, s.github?.pr)) return;
      await this.askAbout(url, nudged);
    }));
    return was !== JSON.stringify([s.github, this.pullRequests(s)]);
  }

  // Asks GitHub about one pull request by url, at most every ASK_GITHUB_MS unless `now`, and no more
  // once it is merged; a closed one may be reopened. Answers what is known of it, null when nothing is.
  async askAbout(url, now = false) {
    const own = url.toLowerCase();
    const known = this.github.get(own);
    if (known?.pr?.state === "merged") return known.pr;
    if (known && !now && Date.now() - known.at < ASK_GITHUB_MS) return known.pr;
    const answer = await exec("gh", ghArguments({ url }), { timeout: 15_000 }).catch(() => null);
    const said = answer?.code === 0 ? pullRequestFromGh(answer.stdout) : null;
    const pr = said ?? known?.pr ?? null;
    this.github.set(own, { at: Date.now(), pr, stale: said === null });
    return pr;
  }

  // Does what Auto-fix and Auto-archive ask for, in every session that still runs.
  watch(cx) {
    if (this.watching) return;
    const watched = watchedPullRequests(shared(OPTIONS));
    if (!watched.length) return;
    this.watching = true;
    cx.spawn(async (cx) => {
      try {
        for (const option of watched) await this.watchOne(option, cx).catch((e) => this.sayPr(option.url, failure(e), cx));
      } finally {
        this.watching = false;
      }
    });
  }

  async watchOne(option, cx) {
    const { sessionId, url } = option;
    const labelled = terminals().find((x) => labelledSession(x) === sessionId);
    const terminal = labelled ?? terminals().find((x) => x.address === option.address && labelledSession(x) === null);
    if (!terminal || !agents().some((a) => a.address === terminal.address)) return;
    let pr = await this.askAbout(url);
    const due = (held) => watchStep(held, pr, agents().find((a) => a.address === terminal.address)?.status, hasBusyChild(terminal.address, terminals()));
    const first = due(option);
    if (!first) return;
    const key = `${sessionId}\0${url}`;
    if (Date.now() - (this.tried.get(key) ?? 0) < ASK_GITHUB_MS) return;
    this.tried.set(key, Date.now());
    // An unlabelled terminal may run another conversation by now.
    if (!labelled && (await sessionUnder(terminal.address).catch(() => null)) !== sessionId) return;
    // A closed pull request may have been reopened since GitHub was last asked.
    if (first.act === "archive") {
      pr = await this.askAbout(url, true);
      if (pr?.state !== "merged" && this.github.get(url.toLowerCase())?.stale) return;
    }
    // The person may have switched the option off, or the session gone to work, while GitHub answered.
    const step = due(optionsFor(shared(OPTIONS), sessionId, url));
    if (!step) return;
    const keep = (change) => this.setOptions({ sessionId, url, address: terminal.address }, change);
    if (step.act === "archive") {
      keep({ archive: false, fix: false });
      const { command, args } = archiveCommand(terminal.address, panes());
      run(command, args);
      return;
    }
    // Marked before it is sent, so the next look does not send it again; `hc send` waits for a draft.
    const before = optionsFor(shared(OPTIONS), sessionId, url).fixed ?? null;
    const told = toldOf(before, step.problem);
    keep({ fixed: told });
    cx.spawn(async (cx) => {
      const r = await hc(["send", terminal.address, fixText(url, step.problem)]).catch((e) => ({ code: 1, stderr: failure(e) }));
      if (r.code === 0) return;
      if (optionsFor(shared(OPTIONS), sessionId, url).fixed?.join() === told.join()) keep({ fixed: before });
      this.sayPr(url, `Auto-fix not sent: ${firstLine(r) || "the session could not be reached"}`, cx);
    });
  }

  setOptions({ sessionId, url, address }, change) {
    setShared(OPTIONS, withOptions(shared(OPTIONS), { sessionId, url, address, now: Date.now() }, change));
  }

  // Says what went wrong under a pull request's row for a while.
  sayPr(url, text, cx) {
    const key = url.toLowerCase();
    this.prErrors.set(key, text);
    cx.timer.after(ERROR_MS, (cx) => {
      if (this.prErrors.get(key) === text) this.prErrors.delete(key);
      cx.notify();
    });
    cx.notify();
  }

  // Turns GitHub's auto-merge of a pull request on or off, by the repository's default merge method.
  setAutoMerge(pr, on, cx) {
    const key = pr.url.toLowerCase();
    if (this.merging.has(key)) return;
    this.merging.add(key);
    cx.notify();
    cx.spawn(async (cx) => {
      const gh = async (args) => {
        const r = await exec("gh", args, { timeout: 15_000 });
        if (r.code !== 0) throw new Error(firstLine(r) || "gh gave no reason");
        return r.stdout.trim();
      };
      try {
        await gh(autoMergeArguments(pr.id, on, on ? await gh(mergeMethodArguments(pr.id)) : undefined));
        for (const held of this.github.values()) if (samePullRequest(held.pr, pr)) held.pr = { ...held.pr, autoMerge: on };
      } catch (e) {
        this.sayPr(pr.url, `Merge when ready not ${on ? "set" : "cleared"}: ${failure(e)}`, cx);
      } finally {
        this.merging.delete(key);
        cx.notify();
      }
    });
  }

  // A folder's git top level, asked once: null outside a repository.
  async rootOf(folder) {
    if (!this.roots.has(folder)) {
      const top = await exec("git", ["-C", folder, "rev-parse", "--show-toplevel"], { timeout: 10_000 }).catch(() => null);
      this.roots.set(folder, top?.code === 0 ? top.stdout.trim().replace(/\\/g, "/") : null);
    }
    return this.roots.get(folder);
  }

  // Counts what the session's checkout changed against its base — `git diff --shortstat` from the
  // merge base, and the files git does not track yet, so uncommitted edits count and what landed on the base since does not. Once the
  // branch's pull request merged, from where that one ended (landedAt): a squash merge leaves its
  // commits out of the base, and they are not new work. At most
  // every COUNT_CHANGES_MS per checkout and base, at once after a push or gh pr create. Nothing is
  // fetched. A failure keeps what was counted. Answers whether what is shown changed.
  async readChanges(s, address) {
    const { folder } = githubTarget(s.facts, panes().find((p) => p.terminal === address));
    const root = folder ? await this.rootOf(folder) : null;
    if (!root) {
      const had = s.changes !== null;
      s.changes = null;
      return had;
    }
    const pr = s.github?.pr ?? null;
    const base = diffBase(pr);
    const landed = pr?.state === "merged" ? pr : null;
    const key = `${root}\0${base}\0${landed?.headOid ?? ""}`;
    const held = this.changes.get(key) ?? null;
    const nudged = s.facts.nudges !== s.changesSeen;
    s.changesSeen = s.facts.nudges;
    const was = JSON.stringify(s.changes ?? null);
    if (nudged || !held || Date.now() - held.at >= COUNT_CHANGES_MS) {
      const git = (args) => exec("git", ["-C", root, ...args], { timeout: 10_000 }).catch(() => null);
      const forkOf = async (ref) => {
        const met = await git(["merge-base", "HEAD", ref]);
        return met?.code === 0 ? { ref, at: met.stdout.trim() } : null;
      };
      // The pull request's base may be a branch this clone never fetched.
      const fork = (await forkOf(base)) ?? (base === diffBase(null) ? null : await forkOf(diffBase(null)));
      const from = fork && ((landed && (await this.landedAt(git, landed, fork.at))) || fork.at);
      const stat = from ? await git(["diff", "--shortstat", from]) : null;
      const tracked = stat?.code === 0 ? changesFromShortstat(stat.stdout) : null;
      const changes = tracked && (await this.withNewFiles(git, tracked));
      this.changes.set(key, { at: Date.now(), base: fork?.ref ?? base, changes: changes ?? held?.changes ?? null, failed: changes === null });
    }
    s.changes = this.changes.get(key) ?? null;
    return was !== JSON.stringify(s.changes);
  }

  // The counts with the files git does not track yet, ignored ones left out.
  async withNewFiles(git, changes) {
    const listed = await git(["ls-files", "--others", "--exclude-standard", "-z"]);
    const files = listed?.code === 0 ? listed.stdout.split("\0").filter(Boolean) : [];
    if (!files.length) return changes;
    const lines = await git(["--literal-pathspecs", "grep", "--untracked", "-I", "-c", "-z", "", "--", ...files.slice(0, MAX_NEW_FILES)]);
    return { ...changes, files: changes.files + files.length, additions: changes.additions + (lines?.code === 0 ? linesFromGrep(lines.stdout) : 0) };
  }

  // The commit up to which HEAD's work is in the merged pull request `landed`, or null when the
  // branch has moved past it onto a newer base. The pull request's head may never have been fetched
  // (GitHub updated the branch itself): then the branch as last pushed stands in for it, and without
  // that HEAD, so merged work is never offered again.
  async landedAt(git, landed, fork) {
    for (const head of [landed.headOid, `origin/${landed.head}`].filter(Boolean)) {
      const met = await git(["merge-base", "HEAD", head]);
      if (met?.code !== 0) continue;
      const at = met.stdout.trim();
      return (await git(["merge-base", "--is-ancestor", fork, at]))?.code === 0 ? at : null;
    }
    return "HEAD";
  }

  // The settings files for the session's folder and Claude folder, read again when either changes
  // and every LOCATE_MS — not every tick. Answers whether what they say changed.
  async readSettings(s, cwd, claude) {
    if (cwd === s.settings.cwd && claude === s.settings.claude && Date.now() - s.settings.at < LOCATE_MS) return false;
    const list = await settingsFor(cwd, claude).catch(() => []);
    const was = JSON.stringify(s.settings.list);
    s.settings = { cwd, claude, at: Date.now(), list };
    return was !== JSON.stringify(list);
  }

  // The card reads like the Code tab's environment popover: title-case headings, one 28px row per
  // fact with a muted icon in front and a muted note behind, and a rule between the sections.
  heading(t, text, right = null) {
    return h_flex().h(24).px(8).items_center().justify_between()
      .child(div().font_semibold().text_size(13).text_color(t.foreground).child(text))
      .when(right !== null, (el) => el.child(right));
  }

  icon(t, name) {
    return div().w(16).flex_none().text_color(t.muted).child(svg(`mods/backlog-session/${name}.svg`).size(15));
  }

  // One fact: icon, text (a node or a string), and an optional muted note on the right.
  line(t, id, iconName, text, note = null) {
    const body = typeof text === "string" ? div().flex_1().min_w(0).truncate().child(text) : text.flex_1().min_w(0);
    return h_flex().id(id).h(28).px(8).gap(10).items_center().rounded(design.rowRadius)
      .hover((s) => s.bg(t.raised))
      .child(this.icon(t, iconName))
      .child(body)
      .when(note !== null, (el) => el.child(div().flex_shrink(1).min_w(0).max_w(120).truncate().text_size(12).text_color(t.muted).child(note)));
  }

  // A small button that copies `text`, on the row `item`: it shows while the pointer is there, and
  // while its tick does.
  copyButton(t, item, id, text, what) {
    const done = this.copied?.id === id;
    return hoverButton(div().id(id), done || this.hovered === item).flex_none().w(22).h(22).flex().items_center().justify_center().rounded(4).cursor_pointer()
      .text_color(done ? t.successText : t.muted)
      .hover((s) => s.bg(t.selected).text_color(t.foreground))
      .tooltip(done ? "Copied" : `Copy ${what}`)
      .accessibility_label(done ? "Copied" : `Copy ${what}`)
      .on_click((_e, cx) => {
        cx.write_to_clipboard(text);
        const mark = { id };
        this.copied = mark;
        cx.notify();
        cx.timer.after(COPIED_MS, (cx) => {
          if (this.copied === mark) this.copied = null;
          cx.notify();
        });
      })
      .child(svg(`mods/backlog-session/${done ? "check" : "copy"}.svg`).size(13));
  }

  muted(t, text) {
    return div().px(8).py(4).text_size(12).text_color(t.muted).child(text);
  }

  // An inline message, inset like a muted line.
  said(text, tone) {
    return message(h_flex().mx(8).my(4), { tone, marker: div() }).child(div().flex_1().min_w(0).child(text));
  }

  rule(t) {
    return div().h(1).mx(8).my(6).bg(t.border);
  }

  link(t, id, text, url) {
    return div().id(id).truncate().cursor_pointer()
      .hover((s) => s.text_color(t.accent))
      .tooltip(url)
      .on_click((_e, cx) => cx.open_url(url))
      .child(text);
  }

  // The entry's title and type, and under them its status with when the session last heard it.
  entrySection(t) {
    const section = v_flex().child(this.heading(t, "Backlog entry"));
    const entry = this.shown?.entry;
    if (!entry) return section.child(this.muted(t, "No Backlog entry named in this session."));
    const status = entry.status && [entry.status, entry.asOf && `as of ${entry.asOf}`].filter(Boolean).join(" · ");
    return section
      .child(this.line(t, "session-entry", "entry", div().id("session-entry-title").truncate().tooltip(entry.title).child(entry.title), entry.type))
      .when(Boolean(status), (el) => el.child(div().id("session-entry-status").pl(34).pr(8).pb(4).text_size(12).text_color(t.muted).truncate()
        .tooltip("The status this session last read; Backlog may have changed it since").child(status)));
  }

  // Where the session works: its folder and its branch, each with a copy button.
  environment(t, facts) {
    const pane = panes().find((p) => p.terminal === this.shown?.address);
    const branch = pane?.branch || facts.branch;
    const folder = facts.cwd || pane?.cwd;
    return v_flex()
      .child(this.heading(t, "Environment"))
      .when(Boolean(folder), (el) => el.child(hoverItem(this.line(t, "session-folder", "folder",
        h_flex().gap(4).items_center()
          .child(div().flex_1().min_w(0).truncate().tooltip(folder).child(worktreeText(folder)))
          .child(this.copyButton(t, "session-folder", "copy-folder", folder, "folder path"))), this, "session-folder")))
      .child(hoverItem(this.line(t, "session-branch", "branch",
        h_flex().gap(4).items_center()
          .child(div().flex_1().min_w(0).truncate().font_family(fonts.mono).text_size(12).when(!branch, (d) => d.text_color(t.muted)).child(branch || "No branch"))
          .when(Boolean(branch), (el) => el.child(this.copyButton(t, "session-branch", "copy-branch", branch, "branch name"))),
        folder && branch ? "Worktree" : null), this, "session-branch"));
  }

  // What the session changed and where it goes, as Claude Desktop's Changes section: a row for work no
  // pull request carries yet, then a row per pull request. Clicking the heading folds it.
  changesSection(t) {
    const title = h_flex().gap(6).items_center().child("Changes")
      .child(div().text_size(10).text_color(t.muted).child(this.changesCollapsed ? "▸" : "▾"));
    const section = v_flex().child(this.heading(t, title).id("changes-heading").rounded(design.rowRadius).cursor_pointer()
      .hover((s) => s.bg(t.raised))
      .on_click((_e, cx) => {
        this.changesCollapsed = !this.changesCollapsed;
        cx.notify();
      }));
    if (this.changesCollapsed) return section;
    const s = this.shown;
    const all = this.pullRequests(s);
    const prs = all.filter((pr) => !optionsFor(shared(OPTIONS), s.sessionId, pr.url).dismissed);
    const dismissed = all.filter((pr) => !prs.includes(pr));
    const counted = s.changes;
    const loose = looseChanges(counted?.changes ?? null, s.github?.pr);
    const base = counted?.base?.replace(/^origin\//, "");
    const against = base && base !== "HEAD" ? base : "the default branch";
    const error = loose ? this.askErrors.get(s.address) ?? null : null;
    return section
      .when(loose !== null, (el) => el.child(this.looseRow(t, loose, against)))
      .when(error !== null, (el) => el.child(this.said(error, "error")))
      .children(prs.map((pr) => {
        const wrong = this.prErrors.get(pr.url.toLowerCase());
        return v_flex().child(this.prRow(t, pr)).when(Boolean(wrong), (el) => el.child(this.said(wrong, "error")));
      }))
      .when(dismissed.length > 0, (el) => el.child(this.muted(t, `${dismissed.length} dismissed · Show`).id("dismissed-prs").cursor_pointer()
        .hover((x) => x.text_color(t.foreground)).on_click((_e, cx) => {
          for (const pr of dismissed) this.setOptions({ sessionId: s.sessionId, url: pr.url, address: s.address }, { dismissed: false });
          cx.notify();
        })))
      .when(loose === null && all.length === 0, (el) => el.child(this.muted(t,
        !counted ? "No checkout to count." : counted.failed ? `Can't count: no ${counted.base} here.` : `No changes against ${against}.`)));
  }

  counts(t, { additions, deletions }) {
    return h_flex().gap(6).items_center()
      .child(div().text_color(t.successText).child(`+${formatCount(additions)}`))
      .child(div().text_color(t.errorText).child(`\u2212${formatCount(deletions)}`));
  }

  // The lines' block, clickable to the Changes tab; left as it is when the tab cannot be shown
  // (./tab-commands.js).
  openChanges(block) {
    if (this.changesCommands() === null) return block;
    return block.cursor_pointer().on_click(() => this.showChanges());
  }

  changesCommands() {
    return tabCommands(layout(), "changes", { full: Boolean(shared("backlog.full")) });
  }

  showChanges() {
    for (const c of this.changesCommands() ?? []) run(c.command, c.args);
  }

  // Work no pull request carries: its lines, and Create PR once GitHub said the branch has none open.
  looseRow(t, changes, against) {
    const files = `${changes.files} file${changes.files === 1 ? "" : "s"}`;
    return h_flex().id("session-changes").h(36).px(8).gap(8).items_center().rounded(design.rowRadius)
      .hover((s) => s.bg(t.raised))
      .child(this.icon(t, "diff"))
      .child(this.openChanges(this.counts(t, changes).id("session-changes-count").flex_1().min_w(0).overflow_hidden().text_size(12)
        .tooltip(`${files} against ${against}, uncommitted edits included`)))
      .when(this.shown.github?.answered === true, (el) => el.child(this.createPr(t)));
  }

  // Create PR and, behind its chevron, the draft: both ask the session, which knows its repository's
  // rules, and read "Asked" while it is on it.
  createPr(t) {
    const address = this.shown.address;
    const status = agents().find((a) => a.address === address)?.status;
    const state = createPrState(this.asked.get(address), status, Date.now());
    const ready = state === "ready";
    const part = (id) => div().id(id).h(24).flex().items_center().text_size(12)
      .text_color(ready ? t.foreground : t.muted)
      .when(ready, (el) => el.cursor_pointer().hover((s) => s.bg(t.selected)));
    const main = part("create-pr").px(8).tooltip(ready ? "Ask the session to commit, push and open the pull request" : "The session was asked")
      .when(ready, (el) => el.on_click((_e, cx) => this.askForPr(false, cx)))
      .child(state === "sending" ? "Asking…" : ready ? "Create PR" : "Asked");
    const frame = h_flex().flex_none().rounded(design.rowRadius).border(1).border_color(t.border).overflow_hidden().child(main);
    if (!ready) return frame;
    return frame.child(div().w(1).h(24).bg(t.border))
      .child(this.menuOf(t, "create-pr-menu", part("create-pr-more").px(6).text_size(10).child("▾"), [
        ["Create pull request", (cx) => this.askForPr(false, cx)],
        ["Create draft pull request", (cx) => this.askForPr(true, cx)],
      ]));
  }

  // Types the request into the session shown, through `hc send`, which waits for a person's
  // unfinished draft and refuses a session blocked on a question.
  askForPr(draft, cx) {
    const address = this.shown?.address;
    if (!address || this.asked.get(address)?.at === null) return;
    const asked = { at: null };
    this.asked.set(address, asked);
    this.askErrors.delete(address);
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const r = await hc(["send", address, createPrText(draft)]);
        if (r.code !== 0) throw new Error(firstLine(r) || "the session could not be reached");
        asked.at = Date.now();
        // Nothing the ticks read may change when the turn ends, so the button is drawn again after it.
        this.watchAsked(cx, address, asked);
      } catch (e) {
        const text = `Not asked: ${failure(e)}`;
        this.asked.delete(address);
        this.askErrors.set(address, text);
        cx.timer.after(ERROR_MS, (cx) => {
          if (this.askErrors.get(address) === text) this.askErrors.delete(address);
          cx.notify();
        });
      }
      cx.notify();
    });
  }

  // Draws again until the asked turn is over.
  watchAsked(cx, address, asked) {
    cx.timer.after(TICK_MS, (cx) => {
      if (this.asked.get(address) !== asked) return;
      const status = agents().find((a) => a.address === address)?.status;
      if (createPrState(asked, status, Date.now()) === "ready") this.asked.delete(address);
      else this.watchAsked(cx, address, asked);
      cx.notify();
    });
  }

  // A small menu under its trigger: rows of [label, (cx) => …, { checked, disabled, tip }], null a line
  // between two groups. `checked`, true or false, draws a box before the label.
  menuOf(t, id, trigger, items, width = 190) {
    return Popover.new(id).anchor("top_right")
      .open(this.menu === id)
      .on_open_change((open, cx) => {
        this.menu = open ? id : null;
        cx.notify();
      })
      .trigger(trigger)
      .content(v_flex().w(width).p(4).gap(1).mt(4).rounded(8).bg(t.popover).border(1).border_color(t.border)
        .children(items.map((item, i) => {
          if (item === null) return div().h(1).mx(4).my(3).bg(t.border);
          const [label, act, { checked = null, disabled = false, tip = null } = {}] = item;
          return h_flex().id(`${id}-${i}`).h(26).px(8).gap(8).items_center().rounded(5)
            .text_size(12.5).text_color(disabled ? t.dim : t.foreground)
            .when(tip !== null, (el) => el.tooltip(tip))
            .when(!disabled, (el) => el.cursor_pointer().hover((s) => s.bg(t.border)).on_click((_e, cx) => {
              this.menu = null;
              act(cx);
              cx.notify();
            }))
            .when(checked !== null, (el) => el.child(div().w(14).h(14).flex_none().flex().items_center().justify_center().rounded(3)
              .border(1).border_color(disabled ? t.dim : checked ? t.accent : t.muted)
              .when(checked, (box) => box.bg(t.accent).text_color(t.accent_foreground).child(svg("mods/backlog-session/check.svg").size(10)))))
            .child(label);
        })));
  }

  // A pull request: its icon in its state's colour, its title and, under it, its number, its
  // lines and its checks — a merged or closed one its number alone. A click on the title opens its page, one on
  // the line under it the Changes tab. One that appeared while the
  // pane watched sits on a tinted row for a while.
  prRow(t, pr) {
    const opened = this.shown.opened;
    const fresh = opened?.url === pr.url && Date.now() - opened.at < OPENED_MS;
    const look = prLook(pr);
    const tone = look?.tone === "merged" ? MERGED : t[look?.tone] ?? t.muted;
    const checks = checksLook(pr);
    const live = pr.state === "open" && Number.isInteger(pr.additions) && Number.isInteger(pr.deletions);
    const id = `pr-${pr.url}`;
    const title = pr.title ?? `Pull request #${pr.number}`;
    const where = [pr.repository, look?.text, pr.base && `into ${pr.base}`, fresh && "opened just now"].filter(Boolean).join(" · ");
    const more = hoverButton(div().id(`${id}-more`), this.hovered === id || this.menu === `${id}-menu`).w(22).h(18).flex().items_center().justify_center().rounded(4).cursor_pointer()
      .text_color(t.muted).hover((s) => s.bg(t.selected).text_color(t.foreground))
      .tooltip("More").accessibility_label(`More for pull request #${pr.number}`).child("⋯");
    return hoverItem(h_flex().id(id), this, id).px(8).py(5).gap(10).items_start().rounded(design.rowRadius)
      .when(fresh, (el) => el.bg(t.selected)).hover((s) => s.bg(t.raised))
      .child(div().id(`${id}-state`).w(16).pt(2).flex_none().text_color(tone).tooltip(look?.text ?? "GitHub has not said its state yet")
        .child(svg(`mods/backlog-session/${pr.state === "merged" ? "merged" : "pull-request"}.svg`).size(15)))
      .child(v_flex().id(`${id}-text`).flex_1().min_w(0).gap(2)
        .child(div().id(`${id}-title`).truncate().cursor_pointer().hover((s) => s.text_color(t.accent))
          .tooltip(`${title}\n${where}`).on_click((_e, cx) => cx.open_url(pr.url)).child(title))
        .child(this.openChanges(h_flex().id(`${id}-changes`).gap(6).items_center().text_size(12).text_color(t.muted)
          .when(this.changesCommands() !== null, (el) => el.hover((s) => s.text_color(t.accent)).tooltip("View changes"))
          .child(div().child(`#${pr.number}`))
          .when(live, (el) => el.child(this.counts(t, pr))))))
      .child(v_flex().w(22).flex_none().gap(5).items_center()
        .child(this.menuOf(t, `${id}-menu`, more, this.prMenu(pr, checks), 232))
        .when(checks !== null, (el) => el.child(div().id(`${id}-checks`).w(8).h(8).rounded(4).bg(t[checks.tone]).tooltip(checks.text))));
  }

  prMenu(pr, checks) {
    const { sessionId, address } = this.shown;
    const options = optionsFor(shared(OPTIONS), sessionId, pr.url);
    const set = (change) => () => this.setOptions({ sessionId, url: pr.url, address }, change);
    const ended = pr.state === "merged" || pr.state === "closed";
    const merge = mergeWhenReady(pr);
    const merging = this.merging.has(pr.url.toLowerCase());
    return [
      ["Open on GitHub", (cx) => cx.open_url(pr.url)],
      ...(checks ? [["Open checks", (cx) => cx.open_url(`${pr.url}/checks`)]] : []),
      ["Copy link", (cx) => cx.write_to_clipboard(pr.url)],
      null,
      ["View changes", () => this.showChanges(), { disabled: this.changesCommands() === null }],
      null,
      ["Auto-fix", set({ fix: !options.fix, fixed: null }), { checked: Boolean(options.fix), disabled: ended, tip: "Ask this session to fix failed checks and conflicts, once per push, when it is idle" }],
      ["Merge when ready", (cx) => this.setAutoMerge(pr, !merge.on, cx), { checked: merge.on, disabled: merge.disabled || merging, tip: merging ? "Asking GitHub…" : merge.tip }],
      ["Auto-archive on merge or close", set({ archive: !options.archive }), { checked: Boolean(options.archive), disabled: ended, tip: "Close this session's tab once the pull request is merged or closed and the session is idle" }],
      null,
      ["Dismiss", set({ dismissed: true, fix: false, archive: false }), { tip: "Hide it here and switch off its Auto-fix and Auto-archive" }],
    ];
  }

  // Context, as Claude Desktop's Context view: how full against the auto-compact window, a stacked
  // bar, a row per category (≈ where estimated) that opens in place to what it counts, the buffer
  // and free space, the tools kept out of context and the compactions so far. Clicking the heading
  // folds the section to it, the share used kept on the right.
  context(t, facts) {
    const resolved = resolveWindow({
      model: facts.model ?? facts.context?.model ?? null,
      settings: this.shown.settings.list,
      compactions: facts.compactions,
      tokens: facts.context?.tokens ?? null,
      configured: props()?.contextWindow ?? null,
    });
    const b = contextBreakdown(facts, resolved);
    const title = h_flex().gap(6).items_center()
      .child(div().w(10).flex_none().text_size(10).text_color(t.muted).child(this.contextCollapsed ? "▸" : "▾"))
      .child("Context");
    const heading = this.heading(t, title, div().text_size(12)
      .text_color(b.percent !== null && b.percent >= 85 ? t.blocked : t.muted)
      .child(b.percent === null ? "—" : `${b.percent}% used`))
      .id("context-heading").rounded(design.rowRadius).cursor_pointer()
      .hover((s) => s.bg(t.raised))
      .on_click((_e, cx) => {
        this.contextCollapsed = !this.contextCollapsed;
        cx.notify();
      });
    const section = v_flex().child(heading);
    if (this.contextCollapsed) return section;
    if (b.used === null) return section.child(this.muted(t, "No reply yet to measure."));
    const auto = windowLabel(resolved.source);
    const model = facts.model ?? facts.context?.model ?? "unknown model";
    const tip = `${model} · model window ${formatTokens(b.modelWindow)} · auto-compact window from ${SOURCE_WORDS[resolved.source]}`;
    const colour = (key) => t[CATEGORY_COLOR[key]] ?? t.muted;
    const segments = b.rows.length
      ? [...b.rows, ...b.reserve.filter((r) => r.key === "buffer")].map((r) => [r.key, r.share])
      : [["messages", (b.used / b.window) * 100]];
    return section
      .child(div().id("context-window").px(8).pb(6).text_size(12).text_color(t.muted).truncate().tooltip(tip)
        .child(`${formatTokens(b.used)} / ${formatTokens(b.window)} · Auto-compact at ${formatTokens(b.window)} (${auto})`))
      .child(div().px(8).pb(6).child(h_flex().w_full().h(6).rounded(3).overflow_hidden().bg(t.raised)
        .children(segments.filter(([, share]) => share > 0).map(([key, share]) =>
          div().h(6).flex_none().w(`${Math.min(100, share)}%`).bg(colour(key))))))
      .children(b.rows.map((r) => this.contextRow(t, r, colour(r.key), true)))
      .children(b.reserve.map((r) => this.contextRow(t, r, colour(r.key), false)))
      .when(b.deferred.mcp + b.deferred.system > 0, (el) => el.child(this.muted(t,
        `Not in context: MCP tools (deferred) ${b.deferred.mcp} · System tools (deferred) ${b.deferred.system}`)
        .id("context-deferred").tooltip("Loaded on demand; the transcript names them but not their size")))
      .when(b.compactions.length > 0, (el) => {
        const last = b.compactions.at(-1);
        const how = last.trigger === "auto" ? "" : ` (${last.trigger})`;
        const at = last.pre ? `${formatTokens(last.pre)} → ` : "";
        return el.child(this.muted(t, `Compacted ${b.compactions.length}× · last at ${at}${formatTokens(last.post)}${how}`));
      });
  }

  // One Context row: a dot (filled for what is in context), the label and count, the size, the
  // share of the window; MCP tools, Memory files, Skills and Custom agents open to their names.
  contextRow(t, r, colour, filled) {
    const opens = EXPANDS.has(r.key) && (r.items?.length ?? 0) > 0;
    const open = opens && this.open.has(r.key);
    const dot = div().w(8).h(8).flex_none().rounded(4)
      .when(filled, (d) => d.bg(colour)).when(!filled, (d) => d.border(1.5).border_color(colour));
    const label = r.count == null ? r.label : `${r.label} (${r.count})`;
    const size = div().flex_none().text_size(12).text_color(t.muted)
      .child(`${r.estimated ? "≈ " : ""}${formatTokens(r.tokens)} · ${formatShare(r.share)}`);
    const row = h_flex().id(`context-${r.key}`).h(24).px(8).gap(8).items_center().rounded(design.rowRadius)
      .hover((s) => s.bg(t.raised))
      .child(div().w(10).flex_none().text_size(10).text_color(t.muted).child(opens ? (open ? "▾" : "▸") : ""))
      .child(dot)
      .child(div().flex_1().min_w(0).truncate().text_size(12).child(label))
      .child(r.estimated ? size.id(`context-${r.key}-size`).tooltip(ESTIMATE_TIP) : size)
      .when(opens, (el) => el.cursor_pointer().on_click((_e, cx) => {
        if (this.open.has(r.key)) this.open.delete(r.key);
        else this.open.add(r.key);
        cx.notify();
      }));
    if (!open) return row;
    return v_flex().child(row).children(r.items.map((item, i) =>
      div().id(`context-${r.key}-${i}`).pl(34).pr(8).py(1).text_size(11).text_color(t.muted).truncate().tooltip(item).child(item)));
  }

  tasks(t, facts) {
    const look = {
      done: { ring: t.done, fill: t.done, ink: t.muted },
      now: { ring: t.accent, fill: null, ink: t.foreground },
      todo: { ring: t.strong, fill: null, ink: t.muted },
    };
    const doneCount = facts.tasks.filter((task) => taskLook(task.status) === "done").length;
    const count = facts.tasks.length ? div().text_size(12).text_color(t.muted).child(`${doneCount}/${facts.tasks.length}`) : null;
    return v_flex()
      .child(this.heading(t, "Tasks", count))
      .when(facts.tasks.length === 0, (el) => el.child(this.muted(t, "No task list yet.")))
      .children(facts.tasks.map((task, i) => {
        const l = look[taskLook(task.status)];
        return h_flex().id(`task-${i}`).px(8).py(4).gap(10).items_start()
          .child(div().w(16).flex_none().pt(2).child(div().w(12).h(12).ml(2).rounded(6).border(1.5).border_color(l.ring).when(l.fill !== null, (el) => el.bg(l.fill))))
          .child(div().flex_1().min_w(0).line_height(1.35).text_color(l.ink).child(task.label));
      }));
  }

  outputs(t, facts) {
    return v_flex()
      .child(this.heading(t, "Outputs"))
      .when(facts.artifacts.length === 0, (el) => el.child(this.muted(t, "Nothing published yet.")))
      .children(facts.artifacts.map((a, i) =>
        this.line(t, `artifact-${i}`, "output", this.link(t, `artifact-link-${i}`, a.title, a.url), a.kind)));
  }

  render(cx) {
    const t = palette(theme());
    // Another session: drop the last one's facts in this very draw, and read the new one's at once,
    // not on the next tick.
    const address = this.address();
    if (this.follow(address)) cx.timer.after(0, (cx) => this.tick(cx));
    // The pane belongs to the session, so it takes the session's canvas, not the chrome gray the
    // layout keeps for what lies outside a session, and draws no card: its sections lie flat.
    const root = v_flex().id("backlog-session").size_full()
      .bg(t.background).font_family(fonts.base).text_size(13).text_color(t.foreground).overflow_y_scrollbar();
    const card = v_flex().w_full().flex_none().py(8).px(4);
    const shows = paneShows(this.shown, address);
    if (shows === "none") return root.child(card.child(this.muted(t, "Pick a session in the menu, or focus a Claude tab.")));
    if (shows === "empty") return root;
    const { facts, problem, problemTone } = this.shown;
    if (shows === "problem") return root.child(card.child(this.said(problem, problemTone)));
    return root.child(card
      .child(this.entrySection(t))
      .child(this.rule(t))
      .child(this.environment(t, facts))
      .child(this.rule(t))
      .child(this.context(t, facts))
      .child(this.rule(t))
      .child(this.tasks(t, facts))
      .child(this.rule(t))
      .child(this.outputs(t, facts))
      .when(this.shown.primed && !this.changesNothing(this.shown), (el) => el.child(this.rule(t)).child(this.changesSection(t)))
      .when(Boolean(problem), (el) => el.child(this.said(problem, problemTone))));
  }
}
