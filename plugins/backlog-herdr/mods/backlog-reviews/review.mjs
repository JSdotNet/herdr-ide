// review.mjs: one pull request's page — what its Overview shows, read through gh, and its head fetched
// into the registered clone for the Changes tab — as one JSON document.
//
//   node review.mjs --repository <owner/name> --number <n> [--clone <dir>] [--app-home <dir>]
//                   [--remote <url>] [--now <ms>]
//
//   --repository  the pull request's repository, as Backlog names it.
//   --number      the pull request's number.
//   --clone       the repository's clone folder Backlog keeps (list_repositories' cloneDirectory).
//                 Left out: the overview is read and the Changes tab says the repository has to be
//                 cloned.
//   --app-home    herdr's app home, for the account per repository (backlog/github-accounts.json).
//                 Default: $HERDR_APP_HOME, else <home>/.config/herdr-app.
//   --no-backlog  Backlog could not be asked for the clone folder: Changes says so.
//   --remote      where the head is fetched from. Default: https://github.com/<owner/name>.git (tests
//                 point it at a local repository).
//   --now         the time ages are counted from (tests).
//
// The overview is one `gh api graphql` call, as the GitHub account chosen for the repository
// (./github-accounts.mjs runGh, never `gh auth switch`). The fetch is one `git fetch` in the clone,
// of `refs/pull/<n>/head` into REVIEW_REF and the base branch into BASE_REF, as the same account: its
// token goes to that one git process as an HTTP header through git's environment (GIT_CONFIG_*), never
// in an argument, a file or the clone's config. The fetch writes those two refs and objects only:
// never the working tree, a branch, the index, FETCH_HEAD or a tag. Prints the document on stdout;
// exit 1 only for arguments it cannot use.
//
// The document (v 1):
//   { v, repository, number, readAt, error, pr, changes }
//   pr       null when GitHub could not be read (`error` says why), else
//            { title, url, author, head, about, base, checks: { total, failing, pending }, reviewers:
//              [{ login, state }], since: { reviewed, commits, rewritten }, viewer, account }
//            head      the head commit GitHub reports, what a stored walkthrough is compared with
//            about     the description's first paragraph, as plain text
//            reviewers the others' latest reviews and the open requests (state REQUESTED)
//            since     reviewed false when the viewer has not reviewed it; else the commits after the
//                      reviewed one, `rewritten` when that commit is no longer on the branch
//            account   the login chosen for the repository, null for gh's active account
//   changes  { state: "ready", root, head, headSha, base, baseName, files } | { state: "no-clone" } |
//            { state: "failed", error }

import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { choiceFor, choicesFrom, githubAccountsPath, isRepository, runGh, withoutTokens } from "./github-accounts.mjs";

export const VERSION = 1;
export const GH_CALL_MS = 30_000;
export const FETCH_MS = 300_000;
export const GITHUB_HOST = "github.com";
export const REVIEW_REF = (number) => `refs/backlog/reviews/${number}`;
export const BASE_REF = (number) => `refs/backlog/review-bases/${number}`;
// The longest description paragraph kept: the page shows a gist, GitHub the rest.
export const ABOUT_MAX = 600;

export const QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  viewer { login }
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      number title url body createdAt baseRefName headRefOid
      author { login }
      commits(last: 100) { nodes { commit { oid statusCheckRollup { contexts(first: 100) { nodes {
        __typename ... on CheckRun { status conclusion } ... on StatusContext { state }
      } } } } } }
      latestReviews(first: 50) { nodes { author { login } state submittedAt commit { oid } } }
      reviewRequests(first: 50) { nodes { requestedReviewer { __typename ... on User { login } ... on Team { slug } } } }
    }
  }
}`;

const same = (a, b) => typeof a === "string" && typeof b === "string" && a.toLowerCase() === b.toLowerCase();
const slashed = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
const firstLine = (text) => String(text ?? "").split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? "";

// The gh arguments that read one pull request.
export function queryArgs(repository, number) {
  const [owner, name] = repository.split("/");
  return ["api", "graphql", "-f", `query=${QUERY}`, "-f", `owner=${owner}`, "-f", `name=${name}`, "-F", `number=${number}`];
}

// The description's first paragraph as plain text: HTML comments (a template's hints) and blank
// lines before it dropped, Markdown heading lines too ("## What changed" is no gist), its lines joined,
// cut at ABOUT_MAX. Nothing in it is rendered or followed.
const HEADING = /^#{1,6}(\s|$)/;
export function aboutOf(body) {
  const text = String(body ?? "").replace(/\r\n?/g, "\n").replace(/<!--[\s\S]*?(-->|$)/g, "");
  const paragraph = text.split(/\n\s*\n/)
    .map((p) => p.split("\n").map((l) => l.trim()).filter((l) => l && !HEADING.test(l)).join(" ")).find(Boolean) ?? "";
  return paragraph.length > ABOUT_MAX ? `${paragraph.slice(0, ABOUT_MAX - 1).trimEnd()}…` : paragraph;
}

const FAILED_RUNS = new Set(["FAILURE", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED", "STARTUP_FAILURE"]);

// The head commit's checks: how many, how many failed, how many still run.
export function checksOf(pr) {
  const nodes = pr?.commits?.nodes?.at(-1)?.commit?.statusCheckRollup?.contexts?.nodes ?? [];
  let failing = 0;
  let pending = 0;
  for (const c of nodes) {
    if (c?.__typename === "CheckRun") {
      if (c.status !== "COMPLETED") pending++;
      else if (FAILED_RUNS.has(c.conclusion)) failing++;
    } else if (c?.__typename === "StatusContext") {
      if (c.state === "PENDING" || c.state === "EXPECTED") pending++;
      else if (c.state === "FAILURE" || c.state === "ERROR") failing++;
    }
  }
  return { total: nodes.filter((c) => c?.__typename === "CheckRun" || c?.__typename === "StatusContext").length, failing, pending };
}

// The other reviewers: each one's latest review but the viewer's, then each open request but the
// viewer's, a team by its slug.
export function reviewersOf(pr, viewer) {
  const out = [];
  for (const r of pr?.latestReviews?.nodes ?? []) {
    const login = r?.author?.login;
    if (!login || same(login, viewer) || r.state === "PENDING") continue;
    out.push({ login, state: r.state });
  }
  for (const q of pr?.reviewRequests?.nodes ?? []) {
    const who = q?.requestedReviewer;
    const login = who?.__typename === "Team" ? who.slug : who?.login;
    if (!login || (who?.__typename !== "Team" && same(login, viewer)) || out.some((o) => same(o.login, login))) continue;
    out.push({ login, state: "REQUESTED", team: who?.__typename === "Team" });
  }
  return out;
}

// What changed since the viewer's last review: { reviewed, commits, rewritten }.
export function sinceOf(pr, viewer) {
  const mine = (pr?.latestReviews?.nodes ?? []).find((r) => same(r?.author?.login, viewer) && r.state !== "PENDING");
  if (!mine) return { reviewed: false, commits: 0, rewritten: false };
  const oids = (pr?.commits?.nodes ?? []).map((n) => n?.commit?.oid).filter(Boolean);
  const head = pr?.headRefOid ?? oids.at(-1) ?? null;
  const at = mine.commit?.oid ?? null;
  if (!at || at === head) return { reviewed: true, commits: 0, rewritten: false };
  const index = oids.indexOf(at);
  // Only the last 100 commits are read: a full page without the reviewed one is "more", not a rewrite.
  if (index < 0 && oids.length >= 100) return { reviewed: true, commits: oids.length, rewritten: false, more: true };
  if (index < 0) return { reviewed: true, commits: 0, rewritten: true };
  return { reviewed: true, commits: oids.length - 1 - index, rewritten: false };
}

// The overview from a gh api graphql answer: { pr, error }.
export function overviewOf(stdout, account) {
  let json = null;
  try {
    json = JSON.parse(String(stdout ?? ""));
  } catch {
    return { pr: null, error: "gh answered something that is not JSON" };
  }
  const pr = json?.data?.repository?.pullRequest;
  if (!pr) return { pr: null, error: (json?.errors ?? []).map((e) => e?.message).find(Boolean) ?? "GitHub answered no pull request" };
  const viewer = json.data.viewer?.login ?? null;
  return {
    error: null,
    pr: {
      title: String(pr.title ?? ""), url: String(pr.url ?? ""), author: pr.author?.login ?? null, head: pr.headRefOid ?? null,
      createdAt: Date.parse(pr.createdAt ?? "") || null,
      about: aboutOf(pr.body), base: pr.baseRefName ?? null, checks: checksOf(pr),
      reviewers: reviewersOf(pr, viewer), since: sinceOf(pr, viewer), viewer, account: account ?? null,
    },
  };
}

// The git arguments that fetch the head and the base into the review refs, from `remote`.
export function fetchArgs(remote, number, base) {
  const specs = [`+refs/pull/${number}/head:${REVIEW_REF(number)}`];
  if (base) specs.push(`+refs/heads/${base}:${BASE_REF(number)}`);
  return ["-c", "gc.auto=0", "fetch", "--no-tags", "--no-write-fetch-head", "--no-recurse-submodules", "--quiet", "--end-of-options", remote, ...specs];
}

// The environment that hands git `token` for github.com, as an HTTP header in GIT_CONFIG_* — never in
// an argument, which another process can read, or in the clone's config.
export function tokenEnv(base, token) {
  const env = { ...base, GIT_TERMINAL_PROMPT: "0" };
  if (!token) return env;
  const n = Number.isInteger(Number(env.GIT_CONFIG_COUNT)) ? Number(env.GIT_CONFIG_COUNT) : 0;
  const header = Buffer.from(`x-access-token:${token}`, "utf8").toString("base64");
  env.GIT_CONFIG_COUNT = String(n + 1);
  env[`GIT_CONFIG_KEY_${n}`] = `http.https://${GITHUB_HOST}/.extraheader`;
  env[`GIT_CONFIG_VALUE_${n}`] = `AUTHORIZATION: basic ${header}`;
  return env;
}

// The token of the account chosen for `repository`, else of gh's active account; null when gh has
// none (a public repository still fetches).
export async function tokenFor(repository, { appHome, readText, run, env }) {
  const login = choiceFor(choicesFrom(await Promise.resolve(readText(githubAccountsPath(appHome))).catch(() => null)), repository);
  const args = ["auth", "token", "--hostname", GITHUB_HOST, ...(login ? ["--user", login] : [])];
  const r = await run("gh", args, { env }).catch(() => null);
  return r && r.code === 0 ? firstLine(r.stdout) || null : null;
}

// Fetches the pull request into the clone and counts its files against the base. `deps`: run(command,
// args, { cwd, env, timeout }), token (or null), env.
export async function fetchInto(clone, { repository, number, base, remote }, deps) {
  const git = (args, extra = {}) => deps.run("git", args, { cwd: clone, env: deps.env, ...extra });
  const top = await git(["rev-parse", "--show-toplevel"]);
  if (top.code !== 0) return { state: "failed", error: `${clone} is not a git checkout of ${repository}` };
  const root = slashed(firstLine(top.stdout));
  const fetched = await git(fetchArgs(remote, number, base), { env: tokenEnv(deps.env, deps.token), timeout: FETCH_MS });
  if (fetched.code !== 0) {
    const why = withoutTokens(firstLine(fetched.stderr), deps.token ? [deps.token] : []) || `exit ${fetched.code}`;
    return { state: "failed", error: `The pull request could not be fetched into ${root}: ${why}` };
  }
  const head = REVIEW_REF(number);
  const against = base ? BASE_REF(number) : null;
  let files = null;
  if (against) {
    const fork = await git(["merge-base", against, head]);
    const names = fork.code === 0 ? await git(["diff", "--no-ext-diff", "--name-only", "-z", firstLine(fork.stdout), head, "--"]) : null;
    if (names?.code === 0) files = names.stdout.split("\0").filter(Boolean).length;
  }
  const tip = await git(["rev-parse", "-q", "--verify", `${head}^{commit}`]);
  const headSha = tip.code === 0 ? firstLine(tip.stdout) : null;
  return { state: against ? "ready" : "failed", root, head, headSha, base: against, baseName: base, files,
    ...(against ? {} : { error: "GitHub named no base branch for this pull request" }) };
}

// Reads the overview, then fetches. `deps`: runGh(repository, args), run, readText, appHome, env.
// `clone` false: Backlog could not be asked for the clone folder, which is a failure, not "no clone".
export async function collect({ repository, number, clone = null, remote = null, now = Date.now() }, deps) {
  const r = await deps.runGh(repository, queryArgs(repository, number)).catch((e) => ({ ok: false, error: String(e?.message ?? e) }));
  const parsed = overviewOf(r.stdout, r.account ?? null);
  const error = parsed.pr ? null : r.ok ? parsed.error : (r.error ?? parsed.error);
  let changes = clone === false
    ? { state: "failed", error: "Backlog could not be asked for this repository's clone folder: is the app running?" }
    : { state: "no-clone" };
  if (typeof clone === "string" && clone) {
    const token = await tokenFor(repository, deps);
    changes = await fetchInto(clone, {
      repository, number, base: parsed.pr?.base ?? null,
      remote: remote ?? `https://${GITHUB_HOST}/${repository}.git`,
    }, { run: deps.run, env: deps.env, token });
  }
  return { v: VERSION, repository, number, readAt: now, error, pr: parsed.pr, changes };
}

function argsOf(argv) {
  const out = {};
  const flags = ["--repository", "--number", "--clone", "--app-home", "--remote", "--now"];
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === "--no-backlog") { out["no-backlog"] = true; continue; }
    const value = argv[i + 1];
    if (!flags.includes(flag) || value === undefined) throw new Error(`Unknown or empty flag ${flag}.`);
    out[flag.slice(2)] = value;
    i++;
  }
  if (!isRepository(out.repository)) throw new Error(`--repository ${out.repository} is no owner/name.`);
  out.number = Number(out.number);
  if (!Number.isInteger(out.number) || out.number <= 0) throw new Error("--number is no pull request number.");
  if (out.now !== undefined) out.now = Number(out.now);
  return out;
}

async function main() {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const { execFile } = await import("node:child_process");
  let args;
  try {
    args = argsOf(process.argv.slice(2));
  } catch (e) {
    process.stderr.write(`${e.message}\n`);
    process.exit(1);
  }
  const appHome = slashed(args["app-home"] ?? process.env.HERDR_APP_HOME ?? `${os.homedir()}/.config/herdr-app`);
  const run = (command, list, { cwd, env, timeout } = {}) => new Promise((resolve) => {
    execFile(command, list, { cwd, env: env ?? process.env, windowsHide: true, timeout: timeout ?? GH_CALL_MS, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      resolve({ code: error ? (typeof error.code === "number" ? error.code : null) : 0, stdout: String(stdout ?? ""), stderr: String(stderr ?? "") || String(error?.message ?? "") });
    });
  });
  const readText = (path) => fs.readFile(path, "utf8").catch(() => null);
  const doc = await collect(
    { repository: args.repository, number: args.number, clone: args["no-backlog"] ? false : args.clone ?? null, remote: args.remote ?? null, now: args.now ?? Date.now() },
    { run, readText, appHome, env: process.env, runGh: (repository, list) => runGh(repository, list, { appHome, run, readText }) },
  );
  process.stdout.write(`${JSON.stringify(doc)}\n`);
}

// Run as a script, not imported by its tests.
const invoked = process.argv[1] ? slashed(resolve(process.argv[1])).toLowerCase() : "";
if (invoked && slashed(fileURLToPath(import.meta.url)).toLowerCase() === invoked) await main();
