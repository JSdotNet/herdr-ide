// What backlog-changes adds to Power Tools Git Diff, without herdr: which session the pane follows,
// which repository it is, what a click on a line can note, the notes a session has, and the words
// Send to session types into it. main.js draws it; changes.test.mjs holds it.

// The menu's selected session (plugins/backlog-herdr/README.md, "The menu column"):
// { terminal, tab, from }, written by Shaping, Agents and Projects.
export const SELECTED = "backlog.selectedSession";
// The notes this window saved to Backlog, kept so the pane can list them and send each one:
// [{ id, terminal, repository, path, line, side, body, at, sent }].
export const NOTES = "backlog-changes.notes";
// The most notes kept in that list; the oldest go first. Backlog keeps every one regardless.
export const KEEP = 200;

const labelsOf = (t) => (t && typeof t.labels === "object" && t.labels) || {};

// What the pane says instead of a diff for a project manager, which only reads and dispatches.
export const MANAGER_NOTE = "A project manager changes no files";
// The integration branch a plan lands on when `.devbook/backlog-tools.json` names no other
// (plugins/backlog-tools/resources/repository-conventions.md, integrationBranch).
export const PLAN_BRANCH = "plan/{slug}";

// The plan tag a plan session runs, with its `+`: execute-plan titles its tab `<tag>:execute-plan`;
// a session the orchestrator started carries `execute-plan +<tag>` in its launch argv, for
// backlog-desktop's skill and backlog-herdr's alike. A copy of backlog-projects' (projects.js),
// since a mod imports only its own folder.
export function planTagOf(terminal, title = null) {
  const named = /^\+?([A-Za-z0-9][\w.-]*):execute-plan(?![\w-])/.exec(String(title ?? terminal?.name ?? "").trim());
  if (named) return `+${named[1]}`;
  const argv = Array.isArray(terminal?.argv) ? terminal.argv.join(" ") : "";
  const m = /execute-plan\s+(\+[A-Za-z0-9][\w.-]*)/.exec(argv);
  return m ? m[1] : null;
}

// Whether a terminal is a repository's project manager. A copy of backlog-projects' (projects.js).
export const isManager = (t) => labelsOf(t)["backlog.agent"] === "project-manager";

// The plan's slug: its tag without the `+`.
export const planSlugOf = (tag) => (tag ? String(tag).replace(/^\+/, "") || null : null);

// Which kind of session a terminal runs: "manager", "plan" or "task".
export function roleOf(terminal, title = null) {
  if (isManager(terminal)) return "manager";
  return planTagOf(terminal, title) ? "plan" : "task";
}

// The session the selection names: its terminal, its folder (the live cwd of the pane that shows
// it, else what herdr's terminal row says), the Claude transcript and Backlog entry its labels
// carry, its role, and a plan's slug. `titleOf(terminal)` gives its tab's title, where a plan's
// tag may be. Null when nothing is selected or the terminal is gone.
export function sessionOf(selected, panes, terminals, titleOf = null) {
  const address = selected?.terminal;
  if (!address) return null;
  const terminal = (terminals ?? []).find((t) => t?.address === address) ?? null;
  const pane = (panes ?? []).find((p) => p?.terminal === address && p.cwd) ?? null;
  const cwd = pane?.cwd ?? terminal?.cwd ?? null;
  if (!terminal && !pane) return null;
  const labels = labelsOf(terminal);
  const title = terminal && typeof titleOf === "function" ? titleOf(terminal) ?? null : null;
  return {
    terminal: address,
    tab: selected.tab ?? pane?.tab ?? null,
    cwd,
    claudeSession: labels["claude.session"] ?? null,
    entry: labels["backlog.entry"] ?? null,
    role: roleOf(terminal, title),
    plan: planSlugOf(planTagOf(terminal, title)),
  };
}

// `owner/name` from a git remote's URL — https, ssh or scp-like, with or without `.git` — or null.
export function repositoryOf(remote) {
  const text = String(remote ?? "").trim();
  const m = /^(?:[a-z+]+:\/\/)?(?:[^@/]+@)?[^/:]+[:/]((?:[^/]+\/)*?)([^/]+)\/([^/]+?)(?:\.git)?\/?$/i.exec(text);
  return m ? `${m[2]}/${m[3]}` : null;
}

// The lines a click on a row of the diff can note: a removed line on its old side, an added or
// unchanged line on its new side; in a split row, each side that has one. Each is
// { side, line, text }.
export function choicesOf(row, split) {
  const out = [];
  if (!row) return out;
  if (split) {
    if (row.left?.kind === "-") out.push({ side: "old", line: row.left.n, text: row.left.text ?? "" });
    if (row.right && (row.right.kind === "+" || row.right.kind === " ")) out.push({ side: "new", line: row.right.n, text: row.right.text ?? "" });
  } else if (row.kind === "-") out.push({ side: "old", line: row.old, text: row.text ?? "" });
  else if (row.kind === "+" || row.kind === " ") out.push({ side: "new", line: row.next, text: row.text ?? "" });
  return out.filter((c) => Number.isInteger(c.line) && c.line > 0);
}

// The /change-notes body for one note.
export function requestOf(session, repository, path, choice, body) {
  return {
    repository,
    path,
    line: choice.line,
    side: choice.side,
    excerpt: choice.text,
    body,
    session: session?.claudeSession ?? null,
    entry: session?.entry ?? null,
  };
}

// The list entry for a note Backlog saved (the route's answer).
export function noteOf(saved, session, at) {
  return {
    id: saved.note.id,
    terminal: session.terminal,
    repository: saved.repository,
    path: saved.chapterPath,
    line: saved.line,
    side: saved.side,
    body: saved.note.body,
    at,
    sent: false,
  };
}

// The list with `note` added, newest last, at most KEEP long.
export function added(notes, note) {
  const list = [...(Array.isArray(notes) ? notes : []), note];
  return list.slice(Math.max(0, list.length - KEEP));
}

// The list with the note `id` marked sent.
export function markedSent(notes, id) {
  return (Array.isArray(notes) ? notes : []).map((n) => (n.id === id ? { ...n, sent: true } : n));
}

// The notes left on one session, oldest first.
export function notesFor(notes, terminal) {
  return (Array.isArray(notes) ? notes : []).filter((n) => n.terminal === terminal);
}

// What Send to session types into the session: where the note is, never the note itself, so the
// session reads it from Backlog with list_annotations and resolves it there.
export function deliveryText(note) {
  const where = `${note.path} line ${note.line}${note.side === "old" ? " (a removed line)" : ""}`;
  return `A review note on ${where} waits in Backlog. Read it with list_annotations, repository "${note.repository}" `
    + `and chapterPath "${note.path}" (note ${note.id}); act on it, then mark it handled with resolve_annotation.`;
}

// The footer's count.
export function countText(n) {
  return n === 1 ? "1 note · picked up through Backlog annotations" : `${n} notes · picked up through Backlog annotations`;
}

// Which terminal the pane follows: the menu's pick while it names a live terminal, else the
// focused tab's agent. A copy of backlog-session's (session.js), since a mod imports only its own
// folder.
export function followedAddress(selected, focusedAgent, liveAddresses) {
  // A question picked in Notifications with no live terminal (backlog-notify's review.js
  // selection()): nothing to follow, never the focused agent.
  // A pull request's page (from "review") follows nothing either.
  if ((selected?.from === "notifications" || selected?.from === "review") && !selected.terminal) return null;
  const picked = selected?.terminal ?? null;
  if (picked && liveAddresses.has(picked)) return picked;
  return focusedAgent ?? null;
}

// The session the pane follows (followedAddress), as sessionOf reads it; the pick's tab only when
// the pick is what is followed.
export function followedSession(selected, focusedAgent, panes, terminals, titleOf = null) {
  const live = new Set((terminals ?? []).filter((t) => t?.state !== "dead" && t?.state !== "exited").map((t) => t?.address));
  const address = followedAddress(selected, focusedAgent, live);
  if (!address) return null;
  return sessionOf({ terminal: address, tab: selected?.terminal === address ? selected.tab ?? null : null }, panes, terminals, titleOf);
}

// A folder as Windows writes it: Git Bash's `/d/x` is `D:/x`, backslashes are forward slashes,
// and a trailing slash goes (a drive root keeps its own). Null for nothing.
export function normalisePath(cwd) {
  let text = String(cwd ?? "").trim().replace(/\\/g, "/");
  if (!text) return null;
  const drive = /^\/([a-z])(?=\/|$)/i.exec(text);
  if (drive) text = `${drive[1].toUpperCase()}:${text.slice(2) || "/"}`;
  if (text.length > 1 && !/^[A-Z]:\/$/i.test(text)) text = text.replace(/\/+$/, "");
  return text;
}

// The session's current folder, before git names its top level: the latest main-thread cwd of its
// transcript (the session moves into a flow's worktree), else the cwd its ~/.claude/sessions file
// records, else the folder herdr reports for its pane.
export function worktreeOf({ transcriptCwd, sessionCwd, paneCwd } = {}) {
  return normalisePath(transcriptCwd) ?? normalisePath(sessionCwd) ?? normalisePath(paneCwd);
}

// The cwd of the last main-thread line in a transcript's tail: a sub-agent's line, a line cut off
// at the start of the tail, and a line with no cwd say nothing.
export function latestCwd(text) {
  const lines = String(text ?? "").split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const raw = lines[i].trim();
    if (!raw) continue;
    let line;
    try { line = JSON.parse(raw); } catch { continue; }
    if (line && typeof line === "object" && !line.isSidechain && typeof line.cwd === "string" && line.cwd) return line.cwd;
  }
  return null;
}

// The cwd ~/.claude/sessions/<pid>.json records for the transcript, from those files parsed.
export function sessionCwd(files, sessionId) {
  if (!sessionId) return null;
  const file = (files ?? []).find((f) => f?.sessionId === sessionId && typeof f.cwd === "string");
  return file?.cwd ?? null;
}

// The ref the branch is compared with: the pull request's base on origin, else origin's HEAD,
// else origin/main — the first that `exists` (it resolves to a commit). Null when none does.
export function baseRefOf({ prBase = null, originHead = null, fallback = "refs/remotes/origin/main", exists = () => true } = {}) {
  const candidates = [prBase ? `refs/remotes/origin/${prBase}` : null, originHead, fallback].filter(Boolean);
  return candidates.find((ref) => exists(ref)) ?? null;
}

// The committed part's source for upstream's branch review: the checked-out branch against its
// base, from their merge base. None on a detached HEAD, on the base branch itself, or with no base.
export function branchSource({ head, base }) {
  if (!head || !base) return null;
  if (base.replace(/^refs\/remotes\/[^/]+\//, "") === head) return null;
  return { kind: "branch", branch: `refs/heads/${head}`, base };
}

// The plan's integration branch on origin: the repository's `integrationBranch` pattern from
// `.devbook/backlog-tools.json` (`config`, parsed), else PLAN_BRANCH, with its slug in. Null with no
// slug, or a pattern the pane cannot fill — one without {slug}, or with a {ticket} it cannot know.
export function planBranchOf(slug, config = null) {
  if (!slug) return null;
  const set = config?.integrationBranch;
  const pattern = typeof set === "string" && set.trim() ? set.trim() : PLAN_BRANCH;
  if (!pattern.includes("{slug}")) return null;
  const name = pattern.split("{slug}").join(slug);
  return /[{}]/.test(name) ? null : `refs/remotes/origin/${name}`;
}

// The ref a plan's branch is compared with: origin's HEAD, else origin/main — the first that
// `exists`. A pull request's base is the checkout's, not the plan's.
export function planBaseOf({ originHead = null, exists = () => true } = {}) {
  return baseRefOf({ originHead, exists });
}

// The plan part's source: the plan's branch against its base, from their merge base — the branch
// source the pane already draws. None without either, or when the branch is the base.
export function planSource({ branch, base }) {
  if (!branch || !base || branch === base) return null;
  return { kind: "branch", branch, base };
}

// The files `git status --porcelain=v1 -z --no-renames` lists: one entry each; a rename or copy
// (should one still be listed) carries its old name as an extra field, not counted.
export function countStatus(stdout) {
  const fields = String(stdout ?? "").split("\0");
  let n = 0;
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i];
    if (f.length < 4) continue;
    n++;
    if (f[0] === "R" || f[0] === "C") i++;
  }
  return n;
}

// The parts the pane switches between, each with its file count: what is not committed, the
// branch against its base when it has one (`branch` null: on the base or detached), and a plan
// session's plan branch (`plan` null: not a plan, or its branch not on origin yet). The
// uncommitted part shows first unless it is empty; then the plan's, else the branch's.
export function partsOf({ work, branch, base, plan = null }) {
  const parts = [{ kind: "work", count: work, label: `Uncommitted · ${work}` }];
  if (branch !== null && branch !== undefined && base) {
    parts.push({ kind: "branch", count: branch, label: `Branch vs ${base.replace(/^refs\/remotes\//, "")} · ${branch}` });
  }
  if (plan !== null && plan !== undefined) parts.push({ kind: "plan", count: plan, label: `Plan · ${plan}` });
  const preferred = work !== 0 || parts.length === 1 ? "work" : parts.some((p) => p.kind === "plan") ? "plan" : "branch";
  return { parts, preferred };
}

// A pull request's page (backlog-reviews' view "review", `backlog.selectedSession` from "review"):
// the pane shows that pull request's head, fetched by the page into the repository's clone, against
// its base — the branch source it already draws. The page publishes the fetch as REVIEW_CHANGES:
// { review, state: "fetching" | "ready" | "no-clone" | "failed", root, head, base, baseName, files,
// error }. A copy of backlog-reviews' review-page.js words, since a mod imports only its own folder.
export const REVIEW_CHANGES = "backlog.reviewChanges";
export const REVIEW_FETCHING = "Fetching the pull request…";
export const REVIEW_NO_CLONE = "This repository has to be cloned to see the diff here. Set its clone folder in Backlog settings, Repositories.";

// The pull request a selection picks: its `owner/name#412`, or null for anything else.
export const reviewOf = (selected) => (selected?.from === "review" && !selected.terminal && selected.review ? selected.review : null);

// What the pane shows for a picked pull request: { note } instead of a diff, or { root, source,
// parts, sha } — one part, the pull request against its base, counted; `sha` the fetched head, so a
// new push fetched on a re-pick is taken again though the refs keep their names.
export function reviewShown(review, changes) {
  const c = changes?.review === review ? changes : null;
  if (!c || c.state === "fetching") return { note: REVIEW_FETCHING };
  if (c.state === "no-clone") return { note: REVIEW_NO_CLONE };
  if (c.state !== "ready" || !c.root || !c.head || !c.base) return { note: c.error ?? "The pull request could not be fetched." };
  const count = Number.isInteger(c.files) ? c.files : 0;
  const source = { kind: "branch", branch: c.head, base: c.base };
  return {
    root: c.root, source, sha: c.headSha ?? null,
    parts: { parts: [{ kind: "branch", count, label: `Pull request vs ${c.baseName ?? "base"} · ${count}` }], preferred: "branch", source, planSource: null },
  };
}

// Whether the Changes tab has content for the followed checkout (partsOf's answer): uncommitted
// files, or files on the branch against its base. Null before the checkout is read.
export function hasContent(parts) {
  if (!parts) return null;
  return (parts.parts ?? []).some((p) => p.count > 0);
}

// A walkthrough step's click on a pull request's page (backlog-reviews' walkthrough-tab.js
// jumpOf): { review, file, start, end, side: "old" | "new", at }. The pane shows that file and
// scrolls to its lines, marked, on the side named: the old file's lines for removed code.
export const REVIEW_JUMP = "backlog.reviewJump";

// Whether a drawn row holds one of the jump's lines: a unified row by its number on that side
// (a removed line has only an old one, an added line only a new one), a split row by its half.
export function rowMarked(row, jump, split = false) {
  if (!row || !jump?.start || row.kind === "gap" || row.kind === "hunk") return false;
  const within = (n) => Number.isInteger(n) && n >= jump.start && n <= jump.end;
  const old = jump.side === "old";
  if (split) return within((old ? row.left : row.right)?.n);
  return old ? row.kind !== "+" && within(row.old) : row.kind !== "-" && within(row.next);
}

// The rows a jump marks, by index, and the first, where the pane scrolls: { first, marked }, first
// -1 when none of its lines is drawn (a file without hunks, or lines the diff does not show).
export function jumpRows(rows, jump, split = false) {
  const marked = new Set();
  (rows ?? []).forEach((row, i) => { if (rowMarked(row, jump, split)) marked.add(i); });
  return { first: marked.size ? Math.min(...marked) : -1, marked };
}

// ---- the remarks of a pull request (backlog-reviews' remarks-tab.js)

// Published when a remark is saved (backlog-reviews' remarks-tab.js REMARKS_CHANGED): { review, at }.
export const REMARKS_CHANGED = "backlog.reviewRemarks";
export const REMARK_KINDS = Object.freeze(["Problem", "Question", "Suggestion"]);
const DECIDED = { approved: "approved", rejected: "rejected" };

// The words of a remark cut into pieces of at most `columns` characters, at a space where it can.
export function remarkLines(text, columns) {
  const out = [];
  for (const para of String(text ?? "").split(/\r?\n/)) {
    let rest = para.trim();
    while (rest.length > columns) {
      const space = rest.lastIndexOf(" ", columns);
      const cut = space > columns / 2 ? space : columns;
      out.push(rest.slice(0, cut));
      rest = rest.slice(cut).trimStart();
    }
    out.push(rest);
  }
  return out;
}

// The drawn rows with a picked remark under its line: a jump that carries `remark` gets a head row
// ("Problem on line 17, to decide") and its words after the last row it marks. The words are held as
// `words`, not `text`, so they are never wrapped, styled or clicked as a line of code.
export function withRemark(rows, jump, split = false, columns = 80) {
  const remark = jump?.remark;
  if (!remark || !Array.isArray(rows)) return rows;
  const { marked } = jumpRows(rows, jump, split);
  if (!marked.size) return rows;
  const after = Math.max(...marked) + 1;
  const where = remark.line ? ` on ${remark.side === "old" ? "removed " : ""}line ${remark.line}` : "";
  const head = { kind: "remark", head: true, words: `${remark.kind}${where}, ${DECIDED[remark.decision] ?? "to decide"}`, decision: remark.decision ?? null };
  const body = remarkLines(remark.text, Math.max(20, columns)).map((words) => ({ kind: "remark", head: false, words, decision: remark.decision ?? null }));
  return [...rows.slice(0, after), head, ...body, ...rows.slice(after)];
}

// The remarks.mjs arguments that add a remark of the person's own on a line of a pull request's diff:
// `review` is `owner/name#412`, `choice` choicesOf's { side, line }.
export function ownRemarkArgs({ review, path, choice, kind, text, head = null }) {
  const at = String(review ?? "").lastIndexOf("#");
  const repository = at > 0 ? review.slice(0, at) : "", number = at > 0 ? review.slice(at + 1) : "";
  if (!repository || !/^\d+$/.test(number)) throw new Error(`${review} names no pull request`);
  if (!REMARK_KINDS.includes(kind)) throw new Error(`kind is one of ${REMARK_KINDS.join(", ")}`);
  if (!String(text ?? "").trim()) throw new Error("text is empty");
  return ["add", "--repository", repository, "--number", number, "--kind", kind, "--file", path, "--line", String(choice.line),
    "--side", choice.side === "old" ? "old" : "new", ...(head ? ["--head", head] : []), "--text", String(text).trim()];
}
