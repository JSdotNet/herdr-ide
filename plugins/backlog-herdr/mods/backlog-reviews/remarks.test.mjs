// The remarks of a pull request: the shared store's changes, two writers at once, remarks.mjs, the
// status and marks review-session.mjs answers, and the Remarks tab's states and counts.
//   node --test plugins/backlog-herdr/mods/backlog-reviews/remarks.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { addOwn, decide, edit, mergeReview, readRemarks, updateRemarks } from "./remarks-store.mjs";
import { reviewFolder } from "./review-session.mjs";
import { STARTING, WAITING, cardsOf } from "./review-session.js";
import {
  ALL_DECIDED, CHANGED_SINCE, NOTHING, NO_SKILL, OLDER, REVIEW_AGAIN, placeOf, remarkJumpOf, remarksOf, remarksTabOf, reviewingText, rowNoteOf, tabNoteOf, toDecideText,
} from "./remarks-tab.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const KEY = "acme/webshop#412";
const HEAD = "a1b2c3d";
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "remarks-"));
const drafted = [
  { id: "r1", head: HEAD, from: "review", decision: null, kind: "Problem", file: "Basket/SignInHandler.cs", line: 17, side: "new", text: "The guest basket is deleted before the merged one is saved." },
  { id: "r2", head: HEAD, from: "review", decision: null, kind: "Problem", file: "Basket/MergeBasket.cs", line: 30, text: "A sold-out item keeps its old quantity." },
  { id: "r3", head: HEAD, from: "review", decision: null, kind: "Question", file: "Basket/MergeBasket.cs", line: 29, side: "old", text: "Is the higher quantity what we want?" },
];

// ---- the store

test("approve, reject, and the same one pressed again takes the decision back", () => {
  const approved = decide(drafted, "r1", "approved");
  assert.equal(approved[0].decision, "approved");
  assert.equal(decide(approved, "r1", "rejected")[0].decision, "rejected");
  assert.equal(decide(approved, "r1", "approved")[0].decision, null);
  assert.deepEqual(decide(drafted, "gone", "approved"), drafted);
  assert.throws(() => decide(drafted, "r1", "post"), /decision is one of approved, rejected/);
});

test("an edit saves the words, keeps the drafted ones and does not approve", () => {
  const once = edit(drafted, "r2", "Limit it to the stock.", 5);
  assert.deepEqual([once[1].text, once[1].drafted, once[1].decision, once[1].editedAt], ["Limit it to the stock.", "A sold-out item keeps its old quantity.", null, 5]);
  const twice = edit(once, "r2", "Limit it to the stock, please.", 6);
  assert.equal(twice[1].drafted, "A sold-out item keeps its old quantity.");
  assert.equal(edit(decide(drafted, "r2", "rejected"), "r2", "Still rejected.")[1].decision, "rejected");
  assert.equal(edit(drafted, "r2", "  ")[1].text, drafted[1].text);
});

test("a remark of your own is the person's, on its line, already approved", () => {
  const next = addOwn(drafted, { head: HEAD, kind: "Suggestion", file: "Basket/MergeBasket.cs", line: 31, side: "new", text: "Name the rule." });
  assert.deepEqual(next.at(-1), { id: "r4", head: HEAD, from: "person", decision: "approved", kind: "Suggestion", file: "Basket/MergeBasket.cs", line: 31, side: "new", text: "Name the rule." });
  assert.throws(() => addOwn(drafted, { kind: "Nit", file: "a", line: 1, text: "x" }), /kind is one of/);
  assert.throws(() => addOwn(drafted, { kind: "Problem", file: "a", line: 1, text: " " }), /text is empty/);
  assert.throws(() => addOwn(drafted, { kind: "Problem", file: "a", text: "x" }), /on a file and a line/);
});

test("a rerun of the review keeps the person's decisions, edits and own remarks", () => {
  let list = decide(drafted, "r1", "approved");
  list = edit(list, "r1", "Save first, then delete.");
  list = addOwn(list, { head: HEAD, kind: "Question", file: "a.cs", line: 3, text: "Mine." });
  const next = mergeReview(list, [{ kind: "Suggestion", file: "a.cs", line: 4, text: "New." }], "def");
  assert.deepEqual(next.map((r) => [r.id, r.decision, r.text]), [["r1", "approved", "Save first, then delete."], ["r4", "approved", "Mine."], ["r5", null, "New."]]);
  // An undecided remark of Claude's that the person edited keeps their words.
  const edited = mergeReview(edit(drafted, "r3", "Both added up, surely?"), [], "def");
  assert.deepEqual(edited.map((r) => [r.id, r.decision, r.text]), [["r3", null, "Both added up, surely?"]]);
});

test("a rerun drafts nothing where an undecided remark the person edited already stands", () => {
  const draft = (file, line, side, text) => ({ kind: "Question", file, line, ...(side ? { side } : {}), text });
  // r2 carries no side, which is the new file's; r3 is on a removed line.
  const list = edit(edit(drafted.slice(1), "r2", "Limit it to the stock."), "r3", "Both added up, surely?");
  const next = mergeReview(list, [
    draft("Basket/MergeBasket.cs", 30, "new", "The same finding, drafted again."),
    draft("Basket/MergeBasket.cs", 29, "old", "The same question, drafted again."),
    draft("Basket/MergeBasket.cs", 29, undefined, "Line 29 of the new file is another place."),
    draft("Basket/Other.cs", 30, "new", "Another file is another place."),
  ], "def");
  assert.deepEqual(next.map((r) => [r.id, r.text]), [
    ["r2", "Limit it to the stock."],
    ["r3", "Both added up, surely?"],
    ["r4", "Line 29 of the new file is another place."],
    ["r5", "Another file is another place."],
  ]);
});

test("a rerun still drafts on the place of a decided remark and of the person's own", () => {
  let list = edit(decide(drafted.slice(0, 1), "r1", "rejected"), "r1", "Not a problem here.");
  list = addOwn(list, { head: HEAD, kind: "Question", file: "a.cs", line: 3, side: "new", text: "Mine." });
  const next = mergeReview(list, [
    { kind: "Problem", file: "Basket/SignInHandler.cs", line: 17, side: "new", text: "Drafted on the rejected one's line." },
    { kind: "Problem", file: "a.cs", line: 3, text: "Drafted on the person's line." },
  ], "def");
  assert.deepEqual(next.map((r) => [r.id, r.decision, r.text]), [
    ["r1", "rejected", "Not a problem here."],
    ["r2", "approved", "Mine."],
    ["r3", null, "Drafted on the rejected one's line."],
    ["r4", null, "Drafted on the person's line."],
  ]);
});

test("every change rereads the file, so one written between two of yours is kept", () => {
  const root = temp();
  try {
    const file = path.join(root, "remarks.json");
    updateRemarks(file, () => drafted);
    // The session saves a remark after the tab last read the file.
    updateRemarks(file, (now) => [...now, { ...drafted[0], id: "r9", text: "Saved by the session." }]);
    updateRemarks(file, (now) => decide(now, "r2", "rejected"));
    const stored = readRemarks(file);
    assert.deepEqual(stored.map((r) => [r.id, r.decision]), [["r1", null], ["r2", "rejected"], ["r3", null], ["r9", null]]);
    assert.deepEqual(fs.readdirSync(root), ["remarks.json"]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a lock a dead writer left behind is taken over; a live one makes the change wait", () => {
  const root = temp();
  try {
    const file = path.join(root, "remarks.json");
    fs.writeFileSync(`${file}.lock`, "1\n");
    const old = new Date(Date.now() - 60_000);
    fs.utimesSync(`${file}.lock`, old, old);
    assert.equal(updateRemarks(file, () => drafted).length, 3);
    // A lock another writer holds now is never removed by this one.
    fs.writeFileSync(`${file}.lock`, "1\n");
    assert.throws(() => updateRemarks(file, (now) => now, { wait: 50 }), /being changed by another writer/);
    assert.equal(readRemarks(file).length, 3);
    assert.equal(fs.readFileSync(`${file}.lock`, "utf8"), "1\n");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a left lock is taken over by one writer at a time: while another holds the takeover it stays", () => {
  const root = temp();
  const aged = (name, ms) => {
    fs.writeFileSync(name, "1\n");
    const old = new Date(Date.now() - ms);
    fs.utimesSync(name, old, old);
  };
  try {
    const file = path.join(root, "remarks.json");
    const [lock, guard] = [`${file}.lock`, `${file}.lock.takeover`];
    // Another writer is taking the left lock over right now: this one neither removes it nor writes.
    aged(lock, 60_000);
    fs.writeFileSync(guard, "2\n");
    const since = Date.now();
    assert.throws(() => updateRemarks(file, () => drafted, { wait: 60, stale: 1_000 }), /being changed by another writer/);
    assert.ok(Date.now() - since < 5_000, "it gives up within the wait");
    assert.equal(fs.readFileSync(lock, "utf8"), "1\n");
    assert.equal(fs.readFileSync(guard, "utf8"), "2\n");
    assert.equal(fs.existsSync(file), false);

    // No takeover under way: the left lock goes, the change lands, and nothing stays beside the file.
    fs.rmSync(guard);
    assert.equal(updateRemarks(file, () => drafted, { wait: 60, stale: 1_000 }).length, 3);
    assert.deepEqual(fs.readdirSync(root), ["remarks.json"]);

    // A takeover a writer died in, ten times older than a left lock: it is cleared, then the lock.
    aged(lock, 60_000);
    aged(guard, 60_000);
    assert.equal(updateRemarks(file, (now) => decide(now, "r1", "approved"), { wait: 60, stale: 1_000 })[0].decision, "approved");
    assert.deepEqual(fs.readdirSync(root), ["remarks.json"]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// Two processes at once: the session's walkthrough.mjs and the tab's remarks.mjs, each through the store.
test("two writers at once lose nothing", async () => {
  const root = temp();
  try {
    const file = path.join(root, "remarks.json");
    updateRemarks(file, () => drafted);
    const store = path.join(HERE, "remarks-store.mjs").replace(/\\/g, "/");
    const writer = (who, n) => `
      import { appendRemark, decide, updateRemarks } from "file:///${store.replace(/^\//, "")}";
      for (let i = 0; i < ${n}; i++) {
        updateRemarks(${JSON.stringify(file)}, (now) => ${who === "session"
          ? `appendRemark(now, { head: "${HEAD}", from: "review", decision: null, kind: "Problem", file: "a.cs", line: 1, text: "session " + i })`
          : `decide(now, ["r1", "r2", "r3"][i % 3], "approved")`});
      }`;
    const run = (code) => new Promise((done, fail) => {
      const p = spawn(process.execPath, ["--input-type=module", "-e", code], { stdio: ["ignore", "ignore", "pipe"] });
      let err = "";
      p.stderr.on("data", (d) => { err += d; });
      p.on("exit", (code) => (code === 0 ? done() : fail(new Error(err))));
    });
    await Promise.all([run(writer("session", 30)), run(writer("tab", 31))]);
    const stored = readRemarks(file);
    assert.equal(stored.filter((r) => r.from === "review" && /^session \d+$/.test(r.text)).length, 30);
    assert.equal(new Set(stored.map((r) => r.id)).size, stored.length);
    // 31 presses over three remarks: r1 eleven times (approved), r2 and r3 ten times (taken back).
    assert.deepEqual(stored.slice(0, 3).map((r) => r.decision), ["approved", null, null]);
    assert.deepEqual(fs.readdirSync(root), ["remarks.json"]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// ---- remarks.mjs and the status

test("remarks.mjs decides, edits and adds through the store, and status and marks answer them", () => {
  const root = temp();
  try {
    const appHome = root.replace(/\\/g, "/");
    const run = (script, ...args) => JSON.parse(execFileSync(process.execPath, [path.join(HERE, script), ...args, "--app-home", appHome], { encoding: "utf8" }));
    const pr = ["--repository", "Acme/Webshop", "--number", "412"];
    const folder = reviewFolder(appHome, "Acme/Webshop", 412);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(`${folder}/remarks.json`, JSON.stringify(drafted));
    fs.writeFileSync(`${folder}/review.json`, JSON.stringify({ head: HEAD, remarks: 3 }));
    assert.equal(run("remarks.mjs", "decide", ...pr, "--id", "r1", "--decision", "approved").remarks[0].decision, "approved");
    assert.equal(run("remarks.mjs", "edit", ...pr, "--id", "r2", "--text", "Limit it to the stock.").remarks[1].text, "Limit it to the stock.");
    const added = run("remarks.mjs", "add", ...pr, "--kind", "Suggestion", "--file", "a.cs", "--line", "4", "--side", "old", "--head", HEAD, "--text", "Mine.").remarks.at(-1);
    assert.deepEqual([added.id, added.from, added.decision, added.side, added.line], ["r4", "person", "approved", "old", 4]);
    assert.throws(() => execFileSync(process.execPath, [path.join(HERE, "remarks.mjs"), "decide", ...pr, "--app-home", appHome], { stdio: "pipe" }), /takes --id/);

    const status = run("review-session.mjs", "status", ...pr, "--config-dir", path.join(root, "none"));
    assert.equal(status.remarks.list.length, 4);
    assert.equal(status.reviewed, HEAD);
    const marks = run("review-session.mjs", "marks", "--keys", `${KEY},acme/webshop#9,nonsense`).marks;
    assert.deepEqual(Object.keys(marks), [KEY, "acme/webshop#9"]);
    assert.equal(marks[KEY].undecided, 2);
    assert.equal(marks[KEY].outputs.review, true);
    assert.equal(marks["acme/webshop#9"].undecided, 0);
    fs.writeFileSync(`${folder}/remarks.json`, "{ half");
    assert.match(run("review-session.mjs", "status", ...pr, "--config-dir", path.join(root, "none")).remarks.error, /^remarks\.json is not JSON/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// ---- the tab

const cards = (o) => cardsOf({ clone: "D:/c", skills: ["pr-walkthrough", "pr-review"], ...o });
const live = (status = "working") => ({ live: true, status });
const record = (review, stopped = {}) => ({ transcriptId: ID, sent: { walk: null, review }, stopped });
const tab = (o = {}, extra = {}) => remarksTabOf({ card: cards(o)[1], head: HEAD, files: 3, reviewed: HEAD, ...extra });
const ran = { outputs: { review: true }, outputsAt: { review: 2_000 } };

test("before a review: what the skill does and Review it", () => {
  const v = tab();
  assert.equal(v.state, "not-started");
  assert.equal(v.text, "Claude looks for problems and drafts remarks. You decide which ones are posted.");
  assert.deepEqual(v.actions, [{ id: "start", label: "Review it", primary: true }]);
  assert.deepEqual(v.remarks, []);
  assert.equal(tab({ clone: null }).disabled, "Clone this repository first, then set its clone folder in Backlog settings, Repositories: the session works there.");
});

test("while it runs: Claude is reviewing 3 files and Stop; waiting on the person says so", () => {
  const v = tab({ record: record(1_000), session: live() });
  assert.equal(v.state, "running");
  assert.equal(v.text, "Claude is reviewing 3 files. Its remarks appear here.");
  assert.deepEqual(v.actions, [{ id: "stop", label: "Stop", primary: false }]);
  assert.equal(reviewingText(1), "Claude is reviewing 1 file. Its remarks appear here.");
  assert.equal(reviewingText(null), "Claude is reviewing the pull request. Its remarks appear here.");
  const waits = tab({ record: record(1_000), session: live("blocked") });
  assert.equal(waits.text, WAITING);
  assert.deepEqual(waits.actions.map((a) => a.id), ["show", "stop"]);
  assert.equal(tab({ busy: "review" }).text, STARTING);
});

test("a finished review without remarks says Claude found nothing to remark on", () => {
  const v = tab(ran, { stored: { list: [] } });
  assert.equal(v.state, "done");
  assert.equal(v.text, NOTHING);
  assert.equal(tab(ran, { stored: null }).text, NOTHING);
});

test("each remark shows its kind, file and line and text; a rejected one stays, struck through", () => {
  const list = decide(decide(drafted, "r1", "approved"), "r2", "rejected");
  const v = tab(ran, { stored: { list } });
  assert.equal(v.state, "done");
  assert.equal(v.text, null);
  assert.deepEqual(v.remarks.map((r) => [r.id, r.kind, r.place, r.approve.label, r.reject.label, r.struck]), [
    ["r1", "Problem", "SignInHandler.cs:17", "Approved", "Reject", false],
    ["r2", "Problem", "MergeBasket.cs:30", "Approve", "Rejected", true],
    ["r3", "Question", "MergeBasket.cs:29 (removed line)", "Approve", "Reject", false],
  ]);
  assert.equal(v.undecided, 1);
  assert.equal(placeOf({ file: "a/b.cs" }), "b.cs");
});

test("remarks it cannot draw are left out; a file that is no list says so, with Review it again", () => {
  const odd = [...drafted, null, { id: "x", kind: "Nit", file: "a", text: "t" }, { id: "y", kind: "Problem", file: "a", text: "" }];
  assert.equal(remarksOf({ list: odd }).list.length, 3);
  const v = tab(ran, { stored: { error: "remarks.json is not JSON (x)." } });
  assert.equal(v.state, "unreadable");
  assert.match(v.text, /^The stored remarks cannot be read\. remarks\.json is not JSON/);
  assert.deepEqual(v.actions, [{ id: "start", label: REVIEW_AGAIN, primary: true }]);
});

test("remarks for an older head commit say the pull request changed since, with Review it again", () => {
  const v = tab(ran, { stored: { list: drafted }, reviewed: "0ld" , head: HEAD });
  assert.equal(v.state, "outdated");
  assert.equal(v.note, CHANGED_SINCE);
  assert.deepEqual(v.actions, [{ id: "start", label: REVIEW_AGAIN, primary: true }]);
  assert.equal(v.remarks.length, 3);
  // Reviewed again at this head: the note goes, and a remark kept from before says so on its row.
  const mine = addOwn([], { head: "0ld", kind: "Problem", file: "a.cs", line: 1, text: "Mine." });
  const again = tab(ran, { stored: { list: mine } });
  assert.equal(again.state, "done");
  assert.equal(again.remarks[0].older, OLDER);
  assert.equal(tab(ran, { stored: { list: drafted } }).remarks[0].older, null);
  assert.equal(tab(ran, { stored: { list: drafted }, head: null }).state, "done");
  // While the walkthrough runs, Review it again waits and says why.
  const busy = tab({ ...ran, record: { transcriptId: ID, sent: { walk: 3_000, review: 1_000 } }, session: live(), outputs: { walk: false, review: true } }, { stored: { list: drafted }, reviewed: "0ld" });
  assert.deepEqual(busy.actions, []);
  assert.equal(busy.disabled, "Waits for walkthrough to finish.");
});

test("without the pr-review skill the person's remarks still show", () => {
  const v = remarksTabOf({ card: null, stored: { list: drafted.slice(0, 1) }, head: HEAD });
  assert.equal(v.disabled, NO_SKILL);
  assert.equal(v.remarks.length, 1);
});

test("the counts: the tab's title and the Reviews row say 3 to decide, the row reviewing while it runs", () => {
  const [, review] = cards(ran);
  assert.equal(tabNoteOf(review, { list: drafted }), "3 to decide");
  assert.equal(tabNoteOf(review, { list: decide(drafted, "r1", "approved") }), "2 to decide");
  assert.equal(tabNoteOf(review, { list: [] }), "");
  assert.equal(tabNoteOf(review, null), "");
  assert.equal(tabNoteOf(cards({ record: record(1_000), session: live() })[1], { list: drafted }), "running");
  assert.equal(toDecideText(0), null);

  const mark = { undecided: 3, record: record(null), outputs: { review: true }, outputsAt: { review: 2_000 } };
  assert.deepEqual(rowNoteOf(mark, null), { text: "3 to decide", tone: "blocked" });
  assert.deepEqual(rowNoteOf({ ...mark, record: record(3_000) }, live()), { text: "reviewing", tone: "working" });
  // Sent, but its session is gone: not reviewing.
  assert.deepEqual(rowNoteOf({ ...mark, record: record(3_000) }, null), { text: "3 to decide", tone: "blocked" });
  assert.equal(rowNoteOf({ ...mark, undecided: 0 }, null), null);
  assert.equal(rowNoteOf(null), null);
});

test("the tab's title says all decided when remarks exist and none is undecided", () => {
  const [, review] = cards(ran);
  const all = ["r1", "r2"].reduce((l, id) => decide(l, id, "rejected"), decide(drafted, "r3", "approved"));
  assert.equal(tabNoteOf(review, { list: all }), ALL_DECIDED);
  assert.equal(ALL_DECIDED, "all decided");
  assert.equal(tabNoteOf(cards({ record: record(1_000), session: live() })[1], { list: all }), "running", "a rerun under way says so first");
  // An older review is a finished one too.
  assert.equal(remarksTabOf({ card: review, stored: { list: all }, reviewed: "0ld", head: HEAD }).state, "outdated");
});

test("the tab's title stays empty while no review is finished, whatever the person's own remarks", () => {
  const mine = addOwn([], { head: HEAD, kind: "Suggestion", file: "a.cs", line: 4, text: "Mine." });
  const [, never] = cards();
  assert.equal(never.state === "done", false);
  assert.equal(tabNoteOf(never, { list: mine }), "", "no review ran: nothing was decided");
  assert.equal(tabNoteOf(null, { list: mine }), "", "no pr-review skill: no review to finish");
  assert.equal(tabNoteOf(cards(ran)[1], { list: mine }), ALL_DECIDED, "a finished review, and the person's remark waits on nothing");
});

test("the bar is drawn whenever a remark waits to be posted, the person's own with no finished review included", () => {
  const mine = addOwn([], { head: HEAD, kind: "Suggestion", file: "a.cs", line: 4, text: "Mine." });
  const own = tab({}, { stored: { list: mine } });
  assert.equal(own.state, "not-started");
  assert.equal(own.bar, true, "no review ran, one remark of the person's own");
  assert.equal(tab({ record: record(1_000), session: live() }, { stored: { list: mine } }).bar, true, "while the review runs");
  assert.equal(remarksTabOf({ card: null, stored: { list: mine }, head: HEAD }).bar, true, "without the pr-review skill");
  assert.equal(tab().bar, false, "nothing to post and no review");
  assert.equal(tab({}, { stored: { list: drafted } }).bar, false, "undecided remarks post nothing");
  assert.equal(tab({}, { stored: { list: addOwn([], { head: "0ld", kind: "Problem", file: "a.cs", line: 1, text: "Mine." }) } }).bar, false, "approved at an older head: it stays here");
  assert.equal(tab(ran, { stored: { list: [] } }).bar, true, "a finished review: Approve pull request needs no remark");
  assert.equal(tab(ran, { stored: { list: drafted }, reviewed: "0ld" }).bar, true, "an older review: the bar says why it is off");
});

test("picking a remark publishes its line for Changes, with the remark to draw under it", () => {
  const [r] = remarksOf({ list: drafted.slice(2) }).list;
  assert.deepEqual(remarkJumpOf(KEY, r, 7), {
    review: KEY, file: "Basket/MergeBasket.cs", at: 7, start: 29, end: 29, side: "old",
    remark: { id: "r3", kind: "Question", text: "Is the higher quantity what we want?", decision: null, line: 29, side: "old" },
  });
  assert.equal(remarkJumpOf(null, r), null);
});

test("the Changes tab publishes the same remark change and draws the same jump", async () => {
  const { REMARKS_CHANGED: theirs, REVIEW_JUMP: jump } = await import("../backlog-changes/changes.js");
  const { REMARKS_CHANGED } = await import("./remarks-tab.js");
  const { REVIEW_JUMP } = await import("./walkthrough-tab.js");
  assert.equal(theirs, REMARKS_CHANGED);
  assert.equal(jump, REVIEW_JUMP);
});
