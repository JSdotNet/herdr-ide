// The New session view's and the session menu's model, free of herdr so
// `node --test sessions.test.mjs` can hold it: which folders the view offers, the worktree it
// may make, the tab.new arguments a start runs, the labels it gives the new terminal, and the
// items a session row's right-click menu holds.
//
// A mod reaches no sibling's files once installed, so what this shares with backlog-projects
// (repositoryOf, cloneFolderOf, newTranscriptId) and backlog-shaping (its prefix rule) is copied.

import { randomUUID } from "crypto";
import { folderName } from "./attachments.js";
import { modelName } from "./models.js";
import { shownOf } from "./repositories.js";

// The labels the menu column reads: a long-running agent (backlog-agents, and a repository's
// project manager in backlog-projects) and a Claude conversation.
export const AGENT_LABEL = "backlog.agent";
export const SESSION_LABEL = "claude.session";
// The rows a person marked unread: terminal addresses, shared with Projects and Shaping.
export const UNREAD = "backlog.unread";
// The starts the New session view hands to backlog-projects, whose pane always runs, to claim: find
// the new tab's terminal, label it with its conversation, and select it in the menu.
export const PENDING_STARTS = "backlog.pendingStarts";
// The label execute-plan gives each entry session it starts under the plan's terminal.
export const ENTRY_LABEL = "backlog.entry";

// The folders the view lists, and the recent starts it remembers.
export const FOLDER_LIMIT = 12;
export const RECENT_LIMIT = 8;

// Where a new worktree goes without BACKLOG_HERDR_WORKTREES: the orchestrator's root.
export const DEFAULT_ROOT = "D:/worktrees/herdr";

// The start settings, as Claude's CLI takes them (`claude --help`). Auto is every herdr start's
// default mode, so it is the view's default too; a model or effort left at Default adds no flag.
// bypassPermissions is not one: start-claude.ps1 refuses it, as it refuses every launch that asks for it.
// Listed from the most permission to the least: dontAsk denies every tool not pre-approved.
export const PERMISSION_MODES = ["auto", "acceptEdits", "manual", "plan", "dontAsk"];
export const DEFAULT_PERMISSION_MODE = "auto";
// The aliases backlog-chat lists.
export const MODELS = ["opus", "fable", "sonnet", "haiku"];
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"];
export const DEFAULT = "default";

// The model, effort and permission mode New session last started with, as kept between windows
// (view.js keeps the text): each read back only when still one the view offers, else its default,
// so a stale or hand-edited value never reaches the launch.
export function launchChoiceFrom(text) {
  let given = null;
  try {
    given = text ? JSON.parse(text) : null;
  } catch {
    given = null;
  }
  const o = given && typeof given === "object" && !Array.isArray(given) ? given : {};
  const one = (value, valid, fallback) => (value === DEFAULT || valid.includes(value) ? value : fallback);
  return {
    model: one(o.model, MODELS, DEFAULT),
    effort: one(o.effort, EFFORTS, DEFAULT),
    mode: PERMISSION_MODES.includes(o.mode) ? o.mode : DEFAULT_PERMISSION_MODE,
  };
}

// The text launchChoiceFrom reads: the three picks alone.
export const launchChoiceText = ({ model, effort, mode }) => JSON.stringify({ model, effort, mode });

// The prefixes Move to Shaping offers; backlog-shaping lists a session whose name starts with one.
export const SHAPING_PREFIXES = ["PLAN", "ARTIFACT", "DESIGN", "RESEARCH"];
// Every prefix backlog-shaping reads, `+PLAN` before PLAN so it wins, CHECK its plan-check runs.
const SHAPING_READS = ["+PLAN", "PLAN", "ARTIFACT", "DESIGN", "RESEARCH", "CHECK"];
const PREFIX = new RegExp(`^(${SHAPING_READS.map((p) => p.replace("+", "\\+")).join("|")})(?=$|[\\s:\\-–—])[\\s:\\-–—]*`);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const labelsOf = (t) => (t && typeof t.labels === "object" && t.labels) || {};
// A path spelled with forward slashes and no trailing one, so `C:\x` and `C:/x/` are one folder.
// A drive root keeps its slash (`D:/`).
export function slashed(p) {
  const path = String(p ?? "").trim().replace(/\\/g, "/");
  const bare = path.replace(/\/+$/, "");
  return /^[A-Za-z]:$/.test(bare) ? `${bare}/` : bare;
}
const last = (p) => slashed(p).split("/").filter(Boolean).pop() ?? null;
const keyOf = (folder, windows) => (windows ? slashed(folder).toLowerCase() : slashed(folder));

// The repository a folder belongs to (backlog-projects' rule): git's common dir when it has
// answered, else a worktree layout the orchestrator, execute-plan or Claude Desktop makes, else
// the folder's own name.
export function repositoryOf(cwd, common = null) {
  const git = slashed(common);
  if (git) {
    const parts = git.split("/").filter(Boolean);
    if (parts.at(-1) === ".git" && parts.length > 1) return parts.at(-2);
    if (parts.at(-1)?.endsWith(".git")) return parts.at(-1).slice(0, -4) || null;
  }
  const path = slashed(cwd);
  if (!path) return null;
  const parts = path.split("/").filter(Boolean);
  const claude = parts.lastIndexOf(".claude");
  if (claude > 0 && parts[claude + 1] === "worktrees") return parts[claude - 1];
  const worktrees = parts.lastIndexOf("worktrees");
  if (worktrees >= 0 && parts.length >= worktrees + 4) return parts[worktrees + 2];
  return last(path);
}

// The clone folder of a `git rev-parse --path-format=absolute --git-common-dir` answer.
export function cloneFolderOf(common) {
  const git = slashed(common);
  return git.endsWith("/.git") ? git.slice(0, -5) : null;
}

// The folders the view lists: the ones picked with Browse… first, so the cap never drops the one
// just chosen, then the clones the menu knows, the live sessions' folders and the recent starts — once each (on Windows, `D:\A` and `d:/a/` are one), capped at `limit`. An
// entry is a folder or { folder, repository }; each is named by its repository, so a worktree
// shows under the repository it belongs to, its path beside it.
export function folderChoices({ picked = [], clones = [], liveFolders = [], recent = [], limit = FOLDER_LIMIT, windows = true, repoOf = (f) => repositoryOf(f) } = {}) {
  const out = [];
  const seen = new Set();
  const add = (entry, kind) => {
    const folder = slashed(typeof entry === "string" ? entry : entry?.folder);
    if (!folder) return;
    const key = keyOf(folder, windows);
    if (seen.has(key)) return;
    seen.add(key);
    const repository = (typeof entry === "object" && entry?.repository) || repoOf(folder) || last(folder) || folder;
    out.push({ folder, label: repository, detail: folder, kind });
  };
  for (const f of picked ?? []) add(f, "picked");
  for (const c of clones ?? []) add(c, "clone");
  for (const f of liveFolders ?? []) add(f, "live");
  for (const f of recent ?? []) add(f, "recent");
  return out.slice(0, Math.max(0, limit));
}

// The repositories the project select offers, from the person's list (./repositories.js): in its order,
// without the hidden ones and those with no clone folder, which there is nowhere to start in.
export const usableRepositories = (repositories) => shownOf(repositories).filter((r) => r.folder);

// The project select: the listed repositories by short name, owner/name beside, their clone folder the
// value; then the folders picked with Browse… and the recent starts that are not a repository's
// clone folder, capped at `limit`. Browse… follows them in the view. Null when no repository can
// be offered — no list yet, or none has a clone — and the view lists folderChoices.
export function projectChoices({ repositories, picked = [], recent = [], limit = FOLDER_LIMIT, windows = true, repoOf = (f) => repositoryOf(f) } = {}) {
  const usable = usableRepositories(repositories);
  if (usable.length === 0) return null;
  const seen = new Set();
  const out = [];
  for (const r of usable) {
    const folder = slashed(r.folder);
    const key = keyOf(folder, windows);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ folder, label: r.alias, detail: r.repository, kind: "repository" });
  }
  const folders = [];
  for (const [list, kind] of [[picked, "picked"], [recent, "recent"]]) {
    for (const entry of list ?? []) {
      const folder = slashed(entry);
      const key = keyOf(folder, windows);
      if (!folder || seen.has(key)) continue;
      seen.add(key);
      folders.push({ folder, label: repoOf(folder) || last(folder) || folder, detail: folder, kind });
    }
  }
  return [...out, ...folders.slice(0, Math.max(0, limit))];
}

// The folder the view is asked to open on, { folder }, by a project header's + in the menu
// (backlog-projects); null once taken.
export const NEW_SESSION_FOLDER = "backlog.newSessionFolder";

// The folder an ask names, else null.
export function askedFolder(ask) {
  return typeof ask?.folder === "string" && slashed(ask.folder) ? slashed(ask.folder) : null;
}

// The folder the view starts on: the last one used while it is still offered, else the first
// repository, else the first folder offered.
export function defaultFolder(choices, lastUsed, windows = true) {
  const list = choices ?? [];
  const key = lastUsed ? keyOf(lastUsed, windows) : null;
  const used = key && list.find((c) => keyOf(c.folder, windows) === key);
  return (used ?? list.find((c) => c.kind === "repository") ?? list[0])?.folder ?? null;
}

// The recent starts after one in `folder`: it first, without its earlier spelling, capped.
export function rememberFolder(recent, folder, limit = RECENT_LIMIT, windows = true) {
  const list = (Array.isArray(recent) ? recent : []).filter((f) => typeof f === "string" && f.trim());
  const next = slashed(folder);
  if (!next) return list.slice(0, limit);
  const key = keyOf(next, windows);
  return [next, ...list.filter((f) => keyOf(f, windows) !== key)].slice(0, limit);
}

// The worktree root: BACKLOG_HERDR_WORKTREES as the environment gives it, else DEFAULT_ROOT.
export function worktreeRoot(value) {
  const root = slashed(value);
  return root || DEFAULT_ROOT;
}

// Why git would refuse a branch name (`git check-ref-format --branch`), or null when it takes it.
export function branchProblem(branch) {
  const b = String(branch ?? "");
  if (!b.trim()) return "Give the branch a name.";
  if (b === "@") return "A branch cannot be named @.";
  if (/[\s~^:?*[\\\x00-\x1f\x7f]/.test(b)) return "A branch name has no spaces or any of ~ ^ : ? * [ \\.";
  if (b.startsWith("-")) return "A branch name cannot start with -.";
  if (b.startsWith("/") || b.endsWith("/") || b.includes("//")) return "A branch name has no empty part between slashes.";
  if (b.includes("..") || b.includes("@{")) return "A branch name has no .. or @{.";
  if (b.endsWith(".") || b.endsWith(".lock")) return "A branch name cannot end with . or .lock.";
  if (b.split("/").some((part) => part.startsWith(".") || part.endsWith(".lock"))) return "No part of a branch name starts with . or ends with .lock.";
  return null;
}

// The folder name a branch gets (herdr's own worktree dialog's rule): what is not a letter, a
// digit, `.`, `_` or `-` becomes `-`.
export function slugOf(branch) {
  return String(branch ?? "").normalize("NFC").replace(/[^\p{L}\p{M}\p{N}._-]+/gu, "-").replace(/^-+|-+$/g, "");
}

// The `git` arguments that make a session's worktree, and the folder it starts in:
// `git -C <clone> worktree add -b <branch> <root>/<repository>/<slug>`. Throws when the clone,
// the repository or the branch is missing or unusable.
export function worktreePlan({ clone, repository, branch, root }) {
  const from = slashed(clone);
  if (!from) throw new Error("No clone folder is known for this folder.");
  if (!repository) throw new Error("No repository is known for this folder.");
  const problem = branchProblem(branch);
  if (problem) throw new Error(`Branch: ${problem}`);
  const slug = slugOf(branch);
  if (!slug) throw new Error("Branch: its name leaves no folder name.");
  const folder = `${worktreeRoot(root)}/${repository}/${slug}`;
  return { folder, args: ["-C", from, "worktree", "add", "-b", branch, folder] };
}

const pick = (value, list, what) => {
  if (value === undefined || value === null || value === "" || value === DEFAULT) return null;
  if (!list.includes(value)) throw new Error(`Unknown ${what}: ${value}`);
  return value;
};

// An added folder as `--add-dir` takes it: slashed like the start folder, and absolute — a drive
// (`D:/…`), a UNC share (`//server/…`) or a POSIX root — since the launcher starts Claude in a
// different folder a relative path would read against. Throws on anything else.
function addedFolder(p) {
  const at = typeof p === "string" ? slashed(p) : "";
  if (!/^(?:[A-Za-z]:\/|\/)/.test(at)) throw new Error(`An added folder must be an absolute path: ${p}`);
  return at;
}

// The file holding a Claude account's login: `.claude.json` inside its config folder; for Default,
// which has none, beside ~/.claude rather than in it.
export const loginFile = (account, home) => `${slashed(account?.configDir ?? home)}/.claude.json`;

// The email a `.claude.json` text says is logged in; null when it names none or cannot be read.
export function loginEmail(text) {
  try {
    const email = JSON.parse(text ?? "null")?.oauthAccount?.emailAddress;
    return (typeof email === "string" && email.trim()) || null;
  } catch {
    return null;
  }
}

// The tab.new arguments a New session runs: a tab in the folder, focused, running Claude through
// the start-claude.ps1 launcher on a conversation named up front, so a reboot resumes it, with the
// picked account's `--config-dir` (`--default-account` for Default picked while accounts exist),
// one `--add-dir` per added folder, `--permission-mode` and, when set, `--model` and `--effort`.
// `--add-dir` takes a list and herdr puts the first message after the last argument, so a folder is
// never last: Claude would read the message as one more folder. A name or a first message only when given. Throws on a value Claude would not take, rather than
// passing it on.
export function startArguments({ folder, name, permissionMode, model, effort, task, launcher, transcriptId, addDirs, configDir = null, defaultAccount = false, shell = "pwsh" }) {
  const at = slashed(folder);
  if (!at) throw new Error("Choose a folder to start in.");
  if (!launcher) throw new Error("No launcher is known to start Claude with.");
  if (!UUID.test(String(transcriptId ?? ""))) throw new Error("A start needs a transcript id (a UUID).");
  const mode = permissionMode ?? DEFAULT_PERMISSION_MODE;
  if (!PERMISSION_MODES.includes(mode)) throw new Error(`Unknown permission mode: ${mode}`);
  const m = pick(model, MODELS, "model");
  const e = pick(effort, EFFORTS, "effort");
  const argv = [shell, "-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", launcher, "--session-id", transcriptId];
  if (configDir) argv.push("--config-dir", configDir);
  else if (defaultAccount) argv.push("--default-account");
  for (const dir of addDirs ?? []) argv.push("--add-dir", addedFolder(dir));
  argv.push("--permission-mode", mode);
  if (m) argv.push("--model", m);
  if (e) argv.push("--effort", e);
  const title = String(name ?? "").trim();
  const first = String(task ?? "").trim();
  return { ...(title ? { name: title } : {}), folder: at, argv, ...(first ? { task: first } : {}), focus: true };
}

// The pending starts once `start` is handed on: { transcriptId, before (tab ids before tab.new),
// folder, name (null when the tab was not named), since }, each conversation once.
export function addPendingStart(value, start) {
  if (!UUID.test(String(start?.transcriptId ?? ""))) throw new Error("A pending start needs its transcript id.");
  const entry = {
    transcriptId: start.transcriptId,
    before: (Array.isArray(start.before) ? start.before : []).map(String),
    folder: slashed(start.folder),
    name: start.name ? String(start.name) : null,
    since: Number(start.since) || 0,
  };
  const list = (Array.isArray(value) ? value : []).filter((s) => s && typeof s === "object" && s.transcriptId && s.transcriptId !== entry.transcriptId);
  return [...list, entry];
}

// The folder names under %TEMP%\backlog-herdr still in use (./attachments.js): every tab's (the
// chat saves a pasted image under its tab), every conversation a terminal is labelled with, every
// start not yet claimed, and the one New session is drafting (a start saves under its conversation
// id, as the tab does not exist yet). A folder named by none of them belongs to a closed tab.
export function attachmentFolders({ spaces = [], terminals = [], pending = [], drafting = null } = {}) {
  const ids = [];
  for (const s of Array.isArray(spaces) ? spaces : []) for (const t of Array.isArray(s?.tabs) ? s.tabs : []) ids.push(t?.id);
  for (const t of Array.isArray(terminals) ? terminals : []) ids.push(labelsOf(t)[SESSION_LABEL]);
  for (const p of Array.isArray(pending) ? pending : []) ids.push(p?.transcriptId);
  ids.push(drafting);
  const safe = (id) => { try { return folderName(id); } catch { return null; } };
  return new Set(ids.filter((id) => typeof id === "string" && id).map(safe).filter(Boolean));
}

// A random version-4 UUID (crypto.randomUUID; `random` only for a test), the shape Claude's --session-id takes.
export function newTranscriptId(random = null) {
  if (!random) return randomUUID();
  const hex = Array.from({ length: 32 }, () => Math.floor(random() * 16).toString(16));
  hex[12] = "4";
  hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const s = hex.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

// A name as a person reads it: Claude Code's title starts with a spinner or a ✳.
const clean = (name) => (typeof name === "string" ? name.replace(/^[^\p{L}\p{N}+]+/u, "").trim() : "");

// The tab name Move to Shaping gives: `<PREFIX>: <name>`, any shaping prefix the name had left
// off; the prefix alone when nothing else is left.
export function shapingName(prefix, name) {
  if (!SHAPING_PREFIXES.includes(prefix)) throw new Error(`Unknown Shaping prefix: ${prefix}`);
  const text = clean(name);
  const m = PREFIX.exec(text);
  const title = (m ? text.slice(m[0].length) : text).trim();
  return title ? `${prefix}: ${title}` : prefix;
}

// The unread marks as a list of addresses, whatever was stored.
export function unreadList(value) {
  return [...new Set((Array.isArray(value) ? value : []).filter((a) => typeof a === "string" && a))];
}

// The marks with `address` marked (on) or cleared; given the live addresses, the gone are dropped.
export function withUnread(value, address, on, live = null) {
  const list = unreadList(value).filter((a) => a !== address && (!live || live.has(a)));
  return on ? [...list, address] : list;
}

// The right-click menu of a session row, or null where none opens: a row of another part of the
// menu (Agents), or any terminal labelled backlog.agent (a long-running agent, a project
// manager). `from` is the part drawing the row, "projects" or "shaping"; `unread` the marks.
// Each item is { id, label } with either a herdr command and its args, `unread` (the mark it
// sets), or `items` (a submenu). An item that needs the row's tab is left out without one.
export function menuFor(row, terminal, { from, unread = [] } = {}) {
  if (!row?.address || !["projects", "shaping"].includes(from)) return null;
  if (labelsOf(terminal)[AGENT_LABEL]) return null;
  const tab = row.tab ?? null;
  const marked = unreadList(unread).includes(row.address);
  const items = [];
  if (tab) items.push({ id: "rename", label: "Rename", command: "tab.rename", args: { id: tab } });
  // A plan row (its tab named `<tag>:execute-plan`) and a plan's sub-session (a child of the plan's
  // terminal, labelled backlog.entry) stay in Projects whatever their name, so neither is offered it.
  const inPlan = Boolean(row.plan) || Boolean(terminal?.parent) || Boolean(labelsOf(terminal)[ENTRY_LABEL]);
  if (tab && from === "projects" && !inPlan) {
    items.push({
      id: "shaping",
      label: "Move to Shaping",
      items: SHAPING_PREFIXES.map((p) => ({ id: `shaping-${p}`, label: p, command: "tab.rename", args: { id: tab, name: shapingName(p, row.title) } })),
    });
  }
  items.push(marked
    ? { id: "read", label: "Mark as read", unread: false, address: row.address }
    : { id: "unread", label: "Mark as unread", unread: true, address: row.address });
  if (tab) items.push({ id: "archive", label: "Archive", command: "tab.close", args: { id: tab } });
  return items;
}

// The New session view has one box, Claude Desktop's: the first message names the session and,
// with Worktree on, its branch.
const NAME_WORDS = 6;
const NAME_MAX = 60;
const BRANCH_WORDS = 4;
const BRANCH_MAX = 40;

const firstLine = (message) => String(message ?? "").split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? "";
const words = (text, n) => text.split(/\s+/).filter(Boolean).slice(0, n).join(" ");

// The line over the New session box, for an hour of the day (0-23).
export function greeting(hour) {
  if (hour < 5 || hour >= 22) return "Working late?";
  if (hour < 12) return "Good morning";
  return hour < 18 ? "Good afternoon" : "Good evening";
}

// The tab name a first message gives: its first words; a Shaping prefix it starts with is kept
// as `<PREFIX>: …`, so the session lists in Shaping. Null for an empty message.
export function sessionNameFrom(message) {
  const line = firstLine(message);
  if (!line) return null;
  const m = PREFIX.exec(line);
  const rest = words(m ? line.slice(m[0].length) : line, NAME_WORDS);
  const name = m ? (rest ? `${m[1]}: ${rest}` : m[1]) : rest;
  return name.length > NAME_MAX ? name.slice(0, NAME_MAX).trim() : name;
}

// The branch a worktree gets: `claude/` and the first message's first words, lower case, joined by
// dashes (any Shaping prefix left off); else `claude/session-<4 hex>`. Always a name git takes.
export function branchFrom(message, random = null) {
  const line = firstLine(message);
  const m = PREFIX.exec(line);
  const slug = words(m ? line.slice(m[0].length) : line, BRANCH_WORDS)
    .normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "")
    .slice(0, BRANCH_MAX).replace(/-+$/, "");
  if (slug) return `claude/${slug}`;
  const hex = random ? Array.from({ length: 4 }, () => Math.floor(random() * 16).toString(16)).join("") : randomUUID().slice(0, 4);
  return `claude/session-${hex}`;
}

const MODE_LABELS = { acceptEdits: "Accept edits", plan: "Plan", auto: "Auto", manual: "Manual", dontAsk: "Don't ask" };
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// Claude Code's own picker wording; dontAsk, which that picker does not list, in the same voice.
const MODE_DESCRIPTIONS = {
  auto: "Runs what it judges lower-risk, blocks the rest, rarely asks",
  acceptEdits: "Edits and deletes project files without asking",
  manual: "Asks before edits and most commands",
  plan: "Explores and presents a plan before editing",
  dontAsk: "Runs only pre-approved tools, denies the rest without asking",
};

export const modeLabel = (mode) => MODE_LABELS[mode] ?? String(mode);
export const modeDescription = (mode) => MODE_DESCRIPTIONS[mode] ?? "";
export const effortLabel = (effort) => (effort === "xhigh" ? "Extra high" : capital(String(effort)));

// The model chip: the model with its version (models.js; `names` is Claude's own list, when read),
// then the effort when one is set.
export function modelLabel(model, effort, names) {
  const m = !model || model === DEFAULT ? "Default model" : modelName(model, names);
  return !effort || effort === DEFAULT ? m : `${m} · ${effortLabel(effort)}`;
}

// Leaves a space after an insert into the box (composer.js insertAt's { text, caret }), so the next
// word typed does not run into a file reference or a skill's name: the caret steps over a space
// that follows, and otherwise one is put in — before a line break too, so the caret stays on the
// insert's line.
export function spaceAfter({ text, caret }) {
  if (text[caret] === " ") return { text, caret: caret + 1 };
  return { text: `${text.slice(0, caret)} ${text.slice(caret)}`, caret: caret + 1 };
}
