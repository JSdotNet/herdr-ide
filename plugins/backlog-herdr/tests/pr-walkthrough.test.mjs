// The script of the pr-walkthrough and pr-review skills: reading a pull request's hunks, checking a walkthrough and a
// remark against them, the diff, file and issues commands, and where it all is stored.
//   node --test plugins/backlog-herdr/tests/pr-walkthrough.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import {
  diffText, filesOf, hunksOf, main, mergeReview, nextRemarkId, numbered, parsePr, remarkProblems, repositoryOfRemote, reviewProblems, reviewsFolder, stepLines, waitingByKind, walkthroughProblems,
} from "../skills/pr-walkthrough/assets/walkthrough.mjs";

const files = filesOf([
  { filename: "a.cs", status: "modified", additions: 3, deletions: 2, patch: "@@ -10,4 +10,5 @@ class A\n x\n@@ -40,2 +41,2 @@\n y" },
  { filename: "gone.cs", status: "removed", additions: 0, deletions: 3, patch: "@@ -1,3 +0,0 @@\n-x" },
  { filename: "logo.png", status: "added", additions: 0, deletions: 0 },
  { filename: "huge.json", status: "modified", additions: 9000, deletions: 1 },
]);
const rest = ["gone.cs", "logo.png", "huge.json"].map((file) => ({ file, why: "Generated." }));
const step = (over = {}) => ({ title: "T", text: "X", file: "a.cs", start: 11, end: 13, ...over });
const second = step({ start: 41, end: 42 });
const problems = (...steps) => walkthroughProblems({ gist: "G", steps, rest }, files);

test("reads a pull request from a URL, a short name and a number", () => {
  const here = () => "me/here";
  assert.deepEqual(parsePr("https://github.com/o/r.x/pull/12/files", here), { repository: "o/r.x", number: 12 });
  assert.deepEqual(parsePr("o/r#12", here), { repository: "o/r", number: 12 });
  assert.deepEqual(parsePr("#12", here), { repository: "me/here", number: 12 });
  for (const bad of ["", undefined, "main", "https://evil.example/o/r/pull/1"]) assert.throws(() => parsePr(bad, here));
});

test("reads both sides of a patch, leaving out a side without lines", () => {
  assert.deepEqual(hunksOf("@@ -5 +5,2 @@\n@@ -9,2 +10,0 @@"), [{ new: [5, 6], old: [5, 5] }, { new: null, old: [9, 10] }]);
  assert.deepEqual(hunksOf(undefined), []);
});

test("accepts steps inside one hunk, on either side", () => {
  assert.deepEqual(problems(step(), step({ start: 40, end: 41, side: "old" })), []);
  assert.deepEqual(problems(step(), second, { title: "T", text: "X", file: "gone.cs", start: 1, end: 3, side: "old" }), []);
  assert.deepEqual(problems(step(), second, { title: "T", text: "X", file: "logo.png" }), []);
  assert.deepEqual(problems(step(), second, { title: "T", text: "X", file: "huge.json", start: 500, end: 501 }), []);
});

test("refuses lines outside or across ranges, a missing range and an unknown file", () => {
  assert.match(problems(step({ start: 20, end: 21 }))[0], /outside one hunk \(new side: 10-14, 41-42\)/);
  assert.match(problems(step({ start: 12, end: 41 }))[0], /outside one hunk/);
  assert.match(problems(step({ start: 13, end: 11 }))[0], /start first/);
  assert.match(problems(step({ start: undefined, end: undefined }))[0], /give start and end/);
  assert.match(problems(step(), step({ file: "b.cs" }))[0], /b\.cs is not changed/);
});

test("refuses a changed file the walkthrough leaves out, and empty text", () => {
  assert.deepEqual(walkthroughProblems({ gist: "G", steps: [step(), second], rest: rest.slice(1) }, files), ["gone.cs is in no step and not in rest"]);
  assert.deepEqual(walkthroughProblems({ gist: " ", steps: [step({ text: "" }), second], rest }, files), ["gist is empty", "step 1: text is empty"]);
  assert.ok(walkthroughProblems(null, files).length && walkthroughProblems([], files).length);
});

test("refuses a hunk no step shows, until rest says what it is", () => {
  assert.match(problems(step())[0], /^a\.cs: no step shows 41-42; add a step, or a rest entry/);
  assert.deepEqual(walkthroughProblems({ gist: "G", steps: [step()], rest: [...rest, { file: "a.cs", why: "A using." }] }, files), []);
});

test("shows a step's lines with what they replaced, and nothing beyond them", () => {
  const patch = "@@ -1,4 +1,5 @@ head\n a\n-b\n+B\n+C\n d\n-e\n+E\n\\ No newline at end of file\n@@ -20 +21 @@\n-x\n+X";
  assert.deepEqual(stepLines(patch, { start: 2, end: 3 }), ["-b", "+B", "+C"]);
  assert.deepEqual(stepLines(patch, { start: 4, end: 5 }), [" d", "-e", "+E"]);
  assert.deepEqual(stepLines(patch, { start: 2, end: 2, side: "old" }), ["-b", "+B", "+C"]);
  assert.deepEqual(stepLines(patch, { start: 21, end: 21 }), ["-x", "+X"]);
  assert.deepEqual(stepLines(undefined, {}), []);
});

test("a rest entry ending in a slash covers that folder alone", () => {
  const nested = filesOf(["a.cs", "gen/x.cs", "gen/y/z.cs", "generated.cs"].map((filename) => ({ filename, additions: 0, deletions: 0 })));
  const walk = { gist: "G", steps: [{ title: "T", text: "X", file: "a.cs" }], rest: [{ file: "gen/", why: "Generated." }] };
  assert.deepEqual(walkthroughProblems(walk, nested), ["generated.cs is in no step and not in rest"]);
  assert.match(walkthroughProblems({ ...walk, rest: [{ file: "none/", why: "x" }] }, nested)[0], /none\/ is not changed/);
});

test("checks a remark's kind, text and place", () => {
  const remark = { kind: "Question", file: "a.cs", line: 12, text: "Why?" };
  assert.deepEqual(remarkProblems(remark, files), []);
  assert.deepEqual(remarkProblems({ ...remark, line: undefined }, files), []);
  assert.equal(remarkProblems({ ...remark, kind: "Nit", text: "", line: 99 }, files).length, 3);
});

test("takes a remark from the person or from the review skill, and from nothing else", () => {
  const remark = { kind: "Problem", file: "a.cs", line: 12, text: "Null here." };
  assert.deepEqual(remarkProblems({ ...remark, from: "person" }, files), []);
  assert.deepEqual(remarkProblems({ ...remark, from: "review" }, files), []);
  assert.deepEqual(remarkProblems({ ...remark, from: "bot" }, files), ["from is one of person, review"]);
});

test("reads the checkout's repository off a github.com remote alone", () => {
  assert.equal(repositoryOfRemote("https://github.com/JSdotNet/Backlog.git\n"), "JSdotNet/Backlog");
  assert.equal(repositoryOfRemote("git@github.com:o/r.x.git"), "o/r.x");
  assert.equal(repositoryOfRemote("https://github.com/o/r"), "o/r");
  assert.equal(repositoryOfRemote("https://gitlab.com/o/r.git"), null);
  assert.equal(repositoryOfRemote(""), null);
});

test("stores under the herdr app home, $HERDR_APP_HOME when set", () => {
  const pr = { repository: "JSdotNet/Backlog", number: 7 };
  const slash = (p) => p.replace(/\\/g, "/");
  assert.equal(slash(reviewsFolder(pr, { env: {}, home: "/home/me" })), "/home/me/.config/herdr-app/backlog/reviews/jsdotnet__backlog/7");
  assert.equal(slash(reviewsFolder(pr, { env: { HERDR_APP_HOME: "D:\\herdr\\" }, home: "/home/me" })), "D:/herdr/backlog/reviews/jsdotnet__backlog/7");
});

test("puts the diff together from the file list, saying where GitHub gave no patch", () => {
  const text = diffText([
    { filename: "a.cs", status: "modified", additions: 1, deletions: 1, patch: "@@ -1 +1 @@\n-a\n+b" },
    { filename: "new.cs", previous_filename: "old.cs", status: "renamed", additions: 0, deletions: 0 },
    { filename: "logo.png", status: "added", additions: 0, deletions: 0 },
    { filename: "huge.json", status: "removed", additions: 0, deletions: 9000 },
  ]);
  assert.equal(text, [
    "diff --git a/a.cs b/a.cs", "--- a/a.cs", "+++ b/a.cs", "@@ -1 +1 @@", "-a", "+b",
    "diff --git a/old.cs b/new.cs", "rename from old.cs", "rename to new.cs", "--- a/old.cs", "+++ b/new.cs", "(no lines changed)",
    "diff --git a/logo.png b/logo.png", "new file", "--- /dev/null", "+++ b/logo.png", "(no lines changed)",
    "diff --git a/huge.json b/huge.json", "deleted file", "--- a/huge.json", "+++ /dev/null", "(no patch: binary or too large for GitHub to show)",
    "",
  ].join("\n"));
});

test("numbers a file's lines, padded to the widest", () => {
  assert.equal(numbered("a\r\nb\n"), "1  a\n2  b\n");
  assert.equal(numbered(Array.from({ length: 10 }, (_, n) => n).join("\n")).split("\n")[0], " 1  0");
});

// One page of a pull request's review threads as GitHub's GraphQL answers it; `next` is the cursor
// of the page after it.
const threadsPage = (nodes, next = null) => ({ data: { repository: { pullRequest: { reviewThreads: { pageInfo: { hasNextPage: next !== null, endCursor: next }, nodes } } } } });

// A fake gh for one pull request: answers by the call's arguments and records every call.
function fakeGh(calls) {
  const rows = [{ filename: "a.cs", status: "modified", additions: 2, deletions: 1, patch: "@@ -1,2 +1,3 @@\n a\n-b\n+B\n+C" }];
  const answers = [
    [/^pr view .* headRefOid$/, { headRefOid: "abc" }],
    [/^pr view .*closingIssuesReferences,comments,reviews$/, {
      closingIssuesReferences: [{ number: 5, repository: { name: "other", owner: { login: "o" } } }],
      comments: [{ author: { login: "ann" }, createdAt: "t", body: "Looks fine." }],
      reviews: [{ author: { login: "bo" }, state: "COMMENTED", submittedAt: "t", body: "" }, { author: { login: "cy" }, state: "APPROVED", submittedAt: "t", body: "Ship it." }],
    }],
    [/^pr view /, { title: "T", body: "B", url: "u", author: { login: "ann" }, state: "MERGED", isDraft: false, baseRefName: "main",
      headRefName: "f", headRefOid: "abc", closingIssuesReferences: [], commits: [{ messageHeadline: "fix", messageBody: "" }] }],
    [/^api repos\/o\/r\/pulls\/1\/files/, [rows]],
    [/^api graphql .*-f after=c1$/, threadsPage([
      { isResolved: false, isOutdated: true, path: "a.cs", line: null, originalLine: 3, comments: { nodes: [{ author: null, createdAt: "t3", body: "Gone." }] } },
    ])],
    [/^api graphql /, threadsPage([
      { isResolved: false, isOutdated: false, path: "a.cs", line: 2, originalLine: 2, comments: { nodes: [{ author: { login: "dee" }, createdAt: "t", body: "Why B?" }] } },
      { isResolved: true, isOutdated: false, path: "a.cs", line: 1, originalLine: 1,
        comments: { nodes: [{ author: { login: "dee" }, createdAt: "t1", body: "Rename a." }, { author: { login: "ann" }, createdAt: "t2", body: "Done." }] } },
    ], "c1")],
    [/^issue view 5 -R o\/other/, { url: "iu", title: "Basket lost", state: "CLOSED", body: "Steps", comments: [] }],
  ];
  return async (repository, args) => {
    const line = args.join(" ");
    calls.push({ repository, line });
    if (/^api -H Accept: application\/vnd\.github\.raw repos\/o\/r\/contents\/src\/a%20b\.cs\?ref=abc$/.test(line)) return { ok: true, stdout: "x\ny\n" };
    const found = answers.find(([pattern]) => pattern.test(line));
    return found ? { ok: true, stdout: JSON.stringify(found[1]) } : { ok: false, error: `unexpected gh ${line}` };
  };
}

test("every command runs gh through the account module, read only, for the pull request's repository", async () => {
  const calls = [];
  const home = (await import("node:fs")).mkdtempSync((await import("node:path")).join((await import("node:os")).tmpdir(), "walk-"));
  const deps = { gh: fakeGh(calls), env: { HERDR_APP_HOME: home }, home, currentRepository: () => "o/r" };

  assert.equal((await main(["diff", "1"], deps)).text, "diff --git a/a.cs b/a.cs\n--- a/a.cs\n+++ b/a.cs\n@@ -1,2 +1,3 @@\n a\n-b\n+B\n+C\n");
  await assert.rejects(main(["diff", "o/r#1", "b.cs"], deps), /b\.cs is not changed/);
  assert.equal((await main(["file", "o/r#1", "src/a b.cs"], deps)).text, "1  x\n2  y\n");
  const issues = await main(["issues", "o/r#1"], deps);
  assert.deepEqual(issues.issues.map((i) => i.title), ["Basket lost"]);
  assert.deepEqual(issues.reviews.map((r) => r.author), ["cy"]);
  assert.deepEqual(issues.threads[0], { file: "a.cs", line: 2, resolved: false, outdated: false, comments: [{ author: "dee", at: "t", body: "Why B?" }] });
  assert.equal((await main(["read", "o/r#1"], deps)).saved, "none");

  const fs = await import("node:fs"), path = await import("node:path");
  const remarkFile = path.join(home, "remark.json");
  fs.writeFileSync(remarkFile, JSON.stringify({ kind: "Question", file: "a.cs", line: 2, text: "Why B?", from: "review" }));
  assert.equal((await main(["remark", "o/r#1", `@${remarkFile}`], deps)).id, "r1");
  const stored = JSON.parse(fs.readFileSync(path.join(home, "backlog", "reviews", "o__r", "1", "remarks.json"), "utf8"));
  assert.deepEqual(stored.map((r) => [r.id, r.from, r.head]), [["r1", "review", "abc"]]);

  assert.ok(calls.every((c) => c.repository === "o/r" || c.repository === "o/other"));
  assert.ok(calls.every((c) => /^(pr view|issue view|api (-H \S+ \S+ )?repos\/|api graphql -f query=query\b)/.test(c.line)), "only reads");
  // A GraphQL read carries its query and variables as fields, so it is held to being a query instead.
  const rest = calls.filter((c) => !c.line.startsWith("api graphql "));
  assert.ok(rest.every((c) => !/(-X|--method)\b|-f |--field|--raw-field/.test(c.line)), "no write method or body");
  assert.ok(calls.every((c) => !/(-X|--method)\b|\bmutation\b|--input/.test(c.line)), "no mutation");
  fs.rmSync(home, { recursive: true, force: true });
});

test("issues answers each line thread with whether it is resolved and outdated, across pages", async () => {
  const calls = [];
  const { threads } = await main(["issues", "o/r#1"], { gh: fakeGh(calls), env: {}, home: "/none", currentRepository: () => "o/r" });
  assert.deepEqual(threads.map((t) => [t.file, t.line, t.resolved, t.outdated, t.comments.map((c) => c.author ?? null)]), [
    ["a.cs", 2, false, false, ["dee"]],
    ["a.cs", 1, true, false, ["dee", "ann"]],
    ["a.cs", 3, false, true, [null]],
  ]);
  assert.deepEqual(threads[1].comments[1], { author: "ann", at: "t2", body: "Done." });
  const asked = calls.filter((c) => c.line.startsWith("api graphql "));
  assert.equal(asked.length, 2, "one call per page");
  assert.ok(asked.every((c) => /reviewThreads/.test(c.line) && /-f owner=o -f name=r -F number=1/.test(c.line)));
});

test("numbers the next remark past the highest, passing over an id it does not know", () => {
  assert.equal(nextRemarkId([]), "r1");
  assert.equal(nextRemarkId([{ id: "r2" }, { id: "x" }, {}, null, { id: "r10" }]), "r11");
});

test("a review replaces its own undecided remarks and keeps the decided ones and every remark of the person", () => {
  const earlier = [
    { id: "r1", from: "person", decision: null, kind: "Question", file: "a.cs", line: 11, text: "Mine." },
    { id: "r2", from: "review", decision: null, kind: "Problem", file: "a.cs", line: 12, text: "Old draft." },
    { id: "r3", from: "review", decision: "approved", kind: "Suggestion", file: "a.cs", line: 13, text: "Kept." },
  ];
  const next = mergeReview(earlier, [{ kind: "Problem", file: "a.cs", line: 41, text: "New." }], "def");
  assert.deepEqual(next.map((r) => [r.id, r.from, r.decision, r.text]), [
    ["r1", "person", null, "Mine."], ["r3", "review", "approved", "Kept."], ["r4", "review", null, "New."],
  ]);
  assert.equal(next[2].head, "def");
  assert.deepEqual(mergeReview(earlier, [], "def").map((r) => r.id), ["r1", "r3"]);
  assert.deepEqual(waitingByKind(next), { Problem: 1, Question: 1, Suggestion: 0 });
});

test("a review's remarks are checked one by one, and an empty review is valid", () => {
  assert.deepEqual(reviewProblems({ head: "abc", remarks: [] }, files), []);
  assert.deepEqual(reviewProblems({ head: "abc", remarks: [{ kind: "Problem", file: "a.cs", line: 12, text: "Null." }] }, files), []);
  assert.deepEqual(reviewProblems({ head: "abc", remarks: [{ kind: "Nit", file: "a.cs", line: 12, text: "x" }] }, files), ["remark 1: kind is one of Problem, Question, Suggestion"]);
  assert.deepEqual(reviewProblems({ head: "abc", remarks: [{ kind: "Problem", file: "a.cs", text: "Whole file." }] }, files), ["remark 1: give the line inside the diff"]);
  assert.deepEqual(reviewProblems({ head: "abc" }, files), ["remarks is a list, empty when the review found nothing"]);
});

test("the review command stores the run with its head commit, also when it found nothing", async () => {
  const fs = await import("node:fs"), path = await import("node:path"), os = await import("node:os");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "review-"));
  const deps = { gh: fakeGh([]), env: { HERDR_APP_HOME: home }, home, currentRepository: () => "o/r" };
  const folder = path.join(home, "backlog", "reviews", "o__r", "1");
  const given = path.join(home, "review.json");

  fs.writeFileSync(given, JSON.stringify({ head: "abc", remarks: [] }));
  assert.equal((await main(["read", "o/r#1"], deps)).reviewed, "none");
  assert.deepEqual((await main(["review", "o/r#1", `@${given}`], deps)).waiting, { Problem: 0, Question: 0, Suggestion: 0 });
  const ran = JSON.parse(fs.readFileSync(path.join(folder, "review.json"), "utf8"));
  assert.deepEqual([ran.head, ran.remarks], ["abc", 0]);
  assert.equal((await main(["read", "o/r#1"], deps)).reviewed, "current");

  fs.writeFileSync(given, JSON.stringify({ head: "abc", remarks: [{ kind: "Problem", file: "a.cs", line: 2, text: "B is lost." }, { kind: "Question", file: "a.cs", line: 3, text: "Why C?" }] }));
  assert.deepEqual((await main(["review", "o/r#1", `@${given}`], deps)).waiting, { Problem: 1, Question: 1, Suggestion: 0 });
  assert.deepEqual((await main(["review", "o/r#1", `@${given}`], deps)).waiting, { Problem: 1, Question: 1, Suggestion: 0 }, "a rerun replaces, not adds");
  const stored = JSON.parse(fs.readFileSync(path.join(folder, "remarks.json"), "utf8"));
  assert.deepEqual(stored.map((r) => [r.from, r.kind]), [["review", "Problem"], ["review", "Question"]]);

  fs.writeFileSync(given, JSON.stringify({ head: "old", remarks: [] }));
  await assert.rejects(main(["review", "o/r#1", `@${given}`], deps), /head moved/);
  fs.rmSync(home, { recursive: true, force: true });
});
