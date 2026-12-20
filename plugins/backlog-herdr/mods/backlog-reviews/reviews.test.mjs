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
import { DELETED_AUTHOR, PAGES, PLACES, collect, keptFrom, placeOf, queryArgs, repositoriesOf, reviewsPath, rowsFrom } from "./reviews.mjs";
import { listNote, listedIn, ALL_PROJECTS, CUT, EVERYONE, FAILURE, MENU_CHILD, MENU_STACK, NO_MATCH, NO_REVIEWS, PROJECT_FAILURE, READING, UNREAD, ageOf, filtersOf, shownIn, viewOf } from "./reviews.js";
import { MENU_MODES, MENU_STACK as AREA_MENU_STACK } from "../backlog-area/menu-modes.js";
import { REVIEWS, POLL_MS, STALE_MS, documentFrom, isStale, keptPath, readKept, polledFrom, readReviews, scriptArgs, scriptPath } from "./reviews-poll.js";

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

test("the first page's gh api graphql call asks for review-requested:@me in that repository", () => {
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

test("without a list the kept repositories are read again; hidden and removed ones go", async () => {
  const first = await collect({ repositories: REPOS, kept: keptFrom(null), now: NOW - HOUR }, fakeGh({ answers: ANSWERS }));
  const gh = fakeGh({ answers: ANSWERS });
  const closed = await collect({ repositories: undefined, kept: first, now: NOW }, gh);
  assert.deepEqual(closed.projects.map((p) => p.alias), ["webshop", "payments"]);
  const fewer = await collect({ repositories: [REPOS[1]], kept: first, now: NOW }, fakeGh({ answers: ANSWERS }));
  assert.deepEqual(fewer.projects.map((p) => p.alias), ["payments"]);
  const entry = (repository, alias, shown) => ({ repository, alias, folder: null, shown });
  assert.deepEqual(polledFrom({ state: "ok", repositories: [entry("acme/webshop", "webshop", true), entry("acme/old", "old", false)], problem: null }), [{ repository: "acme/webshop", alias: "webshop" }]);
  assert.deepEqual(polledFrom({ state: "ok", repositories: [], problem: null }), [], "an emptied list reads nothing");
  for (const state of ["missing", "broken"]) assert.equal(polledFrom({ state, repositories: [], problem: null }), null, state);
  assert.deepEqual(repositoriesOf([{ repository: "acme/x", alias: "" }], null), [{ repository: "acme/x", alias: "x" }]);
});

test("the mode says why the list names nothing to read, and nothing once it does", () => {
  const entry = (shown) => ({ repository: "acme/a", alias: "a", folder: null, shown });
  const rows = [
    [null, null],
    [{ state: "missing", repositories: [], problem: null }, /^Choose the repositories/],
    [{ state: "broken", repositories: [], problem: "it is not JSON" }, /cannot be read whole: it is not JSON/],
    [{ state: "ok", repositories: [entry(true)], problem: '"x" is no owner/name repository.' }, /cannot be read whole/],
    [{ state: "ok", repositories: [], problem: null }, /^No repositories yet/],
    [{ state: "ok", repositories: [entry(false)], problem: null }, /^Every repository is hidden/],
    [{ state: "ok", repositories: [entry(false), entry(true)], problem: null }, null],
  ];
  for (const [list, said] of rows) {
    if (said === null) assert.equal(listNote(list), null);
    else assert.match(listNote(list), said);
  }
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

test("two repositories with one short name go by owner/name, so the filter tells them apart", () => {
  const row = { number: 1, title: "t", author: "Ada", place: 1 };
  const doc = { projects: [{ repository: "acme/webshop", alias: "webshop", rows: [row] }, { repository: "me/webshop", alias: "webshop", rows: [row] }] };
  assert.deepEqual(filtersOf(doc).projects, [ALL_PROJECTS, "acme/webshop", "me/webshop"]);
  assert.deepEqual(viewOf(doc, { project: "me/webshop" }, {}, NOW).groups.map((g) => g.repository), ["me/webshop"]);
});

test("a repository hidden or taken off the list leaves the mode before the next read; a list not whole hides none", () => {
  const doc = { projects: [{ repository: "acme/a", rows: [] }, { repository: "acme/b", rows: [] }, { repository: "acme/c", rows: [] }] };
  const list = { state: "ok", problem: null, repositories: [{ repository: "Acme/A", shown: true }, { repository: "acme/b", shown: false }] };
  assert.deepEqual(listedIn(doc, list).projects.map((p) => p.repository), ["acme/a"]);
  for (const other of [null, { ...list, state: "missing", repositories: [] }, { ...list, problem: "x" }]) assert.equal(listedIn(doc, other), doc);
  assert.equal(listedIn(null, list), null);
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

// ---- more than one page

const openPr = (number, author = { login: "Ada", __typename: "User" }) => ({
  number, title: `Change ${number}`, url: `https://github.com/acme/big/pull/${number}`, isDraft: false, createdAt: new Date(NOW - number * 60_000).toISOString(),
  headRefOid: `h${number}`, author, commits: { nodes: [] }, reviews: { nodes: [] }, timelineItems: { nodes: [] },
});
const BIG = [{ repository: "acme/big", alias: "big" }];

// gh as GitHub pages it: 100 pull requests and 100 review-requested hits a call, each connection
// from the cursor the call names, and only the connections the query asks for.
function pagedGh({ prs = [], asked = [], size = 100 } = {}) {
  const calls = [];
  const variable = (args, name) => args.find((a) => a.startsWith(`${name}=`))?.slice(name.length + 1) ?? null;
  const page = (list, after) => {
    const from = after ? Number(after) : 0;
    const nodes = list.slice(from, from + size);
    return { pageInfo: { hasNextPage: from + nodes.length < list.length, endCursor: String(from + nodes.length) }, nodes };
  };
  return {
    calls,
    run: async () => ({ code: 0, stdout: recorded("gh-auth-status.json"), stderr: "" }),
    runGh: async (_repository, args) => {
      const query = variable(args, "query");
      const call = { prs: query.includes("pullRequests("), asked: query.includes("search("), prsAfter: variable(args, "prsAfter"), askedAfter: variable(args, "askedAfter") };
      calls.push(call);
      const data = { viewer: { login: "me-work" }, repository: { id: "R_1" } };
      if (call.prs) data.repository.pullRequests = page(prs, call.prsAfter);
      if (call.asked) data.search = { issueCount: asked.length, ...page(asked.map((number) => ({ number })), call.askedAfter) };
      return { ok: true, code: 0, stdout: JSON.stringify({ data }), stderr: "" };
    },
  };
}

test("a repository with more than 100 open pull requests lists them all", async () => {
  const gh = pagedGh({ prs: Array.from({ length: 250 }, (_v, i) => openPr(i + 1)) });
  const [project] = (await collect({ repositories: BIG, kept: keptFrom(null), now: NOW }, gh)).projects;
  assert.equal(project.error, null);
  assert.equal(project.rows.length, 250);
  assert.ok(project.rows.some((r) => r.number === 250), "one from the third page");
  assert.equal(project.cut, undefined, "read to its end");
  assert.deepEqual(gh.calls.map((c) => c.prsAfter), [null, "100", "200"]);
  assert.deepEqual(gh.calls.map((c) => c.asked), [true, false, false], "a connection read to its end is not asked for again");
});

test("a pull request past the first 100 review-requested hits is still listed as asked of you", async () => {
  const prs = Array.from({ length: 130 }, (_v, i) => openPr(i + 1));
  const gh = pagedGh({ prs, asked: prs.map((p) => p.number) });
  const doc = await collect({ repositories: BIG, kept: keptFrom(null), now: NOW }, gh);
  const [project] = doc.projects;
  assert.equal(project.rows.length, 130);
  assert.ok(project.rows.every((r) => r.place === PLACES.ASKED), "also the 30 the first page of hits did not hold");
  assert.equal(doc.count, 130, "the switcher's count follows");
  assert.deepEqual(gh.calls.map((c) => [c.prsAfter, c.askedAfter]), [[null, null], ["100", "100"]]);
});

test("a repository at the paging bound says its list was cut, and the mode says so under its group", async () => {
  const gh = pagedGh({ prs: Array.from({ length: PAGES * 100 + 50 }, (_v, i) => openPr(i + 1)) });
  const doc = await collect({ repositories: BIG, kept: keptFrom(null), now: NOW }, gh);
  const [project] = doc.projects;
  assert.equal(gh.calls.length, PAGES, "no call past the bound");
  assert.equal(project.rows.length, PAGES * 100);
  assert.equal(project.cut, true);
  assert.equal(doc.v, 1, "an added field, the same document");
  const [group] = viewOf(doc, {}, {}, NOW).groups;
  assert.equal(group.cut, CUT);
  assert.match(CUT, /not complete/);
  const whole = await collect({ repositories: REPOS, kept: keptFrom(null), now: NOW }, fakeGh({ answers: ANSWERS }));
  assert.deepEqual(viewOf(whole, {}, {}, NOW).groups.map((g) => g.cut), [null, null]);
});

test("more review-requested hits than GitHub's search hands out cut the list too", async () => {
  const prs = Array.from({ length: 120 }, (_v, i) => openPr(i + 1));
  const gh = pagedGh({ prs, asked: prs.map((p) => p.number) });
  const short = { ...gh, runGh: async (repository, args) => {
    const r = await gh.runGh(repository, args);
    const json = JSON.parse(r.stdout);
    if (json.data.search) json.data.search.pageInfo.hasNextPage = false;
    return { ...r, stdout: JSON.stringify(json) };
  } };
  const [project] = (await collect({ repositories: BIG, kept: keptFrom(null), now: NOW }, short)).projects;
  assert.equal(project.cut, true, "120 hits counted, 100 handed out");
});

test("a page that cannot be read fails the repository, which keeps its last rows", async () => {
  const gh = pagedGh({ prs: Array.from({ length: 150 }, (_v, i) => openPr(i + 1)) });
  const first = await collect({ repositories: BIG, kept: keptFrom(null), now: NOW - HOUR }, gh);
  const failing = { ...gh, runGh: async (repository, args) => (args.some((a) => a === "prsAfter=100") ? { ok: false, code: 1, stdout: "", stderr: "HTTP 502", error: "gh api graphql failed: HTTP 502" } : gh.runGh(repository, args)) };
  const [project] = (await collect({ repositories: BIG, kept: first, now: NOW }, failing)).projects;
  assert.match(project.error, /HTTP 502/);
  assert.equal(project.rows.length, 150, "the rows of the last whole read, never half a list");
});

test("a pull request whose author's account is gone is listed under a fixed word, never as the viewer's own", async () => {
  const gh = pagedGh({ prs: [openPr(1, null), openPr(2, { login: "me-work", __typename: "User" }), openPr(3)] });
  const doc = await collect({ repositories: BIG, kept: keptFrom(null), now: NOW }, gh);
  assert.deepEqual(doc.projects[0].rows.map((r) => [r.number, r.author]).sort(), [[1, "deleted account"], [3, "Ada"]]);
  assert.equal(DELETED_AUTHOR, "deleted account");
  assert.deepEqual(filtersOf(doc, {}).people, [EVERYONE, "Ada", "deleted account"]);
  assert.deepEqual(viewOf(doc, { person: "deleted account" }, {}, NOW).groups[0].rows.map((r) => r.number), [1]);
});

// ---- the kept list

test("with a kept list and nothing published yet the mode draws the kept rows, not that it is reading", async () => {
  const kept = await collect({ repositories: REPOS, kept: keptFrom(null), now: NOW - HOUR }, fakeGh({ answers: ANSWERS }));
  const view = viewOf(null, {}, {}, NOW, false, kept);
  assert.equal(view.message, null);
  assert.deepEqual(view.groups.map((g) => [g.alias, g.rows.length]), [["webshop", 6], ["payments", 1]]);
  assert.equal(view.count, 3);
  assert.equal(view.filters.shown, true);
  assert.equal(viewOf(null, {}, {}, NOW, true, kept).failure, null, "a read that gave nothing leaves the kept rows");
});

test("the poll's answer replaces the kept rows", async () => {
  const kept = await collect({ repositories: REPOS, kept: keptFrom(null), now: NOW - HOUR }, fakeGh({ answers: ANSWERS }));
  const published = await collect({ repositories: [REPOS[1]], kept, now: NOW }, fakeGh({ answers: ANSWERS }));
  assert.deepEqual(viewOf(published, {}, {}, NOW, false, kept).groups.map((g) => g.alias), ["payments"]);
});

test("with no kept file the mode says it is reading; while the file is still being looked for it says nothing", () => {
  assert.equal(viewOf(null, {}, {}, NOW, false, null).message, READING);
  const unread = viewOf(null, {}, {}, NOW, false, UNREAD);
  assert.equal(unread.message, null);
  assert.deepEqual(unread.groups, []);
  assert.equal(viewOf(null, {}, {}, NOW, true, UNREAD).failure, FAILURE, "a failed read is still said");
});

test("the kept list is the document reviews.mjs left on disk, or nothing", async () => {
  assert.equal(keptPath("C:\\h\\"), "C:/h/backlog/reviews.json");
  assert.equal(keptPath("C:/h"), reviewsPath("C:/h"));
  const doc = { v: 1, readAt: 5, count: 0, error: null, projects: [] };
  const seen = [];
  assert.deepEqual(await readKept({ appHome: "C:/h", read: async (file) => { seen.push(file); return `${JSON.stringify(doc)}\n`; } }), doc);
  assert.deepEqual(seen, ["C:/h/backlog/reviews.json"]);
  assert.equal(await readKept({ appHome: "C:/h", read: async () => { throw new Error("no such file"); } }), null);
  assert.equal(await readKept({ appHome: "C:/h", read: () => { throw new Error("no such file"); } }), null);
  assert.equal(await readKept({ appHome: "C:/h", read: async () => "{ half" }), null);
  assert.equal(await readKept({ appHome: "C:/h", read: async () => '{"v":2,"projects":[]}' }), null);
});

test("the poll reads every 2 minutes, and again on opening a list older than 30 seconds", () => {
  assert.equal(REVIEWS, "backlog.reviews");
  assert.equal(POLL_MS, 120_000);
  assert.equal(STALE_MS, 30_000);
  assert.equal(isStale(null, NOW), true);
  assert.equal(isStale({ readAt: NOW - 29_000 }, NOW), false);
  assert.equal(isStale({ readAt: NOW - 30_000 }, NOW), true);
});

test("the poll runs the installed script with the list's shown repositories, or the kept ones", async () => {
  assert.equal(scriptPath("C:\\h\\"), "C:/h/mods/backlog-reviews/reviews.mjs");
  assert.deepEqual(scriptArgs("C:/h", null), ["C:/h/mods/backlog-reviews/reviews.mjs", "--app-home", "C:/h"]);
  assert.deepEqual(scriptArgs("C:/h", [REPOS[0]], "acme/webshop").slice(3), ["--repositories", JSON.stringify([REPOS[0]]), "--only", "acme/webshop"]);
  assert.equal(documentFrom("nope"), null);
  assert.equal(documentFrom('{"v":2,"projects":[]}'), null);
  const seen = [];
  const exec = async (command, args) => { seen.push([command, ...args]); return { code: 0, stdout: '{"v":1,"readAt":1,"count":0,"error":null,"projects":[]}\n' }; };
  const doc = await readReviews({ exec, appHome: "C:/h", read: async () => null });
  assert.equal(doc.readAt, 1);
  assert.ok(!seen[0].includes("--repositories"), "no list yet: the kept repositories");
  const asked = [];
  const read = async (file) => { asked.push(file); return '{"repositories":[{"repository":"acme/webshop","alias":"webshop"},{"repository":"acme/old","shown":false}]}'; };
  await readReviews({ exec, appHome: "C:/h", read, only: "acme/webshop" });
  assert.deepEqual(asked, ["C:/h/backlog/repositories.json"]);
  assert.deepEqual(seen[1].slice(4), ["--repositories", JSON.stringify([REPOS[0]]), "--only", "acme/webshop"]);
  assert.equal(await readReviews({ exec: async () => ({ code: 1, stdout: "" }), appHome: "C:/h", read }), null);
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

// A mod imports only its own folder, so the Menu's stack is named here and in backlog-area.
test("the mode is the child of the Menu's stack that backlog-area switches to and the layout holds", () => {
  assert.equal(MENU_STACK, AREA_MENU_STACK);
  assert.equal(MENU_CHILD, MENU_MODES.find((m) => m.id === "reviews").child);
  const layout = JSON.parse(fs.readFileSync(path.join(HERE, "..", "..", "layouts", "backlog.json"), "utf8"));
  const find = (node, id) => (node?.id === id ? node : (node?.children ?? []).map((c) => find(c, id)).find(Boolean) ?? null);
  const stack = find(layout, MENU_STACK);
  assert.equal(stack?.type, "stack");
  assert.ok(stack.children.some((c) => c.id === MENU_CHILD), "the stack holds the mode");
});

test("the mode is shown while it is the Menu's active mode and the Menu is not collapsed", () => {
  const tree = (active, hidden) => ({ id: "root", children: [{ id: "sidebar", hidden, children: [{ id: MENU_STACK, type: "stack", active, children: [{ id: "menu-work" }, { id: MENU_CHILD }] }] }] });
  assert.equal(shownIn(tree(MENU_CHILD)), true);
  assert.equal(shownIn(tree("menu-work")), false, "another mode");
  assert.equal(shownIn(tree(MENU_CHILD, true)), false, "the Menu collapsed");
  assert.equal(shownIn(null), false, "no layout yet");
});

test("main.js names the Menu's stack through reviews.js alone", () => {
  const main = fs.readFileSync(path.join(HERE, "main.js"), "utf8");
  assert.doesNotMatch(main, /MENU_STACK\s*=|"menu-modes"|function shownIn/);
  const imported = /import \{([^}]*)\} from "\.\/reviews\.js"/.exec(main)[1].split(",").map((n) => n.trim());
  assert.ok(imported.includes("shownIn"), "the one reading of the stack");
});

test("the mode raises no toast", () => {
  const main = fs.readFileSync(path.join(HERE, "main.js"), "utf8");
  const herdr = /import \{([^}]*)\} from "herdr"/.exec(main)[1].split(",").map((n) => n.trim());
  assert.ok(!herdr.includes("notify"), "herdr's notify is the toast, and the mode does not import it");
});
