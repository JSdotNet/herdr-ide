// What the Activity pane shows, without herdr: the facts folded out of a Claude Code transcript
// (~/.claude/projects/<folder>/<session>.jsonl) — its task list, the
// artifacts it published, the Backlog entry and pull request it named, and what Backlog last
// answered about that entry — the pull request its sub-agents opened
// (<session>/subagents/*.jsonl), and what GitHub says of it. main.js reads the files, asks gh and
// draws; session.test.mjs holds this.

import { connectorPublish } from "./artifact-publish.js";
import { loopsOneOf } from "./loop-skill.js";
import { planBaseOfHead } from "./plan-base.js";
import { JOBS, OFF, skillChoicesFrom } from "./sources-settings.js";

// The session selected in the menu, shared by Shaping, Agents and Projects:
// { terminal, tab, from }.
export const SELECTED = "backlog.selectedSession";

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ARTIFACT_URL = /https:\/\/claude\.ai\/(?:code\/)?artifact\/[A-Za-z0-9-]+/;
const PR_URL = /https:\/\/github\.com\/([^/\s]+\/[^/\s]+)\/pull\/(\d+)/;
// A shell command that opens a pull request (gh pr create, or its alias gh pr new), or pushes a
// branch: either is when GitHub may know of a new one. `gh` or `gh.exe`, quoted or not, anywhere
// in a chain.
const PR_CREATE = /(?:^|[^\w.-])gh(?:\.exe)?["']?\s+pr\s+(?:create|new)(?![\w-])/;
const GIT_PUSH = /(?:^|[^\w.-])git(?:\.exe)?["']?(?:\s+-C\s+(?:"[^"]*"|'[^']*'|\S+))?\s+push\b/;

// A transcript's facts before any line is read.
export function emptyFacts() {
  return {
    tasks: [],
    artifacts: [], // { url, title, kind }
    entryId: null,
    entries: new Map(), // entry id → what the transcript says of it (see holdEntry)
    pullRequest: null, // { repository, number, url }, the last one named
    pullRequests: [], // every one named, each with `at`, the time of the line that named it last; the newest last
    lineAt: "", // the time of the line being read, "" for one without
    // Bumped by each `git push` or `gh pr create` either thread runs: GitHub is asked again at once.
    nudges: 0,
    // A sub-agent's tool_use id → { name, input }, kept apart from the main thread's.
    sidePending: {},
    cwd: null,
    latestCwd: null, // the last main-thread cwd: where the session works now
    branch: null,
    startedAt: null, // the first timestamp in the transcript
    // tool_use id → { name, input }, until its result line arrives.
    pending: {},
  };
}

const done = (task) => ({ ...task, status: "completed" });

// The Code tab's plan tool (mcp__ccd_turn__update_plan): a whole list, or a move along it.
function applyPlan(tasks, input) {
  if (Array.isArray(input?.items)) {
    return input.items.map((i) => ({ label: String(i.content ?? ""), status: i.status ?? "pending" }));
  }
  let next = tasks.slice();
  if (input?.advance) {
    const at = next.findIndex((t) => t.status === "in_progress");
    if (at >= 0) next[at] = done(next[at]);
    const following = next.findIndex((t, i) => i > at && t.status === "pending");
    if (following >= 0) next[following] = { ...next[following], status: "in_progress" };
  }
  for (const n of input?.done ?? []) if (next[n - 1]) next[n - 1] = done(next[n - 1]);
  if (Number.isInteger(input?.start) && next[input.start - 1]) {
    next = next.map((t, i) => (i === input.start - 1 ? { ...t, status: "in_progress" } : t.status === "in_progress" ? done(t) : t));
  }
  return next;
}

// Claude Code's own task tools: TodoWrite's whole list, TaskCreate's one task, TaskUpdate's move.
function applyTaskTool(tasks, name, input, result) {
  if (name === "TodoWrite" && Array.isArray(input?.todos)) {
    return input.todos.map((t) => ({ label: String(t.content ?? t.subject ?? ""), status: t.status ?? "pending" }));
  }
  if (name === "TaskCreate") {
    const id = result?.task?.id ?? result?.id ?? null;
    return [...tasks, { id: id == null ? null : String(id), label: String(input?.subject ?? input?.content ?? ""), status: "pending" }];
  }
  if (name === "TaskUpdate") {
    const id = String(input?.taskId ?? input?.id ?? "");
    if (input?.status === "deleted") return tasks.filter((t) => t.id !== id);
    return tasks.map((t) => (t.id === id ? { ...t, status: input?.status ?? t.status, label: input?.subject ?? t.label } : t));
  }
  return tasks;
}

const shortName = (name) => String(name ?? "").split("__").pop();

// A tool call's input, read as soon as it is made: what it names does not wait for its result.
function onUse(facts, name, input) {
  const tool = shortName(name);
  if (tool === "update_plan") facts.tasks = applyPlan(facts.tasks, input);
  else if (tool === "wrap_up") facts.tasks = facts.tasks.map(done);
  else if (tool === "TodoWrite" || tool === "TaskUpdate") facts.tasks = applyTaskTool(facts.tasks, tool, input, null);
  else if (tool === "link_session" && GUID.test(input?.id ?? "")) facts.entryId = input.id.toLowerCase();
  else onPullRequestUse(facts, tool, input);
}

// Keeps a pull request a transcript names, in the order of the lines that name them: a sub-agent's
// transcript is read after the session's own, so what is read last is not always what was said last.
const MAX_PULL_REQUESTS = 10;
function namePullRequest(facts, pr) {
  const list = facts.pullRequests.slice();
  const held = list.findIndex((p) => samePullRequest(p, pr));
  if (held >= 0 && list[held].at > facts.lineAt) return;
  if (held >= 0) list.splice(held, 1);
  const later = facts.lineAt ? list.findIndex((p) => p.at > facts.lineAt) : -1;
  list.splice(later < 0 ? list.length : later, 0, { ...pr, at: facts.lineAt });
  facts.pullRequests = list.slice(-MAX_PULL_REQUESTS);
  const { at: _at, ...last } = facts.pullRequests.at(-1);
  facts.pullRequest = last;
}
export const samePullRequest = (a, b) => Boolean(a && b) && String(a.url).toLowerCase() === String(b.url).toLowerCase();

// What a tool call says of the pull request, in either thread: link_change names it, and a push or
// gh pr create is a nudge to ask GitHub.
function onPullRequestUse(facts, tool, input) {
  if (tool === "link_change" && input?.externalId && input?.repository) {
    const number = Number(input.externalId);
    if (Number.isInteger(number)) namePullRequest(facts, { repository: input.repository, number, url: `https://github.com/${input.repository}/pull/${number}` });
  } else if (tool === "Bash" || tool === "PowerShell") {
    const command = String(input?.command ?? "");
    if (PR_CREATE.test(command) || GIT_PUSH.test(command)) facts.nudges++;
  }
}

// The pull request a gh pr create result names: Claude Code's own record of it, else the url printed.
function onPullRequestResult(facts, use, text, result) {
  const tool = shortName(use.name);
  if (tool !== "Bash" && tool !== "PowerShell") return;
  if (!PR_CREATE.test(String(use.input?.command ?? ""))) return;
  const recorded = result?.gitOperation?.pr;
  const m = PR_URL.exec(typeof recorded?.url === "string" ? recorded.url : text);
  if (m) namePullRequest(facts, { repository: m[1], number: Number(m[2]), url: m[0] });
}

function resultText(content) {
  if (typeof content === "string") return content;
  return (content ?? []).map((b) => (b?.type === "text" ? b.text : "")).join("\n");
}

// A tool's result: the task a TaskCreate made, the artifact a publish made, the pull request
// `gh pr create` opened.
function onResult(facts, use, text, result, at) {
  const tool = shortName(use.name);
  if (ENTRY_TOOLS.has(tool)) {
    onEntryAnswer(facts, text, at);
    return;
  }
  if (tool === "TaskCreate") facts.tasks = applyTaskTool(facts.tasks, tool, use.input, result);
  else if (tool === "Artifact") {
    const action = use.input?.action ?? "publish";
    const url = result?.url ?? ARTIFACT_URL.exec(text)?.[0] ?? null;
    if (action === "publish" && !use.input?.asset && url) {
      const title = result?.title ?? use.input?.title ?? url;
      const kind = result?.type?.title ?? result?.typeTitle ?? (use.input?.type_url ? "Artifact" : "Page");
      holdArtifact(facts, { url, title: String(title), kind: String(kind) });
    }
  } else {
    const page = connectorPublish(use.name, use.input, text);
    if (page) holdArtifact(facts, { url: page.url, title: page.title, kind: "Page" });
    else onPullRequestResult(facts, use, text, result);
  }
}

// One row a link, with its newest title.
function holdArtifact(facts, { url, title, kind }) {
  const held = facts.artifacts.find((a) => a.url === url);
  if (held) held.title = title ?? held.title;
  else facts.artifacts.push({ url, title: title ?? url, kind });
}

// Backlog's tools that answer with one entry: its id and status, and from most its title. Only
// read_item answers its text.
const ENTRY_TOOLS = new Set(["read_item", "find_item", "transition", "comment", "set_blocked"]);
const MAX_ENTRIES = 50;
const MAX_TITLE = 300;

// What is kept of an entry: { title, type, status, statusAt, pr }, each null until something says
// it — `statusAt` the ISO time of the answer the status came from. An entry is kept before the
// session names it as its own, since a session may read it first; of the rest the oldest go.
function holdEntry(facts, id, said) {
  const held = facts.entries.get(id) ?? { title: null, type: null, status: null, statusAt: null, pr: null };
  facts.entries.delete(id);
  facts.entries.set(id, { ...held, ...said });
  for (const old of facts.entries.keys()) {
    if (facts.entries.size <= MAX_ENTRIES) break;
    if (old !== facts.entryId) facts.entries.delete(old);
  }
}

const oneLine = (text) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_TITLE);

// An entry's type: the first token of its metadata line — `prompt`, `task`, `research`, ….
const typeOf = (line) => /^`([a-z][a-z-]*)`/.exec(String(line ?? "").trim())?.[1] ?? null;

// An answer that is not one entry's JSON — cut short, saved to a file, another server's — says nothing.
function onEntryAnswer(facts, text, at) {
  let item;
  try { item = JSON.parse(text); } catch { return; }
  if (!item || typeof item !== "object" || typeof item.id !== "string" || !GUID.test(item.id)) return;
  const said = {};
  if (typeof item.title === "string" && oneLine(item.title)) said.title = oneLine(item.title);
  if (typeof item.status === "string" && item.status) Object.assign(said, { status: oneLine(item.status), statusAt: at });
  if (typeof item.markdown === "string") {
    said.type = typeOf(item.markdown.split(/\r?\n/).find((l) => /^`[^`]+`/.test(l.trim())));
    const m = PR_URL.exec(item.markdown);
    said.pr = m ? { repository: m[1], number: Number(m[2]), url: m[0] } : null;
  }
  holdEntry(facts, item.id.toLowerCase(), said);
}

// The run-plan-item marker an entry pasted into the session carries: "entry `<id>`".
const ENTRY_MARKER = /\bentry `([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})`/i;

// What the text under that marker says of the entry: its first line the title, the next its
// metadata line. Its status is the one it had when copied, so it is not kept.
function pastedEntry(after) {
  if (!/^:[ \t]*\r?\n/.test(after)) return {};
  const [first, second] = after.slice(1).split(/\r?\n/).filter((l) => l.trim());
  const title = oneLine(String(first ?? "").replace(/<\/command-args>.*$/, "").replace(/^\s*#{1,6}\s+/, ""));
  return title ? { title, type: typeOf(second) } : {};
}

// Folds one transcript line (parsed JSON) into the facts. Lines that are not JSON objects, or
// carry nothing the pane shows, change nothing.
export function fold(facts, line) {
  if (!line || typeof line !== "object") return facts;
  facts.lineAt = typeof line.timestamp === "string" ? line.timestamp : "";
  // The folder the session started in: a later line's cwd follows the shell's cd.
  if (facts.cwd === null && typeof line.cwd === "string" && line.cwd) facts.cwd = line.cwd;
  // Where the main thread works now, and on which branch: a sub-agent's own folder says neither.
  if (!line.isSidechain) {
    if (typeof line.cwd === "string" && line.cwd) facts.latestCwd = line.cwd;
    if (typeof line.gitBranch === "string" && line.gitBranch && line.gitBranch !== "HEAD") facts.branch = line.gitBranch;
  }
  if (line.isSidechain) return facts;
  const content = line.message?.content;
  if (line.type === "user" && facts.entryId === null) {
    const text = typeof content === "string" ? content : resultText(Array.isArray(content) ? content.filter((b) => b?.type === "text") : []);
    const m = ENTRY_MARKER.exec(text);
    if (m) {
      facts.entryId = m[1].toLowerCase();
      if (!facts.entries.get(facts.entryId)?.title) holdEntry(facts, facts.entryId, pastedEntry(text.slice(m.index + m[0].length)));
    }
  }
  if (!Array.isArray(content)) return facts;
  for (const block of content) {
    if (block?.type === "tool_use") {
      facts.pending[block.id] = { name: block.name, input: block.input ?? {} };
      onUse(facts, block.name, block.input ?? {});
    } else if (block?.type === "tool_result") {
      const use = facts.pending[block.tool_use_id];
      if (!use) continue;
      delete facts.pending[block.tool_use_id];
      if (block.is_error) continue;
      onResult(facts, use, resultText(block.content), line.toolUseResult ?? null, typeof line.timestamp === "string" ? line.timestamp : null);
    }
  }
  return facts;
}

// Folds one line of a sub-agent's transcript: only what it says of the pull request. Its tasks,
// folder and entry are its own, never the session's.
export function foldSubagent(facts, line) {
  if (!line || typeof line !== "object" || (line.type !== "assistant" && line.type !== "user")) return facts;
  facts.lineAt = typeof line.timestamp === "string" ? line.timestamp : "";
  const content = line.message?.content;
  if (!Array.isArray(content)) return facts;
  for (const block of content) {
    if (block?.type === "tool_use") {
      facts.sidePending[block.id] = { name: block.name, input: block.input ?? {} };
      onPullRequestUse(facts, shortName(block.name), block.input ?? {});
    } else if (block?.type === "tool_result") {
      const use = facts.sidePending[block.tool_use_id];
      if (!use) continue;
      delete facts.sidePending[block.tool_use_id];
      if (!block.is_error) onPullRequestResult(facts, use, resultText(block.content), line.toolUseResult ?? null);
    }
  }
  return facts;
}

function foldLines(facts, text, each) {
  for (const raw of String(text ?? "").split("\n")) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    let line;
    try { line = JSON.parse(trimmed); } catch { continue; }
    each(facts, line);
  }
  return facts;
}

// Folds a chunk of whole transcript lines.
export const foldText = (facts, text) => foldLines(facts, text, fold);

// Folds a chunk of whole sub-agent transcript lines.
export const foldSubagentText = (facts, text) => foldLines(facts, text, foldSubagent);

// What gh is asked: about one pull request by its url, since its number alone names another one in the
// checkout's own repository; else, in the checkout, for the newest whose head is the branch. Null
// with neither.
const GH_FIELDS = "number,url,title,state,isDraft,baseRefName,headRefName,headRefOid,additions,deletions,closedAt,statusCheckRollup,id,autoMergeRequest,mergeable,mergeStateStatus";
export function ghArguments({ url = null, branch = null }) {
  if (url) return ["pr", "view", String(url), "--json", GH_FIELDS];
  if (!branch) return null;
  return ["pr", "list", "--head", String(branch), "--state", "all", "--json", GH_FIELDS, "--limit", "1"];
}

// gh pr list's or gh pr view's JSON answer as the pull request: { repository, number, url, state
// (open, merged or closed), title, draft, base, head, headOid, additions, deletions, closedAt,
// checks, id (GitHub's node id), autoMerge, mergeState (GitHub's mergeStateStatus, lower case), conflicts } — each
// null when unsaid, autoMerge and conflicts false, closedAt when it merged or closed. Null for anything else, an empty list included.
export function pullRequestFromGh(stdout) {
  let parsed;
  try { parsed = JSON.parse(String(stdout ?? "")); } catch { return null; }
  const pr = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!pr || typeof pr !== "object" || !Number.isInteger(pr.number)) return null;
  const m = PR_URL.exec(String(pr.url ?? ""));
  if (!m) return null;
  const said = (text) => (typeof text === "string" && text ? text : null);
  return {
    repository: m[1],
    number: pr.number,
    url: m[0],
    title: oneLine(pr.title) || null,
    state: String(pr.state ?? "").toLowerCase() || null,
    draft: pr.isDraft === true,
    base: said(pr.baseRefName),
    head: said(pr.headRefName),
    headOid: said(pr.headRefOid),
    additions: Number.isInteger(pr.additions) ? pr.additions : null,
    deletions: Number.isInteger(pr.deletions) ? pr.deletions : null,
    closedAt: said(pr.closedAt),
    checks: Array.isArray(pr.statusCheckRollup) ? checksOf(pr.statusCheckRollup) : null,
    id: said(pr.id),
    autoMerge: Boolean(pr.autoMergeRequest),
    mergeState: said(pr.mergeStateStatus)?.toLowerCase() ?? null,
    conflicts: pr.mergeable === "CONFLICTING",
  };
}

// The pull request GitHub has for the branch, when it can be the session's: one merged or closed
// before the session started is what an earlier session left in the checkout.
export function branchPullRequest(pr, startedAt) {
  return pr && Date.parse(pr.closedAt ?? "") < Date.parse(startedAt ?? "") ? null : pr ?? null;
}

// Whether a terminal runs an agent that changes no repository, the orchestrator, a project
// manager or a scout: its `backlog.agent` label says so or, with none written, the `/loop` it runs on
// one of `skills`: what those jobs start as, and with dispatcherSkillsOf also what the person set
// them to (`choices`, ./sources-settings.js skillChoicesFrom).
// What its checkout holds is never its own work.
const DISPATCHERS = new Set(["orchestrator", "project-manager", "scout"]);
const DISPATCHER_JOBS = JOBS.filter(({ id }) => ["orchestrator", "manager", "scout"].includes(id));
export const dispatcherSkillsOf = (choices) => DISPATCHER_JOBS
  .flatMap(({ id, withBacklog, without }) => [withBacklog, without, choices[id]])
  .filter((skill) => skill && skill !== OFF).map((skill) => `/${skill}`);
const STARTING = dispatcherSkillsOf({});
export function changesNothing(terminal, skills = STARTING) {
  const label = terminal?.labels?.["backlog.agent"];
  if (label) return DISPATCHERS.has(label);
  return loopsOneOf(terminal, skills);
}

// What the pane takes from the person's sources: changesNothing for the terminal at an address, by
// the skills they set, and whether Backlog is set up. read() answers the settings file's text or
// null, stamp() the stamp of its last change, which finding Backlog later gives too, setUp()
// whether Backlog is set up (./backlog-set-up.js), terminals() herdr's, and failed(operation, error)
// is told what went wrong.
export class SourceFacts {
  constructor({ read, stamp, setUp, terminals, failed = () => {} }) {
    // `readStamp` is the stamp of the last read that succeeded, undefined before one did; `backlog`
    // is setUp's last answer, false before the first.
    Object.assign(this, { read, stamp, setUp, terminals, failed, skills: STARTING, readStamp: undefined, backlog: false });
  }

  // Whether the pane has its "Backlog entry" section: for an entry the session named, and without one
  // only where Backlog is set up, so a person without Backlog reads nothing about it.
  showsEntry(entry) {
    return Boolean(entry) || this.backlog;
  }

  // Looks again once the file changed; one that cannot be read is tried again at the next call.
  // Answers whether `backlog` changed.
  async refresh() {
    const stamp = this.stamp() ?? null;
    if (stamp === this.readStamp) return false;
    const was = this.backlog;
    this.backlog = await this.setUp();
    try {
      this.skills = dispatcherSkillsOf(skillChoicesFrom(await this.read()));
      this.readStamp = stamp;
    } catch (e) {
      // What was last read stands.
      this.failed("read started skills", e);
    }
    return this.backlog !== was;
  }

  changesNothing(address) {
    return changesNothing(this.terminals().find((t) => t.address === address), this.skills);
  }
}

// The head commit's checks as { total, failing, pending }. A check that ran again counts by its
// newest run alone: GitHub keeps the ones it superseded, often cancelled, in the list.
const FAILED_RUNS = new Set(["FAILURE", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED", "STARTUP_FAILURE"]);
export function checksOf(rollup) {
  const latest = new Map();
  for (const c of rollup) {
    if (!c || typeof c !== "object") continue;
    const key = c.__typename === "StatusContext" ? `status\0${c.context}` : `run\0${c.workflowName}\0${c.name}`;
    const held = latest.get(key);
    if (!held || String(c.startedAt ?? "") >= String(held.startedAt ?? "")) latest.set(key, c);
  }
  const checks = { total: latest.size, failing: 0, pending: 0 };
  for (const c of latest.values()) {
    if (c.__typename === "StatusContext") {
      if (c.state === "PENDING" || c.state === "EXPECTED") checks.pending++;
      else if (c.state === "FAILURE" || c.state === "ERROR") checks.failing++;
    } else if (c.status !== "COMPLETED") checks.pending++;
    else if (FAILED_RUNS.has(c.conclusion)) checks.failing++;
  }
  return checks;
}

// The checks dot of a pull request's row: its palette tone and its words. None once the pull
// request is no longer open, and none without checks.
export function checksLook(pr) {
  const checks = pr?.state === "open" ? pr.checks : null;
  if (!checks?.total) return null;
  const of = (n) => `${n} of ${checks.total} check${checks.total === 1 ? "" : "s"}`;
  if (checks.failing) return { tone: "errorText", text: `${of(checks.failing)} failed` };
  if (checks.pending) return { tone: "blocked", text: `${of(checks.pending)} still running` };
  return { tone: "successText", text: checks.total === 1 ? "The check passed" : `All ${checks.total} checks passed` };
}

// The ref the session's changes are counted against: the pull request's base on origin once GitHub
// said it, else the plan branch it was started from (`planBase`, ./plan-base.js), else origin's
// default branch.
export function diffBase(pr, planBase = null) {
  return pr?.base ? `origin/${pr.base}` : planBase ?? "origin/HEAD";
}

// How often the checkout's changes are counted again, unless a push or gh pr create nudged.
export const COUNT_CHANGES_MS = 10_000;

// Answers a function of a checkout's folder: the plan branch its branch was started from
// (./plan-base.js), or null, looked for at most every COUNT_CHANGES_MS. `read` gives a file's text.
export function planBaseFinder(exec, read) {
  const found = new Map();
  return async (root) => {
    const held = found.get(root) ?? { at: 0, ref: null, memo: new Map() };
    if (Date.now() - held.at < COUNT_CHANGES_MS) return held.ref;
    found.set(root, held);
    held.at = Date.now();
    let config = null;
    try { config = JSON.parse(await read(`${root}/.devbook/backlog-tools.json`)); } catch { config = null; }
    const git = (args) => exec("git", ["-C", root, ...args], { timeout: 10_000 }).catch(() => null);
    held.ref = await planBaseOfHead(git, { base: "refs/remotes/origin/HEAD", config, memo: held.memo });
    return held.ref;
  };
}

// The files git does not track yet whose lines are counted, at most.
const MAX_NEW_FILES = 200;

// The counts with the files git does not track yet, ignored ones left out.
export async function withNewFiles(git, changes) {
  const listed = await git(["ls-files", "--others", "--exclude-standard", "-z"]);
  const files = listed?.code === 0 ? listed.stdout.split("\0").filter(Boolean) : [];
  if (!files.length) return changes;
  const lines = await git(["--literal-pathspecs", "grep", "--untracked", "-I", "-c", "-z", "", "--", ...files.slice(0, MAX_NEW_FILES)]);
  return { ...changes, files: changes.files + files.length, additions: changes.additions + (lines?.code === 0 ? linesFromGrep(lines.stdout) : 0) };
}

// `git diff --shortstat`'s line as { files, additions, deletions }; all zero for an empty answer
// (nothing changed), null for anything that is not a shortstat line.
export function changesFromShortstat(stdout) {
  const text = String(stdout ?? "").trim();
  if (!text) return { files: 0, additions: 0, deletions: 0 };
  const files = /(\d+) files? changed/.exec(text);
  if (!files) return null;
  const count = (re) => Number(re.exec(text)?.[1] ?? 0);
  return { files: Number(files[1]), additions: count(/(\d+) insertions?\(\+\)/), deletions: count(/(\d+) deletions?\(-\)/) };
}

// The lines `git grep -c -z` counts in the files git does not track yet, "<path>\0<count>" a line:
// `git diff` leaves those files out.
export function linesFromGrep(stdout) {
  return String(stdout ?? "").split("\n").reduce((n, line) => n + (Number(line.split("\0")[1]) || 0), 0);
}

// The row of work no pull request carries yet: what the checkout holds against its base (or past the
// merged pull request it was, see main.js readChanges), null when that is nothing or the branch's
// own pull request is open and carries it.
export function looseChanges(local, branchPr) {
  return !local || local.files === 0 || branchPr?.state === "open" ? null : local;
}

// What Create PR asks the session for. The repository's own rules decide how, so none is named here.
export function createPrText(draft = false) {
  return `Open a ${draft ? "draft " : ""}pull request for this branch's changes: commit what is not committed yet, push the branch and create the pull request, following this repository's own rules for commits, checks and pull requests.`;
}

// The Create PR button: "ready", "sending", or "asked" while the turn it was asked in runs. The
// agent takes a moment to report that turn, so an ask counts for ASKED_MS whatever it reports.
export const ASKED_MS = 15_000;
export function createPrState(asked, status, now) {
  if (!asked) return "ready";
  if (asked.at === null) return "sending";
  return now - asked.at < ASKED_MS || status === "working" || status === "blocked" ? "asked" : "ready";
}

// A line count as GitHub writes it: 2,535.
export const formatCount = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ",");

// Where GitHub is asked from: the checkout and branch the transcript's main thread works in now —
// a session that moved into a flow's worktree is on that worktree's branch — else the pane's, which
// herdr keeps from the shell the session started in.
export function githubTarget(facts, pane) {
  return {
    folder: facts?.latestCwd || pane?.cwd || facts?.cwd || null,
    branch: facts?.branch || pane?.branch || null,
  };
}

// How often GitHub is asked about one checkout's branch, unless a push or gh pr create nudged.
export const ASK_GITHUB_MS = 60_000;
export function shouldAskGitHub({ now, last, root, branch, nudged = false }) {
  if (!root || !branch) return false;
  if (nudged || last == null) return true;
  return now - last >= ASK_GITHUB_MS;
}

// The pull request's state: its words and the tone its icon is drawn in — a palette name, or
// "merged" (main.js MERGED). None until GitHub has said its state.
const PR_LOOKS = { draft: { text: "Draft", tone: "muted" }, open: { text: "Open", tone: "successText" }, merged: { text: "Merged", tone: "merged" }, closed: { text: "Closed", tone: "errorText" } };
export function prLook(pr) {
  if (!pr?.state) return null;
  if (pr.state === "open" && pr.draft) return PR_LOOKS.draft;
  return PR_LOOKS[pr.state] ?? null;
}

// The url of a pull request that just appeared among the rows, or null: the pane had caught up with
// the session (`primed`) and did not show it before (`before`, the urls it showed). One already there
// when the pane opened is not news, and neither is one only the entry's text links (`linked`): the
// session may have read an entry linking an old one. Nor is one merged or closed by then.
export function prOpened({ primed, before, after, linked = false }) {
  if (!primed || linked) return null;
  return after.find((pr) => !before.includes(pr.url) && (!pr.state || pr.state === "open"))?.url ?? null;
}

// A task's ring, fill and ink in the artboard's three looks: done, now, to do.
export function taskLook(status) {
  if (status === "completed") return "done";
  if (status === "in_progress") return "now";
  return "todo";
}

// The session's entry as the pane draws it: { id, title, type, status, asOf, pr }, or null with
// none named. The id is the one the transcript names, else the terminal's `backlog.entry` label;
// the rest is what the transcript last said of it. With no title known the entry goes by its id.
// `status` is null until an answer gave one, and `asOf` says when that was: Backlog may have moved
// the entry since.
const STATUS_WORDS = { draft: "Draft", ready: "Ready", in_progress: "In progress", "in-progress": "In progress", done: "Done", archived: "Archived" };
export function sessionEntry(facts, terminal = null) {
  const label = terminal?.labels?.["backlog.entry"];
  const id = facts?.entryId ?? (typeof label === "string" && oneLine(label) ? oneLine(label) : null);
  if (!id) return null;
  const held = facts?.entries?.get(id.toLowerCase()) ?? null;
  return {
    id,
    title: held?.title ?? `Entry ${GUID.test(id) ? id.slice(0, 8) : id}`,
    type: held?.type ?? null,
    status: held?.status ? STATUS_WORDS[held.status] ?? held.status : null,
    asOf: entryTime(held?.statusAt),
    pr: held?.pr ?? null,
  };
}

// An answer's time as "20 Dec 14:32", local; null for no time. The day is always there, so the
// words stay true while the pane is not redrawn.
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function entryTime(iso) {
  const at = new Date(iso ?? NaN);
  if (Number.isNaN(at.getTime())) return null;
  const two = (n) => String(n).padStart(2, "0");
  return `${at.getDate()} ${MONTHS[at.getMonth()]} ${two(at.getHours())}:${two(at.getMinutes())}`;
}

// The pull requests shown: the one GitHub has for the branch when no transcript names it, then the
// ones the transcripts name, the last named first; with none of those the one the entry's text links.
// Each with what GitHub said of it, `askedOf(url)`.
export function shownPullRequests({ named, branchPr = null, entry = null, askedOf }) {
  const list = [...named].reverse();
  if (branchPr && !list.some((pr) => samePullRequest(pr, branchPr))) list.unshift(branchPr);
  if (!list.length && entry) list.push(entry);
  return list.map((pr) => ({ ...askedOf(pr.url), ...pr }));
}

// A worktree path as the artboard shows it: the folder, shortened from the left to `max` characters.
export function worktreeText(cwd, max = 34) {
  const text = String(cwd ?? "");
  return text.length <= max ? text : `…${text.slice(text.length - max + 1)}`;
}

// The transcript id herdr labelled the terminal with (`claude.session`), when it has one.
export function labelledSession(terminal) {
  const id = terminal?.labels?.["claude.session"];
  return typeof id === "string" && GUID.test(id) ? id.toLowerCase() : null;
}

// Which agent the pane follows: the one the Session header names, by backlog-area's scope.js
// followedSessionName rule. The menu's pick holds while it names a running agent and focus stays on
// its tab (`focusedTab`, when known); else the focused tab's agent. Once the person moves to another
// tab, focus leads, so the pane never shows a session the header does not name. The pane is
// hidden on the Session area's pages, the Notifications page and a pull request's (backlog-area's
// buttons.js PAGES, activityOnPage).
export function followedSessionAddress(selected, focusedAgent, agentList, focusedTab = null) {
  // A question picked in Notifications with no live terminal (backlog-notify's review.js
  // selection()): nothing to follow, never the focused agent.
  // A pull request's page (from "review") follows nothing either.
  if ((selected?.from === "notifications" || selected?.from === "review") && !selected.terminal) return null;
  const list = agentList ?? [];
  const picked = selected?.terminal ? list.find((a) => a.address === selected.terminal) ?? null : null;
  const left = picked && focusedTab != null && picked.tab != null && focusedTab !== picked.tab;
  return picked && !left ? picked.address : focusedAgent ?? null;
}

// The same, from herdr's focused() as the Session header reads it (backlog-area main.js): its
// agent and tab alone, so the pane and the header never name different sessions.
export function followedSessionFrom(selected, here, agentList) {
  return followedSessionAddress(selected, here?.agent ?? null, agentList, here?.tab ?? null);
}

// A shown session's state that is read from its files and from GitHub, before any is read.
// `read`: its transcript was read to the end once; `primed`: GitHub and the checkout were asked once
// too. `problem` is what to say instead, its tone "info" for a terminal with no session or transcript
// yet, "error" for a failure.
export const unread = () => ({ pos: 0, facts: emptyFacts(), read: false, problem: null, problemTone: "error", entry: null, side: new Map(), sideAt: 0, nudgesSeen: 0, github: null, prUrls: [], primed: false, opened: null, changes: null, changesSeen: 0 });

// What is held of the session at `address` before anything is read.
export const unreadSession = (address) => ({ address, sessionId: null, locatedAt: 0, file: null, ...unread() });

// Folds the rest of the transcript of `s` into its facts, one part per `readAfter(pos)`
// (./claude-files.js), from the start again when the file shrank. Answers whether it grew, or null
// once `wanted()` says another session is shown: then the rest is left unread.
export async function readToEnd(s, readAfter, wanted) {
  let grew = false;
  for (let more = true; more;) {
    let got = await readAfter(s.pos);
    if (got?.text === null) {
      Object.assign(s, unread());
      got = await readAfter(0);
    }
    if (!wanted()) return null;
    if (!got) throw new Error(`The transcript cannot be read: ${s.file}`);
    if (got.text) foldText(s.facts, got.text);
    more = got.more && got.end > s.pos;
    grew ||= got.end > s.pos;
    s.pos = got.end;
  }
  return grew;
}

// What the pane shows for the session at `address`, given what it holds (`shown`: { address, file,
// read, problem }): "none" with no session to follow, "session" for its facts once its transcript was
// read to the end, "problem" for why there are none, and "empty" until one of those is known, so
// another session's facts, or half of this one's, never show.
export function paneShows(shown, address) {
  if (!address) return "none";
  if (shown?.address !== address) return "empty";
  if (shown.problem && !(shown.file && shown.read)) return "problem";
  return shown.read ? "session" : "empty";
}

// A Claude projects/ folder name for a working folder, as Claude Code makes it.
export const folderName = (cwd) => String(cwd ?? "").replace(/[^A-Za-z0-9]/g, "-");
