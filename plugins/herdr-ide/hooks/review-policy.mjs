#!/usr/bin/env node
// The read-only hold on a pull request's review session, a Claude Code PreToolUse hook on every
// tool (hooks/hooks.json). The Reviews mod starts such a session through start-claude.ps1 with
// --backlog-review, which sets BACKLOG_REVIEW=1 on the claude process; a hook inherits claude's
// environment, in a sub-agent too, and a tool call cannot set it for claude. Only a press on the
// Remarks tab's bar posts a review, so the session itself may not.
//
//   unmarked                     no output: the normal permission flow decides
//   marked, a tool of ALLOWED    no output: it reads, asks or hands work on, and changes nothing
//   marked, Agent or Task        denied when it sets `isolation`: a worktree has git run in the clone
//   marked, Write                denied unless the file is a scratch file: directly in
//                                <system temp>/SCRATCH_FOLDER, outside the session's working
//                                folder (the clone), by a plain name ending .json, .md or .txt
//   marked, Bash or PowerShell   denied unless it is the one command below
//   marked, any other tool       denied, whatever it is called: one added later too
//   marked, unreadable input     denied
//
// Always "deny", never "ask": a prompt would open a way round, and a deny holds in every permission
// mode and before the person's allow rules. The one command a shell runs:
//
//   node <this plugin>/skills/pr-walkthrough/assets/walkthrough.mjs <command> <pull request> [<what the command reads>]
//
// with nothing between `node` and the script, a command of VERBS, and after the pull request what
// TAKES names for the command. The session runs neither git nor gh: either one runs what a
// repository's configuration or its own options name, and what a shell hands it is not what this
// hook can read off the command line. The session reads the clone with Read, Grep and Glob and
// GitHub through the script, which runs gh and git itself.
//
// A shell call is refused outright when it holds a character outside printable ASCII and the tab,
// `;`, `&`, `|`, `>`, `<`, a backtick, `$`, `--%` or the name post-review.mjs; a quote that opens
// inside a word or closes before its end; outside quotes a bracket, `*`, `?`, `#` or `~`, in Bash a
// backslash, in PowerShell `,` or `@`. Git Bash rewrites a word it takes for a POSIX path before
// node gets it, so in Bash the script's /c/ is read as the drive and a path in the repository is
// plain segments only.
//
// The handler is registered with "onFailure": "block" (Claude Code 2.1.295 or later): a hook that
// cannot start, runs past its timeout, writes output Claude Code cannot read or exits with a code
// other than 0 or 2 blocks the call, so the hold does not open when the hook fails. The handler
// runs in every session that loads the plugin, so an unmarked session's call is blocked by such a
// failure too: a hook entry has no condition on the environment, so only this process can tell the
// two apart. Two things keep an unmarked session going. The timeout is 60 seconds, since node takes
// more than 5 to start on a busy PC. And this process exits 0 with its answer, and 2 only for a
// marked call it could not answer. An older Claude Code ignores the field and lets the call through.
//
// It guards tool calls, not what a person types in the tab's shell, and the session still reads
// GitHub as the account chosen for the repository.

import fs from "node:fs";
import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";

// The variable start-claude.ps1 sets to "1" for --backlog-review.
export const MARKER = "BACKLOG_REVIEW";
export const marked = (env) => env?.[MARKER] === "1";

// The one folder a marked session writes in, directly under the system temp folder: nothing else
// reads a file out of it.
export const SCRATCH_FOLDER = "backlog-herdr-review";

const SHELLS = ["Bash", "PowerShell"];
// The tools a marked session calls freely.
const ALLOWED = Object.freeze(["Read", "Grep", "Glob", "Skill", "Task", "Agent", "TodoWrite", "TaskCreate", "TaskGet", "TaskList", "TaskUpdate",
  "WebFetch", "WebSearch", "AskUserQuestion", "ToolSearch"]);
// What a scratch file is named.
const SCRATCH_NAME = /^[a-z0-9_][a-z0-9_.-]*\.(json|md|txt)$/i;
// One segment of a repository path as Bash may hand it on: Git Bash rewrites a word where a slash
// follows =, a bracket, a comma and more, and skips underscores at its start before it looks, so a
// segment holds nothing but these and the path starts with none.
const PLAIN_SEGMENT = /^[A-Za-z0-9_.][A-Za-z0-9_. -]*$/;
export const VERBS = Object.freeze(["read", "diff", "issues", "file", "show", "save", "review", "remark"]);
// What each command takes after the pull request: `path` a file of the repository, `step` a
// number, `scratch` @ and a scratch file; null for nothing. Only diff may leave it out.
const TAKES = Object.freeze({ read: null, issues: null, diff: "path", file: "path", show: "step", save: "scratch", review: "scratch", remark: "scratch" });
// A pull request as walkthrough.mjs reads one: a number, owner/name#number, or its github.com address.
const PULL_REQUEST = /^(?:#?\d+|(?:https:\/\/github\.com\/)?[A-Za-z0-9][A-Za-z0-9-]*\/(?!\.{1,2}[/#])[\w.-]+(?:\/pull\/|#)\d+(?:\/[a-z]+)?)$/;

export const REASON = "herdr-ide: this is a pull request's review session, held read-only: it changes no file of the clone and "
  + "posts nothing to GitHub — the person posts from the Remarks tab. Its shell runs one command only, alone, with no ;, &, |, <, >, $, "
  + "backtick or line break: `node <this plugin>/skills/pr-walkthrough/assets/walkthrough.mjs <command> <pull request> …` by the "
  + "script's absolute path, with no option before it: read|issues <pr>, diff <pr> [<path in the repository>], file <pr> <path in the "
  + "repository>, show <pr> <step>, save|review|remark <pr> \"@<scratch file by its full path>\". No git and no gh: read the clone with "
  + "Read, Grep and Glob, and GitHub through that script. Plain ASCII only; quote a whole word, never part of one, and quote any word "
  + "holding #, @, a comma, ~, a bracket, * or ?, such as 'owner/name#12'. In Bash a path in the repository holds only letters, digits, "
  + "_, ., - and spaces between its slashes and starts with a letter, a digit or a dot: read any other file with `walkthrough.mjs file` from PowerShell, or with the Read tool in "
  + "the clone. Write, with the Write tool, only a scratch file named *.json, *.md or *.txt directly in the folder "
  + `${SCRATCH_FOLDER} under the system temp folder, which Write creates: no subfolder, and never in the clone. A sub-agent runs `
  + "without isolation. Edit, MCP tools and any tool not named here are not available.";

const deny = () => ({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: REASON } });

// A path as compared: slashes forward, `.` and `..` resolved against `cwd`, and on Windows lower
// case. Null when it is relative and no folder is given. `gitBash` reads /c/ as the drive, which
// only Git Bash does for the program it starts: anywhere else node reads /c/x on the current drive.
export function resolved(file, cwd, platform = process.platform, gitBash = false) {
  const windows = platform === "win32";
  const plain = (p) => {
    if (!windows) return String(p);
    const s = String(p).replace(/\\/g, "/");
    // ASCII letters only: toLowerCase would fold U+212A to "k", a name NTFS keeps apart.
    return (gitBash ? s.replace(/^\/([A-Za-z])\//, "$1:/") : s).replace(/[A-Z]/g, (c) => c.toLowerCase());
  };
  const absolute = (s) => (windows ? /^[a-z]:\//.test(s) || s.startsWith("//") : s.startsWith("/"));
  let s = plain(file);
  if (!absolute(s)) {
    const base = typeof cwd === "string" && cwd ? plain(cwd) : "";
    if (!absolute(base)) return null;
    s = `${base}/${s}`;
  }
  const [root, ...rest] = s.split("/");
  const parts = [];
  for (const part of rest) {
    if (part === "" || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return `${root}/${parts.join("/")}`;
}

const under = (file, folder) => file === folder || file.startsWith(folder.endsWith("/") ? folder : `${folder}/`);

// Whether Write may write `file`: a scratch file directly in SCRATCH_FOLDER under a temp folder,
// outside the working folder. No subfolder: the temp folder's other folders hold files programs
// load, the launcher's --settings overlay among them.
function scratch(file, { cwd, tmp, platform }) {
  if (typeof file !== "string" || !file) return false;
  const here = resolved(cwd ?? "", null, platform);
  const target = resolved(file, cwd, platform);
  if (!here || !target || under(target, here)) return false;
  const at = target.lastIndexOf("/");
  const folder = target.slice(0, at);
  const own = [tmp].flat().some((t) => {
    const root = typeof t === "string" && t ? resolved(t, null, platform) : null;
    return Boolean(root) && folder === `${root.endsWith("/") ? root.slice(0, -1) : root}/${SCRATCH_FOLDER}`;
  });
  const name = target.slice(at + 1);
  return own && SCRATCH_NAME.test(name) && !name.includes("~");
}

// The words of a shell call that is one plain command, quotes taken off; null for anything a shell
// would read as more than its words, or the two shells and this reader could read differently.
export function wordsOf(command, toolName = "Bash") {
  if (typeof command !== "string" || /[^\t\x20-\x7e]/.test(command) || /[;&|<>`$]/.test(command)) return null;
  // --% stops PowerShell reading quotes; the one command needs it in neither shell.
  if (command.includes("--%") || /post-review\.mjs/i.test(command)) return null;
  // Bash takes a bare backslash off; PowerShell reads a bare comma as an array and @ as a splat.
  const special = toolName === "Bash" ? /[(){}[\]*?#~\\'"]/ : /[(){}[\]*?#~,@'"]/;
  const words = [];
  for (let i = 0; i < command.length;) {
    const c = command[i];
    if (c === " " || c === "\t") { i++; continue; }
    if (c !== "'" && c !== '"') {
      let end = i;
      while (end < command.length && command[end] !== " " && command[end] !== "\t") end++;
      const word = command.slice(i, end);
      if (special.test(word)) return null;
      words.push(word);
      i = end;
      continue;
    }
    // A quoted word is the whole word: PowerShell splits one where a quote closes inside it, and
    // its program is no quoted word.
    const end = command.indexOf(c, i + 1);
    const after = command[end + 1];
    if (end < 0 || words.length === 0 || (after !== undefined && after !== " " && after !== "\t")) return null;
    const word = command.slice(i + 1, end);
    // Empty, the shells disagree on handing it on; a quote or a backslash pair inside, or a
    // backslash at the end, on where the word ends.
    if (word === "" || /['"]|\\\\|\\$/.test(word)) return null;
    words.push(word);
    i = end + 1;
  }
  return words;
}

// Whether `word` names a file of the pull request's repository: GitHub is asked for it, no disk.
// In Bash only a path of plain segments, which Git Bash hands node as written.
function repositoryPath(word, toolName) {
  if (toolName === "Bash") return !word.startsWith("_") && word.split("/").every((part) => PLAIN_SEGMENT.test(part) && part !== "..");
  return !/^[-@~/\\]/.test(word) && !word.includes(":") && !word.split(/[\\/]/).some((part) => part === "" || part === "..");
}

// Whether `word` is @ and a scratch file by its full path, in the spelling no shell rewrites.
function scratchSource(word, where) {
  const file = word.slice(1);
  const whole = where.platform === "win32" ? /^[A-Za-z]:[\\/]/.test(file) : file.startsWith("/");
  return word.startsWith("@") && whole && scratch(file, where);
}

// Whether `words` are a pull request and what `verb` takes after it.
function fits(verb, words, where) {
  const [target, source, ...more] = words;
  if (!PULL_REQUEST.test(target ?? "") || more.length > 0) return false;
  const takes = TAKES[verb];
  if (source === undefined) return takes === null || verb === "diff";
  if (takes === "path") return repositoryPath(source, where.toolName);
  if (takes === "step") return /^\d{1,4}$/.test(source);
  return takes === "scratch" && scratchSource(source, where);
}

// Whether a shell call is the one command: node, this plugin's walkthrough.mjs (`script`), a
// command of VERBS and what it takes.
export function reads(command, { toolName = "Bash", script, cwd, tmp, platform = process.platform } = {}) {
  const words = wordsOf(command, toolName);
  if (!words || words.length < 3) return false;
  const [program, path, verb, ...rest] = words;
  if (program !== "node" && program !== "node.exe") return false;
  const own = resolved(script ?? "", null, platform);
  // No .. in the path: a link on the way would make it another file than the one compared.
  if (!own || path.split(/[\\/]/).includes("..") || resolved(path, null, platform, toolName === "Bash") !== own) return false;
  return VERBS.includes(verb) && fits(verb, rest, { toolName, cwd, tmp, platform });
}

export const OWN_SCRIPT = fileURLToPath(new URL("../skills/pr-walkthrough/assets/walkthrough.mjs", import.meta.url));

// The hook's answer for one tool call: null for none, else the PreToolUse output object that denies
// it. `cwd` is the session's working folder (the hook input's cwd), `tmp` the temp folder, or each
// spelling of it, `script` this plugin's walkthrough.mjs.
export function decide({ toolName, toolInput, env, cwd, tmp = os.tmpdir(), script = OWN_SCRIPT, platform = process.platform }) {
  if (!marked(env)) return null;
  if (typeof toolName !== "string" || !toolName) return deny();
  const readable = Boolean(toolInput) && typeof toolInput === "object" && !Array.isArray(toolInput);
  // A sub-agent in a worktree of its own has git run in the clone, where no hook sees it.
  if (toolName === "Agent" || toolName === "Task") return readable && (toolInput.isolation ?? null) === null ? null : deny();
  if (ALLOWED.includes(toolName)) return null;
  const isShell = SHELLS.includes(toolName);
  if ((!isShell && toolName !== "Write") || !readable) return deny();
  if (isShell) return reads(toolInput.command, { toolName, script, cwd, tmp, platform }) ? null : deny();
  return scratch(toolInput.file_path, { cwd, tmp, platform }) ? null : deny();
}

// What the hook writes for its stdin: the answer as JSON, or nothing. Unmarked, an input it cannot
// read answers nothing; marked, it is denied.
export function hookAnswer(raw, env, { tmp, script, platform } = {}) {
  if (!marked(env)) return "";
  let input = null;
  try { input = JSON.parse(String(raw ?? "")); } catch { input = null; }
  if (!input || typeof input !== "object" || Array.isArray(input)) return JSON.stringify(deny());
  const answer = decide({ toolName: input.tool_name, toolInput: input.tool_input, env, cwd: input.cwd, tmp, script, platform });
  return answer ? JSON.stringify(answer) : "";
}

// The temp folder as Node names it and as the file system does: Windows may hand out its 8.3 name.
function tempFolders() {
  const tmp = os.tmpdir();
  try { return [tmp, fs.realpathSync.native(tmp)]; } catch { return [tmp]; }
}

async function main() {
  try {
    let raw = "";
    process.stdin.setEncoding("utf8");
    for await (const chunk of process.stdin) raw += chunk;
    const out = hookAnswer(raw, process.env, { tmp: tempFolders() });
    if (out) process.stdout.write(out);
    process.exitCode = 0;
  } catch (e) {
    // Exit 0 or 2 only: under "onFailure": "block" any other code blocks the call. Unmarked, an
    // error here costs the session nothing; marked, exit code 2 blocks the call with the reason.
    if (marked(process.env)) process.stderr.write(`${REASON} (${String(e?.message ?? e)})\n`);
    process.exitCode = marked(process.env) ? 2 : 0;
    // Loaded only here, so a recorder that is missing or broken changes nothing.
    await import("./own-failure.mjs").then((own) => own.recordFailure("review-policy.mjs", e)).catch(() => {});
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
