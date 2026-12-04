// What the session sidebar shows, without herdr: the facts folded out of a Claude Code transcript
// (~/.claude/projects/<folder>/<session>.jsonl) — its task list, how full its context is, the
// artifacts it published, the Backlog entry and pull request it named — and how the Backlog entry
// reads. main.js reads the files and draws; session.test.mjs holds this.

// The session selected in the menu, shared by Shaping, Agents and Projects:
// { terminal, tab, from }.
export const SELECTED = "backlog.selectedSession";

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ARTIFACT_URL = /https:\/\/claude\.ai\/(?:code\/)?artifact\/[A-Za-z0-9-]+/;
const PR_URL = /https:\/\/github\.com\/([^/\s]+\/[^/\s]+)\/pull\/(\d+)/;

// A transcript's facts before any line is read.
export function emptyFacts() {
  return {
    tasks: [],
    context: null, // { tokens, model }
    artifacts: [], // { url, title, kind }
    entryId: null,
    pullRequest: null, // { repository, number, url }
    cwd: null,
    branch: null,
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
  else if (tool === "link_session" && GUID.test(input?.id ?? "")) facts.entryId = input.id;
  else if (tool === "link_change" && input?.externalId && input?.repository) {
    const number = Number(input.externalId);
    if (Number.isInteger(number)) facts.pullRequest = { repository: input.repository, number, url: `https://github.com/${input.repository}/pull/${number}` };
  }
}

function resultText(content) {
  if (typeof content === "string") return content;
  return (content ?? []).map((b) => (b?.type === "text" ? b.text : "")).join("\n");
}

// A tool's result: the task a TaskCreate made, the artifact a publish made, the pull request
// `gh pr create` opened.
function onResult(facts, use, text, result) {
  const tool = shortName(use.name);
  if (tool === "TaskCreate") facts.tasks = applyTaskTool(facts.tasks, tool, use.input, result);
  else if (tool === "Artifact") {
    const action = use.input?.action ?? "publish";
    const url = result?.url ?? ARTIFACT_URL.exec(text)?.[0] ?? null;
    if (action === "publish" && !use.input?.asset && url) {
      const title = result?.title ?? use.input?.title ?? url;
      const kind = result?.type?.title ?? result?.typeTitle ?? (use.input?.type_url ? "Artifact" : "Page");
      const at = facts.artifacts.findIndex((a) => a.url === url);
      const artifact = { url, title: String(title), kind: String(kind) };
      if (at >= 0) facts.artifacts[at] = { ...facts.artifacts[at], title: artifact.title };
      else facts.artifacts.push(artifact);
    }
  } else if (tool === "Bash" || tool === "PowerShell") {
    const command = String(use.input?.command ?? "");
    const m = /gh\s+pr\s+create/.test(command) ? PR_URL.exec(text) : null;
    if (m) facts.pullRequest = { repository: m[1], number: Number(m[2]), url: m[0] };
  }
}

// The run-plan-item marker an entry pasted into the session carries: "entry `<id>`".
const ENTRY_MARKER = /\bentry `([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})`/i;

// Folds one transcript line (parsed JSON) into the facts. Lines that are not JSON objects, or
// carry nothing the sidebar shows, change nothing.
export function fold(facts, line) {
  if (!line || typeof line !== "object") return facts;
  // The folder the session started in: a later line's cwd follows the shell's cd.
  if (facts.cwd === null && typeof line.cwd === "string" && line.cwd) facts.cwd = line.cwd;
  if (typeof line.gitBranch === "string" && line.gitBranch && line.gitBranch !== "HEAD") facts.branch = line.gitBranch;
  // A compaction keeps fewer tokens than the last reply held.
  const post = line.compactMetadata?.postTokens;
  if (typeof post === "number" && post > 0) facts.context = { tokens: post, model: facts.context?.model ?? null };
  const message = line.message;
  const content = message?.content;
  if (line.type === "assistant") {
    const u = message?.usage;
    const held = (u?.input_tokens ?? 0) + (u?.cache_creation_input_tokens ?? 0) + (u?.cache_read_input_tokens ?? 0);
    // An API error's line ("<synthetic>") has no usage; a sub-agent's (isSidechain) is its own.
    if (held > 0 && !line.isSidechain) facts.context = { tokens: held + (u.output_tokens ?? 0), model: message.model ?? null };
  }
  if (line.isSidechain) return facts;
  if (line.type === "user" && facts.entryId === null) {
    const text = typeof content === "string" ? content : resultText(Array.isArray(content) ? content.filter((b) => b?.type === "text") : []);
    const m = ENTRY_MARKER.exec(text);
    if (m) facts.entryId = m[1].toLowerCase();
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
      onResult(facts, use, resultText(block.content), line.toolUseResult ?? null);
    }
  }
  return facts;
}

// Folds a chunk of whole transcript lines.
export function foldText(facts, text) {
  for (const raw of String(text ?? "").split("\n")) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    let line;
    try { line = JSON.parse(trimmed); } catch { continue; }
    fold(facts, line);
  }
  return facts;
}

// The context window a session works in. Claude Code does not write it into the transcript; a
// model named with [1m], or a context already past 200k tokens, is a 1M one.
export const DEFAULT_WINDOW = 200_000;
export function windowFor(model, tokens, configured = null) {
  if (/\[1m\]/i.test(String(model ?? ""))) return 1_000_000;
  const base = Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_WINDOW;
  return tokens > base ? 1_000_000 : base;
}

// How full the context is, as a whole percentage (0–100), or null with nothing known.
export function contextPercent(context, configured = null) {
  if (!context?.tokens) return null;
  const pct = Math.round((context.tokens / windowFor(context.model, context.tokens, configured)) * 100);
  return Math.max(0, Math.min(100, pct));
}

// A task's ring, fill and ink in the artboard's three looks: done, now, to do.
export function taskLook(status) {
  if (status === "completed") return "done";
  if (status === "in_progress") return "now";
  return "todo";
}

// The entry as read_item answers it: its title, its type (the first token of its metadata line —
// `prompt`, `task`, `research`, …) and its status in words.
const STATUS_WORDS = { draft: "Draft", ready: "Ready", in_progress: "In progress", "in-progress": "In progress", done: "Done", archived: "Archived" };
export function entryView(item) {
  if (!item) return null;
  const meta = String(item.markdown ?? "").split(/\r?\n/).find((l) => /^`[^`]+`/.test(l.trim()));
  const type = meta ? /^`([^`]+)`/.exec(meta.trim())[1] : null;
  return {
    id: item.id,
    title: String(item.title ?? "").trim() || "Untitled entry",
    type: type && /^[a-z][a-z-]*$/.test(type) ? type : null,
    status: STATUS_WORDS[item.status] ?? (item.status ? String(item.status) : null),
  };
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

// Which terminal the sidebar follows: the menu's pick while it names a live terminal, else the
// focused tab's agent.
export function followedAddress(selected, focusedAgent, liveAddresses) {
  const picked = selected?.terminal ?? null;
  if (picked && liveAddresses.has(picked)) return picked;
  return focusedAgent ?? null;
}

// A Claude projects/ folder name for a working folder, as Claude Code makes it.
export const folderName = (cwd) => String(cwd ?? "").replace(/[^A-Za-z0-9]/g, "-");
