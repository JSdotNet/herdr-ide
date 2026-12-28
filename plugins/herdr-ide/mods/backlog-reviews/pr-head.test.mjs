// node --test plugins/herdr-ide/mods/backlog-reviews/pr-head.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { answerShown, followHead, readAgainFor } from "./pr-head.js";

test("a review of a head the page has not read has the pull request read again, once per head", () => {
  const first = readAgainFor({ head: "a", reviewed: "b" });
  assert.equal(first.again, true);
  assert.equal(readAgainFor({ head: "a", reviewed: "b", seen: first.seen }).again, false, "still the older head: no second read");
  const level = readAgainFor({ head: "b", reviewed: "b", seen: first.seen });
  assert.equal(level.again, false);
  assert.equal(readAgainFor({ head: "b", reviewed: "c", seen: level.seen }).again, true, "the next push");
  assert.equal(readAgainFor({ head: null, reviewed: "b" }).again, false, "the page is not read yet");
});

test("a post GitHub's moved head stopped has the pull request read again, once per post", () => {
  const last = { outcome: "moved" };
  const first = readAgainFor({ head: "a", reviewed: "a", last });
  assert.equal(first.again, true);
  const after = readAgainFor({ head: "b", reviewed: "a", last, seen: first.seen });
  assert.equal(readAgainFor({ head: "b", reviewed: "a", last, seen: after.seen }).again, false);
  assert.equal(readAgainFor({ head: "b", reviewed: "c", last, seen: after.seen }).again, true, "a later push, the old answer still kept");
  assert.equal(readAgainFor({ head: "a", reviewed: "a", last: { outcome: "posted" } }).again, false);
});

test("a walkthrough of a head the page has not read has it read again too", () => {
  assert.equal(readAgainFor({ head: "a", reviewed: "a", walked: "b" }).again, true);
});

test("the page reads its pick again for its own pull request's review only, and not while it reads", () => {
  const view = { key: "x#1@0", reading: false, doc: { pr: { head: "a" } }, status: { key: "x#2", doc: { reviewed: "b" } }, postLast: null };
  followHead(view, "x#1");
  assert.equal(view.key, "x#1@0");
  view.status.key = "x#1";
  view.reading = true;
  followHead(view, "x#1");
  assert.equal(view.key, "x#1@0");
  view.reading = false;
  followHead(view, "x#1");
  assert.equal(view.key, null);
});

test("the moved answer goes once a review of a newer head is in", () => {
  const kept = { key: "x#1", head: "a", doc: { outcome: "moved" } };
  assert.equal(answerShown(kept, { key: "x#1", head: "a", state: "done" }), kept.doc);
  assert.equal(answerShown(kept, { key: "x#1", head: "b", state: "outdated" }), kept.doc);
  assert.equal(answerShown(kept, { key: "x#1", head: "b", state: "done" }), null);
  assert.equal(answerShown(kept, { key: "x#2", head: "a", state: "done" }), null);
});
