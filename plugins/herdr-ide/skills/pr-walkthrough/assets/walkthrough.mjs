// Reads a pull request for the pr-walkthrough and pr-review skills, checks a walkthrough, a remark
// or a review's remarks against its diff, and stores them outside every repository, where the
// herdr Reviews menu reads them.
//   node walkthrough.mjs read <pr> | diff <pr> [path] | issues <pr> | file <pr> <path>
//                      | save <pr> @<file> | show <pr> <step> | remark <pr> @<file> | review <pr> @<file>
// Every gh call runs through github-accounts.mjs, as the account chosen for the repository. Nothing
// is posted to GitHub and no branch is checked out: every gh call here only reads.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { runGh } from "./github-accounts.mjs";
import { appendRemark, mergeReview, nextRemarkId, updateRemarks } from "./remarks-store.mjs";

export { mergeReview, nextRemarkId };

const KINDS = ["Problem", "Question", "Suggestion"];
// A remark the person made in the walk, or one the pr-review skill proposed.
const FROM = ["person", "review"];
const COMMANDS = ["read", "diff", "issues", "file", "save", "show", "remark", "review"];
const USAGE = "usage: walkthrough.mjs read <pr> | diff <pr> [path] | issues <pr> | file <pr> <path> | save <pr> @<file> | show <pr> <step> | remark <pr> @<file> | review <pr> @<file>";
const filled = (v) => typeof v === "string" && v.trim() !== "";
const list = (ranges) => ranges.map(([a, b]) => `${a}-${b}`).join(", ") || "none";
const sideOf = ({ side }) => (side === "old" ? "old" : "new");
const slashed = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");

export function parsePr(text, currentRepository) {
  const name = "([\\w.-]+/[\\w.-]+)";
  const full = new RegExp(`^(?:https://github\\.com/)?${name}(?:/pull/|#)(\\d+)(?:[/?#].*)?$`).exec(text ?? "");
  if (full) return { repository: full[1], number: Number(full[2]) };
  const bare = /^#?(\d+)$/.exec(text ?? "");
  if (bare) return { repository: currentRepository(), number: Number(bare[1]) };
  throw new Error(`not a pull request: ${text ?? "(none given)"}`);
}

// owner/name of a github.com remote URL, https or ssh; null for any other.
export function repositoryOfRemote(url) {
  const m = /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(String(url ?? "").trim());
  return m ? m[1] : null;
}

// Where the herdr tabs read a pull request's walkthrough and remarks: under the herdr app home,
// $HERDR_APP_HOME when set, else ~/.config/herdr-app.
export function reviewsFolder({ repository, number }, { env = process.env, home = os.homedir() } = {}) {
  const appHome = env.HERDR_APP_HOME ? slashed(env.HERDR_APP_HOME) : `${slashed(home)}/.config/herdr-app`;
  return path.join(appHome, "backlog", "reviews", repository.replace("/", "__").toLowerCase(), String(number));
}

// The hunks of a patch, each with its lines in the new and the old file, null for a side without any.
export function hunksOf(patch) {
  return [...(patch ?? "").matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)].map((m) => {
    const range = (start, count = "1") => (+count ? [+start, +start + +count - 1] : null);
    return { new: range(m[3], m[4]), old: range(m[1], m[2]) };
  });
}

// The diff lines a step covers. Lines of the other side come along where they stand between
// them, so a replaced line shows what it was and what it became.
export function stepLines(patch, { start, end, side }) {
  const lines = [];
  let before = 0, after = 0;
  for (const line of (patch ?? "").split("\n")) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
    if (hunk) { before = +hunk[1]; after = +hunk[2]; continue; }
    const mark = line[0];
    if (mark === "\\") continue;
    const inside = side === "old"
      ? (mark === "+" ? before > start && before <= end + 1 : before >= start && before <= end)
      : after >= start && after <= end;
    if (inside) lines.push(line);
    if (mark !== "+") before++;
    if (mark !== "-") after++;
  }
  return lines;
}

export const filesOf = (rows) => rows.map((r) => ({
  file: r.filename, status: r.status, additions: r.additions, deletions: r.deletions,
  ...(r.previous_filename ? { was: r.previous_filename } : {}),
  hunks: hunksOf(r.patch),
  // GitHub leaves the patch out of a binary or very large file, so its lines cannot be checked.
  ...(r.patch === undefined && r.additions + r.deletions > 0 ? { unchecked: true } : {}),
}));

// The pull request's diff, put together from its file list, which GitHub answers past the 300
// files its diff endpoint refuses. A file whose patch GitHub leaves out says so.
export function diffText(rows) {
  return rows.map((r) => {
    const was = r.previous_filename ?? r.filename;
    const head = [`diff --git a/${was} b/${r.filename}`];
    if (r.status === "added") head.push("new file", "--- /dev/null", `+++ b/${r.filename}`);
    else if (r.status === "removed") head.push("deleted file", `--- a/${was}`, "+++ /dev/null");
    else head.push(...(r.previous_filename ? [`rename from ${was}`, `rename to ${r.filename}`] : []), `--- a/${was}`, `+++ b/${r.filename}`);
    if (r.patch === undefined) head.push(r.additions + r.deletions > 0 ? "(no patch: binary or too large for GitHub to show)" : "(no lines changed)");
    else head.push(r.patch.replace(/\n$/, ""));
    return head.join("\n");
  }).join("\n") + "\n";
}

// A file's text with each line numbered, as start and end are read off it.
export function numbered(text) {
  const lines = String(text ?? "").replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
  const width = String(lines.length).length;
  return lines.map((line, n) => `${String(n + 1).padStart(width)}  ${line}`).join("\n") + "\n";
}

function placeProblem(files, { file, start, end, side }, where) {
  const changed = files.find((f) => f.file === file);
  if (!changed) return `${where}: ${file} is not changed by this pull request`;
  if (side !== undefined && side !== "old" && side !== "new") return `${where}: side is "old" or "new"`;
  if (changed.unchecked) return null;
  const ranges = changed.hunks.map((h) => h[sideOf({ side })]).filter(Boolean);
  if (start === undefined && end === undefined) {
    return changed.hunks.length ? `${where}: give start and end for ${file}` : null;
  }
  if (!Number.isInteger(start) || !Number.isInteger(end) || start > end) return `${where}: start and end are line numbers, start first`;
  return ranges.some(([a, b]) => start >= a && end <= b) ? null
    : `${where}: ${file}:${start}-${end} is outside one hunk (${sideOf({ side })} side: ${list(ranges)})`;
}

// A rest entry names a file, or a folder ending in "/" with every file below it.
const covers = (entry, file) => entry === file || (filled(entry) && entry.endsWith("/") && file.startsWith(entry));

export function walkthroughProblems(walk, files) {
  if (!walk || typeof walk !== "object" || Array.isArray(walk)) return ["the walkthrough is not a JSON object"];
  const problems = [];
  if (!filled(walk.gist)) problems.push("gist is empty");
  const steps = Array.isArray(walk.steps) ? walk.steps : [], rest = Array.isArray(walk.rest) ? walk.rest : [];
  if (!steps.length) problems.push("there are no steps");
  steps.forEach((s, n) => {
    for (const key of ["title", "text"]) if (!filled(s?.[key])) problems.push(`step ${n + 1}: ${key} is empty`);
    const problem = placeProblem(files, s ?? {}, `step ${n + 1}`);
    if (problem) problems.push(problem);
  });
  rest.forEach((r, n) => {
    if (!files.some((f) => covers(r?.file, f.file))) problems.push(`rest ${n + 1}: ${r?.file} is not changed by this pull request`);
    if (!filled(r?.why)) problems.push(`rest ${n + 1}: why is empty`);
  });
  const shown = (f) => steps.some((s) => s?.file === f.file) || rest.some((r) => covers(r?.file, f.file));
  for (const f of files) {
    if (!shown(f)) { problems.push(`${f.file} is in no step and not in rest`); continue; }
    if (rest.some((r) => covers(r?.file, f.file))) continue;
    const skipped = f.hunks.filter((h) => !steps.some((s) => {
      const range = h[sideOf(s ?? {})];
      return s?.file === f.file && range && s.start <= range[1] && s.end >= range[0];
    }));
    if (skipped.length) problems.push(`${f.file}: no step shows ${list(skipped.map((h) => h.new ?? h.old))}; add a step, or a rest entry for the file saying what they are`);
  }
  return problems;
}

export function remarkProblems(remark, files) {
  const problems = [];
  if (!KINDS.includes(remark?.kind)) problems.push(`kind is one of ${KINDS.join(", ")}`);
  if (!filled(remark?.text)) problems.push("text is empty");
  if (remark?.from !== undefined && !FROM.includes(remark.from)) problems.push(`from is one of ${FROM.join(", ")}`);
  const { file, line, side } = remark ?? {};
  // No line is a remark on the whole file, which GitHub takes too.
  const problem = line === undefined
    ? (files.some((f) => f.file === file) ? null : `${file} is not changed by this pull request`)
    : placeProblem(files, { file, start: line, end: line, side }, "remark");
  if (problem) problems.push(problem);
  return problems;
}

// A review's remarks, each checked as a remark and each on a line of the diff.
export function reviewProblems(review, files) {
  if (!Array.isArray(review?.remarks)) return ["remarks is a list, empty when the review found nothing"];
  return review.remarks.flatMap((r, n) => [
    ...remarkProblems({ ...r, from: undefined }, files),
    ...(r?.line === undefined ? ["give the line inside the diff"] : []),
  ].map((p) => `remark ${n + 1}: ${p.replace(/^remark: /, "")}`));
}

// How many undecided remarks of each kind wait in the Remarks tab.
export const waitingByKind = (remarks) => Object.fromEntries(KINDS.map((k) =>
  [k, remarks.filter((r) => r?.kind === k && (r.decision ?? null) === null).length]));

// Only GraphQL says whether a line thread is resolved; the REST comments list does not. A query,
// so it reads like every other call here.
const THREADS_QUERY = "query($owner: String!, $name: String!, $number: Int!, $after: String) { repository(owner: $owner, name: $name) { pullRequest(number: $number) { reviewThreads(first: 100, after: $after) { pageInfo { hasNextPage endCursor } nodes { isResolved isOutdated path line originalLine comments(first: 100) { nodes { author { login } createdAt body } } } } } } }";

// The line threads of a `reviewThreads` page, each with its comments in order. `line` is the
// line the thread stood on when its code has since changed (`outdated`).
export const threadsOf = (nodes) => (nodes ?? []).map((t) => ({
  file: t.path, line: t.line ?? t.originalLine, resolved: t.isResolved === true, outdated: t.isOutdated === true,
  comments: (t.comments?.nodes ?? []).map((c) => ({ author: c.author?.login, at: c.createdAt, body: c.body })),
}));

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, ""));
const readIf = (file) => (fs.existsSync(file) ? readJson(file) : null);
function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // Written beside and renamed, so a menu that polls never reads half a file.
  fs.writeFileSync(`${file}.tmp`, `${JSON.stringify(value, null, 2)}\n`);
  fs.renameSync(`${file}.tmp`, file);
}

// The checkout's own github.com repository, from its origin remote: no gh call, so no account.
function originRepository() {
  let url = "";
  try {
    url = execFileSync("git", ["remote", "get-url", "origin"], { encoding: "utf8", timeout: 10_000, stdio: ["ignore", "pipe", "pipe"] });
  } catch {}
  const repository = repositoryOfRemote(url);
  if (!repository) throw new Error("this folder's origin is no github.com repository: name the pull request as owner/name#number");
  return repository;
}

// gh for a repository as its chosen account, answering stdout; a failure throws runGh's error.
const ghFor = (run) => async (repository, ...args) => {
  const r = await run(repository, args);
  if (!r.ok) throw new Error(r.error);
  return r.stdout;
};

// `deps`: gh(repository, args) → runGh's answer, currentRepository() → owner/name, env, home.
export async function main([command, target, source], deps = {}) {
  if (!COMMANDS.includes(command)) throw new Error(USAGE);
  const gh = ghFor(deps.gh ?? runGh);
  const json = async (...a) => JSON.parse(await gh(...a));
  const pr = parsePr(target, deps.currentRepository ?? originRepository);
  const folder = reviewsFolder(pr, { env: deps.env ?? process.env, home: deps.home ?? os.homedir() });
  const walkFile = path.join(folder, "walkthrough.json"), remarksFile = path.join(folder, "remarks.json");
  const reviewFile = path.join(folder, "review.json");
  const view = (fields) => json(pr.repository, "pr", "view", String(pr.number), "-R", pr.repository, "--json", fields);
  const filesRows = async () => (await json(pr.repository, "api", `repos/${pr.repository}/pulls/${pr.number}/files?per_page=100`, "--paginate", "--slurp")).flat();

  if (command === "diff") {
    const rows = await filesRows();
    const wanted = source?.replace(/\\/g, "/");
    const only = wanted === undefined ? rows : rows.filter((r) => r.filename === wanted || r.previous_filename === wanted);
    if (!only.length) throw new Error(`${source} is not changed by this pull request`);
    return { text: diffText(only) };
  }
  if (command === "file") {
    if (!filled(source)) throw new Error("file takes <path>");
    const { headRefOid } = await view("headRefOid");
    const encoded = source.replace(/\\/g, "/").split("/").map(encodeURIComponent).join("/");
    const text = await gh(pr.repository, "api", "-H", "Accept: application/vnd.github.raw", `repos/${pr.repository}/contents/${encoded}?ref=${headRefOid}`);
    return { text: numbered(text) };
  }
  if (command === "issues") {
    const facts = await view("closingIssuesReferences,comments,reviews");
    const issues = [];
    for (const ref of facts.closingIssuesReferences ?? []) {
      const repository = ref.repository ? `${ref.repository.owner.login}/${ref.repository.name}` : pr.repository;
      const i = await json(repository, "issue", "view", String(ref.number), "-R", repository, "--json", "url,title,state,body,comments");
      issues.push({ url: i.url, title: i.title, state: i.state, body: i.body,
        comments: (i.comments ?? []).map((c) => ({ author: c.author?.login, at: c.createdAt, body: c.body })) });
    }
    const [owner, name] = pr.repository.split("/");
    const threads = [];
    for (let after = null, more = true; more;) {
      const answer = await json(pr.repository, "api", "graphql", "-f", `query=${THREADS_QUERY}`,
        "-f", `owner=${owner}`, "-f", `name=${name}`, "-F", `number=${pr.number}`, ...(after ? ["-f", `after=${after}`] : []));
      const page = answer.data?.repository?.pullRequest?.reviewThreads;
      threads.push(...threadsOf(page?.nodes));
      after = page?.pageInfo?.endCursor ?? null;
      more = page?.pageInfo?.hasNextPage === true && after !== null;
    }
    return {
      issues,
      comments: (facts.comments ?? []).map((c) => ({ author: c.author?.login, at: c.createdAt, body: c.body })),
      reviews: (facts.reviews ?? []).filter((r) => filled(r.body)).map((r) => ({ author: r.author?.login, state: r.state, at: r.submittedAt, body: r.body })),
      threads,
    };
  }

  const facts = await view("title,body,url,author,state,isDraft,baseRefName,headRefName,headRefOid,closingIssuesReferences,commits");
  const rows = await filesRows();
  const files = filesOf(rows), head = facts.headRefOid;
  const linesOf = (step) => stepLines(rows.find((r) => r.filename === step.file)?.patch, step);

  if (command === "read") {
    const saved = readIf(walkFile), ran = readIf(reviewFile);
    return { ...pr, title: facts.title, description: facts.body, url: facts.url, author: facts.author.login, state: facts.state,
      draft: facts.isDraft, base: facts.baseRefName, branch: facts.headRefName, head,
      issues: facts.closingIssuesReferences.map((i) => i.url),
      commits: facts.commits.map((c) => [c.messageHeadline, c.messageBody].filter(Boolean).join("\n\n")), files,
      saved: !saved ? "none" : saved.head === head ? "current" : "outdated", ...(saved?.head === head ? { walkthrough: saved } : {}),
      reviewed: !ran ? "none" : ran.head === head ? "current" : "outdated" };
  }
  if (command === "show") {
    const saved = readIf(walkFile);
    if (saved?.head !== head) throw new Error(saved ? "the saved walkthrough is for an older commit: write a new one" : "no walkthrough is saved");
    const step = saved.steps[Number(source) - 1];
    if (!step) throw new Error(`there is no step ${source}: the walkthrough has ${saved.steps.length}`);
    return { step: Number(source), of: saved.steps.length, ...step, diff: linesOf(step) };
  }
  if (!source?.startsWith("@")) throw new Error(`${command} takes @<file>`);
  const given = readJson(source.slice(1));
  if (command === "save") {
    if (given?.head !== head) throw new Error(`head moved: the walkthrough is for ${given?.head}, the pull request is at ${head}`);
    const problems = walkthroughProblems(given, files);
    if (problems.length) throw new Error(problems.join("\n"));
    writeJson(walkFile, { ...pr, head, writtenAt: new Date().toISOString(), gist: given.gist, steps: given.steps, rest: given.rest ?? [] });
    const steps = given.steps.map((s, n) => {
      const lines = linesOf(s);
      return { step: n + 1, title: s.title, first: lines[0] ?? null, last: lines.at(-1) ?? null };
    });
    return { saved: walkFile, steps };
  }
  if (command === "review") {
    if (given?.head !== head) throw new Error(`head moved: the review is for ${given?.head}, the pull request is at ${head}`);
    const problems = reviewProblems(given, files);
    if (problems.length) throw new Error(problems.join("\n"));
    // Through the shared store: a decision the person saves meanwhile is kept.
    const remarks = updateRemarks(remarksFile, (now) => mergeReview(now, given.remarks, head));
    // That a review ran, for this head commit, also when it found nothing.
    writeJson(reviewFile, { ...pr, head, ranAt: new Date().toISOString(), remarks: given.remarks.length });
    return { saved: remarksFile, drafted: given.remarks.length, waiting: waitingByKind(remarks) };
  }
  const problems = remarkProblems(given, files);
  if (problems.length) throw new Error(problems.join("\n"));
  const { kind, file, line, side, text, from = "person" } = given;
  const remarks = updateRemarks(remarksFile, (now) => appendRemark(now, { head, from, decision: null, kind, file, line, side, text }));
  return { saved: remarksFile, id: remarks.at(-1).id, remarks: remarks.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  try {
    const answer = await main(process.argv.slice(2));
    // diff and file answer text, read as it is; every other command answers JSON.
    process.stdout.write(typeof answer.text === "string" && Object.keys(answer).length === 1 ? answer.text : `${JSON.stringify(answer, null, 2)}\n`);
  } catch (error) {
    // A bug in this script shows its stack, which the plugin's tool-failure hook looks for.
    const bug = ["TypeError", "ReferenceError", "RangeError"].includes(error.name);
    console.error(error.stderr?.toString().trim() || (bug ? error.stack : error.message));
    process.exitCode = 1;
  }
}
