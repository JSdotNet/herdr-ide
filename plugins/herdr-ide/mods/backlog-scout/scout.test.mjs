// The Scout tab's logic.   node --test plugins/herdr-ide/mods/backlog-scout/scout.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { BEGIN_MS, answerLine, emptyText, followedAddress, groupsOf, isScout, linkLabel, notNow, outcomeOf, readMemory, repositoryOf, rowOf, sentAnswer, shapingTerminal } from "./scout.js";

const AT = "2026-12-20T10:00:00.000Z";
const stored = (n, over = {}) => ({ n, key: `issue:${n}`, title: `Title ${n}`, evidence: `Evidence ${n}`, occurrences: 1, latest: AT, status: "open", at: AT, made: AT, ...over });
const file = (suggestions, version = 1) => JSON.stringify({ version, repository: "acme/webshop", suggestions });

test("a scout is known by its label, and names its repository", () => {
  const scout = { labels: { "backlog.agent": "scout", "backlog.repository": "acme/webshop" } };
  assert.equal(isScout(scout), true);
  assert.equal(repositoryOf(scout), "acme/webshop");
  for (const other of [undefined, {}, { labels: { "backlog.agent": "project-manager" } }]) {
    assert.equal(isScout(other), false);
    assert.equal(repositoryOf(other), null);
  }
});

test("the tab follows the picked session, else the focused agent, and nothing on a page", () => {
  const live = new Set(["t1", "t2"]);
  assert.equal(followedAddress({ terminal: "t1" }, "t2", live), "t1");
  assert.equal(followedAddress({ terminal: "t9" }, "t2", live), "t2");
  assert.equal(followedAddress({ from: "review", terminal: null }, "t2", live), null);
});

// --- the memory file ------------------------------------------------------------------------------

const readsOf = (files) => ({
  list: async () => { if (!files) throw new Error("no folder"); return Object.keys(files); },
  read: async (path) => { const text = files?.[path.split("/").pop()] ?? null; if (text instanceof Error) throw text; return text; },
});

test("the memory is the repository's file, under any spelling of its name", async () => {
  const { suggestions, problem } = await readMemory(readsOf({ "other__x.json": file([]), "Acme__WebShop.json": file([stored(4)]) }), "/home", "acme/webshop");
  assert.deepEqual([suggestions.map((s) => s.n), problem], [[4], null]);
});

test("no memory yet, nothing to suggest and nothing open are each said in words", async () => {
  for (const files of [null, {}]) {
    const read = await readMemory(readsOf(files), "/home", "acme/webshop");
    assert.deepEqual(read, { suggestions: null, problem: null });
    assert.match(emptyText(read, "acme/webshop"), /no memory of acme\/webshop yet/);
  }
  assert.match(emptyText({ suggestions: [] }, "a/b"), /nothing to suggest/);
  assert.match(emptyText({ suggestions: [stored(1, { status: "later" })] }, "a/b"), /Nothing waits/);
  assert.equal(emptyText({ suggestions: [stored(1)] }, "a/b"), null);
});

test("a file it cannot read is named with why, never shown as empty", async () => {
  for (const [text, why] of [["{", /is no JSON/], [file([], 2), /version 2, newer/], [file([stored(1, { status: "new" })]), /does not hold/], [new Error("denied"), /could not be read: denied/]]) {
    const { suggestions, problem } = await readMemory(readsOf({ "acme__webshop.json": text }), "/home", "acme/webshop");
    assert.equal(suggestions, null);
    assert.match(problem, why);
    assert.match(problem, /\/home\/backlog\/scout\/acme__webshop\.json/);
  }
});

// --- the lists -------------------------------------------------------------------------------------

test("open ones come first, then those being shaped, put off and dropped, the last ones folded", () => {
  const groups = groupsOf([stored(1, { status: "dropped" }), stored(2, { status: "later" }), stored(3, { status: "shaping", session: "s3" }), stored(4), stored(5, { status: "answered" })]);
  assert.deepEqual(groups.map((g) => [g.id, g.folded, g.rows.map((r) => r.n)]), [
    ["open", false, [4]], ["shaping", false, [3]], ["later", true, [2]], ["dropped", true, [1]], ["answered", true, [5]],
  ]);
  assert.deepEqual(groupsOf([stored(4)]).map((g) => g.id), ["open"], "an empty list is not drawn");
  assert.deepEqual(groupsOf(null), []);
});

test("the newest suggestion is on top, one that came back by when it did", () => {
  const rows = groupsOf([stored(1, { made: "2026-12-22T10:00:00.000Z" }), stored(2), stored(3)])[0].rows;
  assert.deepEqual(rows.map((r) => r.n), [1, 3, 2]);
});

test("a row says its state, with the reason it was dropped and what it was before", () => {
  const state = (over) => rowOf(stored(1, over)).state;
  assert.equal(state({}), "Open");
  assert.equal(state({ status: "shaping", session: "s" }), "Being shaped");
  assert.equal(state({ status: "later" }), "Put off");
  assert.equal(state({ status: "dropped" }), "Dropped");
  assert.equal(state({ status: "dropped", reason: "too big" }), "Dropped, “too big”");
  assert.equal(state({ returned: { from: "later", occurrences: 1 } }), "Open again: put off before");
  assert.equal(state({ returned: { from: "dropped", occurrences: 1, reason: "too big" } }), "Open again: dropped before, “too big”");
});

test("a request for data is marked, with the decision that waits on it", () => {
  const asks = rowOf(stored(5, { key: "insight:tool-panes" }));
  assert.deepEqual([asks.insight, asks.decision], [true, "Whether to improve a tool pane, or to simplify or remove it"]);
  assert.deepEqual([rowOf(stored(4)).insight, rowOf(stored(4)).decision], [false, null]);
  assert.deepEqual([rowOf(stored(6, { key: "insight:unknown" })).insight, rowOf(stored(6, { key: "insight:unknown" })).decision], [true, null]);
});

test("evidence links to GitHub alone, each under a short name", () => {
  const { links } = rowOf(stored(1, { links: ["https://github.com/a/b/issues/7", "https://example.com/a/b/issues/8", "javascript:alert(1)", 3] }));
  assert.deepEqual(links, [{ url: "https://github.com/a/b/issues/7", label: "#7" }]);
  assert.equal(linkLabel("https://github.com/a/b/pull/12/files"), "#12");
  assert.equal(linkLabel("https://github.com/a/b/actions/runs/345"), "run 345");
  assert.equal(linkLabel("https://github.com/a/b/blob/main/README.md"), "README.md");
  assert.deepEqual(rowOf(stored(1, { links: "x" })).links, []);
});

test("only one being shaped has a session to open, while a live tab carries it", () => {
  assert.equal(rowOf(stored(1, { session: "s1", status: "later" })).session, null);
  assert.equal(rowOf(stored(1, { session: "s1", status: "shaping" })).session, "s1");
  const tab = { address: "t4", state: "live", labels: { "claude.session": "s1" } };
  assert.equal(shapingTerminal([{ address: "t1" }, { ...tab, address: "t2", state: "exited" }, tab], "s1"), tab);
  assert.equal(shapingTerminal([tab], "s2"), null);
});

// --- answering -------------------------------------------------------------------------------------

test("an answer is the line the person would type", () => {
  assert.equal(answerLine("shape", 4, "ignored"), "shape 4");
  assert.equal(answerLine("later", 4), "later 4");
  assert.equal(answerLine("drop", 4, "  "), "drop 4");
  assert.equal(answerLine("drop", 4, " too big\nfor now "), "drop 4 too big for now");
});

test("a scout that does not run, works or asks something takes no answer, and each says so", () => {
  assert.match(notNow(undefined), /does not run/);
  assert.match(notNow(null), /does not run/);
  assert.match(notNow("working"), /at work/);
  assert.match(notNow("blocked"), /waits on you/);
  assert.equal(notNow("idle"), null);
  assert.equal(notNow("done"), null);
});

test("an answer waits until the scout stored it, or ended its turn without", () => {
  const before = [stored(4), stored(5)];
  const sent = sentAnswer(before, 4, "later 4");
  assert.equal(outcomeOf(sent, before, "idle", 1e9), "waiting", "not typed yet");
  sent.at = 1_000;
  assert.equal(outcomeOf(sent, before, "idle", 1_000 + BEGIN_MS - 1), "waiting", "its turn may still begin");
  assert.equal(outcomeOf(sent, before, "working", 1e9), "waiting");
  assert.equal(outcomeOf(sent, before, "idle", 1_000 + BEGIN_MS), "ignored");
  assert.equal(outcomeOf(sent, before, undefined, 1_000 + BEGIN_MS), "ignored", "the scout ended");
  assert.equal(outcomeOf(sent, [stored(4, { status: "later" }), stored(5)], "working", 1_001), "stored");
  assert.equal(outcomeOf(sent, [stored(4), stored(5, { status: "later" })], "working", 1_001), "waiting", "another one changed");
  assert.equal(outcomeOf(sent, null, "working", 1_001), "waiting", "a file that cannot be read stores nothing");
});
