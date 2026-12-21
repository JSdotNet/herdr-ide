// The Walkthrough tab of a pull request's page: each state it draws and the jump a step publishes.
//   node --test plugins/backlog-herdr/mods/backlog-reviews/walkthrough-tab.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { STARTING, WAITING, cardsOf } from "./review-session.js";
import { storedWalkthrough } from "./review-session.mjs";
import {
  CHANGED_SINCE, SEE_REMARKS, WALK_AGAIN, askText, jumpOf, nextOf, openJumpOf, placeOf, readingText, restLabel, walkTabOf, walkthroughOf,
} from "./walkthrough-tab.js";

const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const KEY = "acme/webshop#412";
const HEAD = "a1b2c3d";
const live = (status = "working") => ({ live: true, status });
const sent = (walk = 1_000, review = null, stopped = {}) => ({ transcriptId: ID, sent: { walk, review }, stopped });
// The shape walkthrough.mjs save writes.
const saved = (over = {}) => ({ doc: {
  repository: "acme/webshop", number: 412, head: HEAD, writtenAt: "2026-12-17T09:00:00Z",
  gist: "Signing in used to start an empty basket. Now the guest basket is merged into the account first.",
  steps: [
    { title: "Where the basket was lost", text: "Sign-in made a new basket and never read the guest one.", file: "Basket/SignInHandler.cs", start: 17, end: 17, side: "old" },
    { title: "How two baskets become one", text: "Each guest item is kept; the higher quantity wins.", file: "Basket/MergeBasket.cs", start: 29, end: 30 },
    { title: "The new icon", text: "A picture with no lines.", file: "assets/basket.png" },
  ],
  rest: [{ file: "package-lock.json", why: "Generated." }, { file: "docs/", why: "Wording only." }],
  ...over,
} });
const cards = (o) => cardsOf({ clone: "D:/c", skills: ["pr-walkthrough", "pr-review"], ...o });
const tab = (o = {}, extra = {}) => {
  const [walk, review] = cards(o);
  return walkTabOf({ card: walk, reviewCard: review, head: HEAD, files: 3, ...extra });
};

test("before it exists: what the skill does and Walk me through it", () => {
  const v = tab();
  assert.equal(v.state, "not-started");
  assert.equal(v.text, "Claude explains what changed and why, in the best order to read it.");
  assert.deepEqual(v.actions, [{ id: "start", label: "Walk me through it", primary: true }]);
  assert.equal(v.walk, null);
});

test("before it exists without a clone, the start is off and says why", () => {
  const [walk] = cardsOf({ clone: null });
  const v = walkTabOf({ card: walk });
  assert.deepEqual(v.actions, []);
  assert.match(v.disabled, /Clone this repository first/);
  assert.match(walkTabOf({ card: null }).disabled, /Reading this pull request's session/);
});

test("while it runs: Claude is reading 3 files for the walkthrough, and Stop", () => {
  const v = tab({ record: sent(), session: live() });
  assert.equal(v.state, "running");
  assert.equal(v.text, "Claude is reading 3 files for the walkthrough.");
  assert.deepEqual(v.actions, [{ id: "stop", label: "Stop", primary: false }]);
  assert.equal(readingText(1), "Claude is reading 1 file for the walkthrough.");
  assert.equal(readingText(null), "Claude is reading the pull request for the walkthrough.");
  const asks = tab({ record: sent(), session: live("blocked") });
  assert.equal(asks.text, WAITING);
  assert.deepEqual(asks.actions.map((a) => a.id), ["show", "stop"]);
  assert.equal(tab({ busy: "walk" }).text, STARTING);
});

test("finished as soon as the file is saved: the gist, the numbered steps and the folded rest", () => {
  // The same session, the same poll: the status now answers the stored file.
  const v = tab({ record: sent(), outputs: { walk: true }, outputsAt: { walk: 2_000 }, session: live("idle") }, { stored: saved() });
  assert.equal(v.state, "done");
  assert.equal(v.text, saved().doc.gist);
  assert.deepEqual(v.walk.steps.map((s) => [s.no, s.title, s.file]), [
    [1, "Where the basket was lost", "Basket/SignInHandler.cs"],
    [2, "How two baskets become one", "Basket/MergeBasket.cs"],
    [3, "The new icon", "assets/basket.png"],
  ]);
  assert.deepEqual(v.walk.steps.map(placeOf), ["Basket/SignInHandler.cs:17 (removed lines)", "Basket/MergeBasket.cs:29-30", "assets/basket.png"]);
  assert.deepEqual(v.walk.rest, saved().doc.rest);
  assert.equal(restLabel(v.walk.rest), "2 files you can skim");
  assert.equal(restLabel([]), null);
  assert.deepEqual(v.actions, []);
});

test("a step jumps to its file and lines, on the old side for removed code", () => {
  const { steps } = walkthroughOf(saved());
  assert.deepEqual(jumpOf(KEY, steps[0], 5), { review: KEY, file: "Basket/SignInHandler.cs", start: 17, end: 17, side: "old", at: 5 });
  assert.deepEqual(jumpOf(KEY, steps[1], 6), { review: KEY, file: "Basket/MergeBasket.cs", start: 29, end: 30, side: "new", at: 6 });
  assert.deepEqual(jumpOf(KEY, steps[2], 7), { review: KEY, file: "assets/basket.png", at: 7 }, "a file without lines opens at its top");
  assert.equal(jumpOf(null, steps[0]), null);
});

test("Ask's neighbour: Review it once pr-review is installed, See remarks when the review is done", () => {
  const done = { record: sent(), outputs: { walk: true }, session: live("idle") };
  assert.deepEqual(tab(done, { stored: saved() }).next, { id: "review", label: "Review it", disabled: null });
  const [walkOnly] = cardsOf({ clone: "D:/c", skills: ["pr-walkthrough"], ...done });
  assert.equal(walkTabOf({ card: walkOnly, stored: saved(), head: HEAD }).next, null, "no pr-review skill, no button");
  assert.deepEqual(tab({ ...done, outputs: { walk: true, review: true } }, { stored: saved() }).next, { id: "remarks", label: SEE_REMARKS, disabled: null });
  assert.equal(tab({ ...done, record: sent(1_000, 3_000), session: live() }, { stored: saved() }).next.id, "show-review");
  assert.equal(nextOf(null), null);
  assert.equal(askText("  what   does it do? "), "what does it do?");
  assert.equal(askText("   "), null);
});

test("a walkthrough of an older head stays readable, says the pull request changed, and offers it again", () => {
  const v = tab({ record: sent(), outputs: { walk: true }, session: live("idle") }, { stored: saved({ head: "0ld" }) });
  assert.equal(v.state, "outdated");
  assert.equal(v.note, CHANGED_SINCE);
  assert.equal(v.walk.steps.length, 3);
  assert.deepEqual(v.actions, [{ id: "start", label: WALK_AGAIN, primary: true }]);
  assert.equal(tab({ outputs: { walk: true } }, { stored: saved({ head: "0ld" }), head: null }).state, "done", "an unknown head is no change");
});

test("walking it again runs: sent after the stored file, it is running until the new file is saved", () => {
  const again = { record: sent(5_000), outputs: { walk: true }, outputsAt: { walk: 2_000 }, session: live() };
  assert.equal(tab(again, { stored: saved({ head: "0ld" }) }).state, "running");
  assert.equal(tab({ ...again, outputsAt: { walk: 6_000 } }, { stored: saved() }).state, "done");
  assert.equal(tab({ ...again, record: sent(5_000, null, { walk: 5_500 }) }, { stored: saved({ head: "0ld" }) }).state, "outdated", "stopped: the old one shows");
});

test("a stored file that cannot be read says so and offers to run the walkthrough again", () => {
  const done = { record: sent(), outputs: { walk: true }, session: live("idle") };
  const broken = tab(done, { stored: { error: "walkthrough.json is not JSON (Unexpected token)." } });
  assert.equal(broken.state, "unreadable");
  assert.match(broken.text, /^The stored walkthrough cannot be read\. walkthrough\.json is not JSON/);
  assert.deepEqual(broken.actions, [{ id: "start", label: WALK_AGAIN, primary: true }]);
  for (const doc of [[], { gist: "", steps: [] }, { gist: "G", steps: [] }, { gist: "G", steps: [{ title: "T", file: "a.cs" }] }]) {
    assert.equal(tab(done, { stored: { doc } }).state, "unreadable", JSON.stringify(doc));
  }
  assert.equal(tab(done, { stored: null }).state, "unreadable", "done, but the file is gone");
  const busy = cardsOf({ clone: "D:/c", skills: ["pr-walkthrough", "pr-review"], ...done, record: sent(1_000, 3_000), session: live() });
  const off = walkTabOf({ card: busy[0], stored: { error: "x" } });
  assert.deepEqual(off.actions, [], "not while the review runs");
  assert.match(off.disabled, /Waits for review/);
});

test("an empty walkthrough.json cannot be read and offers to run the walkthrough again", () => {
  // A zero-byte file is the skill's output for the status (outputs.walk), so the card is done.
  const v = tab({ record: sent(), outputs: { walk: true }, session: live("idle") }, { stored: storedWalkthrough("") });
  assert.equal(v.state, "unreadable");
  assert.match(v.text, /^The stored walkthrough cannot be read\. walkthrough\.json is not JSON/);
  assert.deepEqual(v.actions, [{ id: "start", label: WALK_AGAIN, primary: true }]);
  assert.equal(v.walk, null);
});

test("the step whose lines Changes shows is marked, and no other", () => {
  const done = { record: sent(), outputs: { walk: true }, session: live("idle") };
  const { steps } = walkthroughOf(saved());
  const marks = (jump, review = KEY) => tab(done, { stored: saved(), review, jump }).walk.steps.map((s) => s.on);
  assert.deepEqual(marks(null), [false, false, false]);
  assert.deepEqual(marks(jumpOf(KEY, steps[1], 5)), [false, true, false]);
  assert.deepEqual(marks(jumpOf(KEY, steps[2], 5)), [false, false, true], "a step on a whole file");
  assert.deepEqual(marks(jumpOf("acme/webshop#9", steps[1], 5)), [false, false, false], "another pull request's jump");
  assert.deepEqual(marks({ ...jumpOf(KEY, steps[1], 5), remark: { id: "r1" } }), [false, false, false], "a remark's pick on the same lines");
  const older = tab(done, { stored: saved({ head: "0ld" }), review: KEY, jump: jumpOf(KEY, steps[0], 5) });
  assert.deepEqual(older.walk.steps.map((s) => s.on), [true, false, false], "an older walkthrough marks its step too");
});

test("opening the finished tab shows the first step's file, unless one of its steps is shown", () => {
  const done = { record: sent(), outputs: { walk: true }, session: live("idle") };
  const { steps } = walkthroughOf(saved());
  const open = (o, extra = {}) => openJumpOf(tab(o, { stored: saved(), review: KEY, ...extra }), KEY, 9);
  assert.deepEqual(open(done), { review: KEY, file: "Basket/SignInHandler.cs", start: 17, end: 17, side: "old", at: 9 });
  assert.equal(open(done, { jump: jumpOf(KEY, steps[2], 5) }), null, "the step picked before stays shown");
  assert.equal(open({ record: sent(), session: live() }, { stored: null }), null, "still running: nothing to show yet");
  assert.equal(open(done, { stored: { error: "x" } }), null, "a walkthrough that cannot be read shows nothing");
});

test("a step's lines are kept only when they are lines", () => {
  const { steps } = walkthroughOf(saved({ steps: [{ title: "T", text: "X", file: "a.cs", start: 9, end: 3, side: "sideways" }] }));
  assert.deepEqual(steps[0], { no: 1, title: "T", text: "X", file: "a.cs", start: null, end: null, side: "new" });
  assert.equal(walkthroughOf(null), null);
});
