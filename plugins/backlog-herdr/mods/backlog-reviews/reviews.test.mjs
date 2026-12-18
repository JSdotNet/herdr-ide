// node --test plugins/backlog-herdr/mods/backlog-reviews/reviews.test.mjs
// The Reviews mode on recorded gh answers (tests/fixtures/reviews): the places, their order, what is
// left out, the filters, the empty states and a repository that cannot be read.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PLACES, collect, keptFrom, placeOf, queryArgs, repositoriesOf, reviewsPath, rowsFrom } from "./reviews.mjs";
import { ALL_PROJECTS, EVERYONE, FAILURE, NO_MATCH, NO_REVIEWS, PROJECT_FAILURE, READING, ageOf, filtersOf, viewOf } from "./reviews.js";
import { REVIEWS, POLL_MS, STALE_MS, documentFrom, isStale, readReviews, repositoriesFrom, scriptArgs, scriptPath } from "./reviews-poll.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(HERE, "..", "..", "tests", "fixtures", "reviews");
const recorded = (name) => fs.readFileSync(path.join(FIXTURES, name), "utf8");
const NOW = Date.parse("2026-12-17T12:00:00Z");
const HOUR = 3_600_000;
const SIGNED_IN = ["me-work", "me-private"];

const webshop = () => JSON.parse(recorded("gh-graphql-webshop.json")).data;

// gh as recorded: auth status, then one graphql answer per repository; `fail` repositories exit 1.
function fakeGh({ fail = [], answers = {} } = {}) {
  const calls = [];
  return {
    calls,
    run: async (command, args) => {
      calls.push([command, ...args]);
      return { code: 0, stdout: recorded("gh-auth-status.json"), stderr: "" };
    },
    runGh: async (repository, args) => {
      calls.push(["gh", repository, ...args.slice(0, 2)]);
      if (fail.includes(repository)) return { ok: false, code: 1, stdout: "", stderr: "HTTP 502", error: `gh api graphql failed for ${repository} as gh's active account: HTTP 502` };
      return { ok: true, code: 0, stdout: recorded(answers[repository] ?? "gh-graphql-not-found.json"), stderr: "" };
    },
  };
}

const REPOS = [{ repository: "acme/webshop", alias: "webshop" }, { repository: "acme/payments", alias: "payments" }];
const ANSWERS = { "acme/webshop": "gh-graphql-webshop.json", "acme/payments": "gh-graphql-payments.json" };

test("each pull request takes its place: asked, changed, open, waiting on the author, approved", () => {
  const rows = rowsFrom(webshop(), SIGNED_IN);
  assert.deepEqual(rows.map((r) => [r.number, r.place]), [
    [412, PLACES.ASKED], [88, PLACES.ASKED],
    [405, PLACES.CHANGED],
    [400, PLACES.OPEN],
    [401, PLACES.AUTHOR],
    [399, PLACES.APPROVED],
  ]);
});

test("inside a place the longest waiting comes first, from when the place began", () => {
  const rows = rowsFrom(webshop(), SIGNED_IN);
  const at = (n) => rows.find((r) => r.number === n).since;
  assert.equal(at(412), NOW - 48 * HOUR, "asked of me by name 2 days ago, not when someone else was asked");
  assert.equal(at(88), NOW - 5 * HOUR, "asked through a team");
  assert.equal(at(405), NOW - 24 * HOUR, "the newest commit after my review");
  assert.equal(at(400), NOW - 72 * HOUR, "opened");
  assert.equal(at(401), NOW - 20 * HOUR, "my review, not another reviewer's");
  assert.ok(at(412) < at(88));
});

test("a request beats an earlier review, and a changed head beats an approval", () => {
  const pr = webshop().repository.pullRequests.nodes.find((p) => p.number === 88);
  assert.equal(placeOf(pr, "me-work", true).place, PLACES.ASKED);
  assert.equal(placeOf(pr, "me-work", false).place, PLACES.CHANGED, "approved at an older commit");
  const rebased = { ...pr, commits: { nodes: [{ commit: { oid: "new", committedDate: new Date(NOW - 99 * HOUR).toISOString() } }] }, headRefOid: "new" };
  assert.equal(placeOf(rebased, "me-work", false).since, NOW - 10 * HOUR, "a rebase's old dates never put the change before the review");
});

test("a review whose commit is gone counts a newer head commit as a change", () => {
  const pr = webshop().repository.pullRequests.nodes.find((p) => p.number === 401);
  const gone = { ...pr, reviews: { nodes: [{ author: { login: "me-work" }, state: "APPROVED", submittedAt: new Date(NOW - 20 * HOUR).toISOString(), commit: null }] } };
  assert.equal(placeOf(gone, "me-work", false).place, PLACES.APPROVED, "nothing committed since");
  const newer = { ...gone, commits: { nodes: [{ commit: { oid: "x", committedDate: new Date(NOW - HOUR).toISOString() } }] } };
  assert.deepEqual(placeOf(newer, "me-work", false), { place: PLACES.CHANGED, since: NOW - HOUR });
});

test("drafts, bots and every account gh is signed in with are left out", () => {
  const numbers = rowsFrom(webshop(), SIGNED_IN).map((r) => r.number);
  for (const n of [402, 403, 404, 406, 407]) assert.ok(!numbers.includes(n), `#${n} is left out`);
  assert.ok(rowsFrom(webshop(), ["me-work"]).some((r) => r.number === 404), "an account gh does not have is someone else");
  assert.ok(!rowsFrom(webshop(), []).some((r) => r.number === 406), "the account read as is left out without gh's list too");
});

test("a row carries its author, number, link and failing checks", () => {
  const row = rowsFrom(webshop(), SIGNED_IN).find((r) => r.number === 88);
  assert.deepEqual({ ...row, since: undefined }, {
    number: 88, title: "Retry a refund that timed out", url: "https://github.com/acme/webshop/pull/88", author: "Milan",
    place: 1, since: undefined, checksFailing: true,
  });
  assert.equal(rowsFrom(webshop(), SIGNED_IN).find((r) => r.number === 412).checksFailing, false);
});

test("one gh api graphql call per repository asks for review-requested:@me there", () => {
  const args = queryArgs("acme/webshop");
  assert.deepEqual(args.slice(0, 2), ["api", "graphql"]);
  assert.ok(args.includes("owner=acme") && args.includes("name=webshop"));
  assert.ok(args.includes("q=repo:acme/webshop is:pr is:open review-requested:@me"));
  assert.ok(!args.includes("-F"), "every variable is a string, never type-converted");
});

test("the document groups per repository and counts places 1 and 2", async () => {
  const gh = fakeGh({ answers: ANSWERS });
  const doc = await collect({ repositories: REPOS, kept: keptFrom(null), now: NOW }, gh);
  assert.equal(doc.v, 1);
  assert.equal(doc.readAt, NOW);
  assert.equal(doc.error, null);
  assert.deepEqual(doc.projects.map((p) => [p.alias, p.rows.length, p.error]), [["webshop", 6, null], ["payments", 1, null]]);
  assert.equal(doc.count, 3);
  assert.equal(gh.calls.filter((c) => c[0] === "gh" && c[1].includes("/")).length, 2, "one call per repository");
});

test("a repository that cannot be read keeps its last rows and says so; the others are read", async () => {
  const first = await collect({ repositories: REPOS, kept: keptFrom(null), now: NOW - HOUR }, fakeGh({ answers: ANSWERS }));
  const doc = await collect({ repositories: REPOS, kept: first, now: NOW }, fakeGh({ answers: ANSWERS, fail: ["acme/webshop"] }));
  const [shop, pay] = doc.projects;
  assert.match(shop.error, /HTTP 502/);
  assert.equal(shop.rows.length, 6);
  assert.equal(shop.readAt, NOW - HOUR, "when it was last read");
  assert.equal(pay.error, null);
  assert.equal(pay.readAt, NOW);
  assert.equal(doc.error, null, "GitHub answered for one");
  const view = viewOf(doc, {}, {}, NOW);
  assert.equal(view.groups[0].error, PROJECT_FAILURE);
  assert.equal(view.groups[0].rows.length, 6);
  assert.equal(view.groups[1].error, null);
});

test("a GraphQL error beside the repository's answer still lists it", async () => {
  const gh = fakeGh({ answers: ANSWERS });
  const partial = { ...gh, runGh: async (repository, args) => {
    const r = await gh.runGh(repository, args);
    const json = JSON.parse(r.stdout);
    json.errors = [{ type: "FORBIDDEN", message: "Resource not accessible by integration" }];
    return { ok: false, code: 1, stdout: JSON.stringify(json), stderr: "gh: Resource not accessible", error: "gh api graphql failed" };
  } };
  const doc = await collect({ repositories: REPOS, kept: keptFrom(null), now: NOW }, partial);
  assert.deepEqual(doc.projects.map((p) => [p.error, p.rows.length]), [[null, 6], [null, 1]]);
});

test("an unknown repository is a failure of its own, with GitHub's reason", async () => {
  const doc = await collect({ repositories: [{ repository: "acme/gone", alias: "gone" }, REPOS[1]], kept: keptFrom(null), now: NOW }, fakeGh({ answers: ANSWERS }));
  assert.match(doc.projects[0].error, /Could not resolve/);
  assert.equal(doc.projects[1].error, null);
});

test("GitHub answering for no repository is the mode's failure state", async () => {
  const doc = await collect({ repositories: REPOS, kept: keptFrom(null), now: NOW }, fakeGh({ fail: ["acme/webshop", "acme/payments"] }));
  assert.equal(doc.error, "Pull requests could not be read from GitHub.");
  const view = viewOf(doc, {}, {}, NOW);
  assert.equal(view.failure, FAILURE);
  assert.equal(view.filters.shown, false);
});

test("Try again reads one repository and keeps the others as kept", async () => {
  const first = await collect({ repositories: REPOS, kept: keptFrom(null), now: NOW - HOUR }, fakeGh({ answers: ANSWERS, fail: ["acme/webshop"] }));
  const gh = fakeGh({ answers: ANSWERS });
  const doc = await collect({ repositories: REPOS, kept: first, only: "acme/webshop", now: NOW }, gh);
  assert.deepEqual(gh.calls.filter((c) => c[0] === "gh" && c[1].includes("/")).map((c) => c[1]), ["acme/webshop"]);
  assert.equal(doc.projects[0].error, null);
  assert.equal(doc.projects[0].rows.length, 6);
  assert.equal(doc.projects[1].readAt, NOW - HOUR, "payments as kept");
});

test("with Backlog closed the kept repository list is read again; archived and removed ones go", async () => {
  const first = await collect({ repositories: REPOS, kept: keptFrom(null), now: NOW - HOUR }, fakeGh({ answers: ANSWERS }));
  const gh = fakeGh({ answers: ANSWERS });
  const closed = await collect({ repositories: undefined, kept: first, now: NOW }, gh);
  assert.deepEqual(closed.projects.map((p) => p.alias), ["webshop", "payments"]);
  const fewer = await collect({ repositories: [REPOS[1]], kept: first, now: NOW }, fakeGh({ answers: ANSWERS }));
  assert.deepEqual(fewer.projects.map((p) => p.alias), ["payments"]);
  assert.deepEqual(repositoriesFrom({ repositories: [
    { fullName: "acme/webshop", alias: "webshop", archived: false },
    { fullName: "acme/old", alias: "old", archived: true },
    { fullName: "not a repo", alias: "x", archived: false },
  ] }), [{ repository: "acme/webshop", alias: "webshop" }]);
  assert.deepEqual(repositoriesOf([{ repository: "acme/x", alias: "" }], null), [{ repository: "acme/x", alias: "x" }]);
});

test("rows say their place and age; only places 1 and 2 are said as waiting on you", async () => {
  const doc = await collect({ repositories: REPOS, kept: keptFrom(null), now: NOW }, fakeGh({ answers: ANSWERS }));
  const view = viewOf(doc, {}, {}, NOW);
  assert.equal(view.count, 3);
  const [shop, pay] = view.groups;
  assert.equal(shop.alias, "webshop");
  assert.equal(shop.count, 3);
  assert.deepEqual(shop.rows.map((r) => [r.number, r.state, r.forYou, r.warn]), [
    [412, "asked 2d ago", true, null],
    [88, "asked 5h ago", true, "checks failing"],
    [405, "changed 1d ago", true, null],
    [400, "open 3d", false, null],
    [401, "waiting on author", false, null],
    [399, "approved", false, null],
  ]);
  assert.equal(pay.count, 0);
  assert.deepEqual(pay.rows.map((r) => [r.author, r.number, r.state]), [["Ada", 7, "open 5h"]]);
  assert.equal(ageOf(NOW - 30_000, NOW), "1m");
});

test("the filters narrow by project and team member; a vanished pick falls back to all", async () => {
  const doc = await collect({ repositories: REPOS, kept: keptFrom(null), now: NOW }, fakeGh({ answers: ANSWERS }));
  const f = filtersOf(doc, {});
  assert.deepEqual(f.projects, [ALL_PROJECTS, "webshop", "payments"]);
  assert.deepEqual(f.people, [EVERYONE, "Ada", "Milan", "Noor", "Sanne"]);
  assert.equal(f.shown, true);
  assert.deepEqual(viewOf(doc, { project: "payments" }, {}, NOW).groups.map((g) => g.alias), ["payments"]);
  const milan = viewOf(doc, { person: "Milan" }, {}, NOW);
  assert.deepEqual(milan.groups.map((g) => [g.alias, g.rows.map((r) => r.number), g.count]), [["webshop", [88, 401], 1]]);
  assert.equal(milan.count, 3, "the switcher's count ignores the filters");
  const none = viewOf(doc, { project: "payments", person: "Milan" }, {}, NOW);
  assert.deepEqual(none.groups, []);
  assert.equal(none.message, NO_MATCH);
  assert.equal(filtersOf(doc, { person: "Gone" }).person, EVERYONE);
});

test("a folded group keeps its count and hides its rows", async () => {
  const doc = await collect({ repositories: REPOS, kept: keptFrom(null), now: NOW }, fakeGh({ answers: ANSWERS }));
  const g = viewOf(doc, {}, { "acme/webshop": true }, NOW).groups[0];
  assert.equal(g.open, false);
  assert.equal(g.count, 3);
});

test("nothing to review says so and hides the filters; nothing read yet says it is reading", () => {
  const empty = { v: 1, readAt: NOW, count: 0, error: null, projects: [{ repository: "acme/a", alias: "a", readAt: NOW, error: null, rows: [] }] };
  const view = viewOf(empty, {}, {}, NOW);
  assert.equal(view.message, NO_REVIEWS);
  assert.equal(view.filters.shown, false);
  assert.equal(viewOf(null).message, READING);
  assert.equal(viewOf(null, {}, {}, NOW, true).failure, FAILURE, "a read that gave nothing, with nothing kept");
});

test("the poll reads every 2 minutes, and again on opening a list older than 30 seconds", () => {
  assert.equal(REVIEWS, "backlog.reviews");
  assert.equal(POLL_MS, 120_000);
  assert.equal(STALE_MS, 30_000);
  assert.equal(isStale(null, NOW), true);
  assert.equal(isStale({ readAt: NOW - 29_000 }, NOW), false);
  assert.equal(isStale({ readAt: NOW - 30_000 }, NOW), true);
});

test("the poll runs the installed script with Backlog's repositories, or the kept ones", async () => {
  assert.equal(scriptPath("C:\\h\\"), "C:/h/mods/backlog-reviews/reviews.mjs");
  assert.deepEqual(scriptArgs("C:/h", null), ["C:/h/mods/backlog-reviews/reviews.mjs", "--app-home", "C:/h"]);
  assert.deepEqual(scriptArgs("C:/h", [REPOS[0]], "acme/webshop").slice(3), ["--repositories", JSON.stringify([REPOS[0]]), "--only", "acme/webshop"]);
  assert.equal(documentFrom("nope"), null);
  assert.equal(documentFrom('{"v":2,"projects":[]}'), null);
  const seen = [];
  const exec = async (command, args) => { seen.push([command, ...args]); return { code: 0, stdout: '{"v":1,"readAt":1,"count":0,"error":null,"projects":[]}\n' }; };
  let forgot = 0;
  const closed = { call: async () => { throw new Error("closed"); }, forget: () => forgot++ };
  const doc = await readReviews({ exec, appHome: "C:/h", client: closed });
  assert.equal(doc.readAt, 1);
  assert.equal(forgot, 1);
  assert.ok(!seen[0].includes("--repositories"), "Backlog closed: the kept list");
  const open = { call: async () => ({ repositories: [{ fullName: "acme/webshop", alias: "webshop", archived: false }] }) };
  await readReviews({ exec, appHome: "C:/h", client: open, only: "acme/webshop" });
  assert.deepEqual(seen[1].slice(4), ["--repositories", JSON.stringify([REPOS[0]]), "--only", "acme/webshop"]);
  assert.equal(await readReviews({ exec: async () => ({ code: 1, stdout: "" }), appHome: "C:/h", client: open }), null);
});

test("the script keeps its answer on disk and prints it", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "reviews-"));
  try {
    // No gh on PATH and no repository: an empty answer, still kept.
    const out = execFileSync(process.execPath, [path.join(HERE, "reviews.mjs"), "--app-home", home, "--repositories", "[]", "--now", String(NOW)], { env: { PATH: "" }, encoding: "utf8" });
    const doc = JSON.parse(out);
    assert.deepEqual(doc, { v: 1, readAt: NOW, count: 0, error: null, projects: [] });
    assert.deepEqual(JSON.parse(fs.readFileSync(reviewsPath(home), "utf8")), doc);
    assert.throws(() => execFileSync(process.execPath, [path.join(HERE, "reviews.mjs"), "--only", "nope"], { stdio: "pipe" }));
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("the mode raises no toast", () => {
  const main = fs.readFileSync(path.join(HERE, "main.js"), "utf8");
  const herdr = /import \{([^}]*)\} from "herdr"/.exec(main)[1].split(",").map((n) => n.trim());
  assert.ok(!herdr.includes("notify"), "herdr's notify is the toast, and the mode does not import it");
});
