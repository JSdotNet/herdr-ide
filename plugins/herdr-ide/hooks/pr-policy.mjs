#!/usr/bin/env node
// The pull-request policy of herdr sessions, a Claude Code PreToolUse hook on Bash and PowerShell
// (hooks/hooks.json): only a session that execute-plan or the orchestrator started opens a pull
// request unattended, and one whose own prompt gave it a plan or a step to run. The starters start
// Claude through start-claude.ps1 with --backlog-unattended
// <plan|orchestrator>, which sets BACKLOG_UNATTENDED on the claude process; a hook inherits
// claude's environment, in a sub-agent too, and a tool call cannot set it for claude. The
// orchestrator runs the launcher under pwsh -NoExit, so a bare `claude --resume` the person types in
// the launcher's shell once Claude has ended inherits the marker too.
//
// Without the marker, the session's own prompts can say that it runs a plan: the command
// `/devbook-plan:execute-plan` with a plan behind it, or the first line of a step's brief. They are
// read from its transcript. Its title, its branch and a message from another herdr session are no
// proof, because a session can set those itself.
//
// The policy is herdr's: it holds only a session in a herdr terminal, which herdr marks with
// HC_TERMINAL_ID. A session outside one — Claude Desktop's, which backlog-desktop's execute-plan and
// dispatch-sessions start unattended through start_session — is left to its host's permission flow,
// so the plugin enabled in both hosts does not hold Desktop's entry sessions.
//
//   no herdr terminal, marked, given a plan,
//   or not `gh pr create`/`gh pr new`           no output: the normal permission flow decides
//   unmarked, in bypassPermissions or dontAsk   permissionDecision "deny": no prompt reaches the
//                                               person there (bypassPermissions shows none, so "ask"
//                                               may pass silently; dontAsk denies it without a
//                                               word), so the reason says the person opens it
//   unmarked, any other mode or none given      permissionDecision "ask", so the person allows it or
//                                               not — a sub-agent's call too, whose prompt reaches them
//
// Never "deny, then an override": the model could type the override itself. Every error of the
// hook's own answers nothing and exits 0, so the hook never costs a session its tool call.
//
// The handler carries no "onFailure", so a hook that cannot start or runs past its timeout lets the
// call through unasked. Its timeout is 60 seconds: on a busy PC node can take more than 5 to start.

import fs from "node:fs";
import { pathToFileURL } from "node:url";

// The values start-claude.ps1 accepts for --backlog-unattended.
export const MARKERS = Object.freeze(["plan", "orchestrator"]);

// `gh pr create`, or its alias `gh pr new`, as a shell call writes it, with any spacing: `gh` or `gh.exe` as a word (at the
// start, or after a space, `&`, an env assignment, `cd … &&`, `;`, `|` or `(`), by a path, quoted as
// a whole program (`& "C:\…\gh.exe" pr create`), or as the start of a `-c`/`-Command` string. Text
// that only mentions it inside quotes, such as a commit message, is not a call.
const PROGRAM = [
  /(?:^|[\s;&|(`])gh(?:\.exe)?/,
  /["'](?:[^"'\n]*[\\/])?gh(?:\.exe)?["']/,
  /[\\/]gh(?:\.exe)?/,
  /(?:-c|-Command)\s+["']gh(?:\.exe)?/,
].map((p) => p.source).join("|");
const PR_CREATE = new RegExp(`(?:${PROGRAM})${/\s+pr\s+(?:create|new)(?![\w-])/.source}`, "i");

export function opensPullRequest(command) {
  return typeof command === "string" && PR_CREATE.test(command);
}

// The run markers of devbook-plan as a prompt starts with them. A typed command stands in tags in the
// transcript; one given on the command line may stand there as it was written.
const PLAN_COMMAND = /^\s*\/devbook-plan:execute-plan[ \t]+\S/;
const STEP_BRIEF = /^\s*You run one step of the plan `[^`\n]+`: `.+` \(id `[^`\n]+`\)/;
const tagged = (text, tag) => new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(text)?.[1].trim() ?? "";
const TYPED = /^\s*<command-(?:message|name)>/;

// Whether a prompt gives the session a plan, or one step of it, to run.
export function givesPlan(prompt) {
  if (TYPED.test(prompt)) return PLAN_COMMAND.test(`${tagged(prompt, "command-name")} ${tagged(prompt, "command-args")}`);
  return PLAN_COMMAND.test(prompt) || STEP_BRIEF.test(prompt);
}

// Whether a transcript holds such a prompt. Text a tool, a skill or a sub-agent brought in is none.
export function runsPlan(transcript) {
  for (const line of String(transcript ?? "").split("\n")) {
    if (!line.includes("devbook-plan:execute-plan") && !line.includes("You run one step of the plan")) continue;
    let record;
    try { record = JSON.parse(line); } catch { continue; } // the line being written now
    if (record?.type !== "user" || record.isMeta || record.isSidechain || record.isCompactSummary) continue;
    const content = record.message?.content;
    const blocks = typeof content === "string" ? [{ type: "text", text: content }] : Array.isArray(content) ? content : [];
    if (blocks.some((b) => b?.type === "tool_result")) continue;
    if (blocks.some((b) => b?.type === "text" && typeof b.text === "string" && givesPlan(b.text))) return true;
  }
  return false;
}

export const REASON = "herdr-ide: only sessions that execute-plan or the orchestrator started, or that run a plan "
  + "(the project manager's go through the orchestrator) open a pull request on their own. This session is "
  + "neither, so the person allows this gh pr create or not. If it is not allowed, or the person cannot "
  + "be asked here, stop at Personal Validation and ask the person to open the pull request.";

export const DENY_REASON = "herdr-ide: only sessions that execute-plan or the orchestrator started, or that run a plan "
  + "(the project manager's go through the orchestrator) open a pull request on their own, and this session's "
  + "permission mode lets no prompt reach the person. Opening this pull request needs the person: stop at "
  + "Personal Validation and ask them to open it; they can run `!gh pr create` themselves.";

// The permission modes in which an "ask" never reaches the person.
export const PROMPTLESS_MODES = Object.freeze(["bypassPermissions", "dontAsk"]);

// The hook's answer for one tool call: null for none, else the PreToolUse output object.
// `permissionMode` is the hook input's permission_mode; `transcript()` answers the session's
// transcript, and is asked only when everything else would hold the call.
export function decide({ toolName, command, env, permissionMode, transcript = () => null }) {
  if (toolName !== "Bash" && toolName !== "PowerShell") return null;
  if (!opensPullRequest(command)) return null;
  if (!env?.HC_TERMINAL_ID) return null;
  if (MARKERS.includes(env?.BACKLOG_UNATTENDED)) return null;
  if (runsPlan(transcript())) return null;
  const deny = PROMPTLESS_MODES.includes(permissionMode);
  return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: deny ? "deny" : "ask", permissionDecisionReason: deny ? DENY_REASON : REASON } };
}

// A transcript that cannot be read proves no plan, so the person is still asked.
const readTranscript = (file) => {
  try { return typeof file === "string" && file ? fs.readFileSync(file, "utf8") : null; } catch { return null; }
};

// What the hook writes for its stdin: the answer as JSON, or nothing.
export function hookAnswer(raw, env) {
  let input;
  try { input = JSON.parse(String(raw ?? "")); } catch { return ""; }
  if (!input || typeof input !== "object" || Array.isArray(input)) return "";
  const answer = decide({ toolName: input.tool_name, command: input.tool_input?.command, env, permissionMode: input.permission_mode, transcript: () => readTranscript(input.transcript_path) });
  return answer ? JSON.stringify(answer) : "";
}

async function main() {
  try {
    let raw = "";
    process.stdin.setEncoding("utf8");
    for await (const chunk of process.stdin) raw += chunk;
    const out = hookAnswer(raw, process.env);
    if (out) process.stdout.write(out);
  } catch (e) {
    // No answer: the normal permission flow decides.
    // Loaded only here, so a recorder that is missing or broken changes nothing.
    await import("./own-failure.mjs").then((own) => own.recordFailure("pr-policy.mjs", e)).catch(() => {});
  }
  process.exitCode = 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
