// What a press in the Remarks tab runs (remark-actions.js): the post-review.mjs command of the bar,
// when a press may post, what a posted answer clears, and the queue the decisions go through.
// main.js imports herdr and cannot be loaded here, so its use of them is read from its text.
//   node --test plugins/backlog-herdr/mods/backlog-reviews/remark-actions.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { POST_TIMEOUT_MS, afterPost, failureToShow, mayPost, postArgv, pressQueue } from "./remark-actions.js";
import { GH_CALL_MS, GH_RUNS_MAX, argsOf } from "./post-review.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MAIN = fs.readFileSync(path.join(HERE, "main.js"), "utf8");
// A method of main.js's view, from its name to the brace that closes it.
const method = (name) => {
  const from = MAIN.indexOf(`\n  ${name}(`);
  assert.ok(from >= 0, `main.js has ${name}`);
  return MAIN.slice(from, MAIN.indexOf("\n  }\n", from));
};
const PRESS = { home: "C:/h", repository: "acme/webshop", number: 412, event: "COMMENT", head: "c3c3c3c" };

test("a press runs post-review.mjs of the mod's installed folder with the pull request, the event and the head", () => {
  assert.deepEqual(postArgv({ ...PRESS, message: "Two things before this merges." }), [
    "C:/h/mods/backlog-reviews/post-review.mjs", "--repository", "acme/webshop", "--number", "412",
    "--event", "COMMENT", "--head", "c3c3c3c", "--app-home", "C:/h", "--message", "Two things before this merges.",
  ]);
  assert.ok(fs.existsSync(path.join(HERE, "post-review.mjs")), "the script the path names");
});

test("the words go as typed, and blank words are not sent", () => {
  assert.equal(postArgv({ ...PRESS, message: "  Thanks.\n" }).at(-1), "  Thanks.\n");
  for (const message of ["", "  \n", null, undefined]) assert.ok(!postArgv({ ...PRESS, message }).includes("--message"), JSON.stringify(message));
});

test("post-review.mjs reads the command a press runs", () => {
  const [, ...argv] = postArgv({ ...PRESS, message: "Thanks." });
  assert.deepEqual(argsOf(argv), { repository: "acme/webshop", number: 412, event: "COMMENT", head: "c3c3c3c", "app-home": "C:/h", message: "Thanks." });
});

test("a press posts only with no post under way, a pull request and a head", () => {
  const rows = [
    [{ posting: false, key: "acme/webshop#412", head: "c3c3c3c" }, true],
    [{ posting: true, key: "acme/webshop#412", head: "c3c3c3c" }, false],
    [{ posting: false, key: null, head: "c3c3c3c" }, false],
    [{ posting: false, key: "no pull request", head: "c3c3c3c" }, false],
    [{ posting: false, key: "acme/webshop#412", head: null }, false],
    [{ posting: false, key: "acme/webshop#412", head: "" }, false],
  ];
  for (const [press, may] of rows) assert.equal(mayPost(press), may, JSON.stringify(press));
});

test("only a posted answer clears the message; every answer that lists the remarks replaces them", () => {
  const list = [{ id: "r1" }];
  assert.deepEqual(afterPost({ outcome: "posted", remarks: list }), { remarks: list, posted: true });
  for (const outcome of ["moved", "refused", "lost", "unknown", "session", "nothing"]) {
    assert.deepEqual(afterPost({ outcome, remarks: list }), { remarks: list, posted: false }, outcome);
  }
  assert.deepEqual(afterPost({ outcome: "unknown", error: "no output" }), { remarks: null, posted: false });
  assert.deepEqual(afterPost(null), { remarks: null, posted: false });
});

test("the bar waits longer than post-review.mjs's slowest run: every gh process it can start, each to its limit", () => {
  assert.ok(POST_TIMEOUT_MS > GH_RUNS_MAX * GH_CALL_MS, `${POST_TIMEOUT_MS} ms against ${GH_RUNS_MAX} gh processes of ${GH_CALL_MS} ms`);
});

test("presses run one at a time, in the order pressed", async () => {
  const queue = pressQueue();
  const seen = [];
  let release;
  const first = queue.push(() => new Promise((done) => { seen.push("first starts"); release = () => { seen.push("first ends"); done(null); }; }));
  const second = queue.push(async () => { seen.push("second"); return null; });
  const third = queue.push(async () => { seen.push("third"); return null; });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(seen, ["first starts"], "the second waits for the first");
  assert.equal(queue.size, 3);
  release();
  await Promise.all([first, second, third]);
  assert.deepEqual(seen, ["first starts", "first ends", "second", "third"]);
  assert.equal(queue.size, 0);
});

test("a press that fails or throws does not stop the next one", async () => {
  const queue = pressQueue();
  const seen = [];
  const answers = await Promise.all([
    queue.push(async () => { throw new Error("remarks.mjs gave no answer."); }),
    queue.push(async () => "The remark could not be saved."),
    queue.push(async () => { seen.push("third"); return null; }),
  ]);
  assert.deepEqual(answers, ["remarks.mjs gave no answer.", "The remark could not be saved.", null]);
  assert.deepEqual(seen, ["third"]);
});

const A = "acme/webshop#412";
const B = "acme/webshop#413";

test("a failure is kept while later presses of the same run succeed, until a press finds the queue empty", async () => {
  const queue = pressQueue();
  await Promise.all([queue.push(async () => "r1 could not be saved.", A), queue.push(async () => "r2 could not be saved.", A), queue.push(async () => null, A)]);
  assert.equal(queue.failureOf(A), "r1 could not be saved.", "the first one");
  const next = queue.push(async () => null, A);
  assert.equal(queue.failureOf(A), null, "a new run starts clean");
  await next;
  assert.equal(queue.failureOf(A), null);
});

test("a failure is kept for the pull request its press was made on, never for another in the same run", async () => {
  const queue = pressQueue();
  await Promise.all([queue.push(async () => "r1 could not be saved.", A), queue.push(async () => null, B)]);
  assert.equal(queue.failureOf(A), "r1 could not be saved.");
  assert.equal(queue.failureOf(B), null);
  assert.equal(queue.failureOf(null), null);
});

test("a kept failure is said once the presses are through, and only on the pull request it belongs to", () => {
  const rows = [
    [{ waiting: 0, failure: "r1 could not be saved.", key: A, shown: A }, "r1 could not be saved.", "still shown"],
    [{ waiting: 1, failure: "r1 could not be saved.", key: A, shown: A }, null, "a press still waits: the last one says it"],
    [{ waiting: 0, failure: "r1 could not be saved.", key: A, shown: B }, null, "another pull request is shown"],
    [{ waiting: 0, failure: "r1 could not be saved.", key: A, shown: null }, null, "none is shown"],
    [{ waiting: 0, failure: null, key: A, shown: A }, null, "nothing failed"],
  ];
  for (const [given, text, why] of rows) assert.equal(failureToShow(given), text, why);
});

test("when a press's answer arrives the queue no longer counts it", async () => {
  const queue = pressQueue();
  await queue.push(async () => null);
  assert.equal(queue.size, 0);
});

test("main.js posts through remark-actions.js, with no environment of its own", () => {
  const post = method("postReview");
  assert.match(post, /if \(!mayPost\(\{ posting: this\.posting, key, head \}\)\) return;/, "a second press while one runs posts nothing");
  assert.ok(post.includes(`exec("node", postArgv({ home: slashed(appHome()), repository: pr.repository, number: pr.number, event, head, message: this.postMessage.value() }), { timeout: POST_TIMEOUT_MS })`),
    "each field from its source, and only a timeout beside the argv");
  assert.ok(post.includes("const pr = keyParts(key);"), "the pull request of the key pressed");
  assert.match(post, /afterPost\(doc\)/);
  assert.match(post, /postAnswerOf\(r\)/);
  assert.doesNotMatch(MAIN, /POST_TIMEOUT_MS\s*=|"--event"|post-review\.mjs`/, "nothing of the command is written a second time");
  assert.doesNotMatch(post, /\benv\b|BACKLOG_REVIEW|CLAUDECODE/);
});

test("main.js marks a post under way before it starts and unmarks it however it ends", () => {
  const post = method("postReview");
  const guard = post.indexOf("if (!mayPost(");
  const marked = post.indexOf("this.posting = true;");
  const spawned = post.indexOf("cx.spawn(");
  const last = post.indexOf("} finally {");
  assert.ok(guard >= 0 && marked > guard, "marked after the guard");
  assert.ok(spawned > marked, "marked before the run is spawned, so a press in the same tick is refused");
  assert.ok(last > spawned && post.indexOf("this.posting = false;") > last, "unmarked in the finally");
  assert.equal(post.split("this.posting = false;").length, 2, "and nowhere else");
});

test("main.js clears the message and reads the remarks again only as afterPost says", () => {
  const post = method("postReview");
  const cleared = post.slice(post.indexOf("if (after.posted)"));
  assert.ok(post.includes("if (after.posted)"), "one condition");
  for (const step of ["this.postMessage.set_value(\"\")", "delete this.messages[key]", "this.statusAt = 0", "setShared(REMARKS_CHANGED"]) {
    assert.ok(cleared.includes(step), step);
    assert.ok(!post.slice(0, post.indexOf("if (after.posted)")).includes(step), `${step} only once posted`);
  }
});

test("main.js queues a decision pressed while another save runs", () => {
  const decide = method("decide");
  assert.doesNotMatch(decide, /if \(this\.remarkBusy\) return/);
  assert.match(MAIN, /this\.decisions = pressQueue\(\);/);
  const pushed = decide.slice(decide.indexOf("await this.decisions.push(async () => {"), decide.indexOf("}, key);"));
  assert.ok(decide.includes("await this.decisions.push(async () => {") && decide.includes("}, key);"), "the press is pushed under its pull request");
  assert.ok(pushed.includes(`this.remarkCommand(key, ["decide", "--id", remark.id, "--decision", decision], cx)`), "the pushed task saves the decision pressed");
  assert.ok(pushed.indexOf("await this.flushEdit(cx);") >= 0 && pushed.indexOf("await this.flushEdit(cx);") < pushed.indexOf("this.remarkCommand("), "after the words typed");
});

test("main.js follows the queue once a decision is through: busy by its size, a kept failure by failureToShow", () => {
  const decide = method("decide");
  const last = decide.slice(decide.indexOf("} finally {"));
  assert.ok(decide.includes("} finally {"));
  assert.ok(last.includes("this.remarkBusy = this.decisions.size > 0;"), "busy while a press waits");
  assert.ok(last.includes("failureToShow({ waiting: this.decisions.size, failure: this.decisions.failureOf(key), key, shown: this.pickedKey() })"), "the press's own pull request against the one shown");
  assert.doesNotMatch(decide, /this\.decisions\.failure\b(?!Of)/);
});
