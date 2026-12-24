// The Activity pane (design artboard SessionSidebar): the `activity` block pinned on the right of
// the Session column's views (layouts/backlog.json), shown and hidden by the Activity button at the
// right of the Session header (backlog-area), the facts of the session that header names — its
// Backlog entry with type and status, its branch and worktree, its pull request, its task list,
// what its context holds, and the artifacts it published. It follows the header's rule
// (./session.js followedSessionAddress): the session picked in the menu (`backlog.selectedSession`)
// while focus stays on its tab, else the focused tab's agent. backlog-area hides the pane on the
// Notifications page. It sits flat on the session's canvas;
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
// once a minute. The pull request is also read off the session's sub-agent
// transcripts (<session>/subagents/*.jsonl, for that alone), and its state comes from GitHub: `gh pr
// view` for the one the transcripts name, else `gh pr list --head <branch>` in the session's
// checkout, else `gh pr view` for the one the entry's text links — at most once a minute per
// checkout and branch, at once after a push or gh pr create,
// and quietly nothing when gh is missing or fails. The Changes section at the bottom counts the
// checkout's lines added and removed against the pull request's base (else origin's default
// branch) with `git diff --shortstat` from the merge base, every 10 s, falling back to the pull
// request's own counts once the checkout matches its base. A click on the counts opens the Changes
// tab, one on the pull request its page. The orchestrator and a project manager change no
// repository, so they have no Changes section. props: { contextWindow? } — the window to
// measure the context against, over anything the settings or the transcript say.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { readFile, readdir, exists } from "fs/promises";
import os from "os";
import { agents, appHome, checking, exec, focused, hc, home, layout, panes, props, readTextFile, run, shared, terminals, theme, window as app } from "herdr";
import { claudeFoldersReader } from "./agent-settings.js";
import { claudeFiles, sessionFolders, transcriptIn } from "./claude-files.js";
import { design, fonts, message, palette } from "./backlog-theme.js";
import {
  SELECTED, branchPullRequest, changesNothing, contextBreakdown, emptyFacts, followedSessionFrom, foldSubagentText, foldText, formatShare, formatTokens,
  COUNT_CHANGES_MS, changesFromShortstat, diffBase, ghArguments, githubTarget, labelledSession, prLook, prOpened, pullRequestFromGh, resolveWindow,
  sessionEntry, shouldAskGitHub, shownChanges, shownPullRequest, taskLook, windowLabel, worktreeText,
} from "./session.js";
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
// At most this much of a transcript is decoded per tick; a long one catches up over a few ticks.
const CHUNK = 4 * 1024 * 1024;
// The sub-agent transcripts are looked at again at least this often while the main one is quiet.
const SUBAGENTS_MS = 10_000;
// How long a pull request that appeared while the pane watched stays marked as just opened.
const OPENED_MS = 10 * 60_000;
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
const unread = () => ({ entry: null, side: new Map(), sideAt: 0, nudgesSeen: 0, github: null, prNumber: null, primed: false, opened: null, changes: null, changesSeen: 0 });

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

const failure = (e) => String(e?.message ?? e);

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
    // The terminal shown and what is known of it: { address, sessionId, locatedAt, file, pos, facts }.
    this.shown = null;
    this.problem = null;
    // "info" for a terminal with no session or transcript yet, "error" for a failure.
    this.problemTone = "error";
    this.busy = false;
    // The Claude Code settings read for the shown session's folder: { cwd, at, list }.
    this.settings = { cwd: undefined, at: 0, list: [] };
    // The Context rows opened in place, by key.
    this.open = new Set();
    // The Context section folded to its heading; it opens expanded.
    this.contextCollapsed = false;
    // What GitHub last said, per checkout and branch ("<root>\0<branch>"): { at, pr }.
    this.github = new Map();
    // A session folder's git top level, once asked: folder → root or null.
    this.roots = new Map();
    // What the checkout last counted against its base, per checkout and base: { at, changes }.
    this.changes = new Map();
    // The copy button that just copied: { id }, until its tick times out.
    this.copied = null;
    if (checking()) return;
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    cx.timer.after(50, (cx) => this.tick(cx));
  }

  address() {
    return followedSessionFrom(shared(SELECTED), focused(), agents());
  }

  tick(cx) {
    if (this.busy || app()?.visible === false) return;
    this.busy = true;
    cx.spawn(async (cx) => {
      try {
        if (await this.refresh()) cx.notify();
      } catch (e) {
        this.problem = failure(e);
        this.problemTone = "error";
        cx.notify();
      } finally {
        this.busy = false;
      }
    });
  }

  // Answers whether anything shown changed.
  async refresh() {
    const address = this.address();
    if (!address) {
      const had = this.shown !== null;
      this.shown = null;
      return had;
    }
    let changed = false;
    if (this.shown?.address !== address) {
      this.shown = { address, sessionId: null, locatedAt: 0, file: null, pos: 0, facts: emptyFacts(), ...unread() };
      this.problem = null;
      changed = true;
    }
    const s = this.shown;
    if (!s.sessionId || Date.now() - s.locatedAt > LOCATE_MS) {
      const terminal = terminals().find((t) => t.address === address);
      const id = labelledSession(terminal) ?? (await sessionUnder(address).catch(() => null));
      s.locatedAt = Date.now();
      if (id !== s.sessionId) {
        Object.assign(s, { sessionId: id, file: null, pos: 0, facts: emptyFacts(), ...unread() });
        changed = true;
      }
      if (!id) {
        if (this.problem === null) changed = true;
        this.problem = "No Claude session runs in this terminal.";
        this.problemTone = "info";
        return changed;
      }
    }
    if (!s.file) {
      const pane = panes().find((p) => p.terminal === address);
      s.file = await transcriptOf(s.sessionId, pane?.cwd ?? null);
      if (!s.file) {
        this.problem = "No transcript yet: the session has not said anything.";
        this.problemTone = "info";
        return true;
      }
    }
    if (await this.readSettings(s.facts.cwd || panes().find((p) => p.terminal === address)?.cwd || null, claudeOf(s.file))) changed = true;
    // A whole transcript is read as bytes to find its new part, so an idle session whose herdr
    // state has not changed is read only every IDLE_MS.
    const agent = agents().find((a) => a.address === address);
    const stamp = `${agent?.status ?? "?"}:${agent?.since ?? ""}`;
    if (s.pos > 0 && agent?.status !== "working" && stamp === s.stamp && Date.now() - s.readAt < IDLE_MS) return (await this.settle(s, address, false)) || changed;
    s.stamp = stamp;
    s.readAt = Date.now();
    const shownFacts = (f) => JSON.stringify([f.tasks, f.context, f.artifacts, f.entryId, f.pullRequest, f.cwd, f.branch, f.contextRevision]);
    const before = shownFacts(s.facts);
    let got = await claudeFs.readAfter(s.file, s.pos, CHUNK);
    if (got?.text === null) {
      Object.assign(s, { pos: 0, facts: emptyFacts(), ...unread() });
      got = await claudeFs.readAfter(s.file, 0, CHUNK);
    }
    if (!got) throw new Error(`The transcript cannot be read: ${s.file}`);
    const grew = got.end > s.pos || got.more;
    if (got.text) foldText(s.facts, got.text);
    s.pos = got.end;
    // Once the transcripts name the pull request, its sub-agents have nothing more to say: GitHub
    // keeps its state current.
    if (!s.facts.pullRequest && (grew || Date.now() - s.sideAt > SUBAGENTS_MS)) await this.readSubagents(s);
    this.problem = null;
    changed = changed || before !== shownFacts(s.facts);
    return (await this.settle(s, address, !got.more)) || changed;
  }

  // After the transcripts: the entry they name, what GitHub says of the pull request, and whether
  // it just appeared. `caughtUp`: the main transcript was read to its end, so the pane is primed once
  // this ends. Answers whether anything shown changed.
  async settle(s, address, caughtUp) {
    const was = JSON.stringify(s.entry);
    s.entry = sessionEntry(s.facts, terminals().find((t) => t.address === address));
    const entry = was !== JSON.stringify(s.entry);
    const idle = this.changesNothing();
    const cleared = idle && (s.github !== null || s.changes !== null);
    if (cleared) Object.assign(s, { github: null, changes: null });
    const github = !idle && await this.readGitHub(s, address);
    const pr = idle ? null : this.pullRequest(s.facts);
    const counted = !idle && await this.readChanges(s, address, pr);
    const number = pr?.number ?? null;
    let changed = entry || cleared || github || counted;
    if (number !== s.prNumber) {
      if (prOpened({ primed: s.primed, before: s.prNumber, after: number, linked: s.linkedOnly })) s.opened = { number, at: Date.now() };
      s.prNumber = number;
      changed = true;
    }
    if (caughtUp) s.primed = true;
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

  // Whether the shown session is an agent that changes no repository.
  changesNothing() {
    return changesNothing(terminals().find((t) => t.address === this.shown?.address));
  }

  pullRequest(facts) {
    return shownPullRequest({ named: facts.pullRequest, entry: this.shown?.entry?.pr, asked: this.shown?.github?.pr });
  }

  // Asks GitHub about the session's pull request through gh, in its checkout: at most once a minute
  // per checkout and branch, at once after a push or gh pr create, or when the transcripts name
  // another one. With none named and none for the branch, it is asked about the one the entry's text
  // links, as often. A missing gh, a failure or no answer changes nothing shown. Answers whether what
  // is shown changed.
  async readGitHub(s, address) {
    const { folder, branch } = githubTarget(s.facts, panes().find((p) => p.terminal === address));
    if (!folder || !branch) return false;
    const root = await this.rootOf(folder);
    const key = `${root}\0${branch}`;
    const held = this.github.get(key) ?? null;
    const named = s.facts.pullRequest;
    const nudged = s.facts.nudges !== s.nudgesSeen || (named !== null && held?.pr?.number !== named.number && held?.askedFor !== named.number);
    s.nudgesSeen = s.facts.nudges;
    const was = JSON.stringify(s.github?.pr ?? null);
    if (shouldAskGitHub({ now: Date.now(), last: held?.at ?? null, root, branch, nudged })) {
      const args = ghArguments({ pullRequest: named, branch });
      const answer = args ? await exec("gh", args, { cwd: root, timeout: 15_000 }).catch(() => null) : null;
      const pr = answer?.code === 0 ? pullRequestFromGh(answer.stdout) : null;
      this.github.set(key, { at: Date.now(), askedFor: named?.number ?? null, pr: pr ?? (answer?.code === 0 ? null : held?.pr ?? null) });
    }
    const answered = this.github.get(key) ?? null;
    s.github = answered && !named ? { ...answered, pr: branchPullRequest(answered.pr, s.facts.startedAt) } : answered;
    const linked = named || s.github?.pr ? null : s.entry?.pr;
    s.linkedOnly = Boolean(linked);
    if (linked) {
      const own = `${root}\0${linked.url}`;
      if (shouldAskGitHub({ now: Date.now(), last: this.github.get(own)?.at ?? null, root, branch })) {
        const answer = await exec("gh", ghArguments({ pullRequest: linked, byUrl: true }), { cwd: root, timeout: 15_000 }).catch(() => null);
        // gh may answer a pull request the url redirects to, or none.
        const pr = answer?.code === 0 ? pullRequestFromGh(answer.stdout) : null;
        this.github.set(own, { at: Date.now(), pr: pr?.url.toLowerCase() === linked.url.toLowerCase() ? pr : this.github.get(own)?.pr ?? null });
      }
      s.github = this.github.get(own);
    }
    return was !== JSON.stringify(s.github?.pr ?? null);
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
  // merge base, so uncommitted edits count and what landed on the base since does not: at most
  // every COUNT_CHANGES_MS per checkout and base, at once after a push or gh pr create. Nothing is
  // fetched. A failure keeps what was counted. Answers whether what is shown changed.
  async readChanges(s, address, pr) {
    const { folder } = githubTarget(s.facts, panes().find((p) => p.terminal === address));
    const root = folder ? await this.rootOf(folder) : null;
    if (!root) {
      const had = s.changes !== null;
      s.changes = null;
      return had;
    }
    const base = diffBase(pr);
    const key = `${root}\0${base}`;
    const held = this.changes.get(key) ?? null;
    const nudged = s.facts.nudges !== s.changesSeen;
    s.changesSeen = s.facts.nudges;
    const was = JSON.stringify(s.changes ?? null);
    if (nudged || !held || Date.now() - held.at >= COUNT_CHANGES_MS) {
      const git = (args) => exec("git", ["-C", root, ...args], { timeout: 10_000 }).catch(() => null);
      const fork = await git(["merge-base", "HEAD", base]);
      const stat = fork?.code === 0 ? await git(["diff", "--shortstat", fork.stdout.trim()]) : null;
      const changes = stat?.code === 0 ? changesFromShortstat(stat.stdout) : null;
      this.changes.set(key, { at: Date.now(), base, changes: changes ?? held?.changes ?? null, failed: changes === null });
    }
    s.changes = this.changes.get(key) ?? null;
    return was !== JSON.stringify(s.changes);
  }

  // The settings files for the session's folder and Claude folder, read again when either changes
  // and every LOCATE_MS — not every tick. Answers whether what they say changed.
  async readSettings(cwd, claude) {
    if (cwd === this.settings.cwd && claude === this.settings.claude && Date.now() - this.settings.at < LOCATE_MS) return false;
    const list = await settingsFor(cwd, claude).catch(() => []);
    const was = JSON.stringify(this.settings.list);
    this.settings = { cwd, claude, at: Date.now(), list };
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

  // A small button that copies `text` and shows a tick for a moment.
  copyButton(t, id, text, what) {
    const done = this.copied?.id === id;
    return div().id(id).flex_none().w(22).h(22).flex().items_center().justify_center().rounded(4).cursor_pointer()
      .text_color(done ? t.successText : t.muted)
      .hover((s) => s.bg(t.selected).text_color(t.foreground))
      .tooltip(done ? "Copied" : `Copy ${what}`)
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
      .when(Boolean(folder), (el) => el.child(this.line(t, "session-folder", "folder",
        h_flex().gap(4).items_center()
          .child(div().flex_1().min_w(0).truncate().tooltip(folder).child(worktreeText(folder)))
          .child(this.copyButton(t, "copy-folder", folder, "folder path")))))
      .child(this.line(t, "session-branch", "branch",
        h_flex().gap(4).items_center()
          .child(div().flex_1().min_w(0).truncate().font_family(fonts.mono).text_size(12).when(!branch, (d) => d.text_color(t.muted)).child(branch || "No branch"))
          .when(Boolean(branch), (el) => el.child(this.copyButton(t, "copy-branch", branch, "branch name"))),
        folder && branch ? "Worktree" : null));
  }

  // What the session changed and where it goes: the lines added and removed against the base, and
  // the pull request, as the Code tab's Changes section.
  changesSection(t, facts) {
    const pr = this.pullRequest(facts);
    const counted = this.shown?.changes ?? null;
    const shown = shownChanges(counted?.changes ?? null, pr);
    const base = counted?.base?.replace(/^origin\//, "") ?? null;
    let diff;
    if (!shown) diff = this.line(t, "session-changes", "diff", div().truncate().text_color(t.muted).child(!counted ? "No checkout to count" : counted.failed ? `Can't count: no ${counted.base} here` : "Not counted yet"));
    else if (shown.additions + shown.deletions === 0) diff = this.line(t, "session-changes", "diff", div().truncate().text_color(t.muted).child(base && base !== "HEAD" ? `No changes against ${base}` : "No changes"));
    else {
      const tip = shown.from === "pull-request" ? `As pull request #${pr.number} counts them` : `Against ${base && base !== "HEAD" ? base : "the default branch"}, uncommitted edits included`;
      diff = this.line(t, "session-changes", "diff",
        h_flex().id("session-changes-count").gap(6).items_center().font_family(fonts.mono).text_size(12).tooltip(tip)
          .child(div().text_color(t.successText).child(`+${shown.additions}`))
          .child(div().text_color(t.errorText).child(`\u2212${shown.deletions}`)),
        shown.files === null ? null : `${shown.files} file${shown.files === 1 ? "" : "s"}`);
      diff = this.openChanges(diff, shown, pr);
    }
    return v_flex()
      .child(this.heading(t, "Changes"))
      .child(diff)
      .child(pr
        ? this.prLine(t, pr)
        : this.line(t, "session-pr", "pull-request", div().truncate().text_color(t.muted).child("No pull request yet")));
  }

  // The counts' row, clickable: the Changes tab, or the pull request's files on GitHub when the
  // counts are the pull request's, as the checkout then has no changes for the tab to show. Left as
  // it is when the tab cannot be shown (./tab-commands.js).
  openChanges(row, shown, pr) {
    if (shown.from === "pull-request") return row.cursor_pointer().on_click((_e, cx) => cx.open_url(`${pr.url}/files`));
    const commands = () => tabCommands(layout(), "changes", { full: Boolean(shared("backlog.full")) });
    if (commands() === null) return row;
    return row.cursor_pointer().on_click(() => {
      for (const c of commands() ?? []) run(c.command, c.args);
    });
  }

  // The pull request: its number and its state chip once GitHub said it, the whole row a link to its
  // page; a pull request that appeared while the pane watched reads "opened" on a tinted row for a
  // while. The repository is in the tooltip: a narrow pane has no room for it beside the number.
  prLine(t, pr) {
    const opened = this.shown?.opened;
    const fresh = opened?.number === pr.number && Date.now() - opened.at < OPENED_MS;
    const look = prLook(pr);
    const body = h_flex().gap(6).items_center().overflow_hidden()
      .child(div().flex_none().text_color(t.accent).child(fresh ? `PR #${pr.number} opened` : `PR #${pr.number}`))
      .when(look !== null, (el) => el.child(div().id("session-pr-state").flex_none().px(6).rounded(4).text_size(11)
        .border(1).border_color(t[look.tone] ?? t.muted).text_color(t[look.tone] ?? t.muted)
        .tooltip(pr.base ? `${look.text} · into ${pr.base}` : look.text).child(look.text)));
    const row = this.line(t, "session-pr", "pull-request", body).cursor_pointer()
      .tooltip(`Open ${pr.repository}#${pr.number} in the browser${fresh ? " · opened while this pane was watching" : ""}`)
      .on_click((_e, cx) => cx.open_url(pr.url));
    return fresh ? row.bg(t.selected) : row;
  }

  // Context, as Claude Desktop's Context view: how full against the auto-compact window, a stacked
  // bar, a row per category (≈ where estimated) that opens in place to what it counts, the buffer
  // and free space, the tools kept out of context and the compactions so far. Clicking the heading
  // folds the section to it, the share used kept on the right.
  context(t, facts) {
    const resolved = resolveWindow({
      model: facts.model ?? facts.context?.model ?? null,
      settings: this.settings.list,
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

  render(_cx) {
    const t = palette(theme());
    // The pane belongs to the session, so it takes the session's canvas, not the chrome gray the
    // layout keeps for what lies outside a session, and draws no card: its sections lie flat.
    const root = v_flex().id("backlog-session").size_full()
      .bg(t.background).font_family(fonts.base).text_size(13).text_color(t.foreground).overflow_y_scrollbar();
    const card = v_flex().w_full().flex_none().py(8).px(4);
    if (!this.shown) return root.child(card.child(this.muted(t, "Pick a session in the menu, or focus a Claude tab.")));
    if (this.problem && !this.shown.file) return root.child(card.child(this.said(this.problem, this.problemTone)));
    const facts = this.shown.facts;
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
      .when(!this.changesNothing(), (el) => el.child(this.rule(t)).child(this.changesSection(t, facts)))
      .when(Boolean(this.problem), (el) => el.child(this.said(this.problem, this.problemTone))));
  }
}
