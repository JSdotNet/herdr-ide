// post-review.mjs: posts a pull request's approved remarks as one GitHub review — the Remarks tab's
// bar runs it on a press of Comment only, Request changes or Approve pull request, and nothing else
// does. One run, one JSON document on stdout.
//
//   node post-review.mjs --repository <owner/name> --number <n> --event COMMENT|REQUEST_CHANGES|APPROVE
//                        --head <sha> [--message <words>] [--app-home <dir>]
//
//   --head     the head commit the remarks were made for, as the page shows it. GitHub's head is read
//              again first: another one posts nothing (`moved`).
//   --message  the review's own words, optional; never labelled.
//
// What is posted: every approved remark not posted before, through gh as the account chosen for the
// repository (./github-accounts.mjs runGh), pinned to `--head`; one approved at an older head stays
// here. A remark Claude drafted (`from`
// "review") starts with "AI: ", edited or not. One on a removed line goes to the diff's old side
// (LEFT); one on a whole file goes into the review's body under the file's name, since GitHub holds no
// review comment on a whole file. Rejected and undecided remarks stay where they are.
//
// The answer (v 1): { v, outcome, error, review, head, remarks }
//   posted   GitHub took it: each posted remark gains posted { id, url, at }; `review` is { id, url }
//   moved    GitHub's head is another commit than --head: nothing was posted
//   refused  GitHub answered no (HTTP 4xx): `error` is GitHub's reason; nothing changed here
//   lost     the answer did not come, and GitHub was read: no review there holds what was sent
//   unknown  the answer did not come, and GitHub could not be read far enough to tell whether it arrived
//   failed   GitHub's head could not be read: nothing was posted
//   off      nothing to post for this event: Comment only and Request changes need a remark or words
// Exit 1 for arguments it cannot use. Exit 2, with nothing read, sent or answered, under a Claude
// session: BACKLOG_REVIEW is 1 in its environment (start-claude.ps1 sets that for a pull request's
// review session) or CLAUDECODE holds anything (Claude Code sets that in every shell it starts). The
// bar runs this script through herdr, where neither is set. The refusal reads the environment the
// caller hands over, so it holds a session to the bar by default and is no barrier to one that clears
// the variables or calls gh itself.

import fs from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isRepository, runGh } from "./github-accounts.mjs";
import { readRemarks, updateRemarks } from "./remarks-store.mjs";
import { reviewFolder } from "./review-session.mjs";
import { AI_LABEL, isPending } from "./remarks-tab.js";

export const VERSION = 1;
export const EVENTS = Object.freeze(["COMMENT", "REQUEST_CHANGES", "APPROVE"]);
// isPending(remark, head): what a press posts, the rule the bar counts by.
export { AI_LABEL, isPending };
export const GH_CALL_MS = 30_000;
// How many reviews that look like a lost one have their comments read, the newest first.
export const LOST_CANDIDATES = 3;
// The most gh processes one run starts, each up to GH_CALL_MS: the head, the post, the reviews and
// the comments of each review read for a lost answer, and before each of those the chosen account's
// token read (./github-accounts.mjs runGh). What runs the script waits longer than all of them.
export const GH_RUNS_MAX = 2 * (3 + LOST_CANDIDATES);
// How far before the press a review found on GitHub may say it was submitted, for the clocks' drift.
export const SKEW_MS = 120_000;
// What GitHub calls a review of each event once it is submitted.
const STATES = Object.freeze({ COMMENT: "COMMENTED", REQUEST_CHANGES: "CHANGES_REQUESTED", APPROVE: "APPROVED" });

const filled = (v) => typeof v === "string" && v.trim() !== "";
const slashed = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
const firstLine = (text) => String(text ?? "").split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? "";

// Why nothing may be posted from this environment, or null: no Claude session posts, a marked review
// session or any other.
export const IN_REVIEW_SESSION = "post-review.mjs does not run in a pull request's review session: only a press in the Remarks tab posts a review.";
export const IN_CLAUDE_SESSION = "post-review.mjs does not run in a Claude session: only a press in the Remarks tab posts a review.";
export function sessionRefusal(env) {
  if (env?.BACKLOG_REVIEW === "1") return IN_REVIEW_SESSION;
  return filled(env?.CLAUDECODE) ? IN_CLAUDE_SESSION : null;
}

// A remark's words as GitHub shows them: "AI: " before a remark Claude drafted, also when edited.
export function labelled(remark) {
  const text = String(remark?.text ?? "").trim();
  if (remark?.from !== "review") return text;
  return text.startsWith(AI_LABEL) ? text : `${AI_LABEL}${text}`;
}

const onLine = (r) => Number.isInteger(r.line) && r.line > 0;

// Why this event cannot be posted, or null: Comment only and Request changes need a remark or words.
export function offReason(event, pending, message) {
  if (!EVENTS.includes(event)) return `event is one of ${EVENTS.join(", ")}`;
  if (event !== "APPROVE" && pending.length === 0 && !filled(message)) return "Approve a remark or write a message first.";
  return null;
}

// The review GitHub is sent: { commit_id, event, body?, comments }. Whole-file remarks follow the
// message in the body, each file's name once, as code, then its remarks.
export function reviewRequest({ remarks, message = "", event, head }) {
  const pending = (remarks ?? []).filter((r) => isPending(r, head));
  const comments = pending.filter(onLine).map((r) => ({ path: r.file, line: r.line, side: r.side === "old" ? "LEFT" : "RIGHT", body: labelled(r) }));
  const byFile = new Map();
  for (const r of pending.filter((r) => !onLine(r))) byFile.set(r.file, [...(byFile.get(r.file) ?? []), labelled(r)]);
  const sections = [...byFile].map(([file, texts]) => [`\`${file}\``, ...texts].join("\n\n"));
  const body = [filled(message) ? String(message).trim() : "", ...sections].filter(Boolean).join("\n\n");
  return { commit_id: head, event, ...(body ? { body } : {}), comments };
}

// GitHub's reason from a refused gh api call: the answer's message and its errors, else gh's line.
export function refusalOf(r) {
  try {
    const json = JSON.parse(String(r?.stdout ?? ""));
    const details = (json?.errors ?? []).map((e) => (typeof e === "string" ? e : e?.message)).filter(Boolean);
    if (filled(json?.message)) return [json.message, ...details].join(": ");
  } catch {
    // Not JSON: gh's own line says it.
  }
  return firstLine(r?.stderr) || r?.error || "GitHub gave no reason";
}

// A gh answer that is GitHub saying no: an HTTP 4xx, which posted nothing. Anything else that failed —
// a timeout, a dropped connection, a 5xx — may have posted, so GitHub is read before trying again.
export const isRefusal = (r) => /\(HTTP 4\d\d\)/.test(String(r?.stderr ?? "")) || /\(HTTP 4\d\d\)/.test(String(r?.error ?? ""));

const headArgs = (repository, number) => ["api", `repos/${repository}/pulls/${number}`, "--jq", ".head.sha"];
const postArgs = (repository, number, file) => ["api", "--method", "POST", `repos/${repository}/pulls/${number}/reviews`, "--input", file];
const listArgs = (repository, number) => ["api", "--paginate", `repos/${repository}/pulls/${number}/reviews`, "--jq", ".[] | @json"];
const commentsArgs = (repository, number, id) => ["api", "--paginate", `repos/${repository}/pulls/${number}/reviews/${id}/comments`, "--jq", ".[] | @json"];

// The objects of a gh list read with --jq ".[] | @json", one a line, or null when a line is none:
// half a list says nothing about what the whole holds.
function listOf(stdout) {
  const out = [];
  for (const line of String(stdout ?? "").split(/\r?\n/)) {
    if (!line.trim()) continue;
    let item = null;
    try { item = JSON.parse(line); } catch { return null; }
    if (typeof item === "string") { try { item = JSON.parse(item); } catch { return null; } }
    if (!item || typeof item !== "object") return null;
    out.push(item);
  }
  return out;
}

// The reviews on GitHub that look like the one the request made, the newest first: same head, state
// and body, submitted since the press, and by `login` when the account is known. GitHub lists
// reviews oldest first. Null when the list cannot be read. A review's comments are not in this
// list, so looking alike is not yet being it (arrivedOf).
export function candidatesOf(stdout, request, since, login = null) {
  const reviews = listOf(stdout);
  if (!reviews) return null;
  const want = request.body ?? "";
  return reviews.filter((r) => {
    const at = Date.parse(r.submitted_at ?? "");
    return r.commit_id === request.commit_id && r.state === STATES[request.event] && (r.body ?? "") === want && (!Number.isFinite(at) || at >= since - SKEW_MS)
      && (!login || String(r.user?.login ?? "").toLowerCase() === String(login).toLowerCase());
  }).map((r) => ({ id: r.id ?? null, url: r.html_url ?? null })).reverse();
}

const commentKey = (c) => JSON.stringify([String(c?.path ?? ""), String(c?.body ?? "").replace(/\r\n/g, "\n").trim()]);

// Whether a review's comments, as gh listed them, are the ones the request sent: the same file and
// words, each as often. Null when the list cannot be read. The line is left out: GitHub answers it
// as null once the diff moved on, and the head is already the same.
export function sameComments(stdout, request) {
  const found = listOf(stdout);
  if (!found) return null;
  const sent = (request.comments ?? []).map(commentKey).sort();
  const there = found.map(commentKey).sort();
  return sent.length === there.length && sent.every((key, i) => key === there[i]);
}

// The review the request made, among `candidates` (candidatesOf): the first whose comments are the
// ones sent. `read(id)` answers gh's list of one review's comments, { ok, stdout, error }.
// Answers { review, error }: `review` null with `error` null says none of them is it; an `error`
// says why that cannot be told — comments that could not be read, or more look-alikes than
// LOST_CANDIDATES. A request without comments or words, a bare approval, is an equal bare review:
// GitHub holds nothing that tells the two apart, and no remark is marked by it.
export async function arrivedOf(candidates, request, read) {
  let error = null;
  for (const review of candidates.slice(0, LOST_CANDIDATES)) {
    const r = review.id === null ? { ok: false, error: "GitHub listed it without an id." } : await read(review.id).catch((e) => ({ ok: false, error: String(e?.message ?? e) }));
    const same = r.ok ? sameComments(r.stdout, request) : null;
    if (same) return { review, error: null };
    if (same === null) error ??= r.ok ? "gh's answer was no list of comments." : (r.error ?? "gh answered nothing");
  }
  if (!error && candidates.length > LOST_CANDIDATES) error = `more than ${LOST_CANDIDATES} reviews look like it.`;
  return { review: null, error };
}

// Posts the review. `deps`: runGh(repository, args), file (remarks.json), temp (a file path for the
// request), now(), env (process.env when left out) — tests pass recorded gh answers. Throws, before
// anything is read or sent, under a Claude session (sessionRefusal).
export async function post({ repository, number, event, head, message = "" }, deps) {
  const refusal = sessionRefusal(deps.env ?? process.env);
  if (refusal) throw new Error(refusal);
  const now = deps.now ?? Date.now;
  const answer = (outcome, extra = {}) => ({ v: VERSION, outcome, error: null, review: null, head, remarks: readRemarks(deps.file), ...extra });
  const remarks = readRemarks(deps.file);
  const pending = remarks.filter((r) => isPending(r, head));
  const off = offReason(event, pending, message);
  if (off) return answer("off", { error: off });

  const read = await deps.runGh(repository, headArgs(repository, number)).catch((e) => ({ ok: false, error: String(e?.message ?? e) }));
  const current = read.ok ? firstLine(read.stdout) : "";
  if (!read.ok || !current) return answer("failed", { error: `The pull request's head commit could not be read, so nothing was posted: ${read.error ?? "gh answered nothing"}` });
  if (current !== head) return answer("moved", { head: current, error: `The pull request moved to ${current.slice(0, 7)} since this review: nothing was posted.` });

  const request = reviewRequest({ remarks, message, event, head });
  const since = now();
  fs.writeFileSync(deps.temp, JSON.stringify(request));
  let sent;
  try {
    sent = await deps.runGh(repository, postArgs(repository, number, deps.temp)).catch((e) => ({ ok: false, code: null, error: String(e?.message ?? e) }));
  } finally {
    fs.rmSync(deps.temp, { force: true });
  }
  let review = null;
  if (sent.ok) {
    try {
      const json = JSON.parse(String(sent.stdout ?? ""));
      review = { id: json?.id ?? null, url: json?.html_url ?? null };
    } catch {
      review = null;
    }
  }
  if (!review) {
    if (!sent.ok && isRefusal(sent)) return answer("refused", { error: refusalOf(sent) });
    // The answer was lost: GitHub says whether the review arrived.
    const list = await deps.runGh(repository, listArgs(repository, number)).catch((e) => ({ ok: false, error: String(e?.message ?? e) }));
    const candidates = list.ok ? candidatesOf(list.stdout, request, since, list.account ?? sent.account ?? null) : null;
    if (!candidates) return answer("unknown", { error: `GitHub's answer was lost, and its reviews could not be read to tell whether this one arrived: ${list.error ?? "gh's answer was no list of reviews"}` });
    const arrived = await arrivedOf(candidates, request, (id) => deps.runGh(repository, commentsArgs(repository, number, id)));
    if (arrived.error) return answer("unknown", { error: `GitHub's answer was lost, and a review that may be this one could not be compared with it: ${arrived.error}` });
    review = arrived.review;
    if (!review) return answer("lost", { error: `GitHub's answer was lost, and the review is not on the pull request: ${sent.error ?? "gh answered nothing"}` });
  }
  const ids = new Set(pending.map((r) => r.id));
  const posted = { id: review.id, url: review.url, at: now() };
  const next = updateRemarks(deps.file, (stored) => stored.map((r) => (ids.has(r?.id) && !r.posted ? { ...r, posted } : r)));
  return { v: VERSION, outcome: "posted", error: null, review, head, remarks: next };
}

export function argsOf(argv) {
  const out = {};
  const flags = ["--repository", "--number", "--event", "--head", "--message", "--app-home"];
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i], value = argv[i + 1];
    if (!flags.includes(flag) || value === undefined) throw new Error(`Unknown or empty flag ${flag}.`);
    out[flag.slice(2)] = value;
  }
  if (!isRepository(out.repository)) throw new Error(`--repository ${out.repository} is no owner/name.`);
  out.number = Number(out.number);
  if (!Number.isInteger(out.number) || out.number <= 0) throw new Error("--number is no pull request number.");
  if (!EVENTS.includes(out.event)) throw new Error(`--event is one of ${EVENTS.join(", ")}.`);
  if (!/^[0-9a-f]{7,64}$/i.test(out.head ?? "")) throw new Error("--head is no commit.");
  return out;
}

async function main() {
  const refusal = sessionRefusal(process.env);
  if (refusal) {
    process.stderr.write(`${refusal}\n`);
    process.exit(2);
  }
  const os = await import("node:os");
  const { execFile } = await import("node:child_process");
  let args;
  try {
    args = argsOf(process.argv.slice(2));
  } catch (e) {
    process.stderr.write(`${e.message}\n`);
    process.exit(1);
  }
  const appHome = slashed(args["app-home"] ?? process.env.HERDR_APP_HOME ?? `${slashed(os.homedir())}/.config/herdr-app`);
  const folder = reviewFolder(appHome, args.repository, args.number);
  fs.mkdirSync(folder, { recursive: true });
  const run = (command, list, { env } = {}) => new Promise((done) => {
    execFile(command, list, { env: env ?? process.env, windowsHide: true, timeout: GH_CALL_MS, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      done({ code: error ? (typeof error.code === "number" ? error.code : null) : 0, stdout: String(stdout ?? ""), stderr: String(stderr ?? "") || String(error?.message ?? "") });
    });
  });
  const doc = await post(
    { repository: args.repository, number: args.number, event: args.event, head: args.head, message: args.message ?? "" },
    { file: `${folder}/remarks.json`, temp: `${folder}/post-${process.pid}-${Date.now()}.json`, runGh: (repository, list) => runGh(repository, list, { appHome, run }) },
  );
  process.stdout.write(`${JSON.stringify(doc)}\n`);
}

const invoked = process.argv[1] ? slashed(resolve(process.argv[1])).toLowerCase() : "";
if (invoked && slashed(fileURLToPath(import.meta.url)).toLowerCase() === invoked) await main();
