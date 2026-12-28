// The Artifacts tab of the tool panes (layouts/backlog.json, design artboard Artifacts): the
// artifacts the followed session published — its claude.ai artifact links, each with its title and
// type — and a preview of the one picked. herdr shows no web page, so the preview is what File
// Editor's HTML preview gives a mod instead:
// - a page published from a local HTML file: a still picture of its first viewport, taken with the
//   desktop's headless Chrome by ./html-preview.py, Power Tools File Editor's helper;
// - a Claude Doc: its Markdown, when the session exported it as Markdown;
// - every artifact: Open in browser, the claude.ai page itself.
// It follows the session picked in the menu (`backlog.selectedSession`), else the focused tab's
// agent, and reads that session's Claude Code transcript a new part at a time (./artifacts.js folds
// it). A plan session also reads each entry's transcript — a backlog-desktop entry's sub-agent, a
// backlog-herdr entry's child terminal — and lists the artifacts grouped by entry, the plan's own
// first; a project manager publishes nothing itself, and says so. Derived from Power Tools File Editor; CHANGES.md says what was taken and what changed.

import { View, div, image } from "gpui-kit";
import { v_flex, h_flex, TextView } from "gpui-base";
import { readFile, readdir, exists, mkdir, unlink, rmdir } from "fs/promises";
import os from "os";
import { agents, appHome, checking, exec, focused, hc, home, notify, panes, readTextFile, setShared, shared, terminals, theme, window as app } from "herdr";
import { claudeFoldersReader } from "./agent-settings.js";
import { claudeFiles, sessionFolders, transcriptIn } from "./claude-files.js";
import {
  SELECTED, emptyFacts, entryDue, folderName, followedAddress, foldText, groupedView, hasContent, labelledSession, markOf, previewOf,
  sessionKind, subagentTranscripts, subagentsFolder, transcriptSet,
} from "./artifacts.js";
import { CONTENT, TOOLS_STARTED, currentReports, reported } from "./tool-tabs.js";
import { button as buttonStyle, design, fonts, message, palette } from "./backlog-theme.js";
import { unexpectedOf } from "./unexpected.js";

// Reports a bug of this mod that one of its catch blocks holds.
const unexpected = unexpectedOf("backlog-artifacts", { appHome, checking, exec, readTextFile });

const MOD = "backlog-artifacts";
const CLAUDE = `${home()}/.claude`;
// Every Claude folder a session may run under: ~/.claude, then each account's in the Backlog agent
// settings (./agent-settings.js claudeFoldersReader, backlog-agents' copy), read again at most every 30 s.
const claudeFoldersNow = claudeFoldersReader({ read: (path) => readFile(path, "utf8"), appHome, home: home() });
// Those folders' files, an account's outside home included (./claude-files.js, backlog-agents' copy).
const claudeFs = claudeFiles({ fs: { readdir, readFile, exists }, readTextFile, exec, home: home() });
// How often the followed session's transcript is looked at; an idle one every IDLE_MS.
const TICK_MS = 2_000;
const IDLE_MS = 15_000;
// A terminal's session is looked up again this often: /clear starts a new transcript.
const LOCATE_MS = 60_000;
// A plan's entries are looked for again this often; an entry's transcript that may still grow is
// read again this often.
const ENTRIES_MS = 10_000;
const ENTRY_MS = 5_000;
const ENTRY_READS = 3;
// At most this much of a transcript is decoded per tick; a long one catches up over a few ticks.
const CHUNK = 4 * 1024 * 1024;
// html-preview.py's own limits: the browser gets 24 s, the helper a little more.
const SNAPSHOT_MS = 35_000;
const STILLS = "data/backlog-artifacts";

const windows = () => /^win/.test(os.platform());

// The process tree, parent pid → [pid], as backlog-session reads it.
async function children() {
  const r = windows()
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

// A session's transcript, under whichever Claude folder it ran in.
async function transcriptOf(sessionId, cwd) {
  return transcriptIn(claudeFs, await claudeFoldersNow(), sessionId, cwd);
}

const failure = (e) => String(e?.message ?? e);
const slash = (path) => String(path).replace(/\\/g, "/");

// Takes the still of a local HTML file with File Editor's helper, into a folder of its own under
// the app's data/, where GPUI's image loader reads it. A new folder per still, so GPUI never shows
// an earlier texture from the same path. Answers { dir, asset, width, height }.
let stills = 0;
async function takeStill(file) {
  const root = `${slash(appHome())}/${STILLS}`;
  const dir = `${root}/still-${Date.now().toString(36)}-${++stills}`;
  await mkdir(dir, { recursive: true });
  const helper = `${slash(appHome())}/mods/${MOD}/html-preview.py`;
  // Windows' python3 is the Store's stub; its python is the real one.
  const python = windows() ? "python" : "python3";
  const r = await exec(python, [helper, "snapshot", file, "", "", dir, home()], { timeout: SNAPSHOT_MS });
  if (r.code !== 0) {
    await dropStill({ dir });
    throw new Error(r.stderr.trim().split("\n")[0] || "The still picture could not be taken.");
  }
  const size = JSON.parse(r.stdout.trim());
  return { dir, asset: `${STILLS}/${dir.slice(root.length + 1)}/page.png`, width: size.width, height: size.height };
}

async function dropStill(still) {
  if (!still?.dir) return;
  await unlink(`${still.dir}/page.png`).catch(() => {});
  await rmdir(still.dir).catch(() => {});
}

// Stills an earlier run left behind — herdr quit, crashed or reloaded the mod — as File Editor's
// prune() clears its own: on the first start, every still folder there is, none being shown yet.
async function sweepStills() {
  const root = `${slash(appHome())}/${STILLS}`;
  for (const name of await readdir(root).catch(() => [])) {
    if (name.startsWith("still-")) await dropStill({ dir: `${root}/${name}` });
  }
}

export default class Artifacts extends View {
  init(_props, cx) {
    // The terminal followed and what is known of it: { address, sessionId, locatedAt, file, pos, facts }.
    this.shown = null;
    this.picked = null; // the url of the artifact shown
    // url → { at, still?, error?, busy } — the still of a page, taken for its `at` (its last publish).
    this.previews = new Map();
    this.problem = null;
    this.busy = false;
    this.width = 400;
    // One headless Chrome at a time: a still asked for meanwhile waits for the next tick.
    this.snapping = false;
    if (checking()) return;
    sweepStills();
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
    cx.timer.after(50, (cx) => this.tick(cx));
  }

  address() {
    const live = new Set(terminals().map((t) => t.address));
    const f = focused();
    const agent = f?.agent ?? (agents().find((a) => a.focused)?.address ?? null);
    return followedAddress(shared(SELECTED), agent, live);
  }

  tick(cx) {
    if (this.busy || app()?.visible === false) return;
    this.busy = true;
    cx.spawn(async (cx) => {
      try {
        if (await this.refresh()) cx.notify();
        this.report();
      } catch (e) {
        unexpected("refresh", e);
        this.problem = failure(e);
        cx.notify();
      } finally {
        this.busy = false;
      }
      this.ensurePreview(cx);
    });
  }

  // Answers whether anything shown changed.
  async refresh() {
    const address = this.address();
    if (!address) {
      const had = this.shown !== null;
      this.forget();
      return had;
    }
    let changed = false;
    if (this.shown?.address !== address) {
      this.forget();
      this.shown = { address, kind: null, sessionId: null, locatedAt: 0, file: null, pos: 0, facts: emptyFacts(), entries: [], entriesAt: 0 };
      changed = true;
    }
    const s = this.shown;
    const all = terminals();
    const terminal = all.find((t) => t.address === address);
    const agent = agents().find((a) => a.address === address);
    const kind = sessionKind(terminal, agent?.tab_name ?? null, all);
    if (kind !== s.kind) {
      // A session that became a plan (its first entry started) or stopped being one: its entries go.
      if (s.kind !== null) this.dropPreviews();
      Object.assign(s, { kind, entries: [], entriesAt: 0 });
      changed = true;
    }
    if (kind === "manager") {
      this.problem = null;
      return changed;
    }
    changed = (await this.readOwn(s, address, terminal, agent)) || changed;
    if (kind === "plan" && s.sessionId && s.file) changed = (await this.readEntries(s, terminal, all)) || changed;
    return changed;
  }

  // Reads the followed session's own transcript on; answers whether anything shown changed.
  async readOwn(s, address, terminal, agent) {
    let changed = false;
    if (!s.sessionId || Date.now() - s.locatedAt > LOCATE_MS) {
      const id = labelledSession(terminal) ?? (await sessionUnder(address).catch(() => null));
      s.locatedAt = Date.now();
      if (id !== s.sessionId) {
        // Another conversation in the same terminal (/clear): the last one's stills go.
        this.dropPreviews();
        Object.assign(s, { sessionId: id, file: null, pos: 0, facts: emptyFacts(), entries: [], entriesAt: 0 });
        changed = true;
      }
      if (!id) {
        if (this.problem === null) changed = true;
        this.problem = "No Claude session runs in this terminal.";
        return changed;
      }
    }
    if (!s.file) {
      const pane = panes().find((p) => p.terminal === address);
      s.file = await transcriptOf(s.sessionId, pane?.cwd ?? null);
      if (!s.file) {
        this.problem = "No transcript yet: the session has not said anything.";
        return true;
      }
    }
    // An idle session whose herdr state has not changed is read only every IDLE_MS.
    const stamp = `${agent?.status ?? "?"}:${agent?.since ?? ""}`;
    if (s.pos > 0 && agent?.status !== "working" && stamp === s.stamp && Date.now() - s.readAt < IDLE_MS) return changed;
    s.stamp = stamp;
    s.readAt = Date.now();
    const moved = await this.foldNext(s);
    this.problem = null;
    return changed || moved;
  }

  // Folds the next part of a transcript into its facts — at most CHUNK, ending on a whole line —
  // for the session's own or an entry's, through ./claude-files.js so an account folder outside
  // home is read too; answers whether its artifacts changed. `read`: the whole transcript is read,
  // so what it lists is what the tab has.
  async foldNext(source) {
    const before = JSON.stringify(source.facts.artifacts);
    let got = await claudeFs.readAfter(source.file, source.pos, CHUNK);
    if (got?.text === null) {
      Object.assign(source, { pos: 0, facts: emptyFacts({ sidechain: Boolean(source.sidechain) }) });
      got = await claudeFs.readAfter(source.file, 0, CHUNK);
    }
    if (!got) throw new Error(`The transcript cannot be read: ${source.file}`);
    if (got.text) foldText(source.facts, got.text);
    source.pos = got.end;
    source.read = !got.more;
    // Still catching up while more whole lines follow; read to its last whole line otherwise, so a
    // partial line left is not owed a read before it grows (entryDue).
    source.size = got.more ? Number.MAX_SAFE_INTEGER : source.pos;
    return before !== JSON.stringify(source.facts.artifacts);
  }

  // Looks for a plan's entries every ENTRIES_MS — its sub-agents' transcripts beside its own, the
  // terminals herdr started for it — and reads each one's transcript on; answers whether anything
  // shown changed.
  async readEntries(s, terminal, all) {
    let changed = false;
    const now = Date.now();
    if (now - s.entriesAt > ENTRIES_MS) {
      s.entriesAt = now;
      const folder = subagentsFolder(slash(s.file));
      const subagents = [];
      if (folder) {
        for (const found of subagentTranscripts(folder, await claudeFs.list(folder))) {
          const meta = await claudeFs.readText(found.meta).then((text) => (text ? JSON.parse(text) : null)).catch(() => null);
          subagents.push({ ...found, meta });
        }
      }
      const set = transcriptSet({ terminal, kind: "plan", sessionId: s.sessionId, subagents, terminals: all }).filter((x) => !x.own);
      const was = new Map(s.entries.map((e) => [e.key, e]));
      const before = s.entries.map((e) => `${e.key}:${e.label}`).join("|");
      s.entries = set.map((x) => {
        const e = was.get(x.key);
        // An entry terminal now on another conversation (/clear) is read anew.
        if (!e || (x.address && x.sessionId !== e.sessionId)) return { ...x, file: x.file ?? null, pos: 0, facts: emptyFacts({ sidechain: x.sidechain }) };
        return Object.assign(e, { label: x.label, finished: x.finished });
      });
      for (const e of s.entries) {
        if (!e.file && e.sessionId) e.file = await transcriptOf(e.sessionId, e.cwd).catch(() => null);
      }
      if (before !== s.entries.map((e) => `${e.key}:${e.label}`).join("|")) changed = true;
    }
    // At most ENTRY_READS a tick, the longest unread first, so a plan's first look catches up over a
    // few ticks and no entry waits on the others.
    const due = s.entries.filter((e) => e.file && entryDue(e, now, ENTRY_MS))
      .sort((x, y) => (x.readAt ?? 0) - (y.readAt ?? 0)).slice(0, ENTRY_READS);
    for (const e of due) {
      e.readAt = now;
      // An entry whose transcript went away is left as last read.
      changed = (await this.foldNext(e).catch((e) => (unexpected("read plan entry", e), false))) || changed;
    }
    return changed;
  }

  // Tells the Tool panes header whether this tab has content for the session followed
  // (backlog.toolContent, ./tool-tabs.js): an artifact its transcript lists; none with no session or
  // no transcript; unknown until the transcript is read to its end, so a tab is not hidden over its
  // first chunk. A plan's entries count as its own does; a project manager publishes nothing itself.
  report() {
    const s = this.shown;
    if (!s) return;
    let has;
    if (s.kind === "manager" || !s.sessionId || !s.file) has = false;
    else if (hasContent(s.facts) || this.groups().length > 0) has = true;
    else has = s.read ? false : null;
    const next = reported(currentReports(shared(CONTENT), shared(TOOLS_STARTED)), "artifacts", s.address, has);
    if (next) setShared(CONTENT, next);
  }

  // Leaves the session shown: its stills are deleted.
  forget() {
    this.dropPreviews();
    this.shown = null;
    this.problem = null;
  }

  dropPreviews() {
    for (const p of this.previews.values()) dropStill(p.still);
    this.previews.clear();
    this.picked = null;
  }

  // The artifacts shown, one group per transcript: a task session's own alone, a plan's own then
  // each entry's (./artifacts.js groupedView).
  groups() {
    const s = this.shown;
    if (!s || s.kind === "manager") return [];
    const entries = new Map(s.entries.map((e) => [e.key, e]));
    const sources = [{ key: "own", label: s.kind === "plan" ? "Plan" : null, own: true }, ...s.entries];
    return groupedView(sources, (key) => (key === "own" ? s.facts : entries.get(key)?.facts));
  }

  items() {
    return this.groups().flatMap((g) => g.artifacts);
  }

  current() {
    const items = this.items();
    return items.find((a) => a.url === this.picked) ?? items[0] ?? null;
  }

  // Takes the still of the artifact shown when it is a page whose still is missing or older than
  // its last publish; `again` takes it anew (Refresh).
  ensurePreview(cx, again = false) {
    const a = this.current();
    if (!a || previewOf(a) !== "still") return;
    const had = this.previews.get(a.url);
    if (had?.busy || (!again && had && had.at === a.at && had.file === a.file)) return;
    if (this.snapping) return;
    this.snapping = true;
    const entry = { at: a.at, file: a.file, still: had?.still ?? null, error: null, busy: true };
    this.previews.set(a.url, entry);
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        if (!(await claudeFs.exists(a.file))) throw new Error(`The HTML it was published from is gone: ${a.file}`);
        const still = await takeStill(a.file);
        if (this.previews.get(a.url) !== entry) { await dropStill(still); return; }
        const old = entry.still;
        entry.still = still;
        await dropStill(old);
      } catch (e) {
        unexpected("take preview", e);
        entry.error = failure(e);
      } finally {
        entry.busy = false;
        this.snapping = false;
        cx.notify();
      }
    });
  }

  open(a, cx) {
    try { cx.open_url(a.url); }
    catch { notify({ title: "This is not a valid web link", level: "info" }); }
  }

  button(t, id, label, hint, action, primary = false) {
    return buttonStyle(div().id(id), { primary }).px(10).cursor_pointer()
      .when(primary, (el) => el.font_semibold())
      .when(!primary, (el) => el.border_color(t.strong))
      .tooltip(hint)
      .on_click((_e, cx) => { action(cx); cx.notify(); })
      .child(label);
  }

  row(t, a, on) {
    return h_flex().id(`artifact-${a.uid}`).h(40).px(8).gap(10).items_center().rounded(6).cursor_pointer()
      .when(on, (el) => el.bg(t.hover))
      .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
      .tooltip(a.url)
      .on_click((_e, cx) => { this.picked = a.url; this.ensurePreview(cx); cx.notify(); })
      .child(div().w(28).h(28).flex_none().rounded(6).bg(t.raised).text_color(t.accent)
        .flex().items_center().justify_center().text_size(10).font_bold().child(markOf(a)))
      .child(v_flex().flex_1().min_w(0)
        .child(div().truncate().child(a.title))
        .child(div().text_size(11).text_color(t.muted).child(a.kind)));
  }

  note(t, text) {
    return div().p(12).text_size(12).line_height(1.5).text_color(t.muted).child(text);
  }

  preview(t, a) {
    const kind = previewOf(a);
    const frame = v_flex().id("artifact-preview").flex_1().min_h(0).rounded(8).border(1).border_color(t.border).bg(t.chrome);
    if (kind === "markdown") {
      return frame.overflow_y_scrollbar().p(12)
        .child(TextView.markdown(`artifact-md-${a.uid}`, a.markdown).raw_html(false).selectable(true));
    }
    if (kind === "doc") return frame.child(this.note(t, "A Claude Doc. Its Markdown shows here once the session exports it as Markdown; until then, open it in the browser."));
    if (kind === "link") return frame.child(this.note(t, `${a.kind === "Artifact" ? "This artifact" : `A ${a.kind}`} has no local HTML to take a picture of, and herdr shows no web page: open it in the browser.`));
    const p = this.previews.get(a.url);
    if (!p?.still) {
      const said = p?.error ?? "Taking a still picture with headless Chrome…";
      return frame.child(this.note(t, said).when(Boolean(p?.error), (el) => el.text_color(t.errorText)));
    }
    const width = Math.max(20, Math.min(p.still.width, this.width - 42));
    // A Refresh that failed keeps the last still and says why above it.
    return frame.overflow_y_scrollbar().p(8)
      .when(Boolean(p.error), (el) => el.child(message(h_flex().mb(8), { marker: div() })
        .child(div().flex_1().min_w(0).child(`Refresh failed: ${p.error}`))))
      .child(image(p.still.asset).w(width).h(width * p.still.height / p.still.width));
  }

  render(_cx) {
    const t = palette(theme());
    const root = v_flex().id("backlog-artifacts").size_full().bg(t.background).font_family(fonts.base).text_size(13).text_color(t.foreground)
      .on_size_change((size, cx) => { if (Math.abs(size.width - this.width) > 1) { this.width = size.width; cx.notify(); } });
    const footer = div().px(14).py(10).border_t(1).border_color(t.border).text_size(12).text_color(t.muted)
      .child("Extends Power Tools File Editor · no web view in herdr");
    if (!this.shown) return root.child(v_flex().flex_1().child(this.note(t, "Pick a session in the menu, or focus a Claude tab."))).child(footer);
    if (this.shown.kind === "manager") {
      return root.child(v_flex().flex_1().child(this.note(t, "A project manager publishes no artifact itself: the sessions it queues publish theirs. Pick one of them in the menu to see what it published."))).child(footer);
    }
    const groups = this.groups();
    const items = groups.flatMap((g) => g.artifacts);
    if (items.length === 0) {
      const said = this.problem ?? (this.shown.kind === "plan"
        ? "This plan and its entries have published no artifact yet."
        : "This session has published no artifact yet.");
      return root.child(v_flex().flex_1().child(this.note(t, said))).child(footer);
    }
    const a = this.current();
    const still = previewOf(a) === "still";
    const p = this.previews.get(a.url);
    return root
      .child(v_flex().id("artifact-list").flex_none().max_h(200).p(8).overflow_y_scrollbar()
        .children(groups.flatMap((g) => [
          // A plan's list names whose each run of rows is: the plan's own, then each entry's.
          ...(g.label ? [div().id(`artifact-group-${g.key}`).px(8).pt(6).pb(2).truncate().text_size(11).font_semibold().text_color(t.muted).child(g.label)] : []),
          ...g.artifacts.map((item) => this.row(t, item, item.url === a.url)),
        ])))
      .child(v_flex().flex_1().min_h(0).mx(8).gap(10)
        .child(h_flex().gap(8).items_center()
          .child(div().flex_1().min_w(0).truncate().font_family(fonts.heading).font_semibold().text_size(design.titleSize).child(a.title))
          .when(still, (el) => el.child(this.button(t, "artifact-refresh", p?.busy ? "Rendering…" : "Refresh",
            "Take the still picture again", (cx) => this.ensurePreview(cx, true))))
          .child(this.button(t, "artifact-open", "Open in browser", a.url, (cx) => this.open(a, cx), true)))
        .child(this.preview(t, a))
        .child(div().text_size(12).line_height(1.5).text_color(t.muted).child(still
          ? "Still picture taken with headless Chrome from the HTML the session published."
          : a.kind === "Claude Doc" ? "A Claude Doc shows here as Markdown from its export." : a.url)))
      .when(Boolean(this.problem), (el) => el.child(message(h_flex().mx(14).mt(6), { marker: div() })
        .child(div().flex_1().min_w(0).child(this.problem))))
      .child(footer.mt(10));
  }
}
