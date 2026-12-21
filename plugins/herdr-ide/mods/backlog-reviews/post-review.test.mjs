// Posting the approved remarks as one review: post-review.mjs (the request, the moved head, the lost
// answer, a refusal) against recorded gh answers, and the Remarks tab's bar (remarks-tab.js postBarOf).
// Nothing is sent to GitHub.
//   node --test plugins/backlog-herdr/mods/backlog-reviews/post-review.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { AI_LABEL, GH_RUNS_MAX, IN_REVIEW_SESSION, LOST_CANDIDATES, SKEW_MS, argsOf, arrivedOf, candidatesOf, isPending, isRefusal, labelled, offReason, post, refusalOf, reviewRequest, sameComments, sessionRefusal } from "./post-review.mjs";
import { runGh } from "./github-accounts.mjs";
import { CHANGED_SINCE, NEEDS_WORDS, NOT_POSTED_SESSION, NO_HEAD, POSTING, POST_ACTIONS, postAnswerOf, postBarOf, postNoteOf, remarksOf, rowOf, toPostOf } from "./remarks-tab.js";

const HEAD = "c3c3c3c";
const REPO = "acme/webshop";
const URL = "https://github.com/acme/webshop/pull/412#pullrequestreview-9001";
const NOW = Date.parse("2026-12-17T12:00:00Z");

const REMARKS = [
  { id: "r1", head: HEAD, from: "review", decision: "approved", kind: "Problem", file: "src/Basket.cs", line: 17, side: "new", text: "The basket is dropped." },
  { id: "r2", head: HEAD, from: "review", decision: "approved", kind: "Question", file: "src/Old.cs", line: 4, side: "old", text: "Was this used?", drafted: "Is it used?", editedAt: 1 },
  { id: "r3", head: null, from: "person", decision: "approved", kind: "Suggestion", file: "src/Basket.cs", line: 20, side: "new", text: "Name it guestBasket." },
  { id: "r4", head: HEAD, from: "review", decision: "approved", kind: "Problem", file: "docs/README.md", line: null, side: "new", text: "The README still says otherwise." },
  { id: "r5", head: HEAD, from: "review", decision: "rejected", kind: "Problem", file: "src/Basket.cs", line: 30, side: "new", text: "Not a problem." },
  { id: "r6", head: HEAD, from: "review", decision: null, kind: "Question", file: "src/Basket.cs", line: 31, side: "new", text: "Still to decide." },
  { id: "r7", head: HEAD, from: "review", decision: "approved", kind: "Problem", file: "src/Basket.cs", line: 40, side: "new", text: "Posted before.", posted: { id: 1, url: "x", at: 1 } },
];

// A review folder with its remarks, spread into post's deps. `env` is herdr's environment, named in
// every call: the suite itself may run under a Claude session, where post refuses.
function folder(remarks = REMARKS) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "post-review-"));
  const file = path.join(dir, "remarks.json");
  fs.writeFileSync(file, JSON.stringify(remarks));
  return { dir, file, temp: path.join(dir, "post.json"), env: {} };
}

// This process's environment without the two variables post-review.mjs refuses on, plus `extra`.
function herdrEnv(extra = {}) {
  const { CLAUDECODE, BACKLOG_REVIEW, ...rest } = process.env;
  return { ...rest, ...extra };
}

// A runGh that answers each call from `answers` in turn — recorded gh answers — and keeps what it was
// asked, with the request file's contents read at the moment of the call.
function recorded(answers) {
  const calls = [];
  const runGh = async (repository, args) => {
    const at = args.indexOf("--input");
    calls.push({ repository, args, input: at >= 0 ? JSON.parse(fs.readFileSync(args[at + 1], "utf8")) : null });
    const next = answers.shift();
    if (!next) throw new Error(`no recorded answer for gh ${args.join(" ")}`);
    return { ok: next.code === 0, code: next.code, stdout: next.stdout ?? "", stderr: next.stderr ?? "", account: "me-work",
      error: next.code === 0 ? null : `gh ${args.slice(0, 2).join(" ")} failed for ${repository} as GitHub account me-work: ${(next.stderr ?? "").split("\n")[0] || "exit"}` };
  };
  return { runGh, calls };
}

const headAnswer = (sha = HEAD) => ({ code: 0, stdout: `${sha}\n` });
const postedAnswer = { code: 0, stdout: JSON.stringify({ id: 9001, html_url: URL, state: "COMMENTED" }) };

test("each button sends one review: the approved remarks not posted before, at the head they were made for", async () => {
  for (const { id: event } of POST_ACTIONS) {
    const f = folder();
    const gh = recorded([headAnswer(), postedAnswer]);
    const out = await post({ repository: REPO, number: 412, event, head: HEAD, message: "Thanks, two things." }, { ...f, runGh: gh.runGh, now: () => NOW });
    assert.equal(out.outcome, "posted", event);
    assert.deepEqual(gh.calls[0].args, ["api", `repos/${REPO}/pulls/412`, "--jq", ".head.sha"], "the head is read again first");
    assert.deepEqual(gh.calls[1].args.slice(0, 4), ["api", "--method", "POST", `repos/${REPO}/pulls/412/reviews`]);
    assert.deepEqual(gh.calls[1].input, {
      commit_id: HEAD, event,
      body: "Thanks, two things.\n\n`docs/README.md`\n\nAI: The README still says otherwise.",
      comments: [
        { path: "src/Basket.cs", line: 17, side: "RIGHT", body: "AI: The basket is dropped." },
        { path: "src/Old.cs", line: 4, side: "LEFT", body: "AI: Was this used?" },
        { path: "src/Basket.cs", line: 20, side: "RIGHT", body: "Name it guestBasket." },
      ],
    }, event);
    assert.equal(fs.existsSync(f.temp), false, "the request file is removed");
  }
});

test("after posting, the posted remarks carry the review's link; rejected, undecided and earlier ones are untouched", async () => {
  const f = folder();
  const gh = recorded([headAnswer(), postedAnswer]);
  const out = await post({ repository: REPO, number: 412, event: "COMMENT", head: HEAD }, { ...f, runGh: gh.runGh, now: () => NOW });
  assert.deepEqual(out.review, { id: 9001, url: URL });
  const stored = JSON.parse(fs.readFileSync(f.file, "utf8"));
  for (const id of ["r1", "r2", "r3", "r4"]) assert.deepEqual(stored.find((r) => r.id === id).posted, { id: 9001, url: URL, at: NOW }, id);
  assert.equal(stored.find((r) => r.id === "r5").posted, undefined);
  assert.equal(stored.find((r) => r.id === "r6").posted, undefined);
  assert.deepEqual(stored.find((r) => r.id === "r7").posted, { id: 1, url: "x", at: 1 });
  assert.deepEqual(out.remarks, stored, "the answer carries the list read again");
  // A second press posts none of them again.
  const again = await post({ repository: REPO, number: 412, event: "COMMENT", head: HEAD }, { ...f, runGh: recorded([]).runGh });
  assert.equal(again.outcome, "off");
});

test("the AI label: on every remark Claude drafted, edited or not, never twice; none on the person's or the message", () => {
  assert.equal(labelled({ from: "review", text: "x" }), `${AI_LABEL}x`);
  assert.equal(labelled({ from: "review", text: "x", drafted: "y", editedAt: 2 }), "AI: x");
  assert.equal(labelled({ from: "review", text: "AI: already" }), "AI: already");
  assert.equal(labelled({ from: "person", text: "mine" }), "mine");
  const req = reviewRequest({ remarks: [], message: "My words", event: "APPROVE", head: HEAD });
  assert.deepEqual(req, { commit_id: HEAD, event: "APPROVE", body: "My words", comments: [] });
});

test("Comment only and Request changes need a remark or a message; Approve pull request works without either", async () => {
  assert.equal(offReason("COMMENT", [], ""), NEEDS_WORDS);
  assert.equal(offReason("REQUEST_CHANGES", [], "  "), NEEDS_WORDS);
  assert.equal(offReason("REQUEST_CHANGES", [], "fix it"), null);
  assert.equal(offReason("APPROVE", [], ""), null);
  const f = folder(REMARKS.filter((r) => r.decision !== "approved"));
  const off = await post({ repository: REPO, number: 412, event: "COMMENT", head: HEAD }, { ...f, runGh: recorded([]).runGh });
  assert.equal(off.outcome, "off", "nothing asked of GitHub");
  const gh = recorded([headAnswer(), postedAnswer]);
  const ok = await post({ repository: REPO, number: 412, event: "APPROVE", head: HEAD }, { ...f, runGh: gh.runGh });
  assert.equal(ok.outcome, "posted");
  assert.deepEqual(gh.calls[1].input, { commit_id: HEAD, event: "APPROVE", comments: [] }, "an empty approval sends no body");
});

test("a moved head posts nothing and offers Review it again", async () => {
  const f = folder();
  const gh = recorded([headAnswer("d4d4d4d")]);
  const out = await post({ repository: REPO, number: 412, event: "COMMENT", head: HEAD }, { ...f, runGh: gh.runGh });
  assert.equal(out.outcome, "moved");
  assert.equal(out.head, "d4d4d4d");
  assert.equal(gh.calls.length, 1, "no review sent");
  assert.equal(JSON.parse(fs.readFileSync(f.file, "utf8")).some((r) => r.posted && r.id !== "r7"), false);
  assert.equal(postNoteOf(out).again, true);
});

test("a remark approved at an older head stays here: the rest post, and the bar says how many stayed", async () => {
  const remarks = [{ ...REMARKS[0], id: "old", head: "a1a1a1a" }, REMARKS[2]];
  const alone = folder([remarks[0]]);
  const none = recorded([]);
  assert.equal((await post({ repository: REPO, number: 412, event: "COMMENT", head: HEAD }, { ...alone, runGh: none.runGh })).outcome, "off");
  assert.equal(none.calls.length, 0, "nothing asked of GitHub");
  const f = folder(remarks);
  const gh = recorded([headAnswer(), postedAnswer]);
  const out = await post({ repository: REPO, number: 412, event: "COMMENT", head: HEAD }, { ...f, runGh: gh.runGh });
  assert.equal(out.outcome, "posted");
  assert.deepEqual(gh.calls[1].input.comments.map((c) => c.body), ["Name it guestBasket."]);
  assert.equal(out.remarks.find((r) => r.id === "old").posted, undefined);
  const list = remarksOf({ list: remarks }).list;
  assert.equal(postBarOf({ list, head: HEAD, author: "sanne" }).line, "1 approved remark will be posted to sanne's pull request. 1 approved on an older commit stays here.");
});

// gh's lines for a list read with --jq ".[] | @json": one JSON document a line.
const lines = (items) => ({ code: 0, stdout: items.map((item) => JSON.stringify(JSON.stringify(item))).join("\n") });
const timeout = { code: null, stderr: "" };
const listed = (over) => ({ user: { login: "me-work" }, commit_id: HEAD, state: "COMMENTED", body: "", submitted_at: "2026-12-17T12:00:05Z", html_url: URL, ...over });
// The line remarks of REMARKS as GitHub lists them on the review they were sent in.
const SENT_COMMENTS = [
  { path: "src/Basket.cs", line: 17, side: "RIGHT", body: "AI: The basket is dropped." },
  { path: "src/Old.cs", line: null, side: "LEFT", body: "AI: Was this used?" },
  { path: "src/Basket.cs", line: 20, side: "RIGHT", body: "Name it guestBasket." },
];
const WHOLE_FILE_BODY = "`docs/README.md`\n\nAI: The README still says otherwise.";
const commentsArgs = (id) => ["api", "--paginate", `repos/${REPO}/pulls/412/reviews/${id}/comments`, "--jq", ".[] | @json"];
const anyPosted = (f) => JSON.parse(fs.readFileSync(f.file, "utf8")).some((r) => r.posted && r.id !== "r7");

test("a lost answer reads GitHub's reviews: one that arrived is posted, none offers posting again, unreadable says look first", async () => {
  const older = { id: 1, commit_id: HEAD, state: "COMMENTED", body: "older", submitted_at: "2026-12-01T00:00:00Z", html_url: "old" };

  let f = folder();
  let gh = recorded([headAnswer(), timeout, lines([older, listed({ id: 9002, body: WHOLE_FILE_BODY })]), lines([...SENT_COMMENTS].reverse())]);
  let out = await post({ repository: REPO, number: 412, event: "COMMENT", head: HEAD }, { ...f, runGh: gh.runGh, now: () => NOW });
  assert.equal(out.outcome, "posted");
  assert.deepEqual(out.review, { id: 9002, url: URL });
  assert.deepEqual(gh.calls[2].args, ["api", "--paginate", `repos/${REPO}/pulls/412/reviews`, "--jq", ".[] | @json"]);
  assert.deepEqual(gh.calls[3]?.args, commentsArgs(9002), "the review's comments are read before it is taken for the lost one");
  assert.equal(JSON.parse(fs.readFileSync(f.file, "utf8")).find((r) => r.id === "r1").posted.url, URL);

  f = folder();
  gh = recorded([headAnswer(), { code: 1, stderr: "gh: HTTP 502 Bad Gateway (HTTP 502)" }, lines([older, listed({ id: 9002, body: "something else" })])]);
  out = await post({ repository: REPO, number: 412, event: "COMMENT", head: HEAD }, { ...f, runGh: gh.runGh, now: () => NOW });
  assert.equal(out.outcome, "lost", "a 5xx may have posted: GitHub is read, and it is not there");
  assert.match(postNoteOf(out).text, /Post it again\.$/);
  assert.equal(anyPosted(f), false);

  f = folder();
  gh = recorded([headAnswer(), timeout, { code: 1, stderr: "connection reset" }]);
  out = await post({ repository: REPO, number: 412, event: "COMMENT", head: HEAD }, { ...f, runGh: gh.runGh, now: () => NOW });
  assert.equal(out.outcome, "unknown");
  assert.match(postNoteOf(out, "https://github.com/acme/webshop/pull/412").text, /Look on the pull request before you post again\.$/);
  assert.equal(postNoteOf(out, "https://github.com/acme/webshop/pull/412").url, "https://github.com/acme/webshop/pull/412");
});

// The lost review here has no body: three line remarks and no message, so a review the same account
// submitted just before, also without a body, agrees with it in everything but its comments.
const LINE_REMARKS = REMARKS.filter((r) => r.id !== "r4");

test("a lost answer is not an earlier review by the same account with other comments: nothing is marked posted", async () => {
  const f = folder(LINE_REMARKS);
  const earlier = listed({ id: 8000, submitted_at: "2026-12-17T11:59:00Z", html_url: "earlier" });
  const gh = recorded([headAnswer(), timeout, lines([earlier]), lines([{ path: "src/Other.cs", line: 3, side: "RIGHT", body: "Something else." }])]);
  const out = await post({ repository: REPO, number: 412, event: "COMMENT", head: HEAD }, { ...f, runGh: gh.runGh, now: () => NOW });
  assert.equal(out.outcome, "lost");
  assert.equal(out.review, null);
  assert.equal(anyPosted(f), false);
});

test("a lost answer is the review that holds the comments sent, also behind one that does not", async () => {
  const f = folder(LINE_REMARKS);
  const reviews = lines([listed({ id: 8000, submitted_at: "2026-12-17T11:59:00Z", html_url: "earlier" }), listed({ id: 9002 })]);
  const gh = recorded([headAnswer(), timeout, reviews, lines(SENT_COMMENTS), lines([{ path: "src/Other.cs", body: "Something else." }])]);
  const out = await post({ repository: REPO, number: 412, event: "COMMENT", head: HEAD }, { ...f, runGh: gh.runGh, now: () => NOW });
  assert.equal(out.outcome, "posted");
  assert.deepEqual(out.review, { id: 9002, url: URL });
  assert.deepEqual(gh.calls.slice(3).map((c) => c.args), [commentsArgs(9002)], "the newest is read first, and the reading stops at the match");

  const behind = folder(LINE_REMARKS);
  const later = lines([listed({ id: 9002 }), listed({ id: 9100, submitted_at: "2026-12-17T12:00:20Z", html_url: "later" })]);
  const again = recorded([headAnswer(), timeout, later, lines([{ path: "src/Other.cs", body: "Something else." }]), lines(SENT_COMMENTS)]);
  const found = await post({ repository: REPO, number: 412, event: "COMMENT", head: HEAD }, { ...behind, runGh: again.runGh, now: () => NOW });
  assert.deepEqual(found.review, { id: 9002, url: URL });
  assert.deepEqual(again.calls.slice(3).map((c) => c.args), [commentsArgs(9100), commentsArgs(9002)]);
});

test("a lost answer whose likely review cannot be compared says look first, and marks nothing posted", async () => {
  const f = folder(LINE_REMARKS);
  const gh = recorded([headAnswer(), timeout, lines([listed({ id: 9002 })]), { code: 1, stderr: "connection reset" }]);
  const out = await post({ repository: REPO, number: 412, event: "COMMENT", head: HEAD }, { ...f, runGh: gh.runGh, now: () => NOW });
  assert.equal(out.outcome, "unknown");
  assert.match(postNoteOf(out, "https://github.com/acme/webshop/pull/412").text, /Look on the pull request before you post again\.$/);
  assert.equal(anyPosted(f), false);
});

test("a lost bare approval is an equal bare review: found, with no remark to mark", async () => {
  const f = folder(REMARKS.filter((r) => r.decision !== "approved"));
  const before = JSON.parse(fs.readFileSync(f.file, "utf8"));
  const gh = recorded([headAnswer(), timeout, lines([listed({ id: 9002, state: "APPROVED" })]), lines([])]);
  const out = await post({ repository: REPO, number: 412, event: "APPROVE", head: HEAD }, { ...f, runGh: gh.runGh, now: () => NOW });
  assert.equal(out.outcome, "posted");
  assert.deepEqual(out.review, { id: 9002, url: URL });
  assert.deepEqual(JSON.parse(fs.readFileSync(f.file, "utf8")), before);
});

test("what looks like the lost review: the same head, kind, words and account, submitted since the press, newest first", () => {
  const request = { commit_id: HEAD, event: "COMMENT", body: "Words." };
  const at = (ms) => new Date(ms).toISOString();
  const rows = [
    ["it", listed({ id: 1, body: "Words." }), true],
    ["another kind", listed({ id: 2, body: "Words.", state: "APPROVED" }), false],
    ["another head", listed({ id: 3, body: "Words.", commit_id: "zzz" }), false],
    ["other words", listed({ id: 4, body: "Other words." }), false],
    ["another reviewer", listed({ id: 5, body: "Words.", user: { login: "milan" } }), false],
    ["the login in another case", listed({ id: 6, body: "Words.", user: { login: "ME-Work" } }), true],
    ["within the clocks' drift before the press", listed({ id: 7, body: "Words.", submitted_at: at(NOW - SKEW_MS) }), true],
    ["before that", listed({ id: 8, body: "Words.", submitted_at: at(NOW - SKEW_MS - 1000) }), false],
  ];
  for (const [name, review, alike] of rows) assert.equal(candidatesOf(lines([review]).stdout, request, NOW, "me-work").length, alike ? 1 : 0, name);
  assert.deepEqual(candidatesOf(lines(rows.map((r) => r[1])).stdout, request, NOW, "me-work").map((c) => c.id), [7, 6, 1]);
  assert.equal(candidatesOf(lines([listed({ id: 5, body: "Words.", user: { login: "milan" } })]).stdout, request, NOW).length, 1, "an unknown account narrows nothing");
  assert.deepEqual(candidatesOf(lines([listed({ id: 9, body: null })]).stdout, { commit_id: HEAD, event: "COMMENT" }, NOW), [{ id: 9, url: URL }], "no body is an empty one");
  assert.equal(candidatesOf("gh: cut off", request, NOW), null, "a list that cannot be read is no list");
});

test("a review's comments are the ones sent when each file and its words are there as often, whatever the order", () => {
  const request = { comments: SENT_COMMENTS };
  const twice = { comments: [SENT_COMMENTS[0], SENT_COMMENTS[0]] };
  assert.equal(sameComments(lines([...SENT_COMMENTS].reverse()).stdout, request), true);
  assert.equal(sameComments(lines(SENT_COMMENTS.map((c) => ({ path: c.path, body: `${c.body}\r\n` }))).stdout, request), true, "GitHub's line ends and outer blanks are not a difference");
  assert.equal(sameComments(lines(SENT_COMMENTS.slice(1)).stdout, request), false, "one short");
  assert.equal(sameComments(lines([...SENT_COMMENTS, { path: "src/Other.cs", body: "More." }]).stdout, request), false, "one more");
  assert.equal(sameComments(lines(SENT_COMMENTS.map((c) => ({ ...c, path: "src/Elsewhere.cs" }))).stdout, request), false, "the same words on another file");
  assert.equal(sameComments(lines([SENT_COMMENTS[0], SENT_COMMENTS[1]]).stdout, twice), false, "the same remark twice is not two different ones");
  assert.equal(sameComments(lines([SENT_COMMENTS[0], SENT_COMMENTS[0]]).stdout, twice), true);
  assert.equal(sameComments(lines([SENT_COMMENTS[0], SENT_COMMENTS[1], SENT_COMMENTS[1]]).stdout, { comments: [SENT_COMMENTS[0], SENT_COMMENTS[0], SENT_COMMENTS[1]] }), false, "as many, of the same two, but not each as often");
  assert.equal(sameComments("", { comments: [] }), true, "none sent, none there");
  assert.equal(sameComments("gh: cut off", request), null);
});

test("at most LOST_CANDIDATES reviews are read for a lost answer; more that look like it is not known", async () => {
  const request = { comments: SENT_COMMENTS };
  const other = lines([{ path: "src/Other.cs", body: "Something else." }]);
  const read = (answers) => { const asked = []; return { asked, read: async (id) => { asked.push(id); return { ok: true, ...answers(id) }; } }; };
  const many = Array.from({ length: LOST_CANDIDATES + 1 }, (_, i) => ({ id: 100 + i, url: `u${i}` }));

  let r = read(() => other);
  assert.deepEqual(await arrivedOf(many.slice(0, LOST_CANDIDATES), request, r.read), { review: null, error: null }, "each read, none is it");
  assert.deepEqual(r.asked, many.slice(0, LOST_CANDIDATES).map((c) => c.id));

  r = read(() => other);
  const out = await arrivedOf(many, request, r.read);
  assert.equal(out.review, null);
  assert.match(out.error, /more than \d+ reviews look like it/);
  assert.equal(r.asked.length, LOST_CANDIDATES, "the one past the bound is never read");

  r = read((id) => (id === 101 ? lines(SENT_COMMENTS) : other));
  assert.deepEqual(await arrivedOf(many, request, r.read), { review: many[1], error: null });
  assert.deepEqual(await arrivedOf([{ id: null, url: "x" }], request, r.read), { review: null, error: "GitHub listed it without an id." });
});

test("the slowest post starts GH_RUNS_MAX gh processes: a token read before each call, with an account chosen", async () => {
  const f = folder(LINE_REMARKS);
  const alike = Array.from({ length: LOST_CANDIDATES }, (_, i) => listed({ id: 9100 + i }));
  const other = lines([{ path: "src/Other.cs", body: "Something else." }]);
  // gh as the process runner sees it: the chosen account's token, then the call it was read for.
  const started = [];
  const run = async (command, args) => {
    started.push([command, ...args.slice(0, 2)].join(" "));
    if (args[0] === "auth") return { code: 0, stdout: "stand-in-token\n", stderr: "" };
    if (args.includes("POST")) return { code: null, stdout: "", stderr: "" };
    if (args.includes(".head.sha")) return { code: 0, stdout: `${HEAD}\n`, stderr: "" };
    return { code: 0, stdout: (args[2].endsWith("/reviews") ? lines(alike) : other).stdout, stderr: "" };
  };
  const chosen = { appHome: f.dir, readText: async () => JSON.stringify({ [REPO]: "me-work" }), run, env: {} };
  const out = await post({ repository: REPO, number: 412, event: "COMMENT", head: HEAD }, { ...f, runGh: (repository, args) => runGh(repository, args, chosen), now: () => NOW });
  assert.equal(out.outcome, "lost", "every look-alike read, none of them it");
  assert.equal(started.filter((s) => s === "gh auth token").length, started.length / 2, "one token read before each call");
  assert.equal(started.length, GH_RUNS_MAX);
});

test("a refusal shows GitHub's reason and keeps every remark", async () => {
  const f = folder();
  const before = fs.readFileSync(f.file, "utf8");
  const refusal = { code: 1, stdout: JSON.stringify({ message: "Unprocessable Entity", errors: ["Pull request review thread line must be part of the diff"] }), stderr: "gh: Unprocessable Entity (HTTP 422)" };
  const gh = recorded([headAnswer(), refusal]);
  const out = await post({ repository: REPO, number: 412, event: "REQUEST_CHANGES", head: HEAD, message: "Keep me" }, { ...f, runGh: gh.runGh });
  assert.equal(out.outcome, "refused");
  assert.equal(out.error, "Unprocessable Entity: Pull request review thread line must be part of the diff");
  assert.equal(gh.calls.length, 2, "a refusal is not checked for: it posted nothing");
  assert.equal(fs.readFileSync(f.file, "utf8"), before, "every remark kept as it was");
  assert.equal(postNoteOf(out).text, "GitHub refused the review: Unprocessable Entity: Pull request review thread line must be part of the diff. Your remarks and message are kept.");
  assert.equal(isRefusal({ stderr: "gh: Not Found (HTTP 404)" }), true);
  assert.equal(isRefusal({ stderr: "gh: Server Error (HTTP 500)" }), false);
  assert.equal(refusalOf({ stdout: "", stderr: "gh: Forbidden (HTTP 403)\n" }), "gh: Forbidden (HTTP 403)");
});

test("what the bar reads from a run of post-review.mjs: its answer, a refusal as not posted, else unknown", () => {
  const answer = { v: 1, outcome: "moved", error: null, review: null, head: HEAD, remarks: [] };
  assert.deepEqual(postAnswerOf({ code: 0, stdout: `${JSON.stringify(answer)}\n`, stderr: "" }), answer);
  // Exit 2: the script refused before it read or sent anything, so nothing is on GitHub.
  const refused = postAnswerOf({ code: 2, stdout: "", stderr: `${IN_REVIEW_SESSION}\n` });
  assert.deepEqual(refused, { outcome: "session", error: null });
  const note = postNoteOf(refused, "https://github.com/acme/webshop/pull/412");
  assert.deepEqual(note, { tone: "warning", text: NOT_POSTED_SESSION, again: false, url: null });
  assert.equal(NOT_POSTED_SESSION, "The review was not posted: herdr was started from a Claude session's shell. Start herdr from another shell, then post again.");
  assert.doesNotMatch(note.text, /Look on the pull request/);
  // No answer, and no refusal: whether GitHub took the review is not known.
  for (const r of [{ code: 1, stdout: "", stderr: "boom\n" }, { code: 0, stdout: "not json" }, { code: null, stderr: "timed out" }, null]) {
    assert.equal(postAnswerOf(r).outcome, "unknown");
  }
  assert.equal(postAnswerOf({ code: 1, stdout: "", stderr: "boom\n" }).error, "post-review.mjs gave no answer (boom).");
  assert.equal(postAnswerOf(null).error, "post-review.mjs gave no answer (no output).");
});

test("the head that cannot be read posts nothing", async () => {
  const f = folder();
  const gh = recorded([{ code: 1, stderr: "gh: Bad credentials (HTTP 401)" }]);
  const out = await post({ repository: REPO, number: 412, event: "APPROVE", head: HEAD }, { ...f, runGh: gh.runGh });
  assert.equal(out.outcome, "failed");
  assert.equal(gh.calls.length, 1);
});

test("the bar: what is posted and to whom, how many stay, which buttons are off and why", () => {
  const list = remarksOf({ list: REMARKS }).list;
  const bar = postBarOf({ list, author: "sanne" });
  assert.equal(bar.line, "4 approved remarks will be posted to sanne's pull request, 3 marked \"AI: \" as Claude drafted them. 1 still to decide and 1 rejected stay here.");
  assert.ok(bar.line.includes(`"${AI_LABEL}"`), "the bar names the label post-review.mjs adds");
  const one = postBarOf({ list: list.filter((r) => r.id === "r1"), author: "sanne" });
  assert.equal(one.line, "1 approved remark will be posted to sanne's pull request, marked \"AI: \" as Claude drafted it.");
  const all = postBarOf({ list: list.filter((r) => r.id === "r1" || r.id === "r2"), author: "sanne" });
  assert.equal(all.line, "2 approved remarks will be posted to sanne's pull request, all marked \"AI: \" as Claude drafted them.");
  assert.deepEqual(bar.actions.map((a) => [a.label, a.disabled]), [["Comment only", null], ["Request changes", null], ["Approve pull request", null]]);
  const none = postBarOf({ list: list.filter((r) => r.decision === "rejected"), author: "sanne" });
  assert.equal(none.line, "No remarks will be posted to sanne's pull request. 1 rejected stays here.");
  assert.deepEqual(none.actions.map((a) => a.disabled), [NEEDS_WORDS, NEEDS_WORDS, null]);
  assert.deepEqual(postBarOf({ list: [], message: "LGTM" }).actions.map((a) => a.disabled), [null, null, null]);
  assert.equal(postBarOf({ list: [] }).line, "No remarks will be posted to the pull request.");
  const busy = postBarOf({ list, busy: true });
  assert.deepEqual(busy.actions.map((a) => a.disabled), [POSTING, POSTING, POSTING], "a second press while posting does nothing");
  assert.equal(busy.note.text, POSTING);
  assert.deepEqual(postBarOf({ list, moved: true }).actions.map((a) => a.disabled), [CHANGED_SINCE, CHANGED_SINCE, CHANGED_SINCE]);
  assert.deepEqual(postBarOf({ list, head: null }).actions.map((a) => a.disabled), [NO_HEAD, NO_HEAD, NO_HEAD]);
  const posted = rowOf(remarksOf({ list: REMARKS }).list.find((r) => r.id === "r7"));
  assert.deepEqual(posted.posted, { label: "Posted", url: "x" });
  assert.deepEqual(postNoteOf({ outcome: "posted", review: { url: URL } }), { tone: "info", text: "The review is posted.", again: false, url: URL });
});

test("the bar counts the comments the press sends: an approved remark without a file, without words or of no kind is in neither", () => {
  const approved = (id, over) => ({ id, head: HEAD, from: "review", decision: "approved", kind: "Problem", file: "src/Basket.cs", line: 3, side: "new", text: "Words.", ...over });
  const left = [approved("n1", { file: "" }), approved("n2", { text: "  " }), approved("n3", { kind: "Nit" }), approved("n4", { head: "a1a1a1a" })];
  for (const r of left) {
    assert.equal(isPending(r, HEAD), false, r.id);
    assert.deepEqual(toPostOf([r], HEAD), [], r.id);
  }
  const stored = [...REMARKS, ...left];
  const request = reviewRequest({ remarks: stored, event: "COMMENT", head: HEAD });
  // What GitHub is sent: each line comment, and each whole-file remark in the body under its file's name.
  const sent = [...request.comments.map((c) => c.body), ...request.body.split("\n\n").filter((p) => !p.startsWith("`"))];
  const list = remarksOf({ list: stored }).list;
  assert.equal(sent.length, 4);
  assert.equal(toPostOf(list, HEAD).length, sent.length);
  assert.deepEqual(toPostOf(list, HEAD).map((r) => r.id), stored.filter((r) => isPending(r, HEAD)).map((r) => r.id));
  const drafted = sent.filter((body) => body.startsWith(AI_LABEL)).length;
  assert.ok(postBarOf({ list, head: HEAD, author: "sanne" }).line.startsWith(`${sent.length} approved remarks will be posted to sanne's pull request, ${drafted} marked "AI: " as Claude drafted them.`));
});

test("in a marked review session post sends nothing: gh is not asked and the remarks stay as they are", async () => {
  const f = folder();
  const before = fs.readFileSync(f.file, "utf8");
  const gh = recorded([headAnswer(), postedAnswer]);
  await assert.rejects(
    post({ repository: REPO, number: 412, event: "COMMENT", head: HEAD }, { ...f, runGh: gh.runGh, env: { BACKLOG_REVIEW: "1" } }),
    /review session/,
  );
  assert.equal(gh.calls.length, 0);
  assert.equal(fs.readFileSync(f.file, "utf8"), before);
});

test("under any Claude session post sends nothing: gh is not asked and the remarks stay as they are", async () => {
  const f = folder();
  const before = fs.readFileSync(f.file, "utf8");
  const gh = recorded([headAnswer(), postedAnswer]);
  await assert.rejects(
    post({ repository: REPO, number: 412, event: "COMMENT", head: HEAD }, { ...f, runGh: gh.runGh, env: { CLAUDECODE: "1" } }),
    /Claude session/,
  );
  assert.equal(gh.calls.length, 0);
  assert.equal(fs.readFileSync(f.file, "utf8"), before);
});

test("what refuses a post: the review mark, or CLAUDECODE holding anything; neither, or an empty one, does not", () => {
  const rows = [
    [{ BACKLOG_REVIEW: "1" }, true],
    [{ CLAUDECODE: "1" }, true],
    [{ CLAUDECODE: "true" }, true],
    [{ BACKLOG_REVIEW: "1", CLAUDECODE: "1" }, true],
    [{ CLAUDECODE: "" }, false],
    [{ BACKLOG_REVIEW: "0" }, false],
    [{}, false],
  ];
  for (const [env, refused] of rows) assert.equal(sessionRefusal(env) !== null, refused, JSON.stringify(env));
});

test("the script run in a marked review session, or under any Claude session, exits 2 and answers nothing", () => {
  const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "post-review.mjs");
  for (const [extra, says] of [[{ BACKLOG_REVIEW: "1" }, /review session/], [{ CLAUDECODE: "1" }, /Claude session/]]) {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "post-review-home-"));
    // Nothing stored and Comment only: where it runs this answers `off`, so no gh runs either way.
    const r = spawnSync(process.execPath, [script, "--repository", REPO, "--number", "412", "--event", "COMMENT", "--head", HEAD, "--app-home", home], { encoding: "utf8", env: herdrEnv(extra) });
    assert.equal(r.status, 2, JSON.stringify(extra));
    assert.equal(r.stdout, "");
    assert.match(r.stderr, says);
    assert.deepEqual(fs.readdirSync(home), [], "nothing is written under the app home");
  }
});

test("the script refuses arguments it cannot use, and answers on stdout", () => {
  assert.throws(() => argsOf(["--repository", REPO, "--number", "412", "--event", "MERGE", "--head", HEAD]), /--event/);
  assert.throws(() => argsOf(["--repository", REPO, "--number", "412", "--event", "APPROVE", "--head", "not a sha"]), /--head/);
  assert.throws(() => argsOf(["--repository", "nope", "--number", "412", "--event", "APPROVE", "--head", HEAD]), /--repository/);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "post-review-home-"));
  const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "post-review.mjs");
  // Nothing approved and no words: the script answers `off` without starting gh.
  const out = JSON.parse(execFileSync(process.execPath, [script, "--repository", REPO, "--number", "412", "--event", "COMMENT", "--head", HEAD, "--app-home", home], { encoding: "utf8", env: herdrEnv() }));
  assert.equal(out.outcome, "off");
  assert.deepEqual(out.remarks, []);
});
