// The Devbook tab's pure parts: which repository a session works in, the chapter tree the tab
// draws from a devbook_list_chapters-shaped answer (devbookOf's, from the worktree or the default
// branch), and the address and body of the note a
// selection posts through devbook_post_note. No herdr import, so node --test reads it.

// The shared key the menu writes when a session is picked (backlog-shaping, -agents, -projects).
export const SELECTED = "backlog.selectedSession";

// The terminal the tab follows: the one picked in the menu while it lives, else the focused agent.
export function followedAddress(selected, focusedAgent, liveAddresses) {
  // A question picked in Notifications with no live terminal (backlog-notify's review.js
  // selection()): nothing to follow, never the focused agent.
  // A pull request's page (from "review") follows nothing either.
  if ((selected?.from === "notifications" || selected?.from === "review") && !selected.terminal) return null;
  const picked = selected?.terminal ?? null;
  if (picked && liveAddresses.has(picked)) return picked;
  return focusedAgent ?? null;
}

// The plan tag a plan session runs, with its `+`: execute-plan titles its tab `<tag>:execute-plan`;
// a session the orchestrator started carries `execute-plan +<tag>` in its launch argv. A copy of
// backlog-projects/projects.js's planTagOf: a mod imports only its own folder.
export function planTagOf(terminal, title = null) {
  const named = /^\+?([A-Za-z0-9][\w.-]*):execute-plan(?![\w-])/.exec(String(title ?? terminal?.name ?? "").trim());
  if (named) return `+${named[1]}`;
  const argv = Array.isArray(terminal?.argv) ? terminal.argv.join(" ") : "";
  const m = /execute-plan\s+(\+[A-Za-z0-9][\w.-]*)/.exec(argv);
  return m ? m[1] : null;
}

// Whether a terminal is a repository's project manager: its backlog.agent label says so. A copy of
// backlog-projects/projects.js's isManager.
export const isManager = (t) => ((t && typeof t.labels === "object" && t.labels) || {})["backlog.agent"] === "project-manager";

// What kind of session the tab follows: { kind: "manager" | "plan" | "task", slug }, the plan's
// slug its tag without the `+`. `titles` are the names its tab or agent shows, each tried in turn.
export function sessionKindOf(terminal, titles = []) {
  if (isManager(terminal)) return { kind: "manager", slug: null };
  for (const title of [...titles.filter(Boolean), null]) {
    const tag = planTagOf(terminal, title);
    if (tag) return { kind: "plan", slug: tag.slice(1) };
  }
  return { kind: "task", slug: null };
}

// A Backlog call that has not answered after `ms` fails, so a hung request never holds the tab.
// `sleep(ms)` resolves after ms: herdr has no setTimeout or clearTimeout, so the tab passes its
// cx.sleep; the sleep left running once the call answers ends on its own and changes nothing.
export function withTimeout(promise, ms, name, sleep = defaultSleep) {
  const late = sleep(ms).then(() => {
    throw new Error(`Backlog: ${name} did not answer in ${Math.round(ms / 1000)} s.`);
  });
  late.catch(() => {});
  return Promise.race([promise, late]);
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The Backlog calls that change something: never timed, since one that lands after its timeout
// would be reported failed and made again.
export const WRITES = new Set(["devbook_post_note", "devbook_resolve_note", "link_session"]);

// The client the tab and its views call Backlog through: each read timed by withTimeout, a write
// (WRITES) left to answer when it answers.
export function timedClient(client, ms, writes = WRITES, sleep = defaultSleep) {
  return {
    call: (name, args) => (writes.has(name) ? client.call(name, args) : withTimeout(client.call(name, args), ms, name, sleep)),
    forget: () => client.forget(),
  };
}

// The terminal the Devbook tab shows, as the other tool panes follow: the session picked in the menu
// (or Notifications) while it lives, nothing for a question with no live terminal, else the focused
// agent; with no agent focused — the person is in the tool pane itself — the session it showed
// (`kept`) while that terminal lives.
export function tabAddress(selected, focusedAgent, kept, liveAddresses) {
  const held = kept && liveAddresses.has(kept) ? kept : null;
  return followedAddress(selected, focusedAgent ?? held, liveAddresses);
}

// A GitHub remote's owner/name, from either spelling git keeps it in; null for anything else.
export function repositoryOfRemote(url) {
  const m = /github\.com[:/]+([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?\s*$/i.exec(String(url ?? "").trim());
  return m ? `${m[1]}/${m[2]}` : null;
}

// A chapter's name in the tree: its file name without .md, and a README or index by its folder.
export function chapterName(path) {
  const parts = String(path).split("/").filter(Boolean);
  const file = (parts.at(-1) ?? "").replace(/\.md$/i, "");
  if (/^(readme|index)$/i.test(file) && parts.length > 1) return parts.at(-2);
  return file.replace(/^(\d+)-/, "$1 ").replace(/-/g, " ");
}

// The folder a chapter sits in below its devbook folder, "" at the top: the tree's subheading.
export function groupOf(path, contextPath) {
  const prefix = String(contextPath ?? "").replace(/\/+$/, "");
  const rest = prefix && path.startsWith(`${prefix}/`) ? path.slice(prefix.length + 1) : path;
  const parts = rest.split("/");
  return parts.length > 1 ? parts.slice(0, -1).join("/") : "";
}

// The search box's words, lower-cased; a chapter matches when every one is in its name or path.
export const searchWords = (query) => String(query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
export const chapterMatches = (c, words) => words.every((w) => c.path.toLowerCase().includes(w) || c.name.toLowerCase().includes(w));

// The tree from a devbook_list_chapters answer, filtered by the search words (every word must be
// in the chapter's name or path, case aside): [{ key, label, available, message, notes,
// groups: [{ name, chapters: [{ path, name, notes, status }] }] }]; `status` is the one
// devbook-source.js read from the worktree, null from the listener. A folder with no match is left out
// while searching; one that cannot be read is kept, with its message, when not. `related`, a Set
// of chapter paths, marks each related chapter, and each folder and group holding one, `mine`;
// with `only`, the tree keeps the related chapters alone, as it does a search's matches.
export function treeOf(answer, query = "", { related = null, only = false } = {}) {
  const words = searchWords(query);
  const mine = (c) => Boolean(related?.has(c.path));
  const narrowed = only && related !== null;
  const matches = (c) => chapterMatches(c, words) && (!narrowed || mine(c));
  const tree = [];
  for (const folder of answer?.contexts ?? []) {
    const context = folder.context ?? {};
    const chapters = (folder.chapters ?? [])
      .map((c) => ({ path: c.path, name: chapterName(c.path), notes: c.openNotes ?? 0, status: c.status ?? null, mine: mine(c) }))
      .filter(matches);
    if ((words.length || narrowed) && chapters.length === 0) continue;
    const groups = new Map();
    for (const c of chapters) {
      const g = groupOf(c.path, context.path);
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(c);
    }
    tree.push({
      key: context.key,
      label: context.displayName ?? context.key,
      available: context.available !== false,
      message: context.message ?? null,
      notes: chapters.reduce((n, c) => n + c.notes, 0),
      mine: chapters.some((c) => c.mine),
      groups: [...groups].map(([name, list]) => ({ name, chapters: list, mine: list.some((c) => c.mine) })),
    });
  }
  return tree;
}

// A heading's anchor by the devbook checker's rule (GitHub's), as DecisionTools reads an address:
// lower case and trimmed, letters, numbers, "_" and "-" kept, each whitespace turned into "-".
export function slugOf(headingLine) {
  const text = String(headingLine).trimStart().replace(/^#+/, "").toLowerCase().trim();
  let slug = "";
  for (const ch of text) {
    if (/\s/u.test(ch)) slug += "-";
    else if (/[\p{L}\p{N}_-]/u.test(ch)) slug += ch;
  }
  return slug;
}

// The chapter's headings a note can be addressed to, ATX or setext, outside code fences, in order:
// [{ level, text, slug, at }], `at` the offset of the line that makes it a heading (a setext
// heading's underline). A heading whose slug is empty is left out.
export function sectionHeadings(markdown) {
  const out = [];
  let at = 0;
  let fence = null; // { ch, len } of the open fence
  let previous = ""; // the line before, when it is paragraph text a setext underline makes a heading
  const add = (level, line) => {
    const slug = slugOf(line);
    if (slug) out.push({ level, text: String(line).trim().replace(/^#+/, "").trim(), slug, at });
  };
  for (const line of String(markdown ?? "").split("\n")) {
    const f = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (fence !== null) {
      // A closing fence is the opener's character, at least as long, and nothing after it.
      if (f && f[1][0] === fence.ch && f[1].length >= fence.len && line.trim() === f[1]) fence = null;
      previous = "";
    } else if (f) {
      fence = { ch: f[1][0], len: f[1].length };
      previous = "";
    } else if (/^\s{0,3}#{1,6}(\s|$)/.test(line)) {
      add(/^\s*(#+)/.exec(line)[1].length, line);
      previous = "";
    } else if (previous && /^\s{0,3}(=+|-+)\s*$/.test(line)) {
      add(line.trim()[0] === "=" ? 1 : 2, previous);
      previous = "";
    } else {
      previous = line.trim() ? line : "";
    }
    at += line.length + 1;
  }
  return out;
}

// The index in sectionHeadings of the last heading at or before `offset`; -1 before the first.
export function sectionIndexAt(headings, offset) {
  let index = -1;
  for (let i = 0; i < headings.length && headings[i].at <= offset; i++) index = i;
  return index;
}

// The slug of the last heading at or before `offset` in the chapter's Markdown; null before the
// first heading.
export function sectionAt(markdown, offset) {
  const headings = sectionHeadings(markdown);
  return headings[sectionIndexAt(headings, offset)]?.slug ?? null;
}

// The address a note on a selection goes to: the chapter, at the section the selection starts in.
export function noteAddress(path, markdown, range) {
  const slug = range ? sectionAt(markdown, range.start) : null;
  return slug ? `${path}#${slug}` : path;
}

// The note's Markdown: the selected words quoted, then what the reader wrote.
export function noteBody(quote, text) {
  const quoted = String(quote ?? "").trim().split(/\r?\n/).map((l) => `> ${l}`.trimEnd()).join("\n");
  const said = String(text ?? "").trim();
  return quoted ? `${quoted}\n\n${said}` : said;
}
