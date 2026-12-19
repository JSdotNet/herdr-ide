// reviews.mjs: the team's open pull requests in Backlog's repositories, read through gh, as one JSON
// document — what the Menu's Reviews mode lists and the top bar publishes as backlog.reviews.
//
//   node reviews.mjs [--app-home <dir>] [--repositories <json>] [--only <owner/name>] [--now <ms>]
//
//   --app-home      herdr's app home: the account per repository (backlog/github-accounts.json) and
//                   where the last answer is kept (backlog/reviews.json). Default: $HERDR_APP_HOME,
//                   else <home>/.config/herdr-app.
//   --repositories  Backlog's repositories that are not archived, as list_repositories answered them
//                   ([{ repository, alias }]). Left out while Backlog cannot be read: the kept list
//                   is read again, so the mode works while Backlog is closed.
//   --only          read this one repository (its group's Try again) and keep the others as kept.
//   --now           the time ages are counted from (tests).
//
// Each repository is read with `gh api graphql`, as the GitHub account the Backlog settings dialog
// chose for it (./github-accounts.mjs runGh, never `gh auth switch`): one call while it has at most
// 100 open pull requests and 100 that ask for the viewer, else one call a page, each under
// GH_CALL_MS, up to PAGES pages of either. A list cut short would be wrong, not only short: a pull
// request past the first 100 requests would stand in place 3. A repository that cannot be read, on
// any page, keeps its last rows and says why; the others are unaffected. Prints the document on
// stdout and keeps it on disk; exit 1 only for arguments it cannot use.
//
// The document (v 1):
//   { v, readAt, count, error, projects: [{ repository, alias, readAt, error, rows: [row], cut? }] }
//   row: { number, title, url, author, place, since, checksFailing }
//   author the login, or DELETED_AUTHOR where the account is gone
//   cut    true when the repository has more than was read (the PAGES bound, or GitHub's search
//          handing out fewer hits than it counted); left out otherwise
//   place  1 your review is requested, by name or through a team (review-requested:@me)
//          2 new commits since your last review
//          3 nobody asked you and you have not reviewed it
//          4 you commented or asked for changes, and nothing is new
//          5 you approved it, and nothing is new
//   since  when the place began (ms): the request, the newest commit, the opening, your review;
//          rows are ordered by place, then longest waiting first
//   count  places 1 and 2 over every project: what waits on you
//   error  set when gh answered for no repository at all; null otherwise
//
// Listed: open pull requests that are not drafts, by someone else — not a bot, not the account the
// repository is read as and not any account gh is signed in with.

import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { accountsFromStatus, isRepository, runGh } from "./github-accounts.mjs";

export const REVIEWS_FILE = "backlog/reviews.json";
export const GH_CALL_MS = 30_000;
export const VERSION = 1;
// The pages read of each connection, 100 a page; GitHub's search hands out 1000 hits at most.
export const PAGES = 10;
// The author of a pull request whose account is gone (GitHub answers no author).
export const DELETED_AUTHOR = "deleted account";
export const PLACES = Object.freeze({ ASKED: 1, CHANGED: 2, OPEN: 3, AUTHOR: 4, APPROVED: 5 });
// What waits on the person: the switcher's, the rail's and each group's count.
export const forYou = (row) => row?.place === PLACES.ASKED || row?.place === PLACES.CHANGED;

const PULL_REQUEST = `number title url isDraft createdAt headRefOid
        author { login __typename }
        commits(last: 1) { nodes { commit { oid committedDate statusCheckRollup { state } } } }
        reviews(last: 100) { nodes { author { login } state submittedAt commit { oid } } }
        timelineItems(itemTypes: [REVIEW_REQUESTED_EVENT], last: 20) {
          nodes { ... on ReviewRequestedEvent { createdAt requestedReviewer { __typename ... on User { login } ... on Team { slug } } } }
        }`;

// The query of one page: the open pull requests (`prs`) and the ones that ask for the viewer
// (`asked`), each from its cursor when one is given. Only the connections still being read are
// asked for, and only the variables the query uses are declared, which GraphQL requires.
export function queryOf({ prs = true, asked = true, prsAfter = null, askedAfter = null } = {}) {
  const variables = ["$owner: String!", "$name: String!"];
  if (asked) variables.push("$q: String!");
  if (prs && prsAfter) variables.push("$prsAfter: String!");
  if (asked && askedAfter) variables.push("$askedAfter: String!");
  const search = `search(query: $q, type: ISSUE, first: 100${askedAfter ? ", after: $askedAfter" : ""}) { issueCount pageInfo { hasNextPage endCursor } nodes { ... on PullRequest { number } } }`;
  const pullRequests = `pullRequests(states: OPEN, first: 100${prsAfter ? ", after: $prsAfter" : ""}, orderBy: { field: CREATED_AT, direction: ASC }) {
      pageInfo { hasNextPage endCursor }
      nodes {
        ${PULL_REQUEST}
      }
    }`;
  return `query(${variables.join(", ")}) {
  viewer { login }
  ${asked ? search : ""}
  repository(owner: $owner, name: $name) {
    id
    ${prs ? pullRequests : ""}
  }
}`;
}

export const QUERY = queryOf();

const slashed = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
const same = (a, b) => typeof a === "string" && typeof b === "string" && a.toLowerCase() === b.toLowerCase();
const time = (iso) => {
  const t = Date.parse(iso ?? "");
  return Number.isFinite(t) ? t : null;
};

export const reviewsPath = (appHome) => `${slashed(appHome)}/${REVIEWS_FILE}`;

// The gh arguments that read one page of a repository (`page` as queryOf takes it; the first page
// of both without it): its open pull requests and which ask for the viewer.
export function queryArgs(repository, page = {}) {
  const { prs = true, asked = true, prsAfter = null, askedAfter = null } = page;
  const [owner, name] = repository.split("/");
  const args = ["api", "graphql", "-f", `query=${queryOf({ prs, asked, prsAfter, askedAfter })}`, "-f", `owner=${owner}`, "-f", `name=${name}`];
  if (asked) args.push("-f", `q=repo:${repository} is:pr is:open review-requested:@me`);
  if (prs && prsAfter) args.push("-f", `prsAfter=${prsAfter}`);
  if (asked && askedAfter) args.push("-f", `askedAfter=${askedAfter}`);
  return args;
}

export const isBot = (author) => author?.__typename === "Bot" || /\[bot\]$/i.test(author?.login ?? "");

// One pull request's place for `viewer`, and since when: { place, since }.
export function placeOf(pr, viewer, requested) {
  const created = time(pr.createdAt) ?? 0;
  const mine = (pr.reviews?.nodes ?? [])
    .filter((r) => same(r?.author?.login, viewer) && r.state !== "PENDING" && time(r.submittedAt) !== null)
    .sort((a, b) => time(a.submittedAt) - time(b.submittedAt));
  const last = mine.at(-1) ?? null;
  if (requested) {
    const events = (pr.timelineItems?.nodes ?? []).filter((e) => time(e?.createdAt) !== null);
    const toMe = events.filter((e) => same(e.requestedReviewer?.login, viewer));
    const toTeam = events.filter((e) => e.requestedReviewer?.__typename === "Team");
    const asked = (toMe.length ? toMe : toTeam).map((e) => time(e.createdAt)).sort((a, b) => a - b).at(-1);
    return { place: PLACES.ASKED, since: asked ?? created };
  }
  if (!last) return { place: PLACES.OPEN, since: created };
  const reviewed = time(last.submittedAt);
  const head = pr.headRefOid ?? pr.commits?.nodes?.[0]?.commit?.oid ?? null;
  const committed = time(pr.commits?.nodes?.[0]?.commit?.committedDate);
  // The reviewed commit may be gone after a force-push: then a newer head commit is the change.
  const moved = last.commit?.oid ? head !== null && head !== last.commit.oid : committed !== null && committed > reviewed;
  if (moved) {
    // A rebase keeps old commit dates: the change is never older than the review it follows.
    return { place: PLACES.CHANGED, since: Math.max(committed ?? reviewed, reviewed) };
  }
  return { place: last.state === "APPROVED" ? PLACES.APPROVED : PLACES.AUTHOR, since: reviewed };
}

// Rows by place, then longest waiting first, then number.
export const byPlace = (a, b) => a.place - b.place || a.since - b.since || a.number - b.number;

// The rows of one repository's answer (`data` of gh api graphql, every page joined). `signedIn`:
// every login gh is signed in with; the viewer is left out too, whichever account it is. A pull
// request without an author — its account is gone — is someone else's, listed under DELETED_AUTHOR.
export function rowsFrom(data, signedIn = []) {
  const viewer = data?.viewer?.login ?? null;
  const asked = new Set((data?.search?.nodes ?? []).map((n) => n?.number).filter(Number.isInteger));
  const own = (login) => same(login, viewer) || signedIn.some((s) => same(s, login));
  const rows = [];
  for (const pr of data?.repository?.pullRequests?.nodes ?? []) {
    if (!pr || pr.isDraft || !Number.isInteger(pr.number)) continue;
    const author = pr.author?.login ? pr.author : null;
    if (author && (isBot(author) || own(author.login))) continue;
    const { place, since } = placeOf(pr, viewer, asked.has(pr.number));
    const rollup = pr.commits?.nodes?.[0]?.commit?.statusCheckRollup?.state ?? null;
    rows.push({
      number: pr.number, title: String(pr.title ?? ""), url: String(pr.url ?? ""), author: author?.login ?? DELETED_AUTHOR,
      place, since, checksFailing: rollup === "FAILURE" || rollup === "ERROR",
    });
  }
  return rows.sort(byPlace);
}

// The data of a gh api graphql answer, or why there is none.
export function answerOf(stdout) {
  let json = null;
  try {
    json = JSON.parse(String(stdout ?? ""));
  } catch {
    return { data: null, error: "gh answered something that is not JSON" };
  }
  if (!json?.data?.repository) {
    const why = (json?.errors ?? []).map((e) => e?.message).find(Boolean);
    return { data: null, error: why ?? "GitHub answered no repository" };
  }
  return { data: json.data, error: null };
}

// The kept document, or an empty one: unreadable text is nothing kept.
export function keptFrom(text) {
  try {
    const kept = JSON.parse(String(text ?? ""));
    if (kept?.v === VERSION && Array.isArray(kept.projects)) return kept;
  } catch {}
  return { v: VERSION, readAt: 0, count: 0, error: null, projects: [] };
}

// The repositories to read, [{ repository, alias }]: what Backlog answered, else what was kept.
export function repositoriesOf(given, kept) {
  const list = Array.isArray(given) ? given : (kept?.projects ?? []);
  const out = [];
  for (const r of list) {
    const repository = typeof r?.repository === "string" ? r.repository.trim() : "";
    if (!isRepository(repository) || out.some((o) => same(o.repository, repository))) continue;
    out.push({ repository, alias: typeof r.alias === "string" && r.alias.trim() ? r.alias.trim() : repository.split("/")[1] });
  }
  return out;
}

// Reads one repository to its end, a page a call: { data, cut, error }. `data` joins every page as
// one answer; `cut` says the PAGES bound was reached with more to read, or that the search counted
// more hits than it handed out. Any page that cannot be read fails the whole read: half a list
// would put pull requests in the wrong place.
export async function readRepository(repository, runGh) {
  const prs = { want: true, after: null, nodes: [], pages: 0 };
  const asked = { want: true, after: null, nodes: [], pages: 0, counted: 0 };
  let viewer = null;
  let cut = false;
  while (prs.want || asked.want) {
    const args = queryArgs(repository, { prs: prs.want, asked: asked.want, prsAfter: prs.after, askedAfter: asked.after });
    const r = await runGh(repository, args).catch((e) => ({ ok: false, error: String(e?.message ?? e) }));
    // gh exits 1 when GraphQL reports any error, also beside a repository it did answer (a field the
    // token may not read): the answer is used whenever it holds the repository.
    const parsed = answerOf(r.stdout);
    if (!parsed.data) return { data: null, cut: false, error: (r.ok ? parsed.error : (r.error ?? firstLine(r.stderr))) || "GitHub could not be read" };
    viewer = parsed.data.viewer ?? viewer;
    const answers = [[prs, parsed.data.repository.pullRequests], [asked, parsed.data.search]];
    for (const [connection, answer] of answers) {
      if (!connection.want) continue;
      connection.nodes.push(...(answer?.nodes ?? []));
      connection.pages++;
      if (Number.isInteger(answer?.issueCount)) connection.counted = answer.issueCount;
      const more = answer?.pageInfo?.hasNextPage === true && typeof answer.pageInfo.endCursor === "string" && answer.pageInfo.endCursor !== "";
      connection.after = more ? answer.pageInfo.endCursor : null;
      connection.want = more && connection.pages < PAGES;
      if (more && !connection.want) cut = true;
    }
  }
  if (asked.counted > asked.nodes.length) cut = true;
  return { data: { viewer, search: { nodes: asked.nodes }, repository: { pullRequests: { nodes: prs.nodes } } }, cut, error: null };
}

const firstLine = (text) => String(text ?? "").split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? "";

// Reads what is due and answers the new document. `deps`: runGh(repository, args), run(command,
// args) for gh's own status, now. Nothing here touches the disk.
export async function collect({ repositories, kept, only = null, now = Date.now() }, deps) {
  const list = repositoriesOf(repositories, kept);
  const before = new Map((kept?.projects ?? []).map((p) => [String(p.repository).toLowerCase(), p]));
  const status = await deps.run("gh", ["auth", "status", "--json", "hosts"]).catch(() => null);
  let signedIn = status && status.code === 0 ? accountsFromStatus(status.stdout) : [];
  if (status && status.code !== 0 && /unknown flag/i.test(status.stderr ?? "")) {
    const plain = await deps.run("gh", ["auth", "status"]).catch(() => null);
    signedIn = plain ? accountsFromStatus(`${plain.stdout ?? ""}\n${plain.stderr ?? ""}`) : [];
  }
  const logins = signedIn.map((a) => a.login);
  const projects = [];
  let answered = 0;
  for (const { repository, alias } of list) {
    const last = before.get(repository.toLowerCase()) ?? null;
    if (only && !same(only, repository)) {
      projects.push(last ? { ...last, alias } : { repository, alias, readAt: 0, error: null, rows: [] });
      continue;
    }
    const { data, cut, error } = await readRepository(repository, deps.runGh);
    if (data) {
      answered++;
      projects.push({ repository, alias, readAt: now, error: null, rows: rowsFrom(data, logins), ...(cut ? { cut: true } : {}) });
    } else {
      projects.push({ repository, alias, readAt: last?.readAt ?? 0, error, rows: last?.rows ?? [], ...(last?.cut ? { cut: true } : {}) });
    }
  }
  const tried = only ? projects.filter((p) => same(p.repository, only)).length : projects.length;
  const count = projects.reduce((n, p) => n + p.rows.filter(forYou).length, 0);
  return {
    v: VERSION, readAt: now, count,
    error: tried > 0 && answered === 0 && projects.every((p) => p.error) ? "Pull requests could not be read from GitHub." : null,
    projects,
  };
}

function argsOf(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    const value = argv[i + 1];
    if (!["--app-home", "--repositories", "--only", "--now"].includes(flag) || value === undefined) throw new Error(`Unknown or empty flag ${flag}.`);
    out[flag.slice(2)] = value;
    i++;
  }
  if (out.only !== undefined && !isRepository(out.only)) throw new Error(`--only ${out.only} is no owner/name.`);
  if (out.repositories !== undefined) {
    const parsed = JSON.parse(out.repositories);
    if (!Array.isArray(parsed)) throw new Error("--repositories is no list.");
    out.repositories = parsed;
  }
  if (out.now !== undefined) out.now = Number(out.now);
  return out;
}

async function main() {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const { execFile } = await import("node:child_process");
  let args;
  try {
    args = argsOf(process.argv.slice(2));
  } catch (e) {
    process.stderr.write(`${e.message}\n`);
    process.exit(1);
  }
  const appHome = slashed(args["app-home"] ?? process.env.HERDR_APP_HOME ?? `${os.homedir()}/.config/herdr-app`);
  const file = reviewsPath(appHome);
  const kept = keptFrom(await fs.readFile(file, "utf8").catch(() => null));
  // Every gh call is given GH_CALL_MS, so one that stalls fails its repository and no other.
  const run = (command, list, { env } = {}) => new Promise((resolve) => {
    execFile(command, list, { env: env ?? process.env, windowsHide: true, timeout: GH_CALL_MS, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      resolve({ code: error ? (typeof error.code === "number" ? error.code : null) : 0, stdout: String(stdout ?? ""), stderr: String(stderr ?? "") });
    });
  });
  const doc = await collect(
    { repositories: args.repositories, kept, only: args.only ?? null, now: args.now ?? Date.now() },
    { run, runGh: (repository, list) => runGh(repository, list, { appHome, run }) },
  );
  const text = `${JSON.stringify(doc)}\n`;
  // Written whole and then renamed, so a reader never sees half a document.
  await fs.mkdir(path.dirname(file), { recursive: true }).catch(() => {});
  const temp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(temp, text, "utf8").then(() => fs.rename(temp, file)).catch(() => fs.rm(temp, { force: true }).catch(() => {}));
  process.stdout.write(text);
}

// Run as a script, not imported by its tests.
const invoked = process.argv[1] ? slashed(resolve(process.argv[1])).toLowerCase() : "";
if (invoked && slashed(fileURLToPath(import.meta.url)).toLowerCase() === invoked) await main();
