// A pull request's page: review.mjs (the overview, the fetch) and review-page.js (what it draws).
//   node --test plugins/backlog-herdr/mods/backlog-reviews/review.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, execFile } from "node:child_process";
import { BASE_REF, REVIEW_REF, aboutOf, checksOf, collect, fetchArgs, fetchInto, overviewOf, reviewersOf, sinceOf, tokenEnv } from "./review.mjs";
import {
  FETCHING, NO_CLONE, NOT_REVIEWED, cloneFrom, NOTHING_PICKED, READING, TABS, askOf, changesNote, changesOf, githubUrl, pageOf, pickOf, reviewKey, rowOf,
} from "./review-page.js";
import { KINDS as TAB_KINDS } from "./remarks-tab.js";
import { KINDS as STORE_KINDS } from "./remarks-store.mjs";
import { REMARK_KINDS, REVIEW_FETCHING, REVIEW_NO_CLONE, reviewOf, reviewShown } from "../backlog-changes/changes.js";
import { emptyLabel, shownTabs, toolKey } from "../backlog-area/tool-tabs.js";

const NOW = Date.parse("2026-12-17T12:00:00Z");
const DAY = 86_400_000;

const PR = {
  number: 412, title: "Keep the basket after signing in", url: "https://github.com/acme/webshop/pull/412",
  body: "<!-- template: say why -->\r\n\r\nA guest basket was dropped at sign-in.\r\nIt is now merged.\r\n\r\n## Tests\r\nSee [here](javascript:alert(1)).",
  createdAt: "2026-12-14T12:00:00Z", baseRefName: "main", headRefOid: "c3",
  author: { login: "sanne" },
  commits: { nodes: [{ commit: { oid: "c1" } }, { commit: { oid: "c2" } }, { commit: { oid: "c3", statusCheckRollup: { contexts: { nodes: [
    { __typename: "CheckRun", status: "COMPLETED", conclusion: "SUCCESS" },
    { __typename: "CheckRun", status: "COMPLETED", conclusion: "FAILURE" },
    { __typename: "StatusContext", state: "SUCCESS" },
  ] } } } }] },
  latestReviews: { nodes: [
    { author: { login: "milan" }, state: "APPROVED", commit: { oid: "c2" } },
    { author: { login: "me" }, state: "COMMENTED", commit: { oid: "c1" } },
  ] },
  reviewRequests: { nodes: [{ requestedReviewer: { __typename: "User", login: "noor" } }, { requestedReviewer: { __typename: "Team", slug: "web" } },
    { requestedReviewer: { __typename: "User", login: "me" } }] },
};
const answer = (pr = PR) => JSON.stringify({ data: { viewer: { login: "me" }, repository: { pullRequest: pr } } });

test("the description's first paragraph is plain text: a template's comment dropped, nothing rendered", () => {
  assert.equal(aboutOf(PR.body), "A guest basket was dropped at sign-in. It is now merged.");
  assert.equal(aboutOf(""), "");
  assert.equal(aboutOf(null), "");
  assert.equal(aboutOf("x".repeat(900)).length, 600);
  assert.equal(aboutOf("[click](https://evil)\n\nmore"), "[click](https://evil)", "a link stays its text");
  assert.equal(aboutOf("## What changed\n\nThe skill drafts remarks."), "The skill drafts remarks.", "a heading is no paragraph");
  assert.equal(aboutOf("# Summary\nThe skill drafts remarks.\n\nmore"), "The skill drafts remarks.", "a heading line is left out");
  assert.equal(aboutOf("#2669 fixes it"), "#2669 fixes it", "a number is no heading");
});

test("checks, other reviewers and what changed since the person's review", () => {
  assert.deepEqual(checksOf(PR), { total: 3, failing: 1, pending: 0 });
  assert.deepEqual(reviewersOf(PR, "me"), [
    { login: "milan", state: "APPROVED" }, { login: "noor", state: "REQUESTED", team: false }, { login: "web", state: "REQUESTED", team: true },
  ]);
  assert.deepEqual(sinceOf(PR, "me"), { reviewed: true, commits: 2, rewritten: false });
  assert.deepEqual(sinceOf(PR, "nobody"), { reviewed: false, commits: 0, rewritten: false });
  const rewritten = { ...PR, latestReviews: { nodes: [{ author: { login: "me" }, state: "APPROVED", commit: { oid: "gone" } }] } };
  assert.deepEqual(sinceOf(rewritten, "me"), { reviewed: true, commits: 0, rewritten: true });
  const current = { ...PR, latestReviews: { nodes: [{ author: { login: "me" }, state: "APPROVED", commit: { oid: "c3" } }] } };
  assert.deepEqual(sinceOf(current, "me"), { reviewed: true, commits: 0, rewritten: false });
});

test("the overview carries the account reviews are posted as; GitHub's errors say why", () => {
  const { pr, error } = overviewOf(answer(), "me-work");
  assert.equal(error, null);
  assert.equal(pr.account, "me-work");
  assert.equal(pr.viewer, "me");
  assert.equal(pr.base, "main");
  assert.equal(pr.head, "c3", "the head a stored walkthrough is compared with");
  assert.equal(overviewOf("nope").error, "gh answered something that is not JSON");
  assert.equal(overviewOf(JSON.stringify({ errors: [{ message: "Could not resolve" }], data: { repository: { pullRequest: null } } })).error, "Could not resolve");
});

test("the fetch writes two review refs, never FETCH_HEAD or a tag, and the token goes in git's environment", () => {
  const args = fetchArgs("https://github.com/acme/webshop.git", 412, "main");
  assert.ok(args.includes("--no-tags") && args.includes("--no-write-fetch-head"));
  assert.deepEqual(args.slice(-2), ["+refs/pull/412/head:refs/backlog/reviews/412", "+refs/heads/main:refs/backlog/review-bases/412"]);
  assert.ok(!args.join(" ").includes("secret"));
  const env = tokenEnv({ GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "a.b", GIT_CONFIG_VALUE_0: "c" }, "secret");
  assert.equal(env.GIT_CONFIG_COUNT, "2");
  assert.equal(env.GIT_CONFIG_KEY_1, "http.https://github.com/.extraheader");
  assert.equal(env.GIT_CONFIG_VALUE_1, `AUTHORIZATION: basic ${Buffer.from("x-access-token:secret").toString("base64")}`);
  assert.equal(env.GIT_TERMINAL_PROMPT, "0");
  assert.equal(tokenEnv({}, null).GIT_CONFIG_COUNT, undefined);
});

// A temporary GitHub stand-in: a repository with main and refs/pull/7/head, and a clone of it with a
// branch, a staged file and an untracked one that the fetch must leave alone.
function tempRepositories() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "review-fetch-"));
  const git = (cwd, ...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "init.defaultBranch=main", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8" }).trim();
  const origin = path.join(dir, "origin");
  fs.mkdirSync(origin);
  git(origin, "init", "-q");
  fs.writeFileSync(path.join(origin, "a.txt"), "one\n");
  git(origin, "add", "a.txt");
  git(origin, "commit", "-q", "-m", "base");
  const clone = path.join(dir, "clone");
  git(dir, "clone", "-q", origin, clone);
  git(origin, "switch", "-q", "-c", "feature");
  fs.writeFileSync(path.join(origin, "a.txt"), "two\n");
  fs.writeFileSync(path.join(origin, "b.txt"), "new\n");
  git(origin, "add", ".");
  git(origin, "commit", "-q", "-m", "change");
  git(origin, "update-ref", "refs/pull/7/head", "HEAD");
  git(origin, "switch", "-q", "main");
  git(clone, "switch", "-q", "-c", "mine");
  fs.writeFileSync(path.join(clone, "staged.txt"), "s\n");
  git(clone, "add", "staged.txt");
  fs.writeFileSync(path.join(clone, "loose.txt"), "l\n");
  return { dir, origin, clone, git };
}

const run = (command, args, { cwd, env } = {}) => new Promise((resolve) => {
  execFile(command, args, { cwd, env: env ?? process.env, windowsHide: true }, (error, stdout, stderr) => {
    resolve({ code: error ? (typeof error.code === "number" ? error.code : 1) : 0, stdout: String(stdout ?? ""), stderr: String(stderr ?? "") });
  });
});
const deps = (gh = { ok: true, stdout: answer({ ...PR, number: 7 }), account: null }) => ({
  runGh: async () => gh, run, readText: async () => null, appHome: "/none", env: process.env,
});

test("picking a pull request fetches its head into refs/backlog/reviews/<n> of the clone, and nothing else changes", async () => {
  const { dir, origin, clone, git } = tempRepositories();
  try {
    const before = {
      head: git(clone, "symbolic-ref", "HEAD"), branches: git(clone, "for-each-ref", "refs/heads", "refs/remotes", "refs/tags"),
      status: git(clone, "status", "--porcelain=v1"), index: fs.readFileSync(path.join(clone, ".git", "index")),
    };
    const doc = await collect({ repository: "acme/webshop", number: 7, clone, remote: origin, now: NOW }, deps());
    assert.equal(doc.error, null);
    assert.equal(doc.changes.state, "ready", JSON.stringify(doc.changes));
    assert.equal(doc.changes.head, REVIEW_REF(7));
    assert.equal(doc.changes.base, BASE_REF(7));
    assert.equal(doc.changes.baseName, "main");
    assert.equal(doc.changes.files, 2);
    assert.equal(doc.changes.headSha, git(origin, "rev-parse", "refs/pull/7/head"), "the fetched head, so a new push is taken again");
    assert.equal(doc.changes.root.toLowerCase(), clone.replace(/\\/g, "/").toLowerCase());
    assert.equal(git(clone, "rev-parse", REVIEW_REF(7)), git(origin, "rev-parse", "refs/pull/7/head"));
    assert.equal(git(clone, "rev-parse", BASE_REF(7)), git(origin, "rev-parse", "main"));
    assert.equal(git(clone, "symbolic-ref", "HEAD"), before.head, "the checked-out branch");
    assert.equal(git(clone, "for-each-ref", "refs/heads", "refs/remotes", "refs/tags"), before.branches, "branches, remote branches and tags");
    assert.equal(git(clone, "status", "--porcelain=v1"), before.status, "the working tree");
    assert.deepEqual(fs.readFileSync(path.join(clone, ".git", "index")), before.index, "the index");
    assert.equal(fs.existsSync(path.join(clone, ".git", "FETCH_HEAD")), false, "no FETCH_HEAD");

    // The Changes tab shows the fetch through its branch source.
    const shown = reviewShown("acme/webshop#7", { review: "acme/webshop#7", ...doc.changes });
    assert.deepEqual(shown.source, { kind: "branch", branch: "refs/backlog/reviews/7", base: "refs/backlog/review-bases/7" });
    assert.equal(shown.parts.parts[0].label, "Pull request vs main · 2");
    assert.equal(shown.sha, doc.changes.headSha);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("without a clone the overview is still read and Changes says it has to be cloned", async () => {
  const doc = await collect({ repository: "acme/webshop", number: 7, clone: null, now: NOW }, deps());
  assert.equal(doc.pr.title, PR.title);
  assert.deepEqual(doc.changes, { state: "no-clone" });
  assert.equal(reviewShown("acme/webshop#7", { review: "acme/webshop#7", ...doc.changes }).note, REVIEW_NO_CLONE);
  assert.equal(changesNote({ state: "no-clone" }), NO_CLONE);
  assert.equal(REVIEW_NO_CLONE, NO_CLONE, "backlog-changes' copy says the same");
});

test("Backlog not answering for the clone folder is a failure, not a missing clone", async () => {
  const doc = await collect({ repository: "acme/webshop", number: 7, clone: false, now: NOW }, deps());
  assert.equal(doc.changes.state, "failed");
  assert.match(doc.changes.error, /could not be asked/);
});

test("more than 100 commits after the review is said as more, not as a rewrite", () => {
  const nodes = Array.from({ length: 100 }, (_, i) => ({ commit: { oid: `n${i}` } }));
  const pr = { headRefOid: "n99", commits: { nodes }, latestReviews: { nodes: [{ author: { login: "me" }, state: "APPROVED", commit: { oid: "old" } }] } };
  const since = sinceOf(pr, "me");
  assert.deepEqual(since, { reviewed: true, commits: 100, rewritten: false, more: true });
});

test("a fetch that fails says so; a folder that is no checkout too", async () => {
  const { dir, clone } = tempRepositories();
  try {
    const doc = await collect({ repository: "acme/webshop", number: 7, clone, remote: path.join(dir, "missing"), now: NOW }, deps());
    assert.equal(doc.changes.state, "failed");
    assert.match(doc.changes.error, /could not be fetched/);
    const none = await collect({ repository: "acme/webshop", number: 7, clone: dir, remote: path.join(dir, "missing"), now: NOW }, deps());
    assert.equal(none.changes.state, "failed");
    assert.match(none.changes.error, /not a git checkout/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a fetch that fails after the account's token could not be read says which account to sign in", async () => {
  const { dir, clone } = tempRepositories();
  try {
    const signedOut = {
      ...deps(),
      readText: async () => JSON.stringify({ "acme/webshop": "gone-away" }),
      run: (command, args, options) => (command === "gh"
        ? Promise.resolve({ code: 1, stdout: "", stderr: "no oauth token found for github.com account gone-away\n" })
        : run(command, args, options)),
    };
    const doc = await collect({ repository: "acme/webshop", number: 7, clone, remote: path.join(dir, "missing"), now: NOW }, signedOut);
    assert.equal(doc.changes.state, "failed");
    assert.match(doc.changes.error, /could not be fetched/);
    assert.match(doc.changes.error, /GitHub account gone-away, chosen for acme\/webshop, is not signed in to gh/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// fetchInto against a git that answers the checkout's root and then fails the fetch with `stderr`.
const failedFetch = (stderr, deps) => fetchInto("/c/clone", { repository: "acme/webshop", number: 7, base: "main", remote: "x" }, {
  run: async (command, args) => (args[0] === "rev-parse" ? { code: 0, stdout: "/c/clone\n", stderr: "" } : { code: 128, stdout: "", stderr }),
  env: {}, token: null, ...deps,
});

test("a failed fetch's sentences are joined with one period, whether git's line ends in one or not", async () => {
  const rows = [
    ["fatal: Authentication failed.\n", "fatal: Authentication failed. Sign it in."],
    ["fatal: repository not found\n", "fatal: repository not found. Sign it in."],
  ];
  for (const [stderr, tail] of rows) {
    const out = await failedFetch(stderr, { tokenError: "Sign it in." });
    assert.equal(out.error, `The pull request could not be fetched into /c/clone: ${tail}`);
  }
  assert.equal((await failedFetch("fatal: Authentication failed.\n", {})).error, "The pull request could not be fetched into /c/clone: fatal: Authentication failed.");
});

test("a failed fetch never says the token, nor the header value git was handed for it", async () => {
  const header = Buffer.from("x-access-token:secret", "utf8").toString("base64");
  const out = await failedFetch(`fatal: unable to access with AUTHORIZATION: basic ${header} as secret\n`, { token: "secret" });
  assert.equal(out.state, "failed");
  assert.equal(out.error.includes(header), false, "the header value");
  assert.doesNotMatch(out.error, /secret/);
  assert.match(out.error, /unable to access/);
});

test("a fetch that succeeds says nothing of a token that could not be read: a public repository still fetches", async () => {
  const { dir, origin, clone } = tempRepositories();
  try {
    const noToken = { ...deps(), run: (command, args, options) => (command === "gh" ? Promise.resolve({ code: 1, stdout: "", stderr: "not logged in\n" }) : run(command, args, options)) };
    const doc = await collect({ repository: "acme/webshop", number: 7, clone, remote: origin, now: NOW }, noToken);
    assert.equal(doc.changes.state, "ready", JSON.stringify(doc.changes));
    assert.equal(doc.changes.error, undefined);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("GitHub not answering leaves the page its title from the list and the reason", async () => {
  const doc = await collect({ repository: "acme/webshop", number: 7, now: NOW }, deps({ ok: false, stdout: "", error: "gh api graphql failed for acme/webshop as gh's active account: HTTP 401" }));
  assert.equal(doc.pr, null);
  assert.match(doc.error, /HTTP 401/);
  const pick = { repository: "acme/webshop", alias: "webshop", number: 7, at: 1 };
  const page = pageOf(pick, doc, { number: 7, title: "From the list", author: "sanne", place: 1, since: NOW - DAY }, NOW);
  assert.equal(page.title, "From the list");
  assert.match(page.error, /HTTP 401/);
  assert.equal(page.overview.url, "https://github.com/acme/webshop/pull/7");
});

test("the page opens with the title and why it is listed", () => {
  const row = (place, since) => ({ number: 412, author: "Sanne", place, since });
  assert.equal(askOf(row(1, NOW - 2 * DAY), NOW), "Sanne asked for your review 2 days ago");
  assert.equal(askOf(row(2, NOW - 3_600_000), NOW), "Sanne pushed changes after your review, 1 hour ago");
  assert.equal(askOf(row(3, NOW - 3 * DAY), NOW), "Sanne opened it 3 days ago; nobody asked you yet");
  assert.equal(askOf(row(4, NOW - DAY), NOW), "Waiting on Sanne since your review 1 day ago");
  assert.equal(askOf(row(5, NOW - 5 * 60_000), NOW), "You approved this 5 minutes ago");
  assert.equal(askOf(null, NOW), null);
});

test("Overview: description, checks, other reviewers, since your review, the posting account, Open on GitHub", () => {
  const pick = { repository: "acme/webshop", alias: "webshop", number: 412, at: 1 };
  const { pr } = overviewOf(answer(), "me-work");
  const doc = { v: 1, repository: "acme/webshop", number: 412, readAt: NOW, error: null, pr, changes: { state: "no-clone" } };
  const page = pageOf(pick, doc, { number: 412, author: "sanne", place: 1, since: NOW - 2 * DAY }, NOW);
  assert.equal(page.title, PR.title);
  assert.equal(page.ask, "sanne asked for your review 2 days ago");
  assert.deepEqual(page.tabs, TABS);
  assert.deepEqual(TABS.map((t) => t.text), ["Overview", "Walkthrough", "Remarks"]);
  assert.equal(page.overview.about, "A guest basket was dropped at sign-in. It is now merged.");
  assert.deepEqual(page.overview.rows, [
    { label: "Checks", text: "1 of 3 failing", tone: "error" },
    { label: "Other reviewers", text: "milan approved, noor is asked, team web is asked", tone: null },
    { label: "Since your review", text: "2 commits since your review", tone: null },
    { label: "Reviews posted as", text: "me-work, chosen for this repository", tone: null },
  ]);
  assert.equal(page.overview.url, "https://github.com/acme/webshop/pull/412", "built, not GitHub's url");
  const active = pageOf(pick, { ...doc, pr: { ...pr, account: null, since: { reviewed: false } } }, null, NOW);
  assert.equal(active.overview.rows[3].text, "me, gh's active account");
  assert.equal(active.overview.rows[2].text, NOT_REVIEWED);
  assert.equal(active.ask, "sanne opened it 3 days ago", "not in the list: who opened it, and when");
});

test("Open on GitHub never follows an address GitHub gave", () => {
  assert.equal(githubUrl("acme/webshop", 412), "https://github.com/acme/webshop/pull/412");
  assert.equal(githubUrl("javascript:alert(1)", 1), null);
  assert.equal(githubUrl("acme/webshop", "412"), null);
});

test("before the read the page says it reads; with nothing picked it says to pick one", () => {
  const pick = { repository: "acme/webshop", alias: "webshop", number: 412, at: 1 };
  assert.equal(pageOf(pick, null, null, NOW).message, READING);
  assert.equal(pageOf(pick, { repository: "acme/webshop", number: 9, pr: {} }, null, NOW).message, READING, "another pull request's doc");
  assert.equal(pageOf(null, null, null, NOW).message, NOTHING_PICKED);
});

test("a row's click picks the pull request, the panes follow nothing and only Changes is drawn", () => {
  const { pick, selected } = pickOf({ repository: "acme/webshop", alias: "webshop" }, { number: 412 }, 5);
  assert.deepEqual(pick, { repository: "acme/webshop", alias: "webshop", number: 412, at: 5 });
  assert.deepEqual(selected, { terminal: null, tab: null, from: "review", review: "acme/webshop#412", evidence: ["changes"], at: 5 });
  assert.equal(reviewKey(pick), "acme/webshop#412");
  const key = toolKey(selected, "focused-agent");
  assert.equal(key, "r:acme/webshop#412", "not the focused agent");
  const on = ["changes", "devbook", "artifacts", "plan", "delivery", "evidence"];
  const content = { devbook: { key: "focused-agent", has: true }, artifacts: { key, has: true } };
  assert.deepEqual(shownTabs(on, content, key, "devbook", selected.evidence), { tabs: ["changes"], select: "changes" }, "the other tabs follow nothing");
  assert.equal(emptyLabel(selected), "Nothing to show for this pull request");
  assert.equal(reviewOf(selected), "acme/webshop#412");
  assert.equal(reviewOf({ terminal: "t1", from: "review", review: "acme/webshop#412" }), null, "a live session wins");
});

test("the page publishes what Changes shows: fetching until review.mjs answers for this pick", () => {
  const pick = { repository: "acme/webshop", number: 412 };
  assert.deepEqual(changesOf(pick, null), { review: "acme/webshop#412", state: "fetching" });
  assert.deepEqual(changesOf(pick, { repository: "acme/webshop", number: 412, changes: { state: "no-clone" } }), { review: "acme/webshop#412", state: "no-clone" });
  assert.equal(changesOf(null, null), null);
  assert.equal(reviewShown("acme/webshop#412", { review: "acme/webshop#9", state: "ready" }).note, REVIEW_FETCHING, "another pick's fetch");
  assert.match(reviewShown("acme/webshop#412", { review: "acme/webshop#412", state: "failed", error: "boom" }).note, /boom/);
});

// A mod imports only its own folder, so these words and kinds are written once per mod.
test("backlog-changes says the fetch is under way in the page's words", () => {
  assert.equal(REVIEW_FETCHING, FETCHING);
  assert.equal(changesNote({ state: "fetching" }), reviewShown("acme/webshop#412", { review: "acme/webshop#412", state: "fetching" }).note);
});

test("a remark's kinds are the same in the store, the Remarks tab, the Changes tab and the walkthrough script", () => {
  const script = fs.readFileSync(new URL("../../skills/pr-walkthrough/assets/walkthrough.mjs", import.meta.url), "utf8");
  const scriptKinds = JSON.parse(/^const KINDS = (\[[^\]]*\]);$/m.exec(script)[1]);
  for (const [where, kinds] of [["remarks-tab.js", TAB_KINDS], ["backlog-changes/changes.js", REMARK_KINDS], ["walkthrough.mjs", scriptKinds]]) {
    assert.deepEqual([...kinds], [...STORE_KINDS], where);
  }
});

test("the clone is the folder Backlog keeps for the repository", () => {
  const answer = { repositories: [{ fullName: "acme/webshop", cloneDirectory: "D:\\src\\webshop\\" }, { fullName: "acme/api", cloneDirectory: null }] };
  assert.equal(cloneFrom(answer, "ACME/webshop"), "D:/src/webshop");
  assert.equal(cloneFrom(answer, "acme/api"), null);
  assert.equal(cloneFrom(null, "acme/api"), null);
});

test("the row the list shows for a pick", () => {
  const reviews = { projects: [{ repository: "acme/webshop", rows: [{ number: 412, title: "t" }] }] };
  assert.equal(rowOf(reviews, { repository: "Acme/Webshop", number: 412 }).title, "t");
  assert.equal(rowOf(reviews, { repository: "acme/webshop", number: 1 }), null);
});
