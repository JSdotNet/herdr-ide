// node --test plugins/herdr-ide/mods/backlog-delivery/plan-file.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { MergedEntries, agoOf, entriesNow, freshnessOf, planFilePath, planFrom, planSlug, readPlan } from "./plan-file.js";

const entry = (over = {}) => ({ id: "a", title: "A", type: "prompt", status: "ready", effort: 3, after: [], repo: "o/r", ...over });
const file = (over = {}) => JSON.stringify({ version: 1, source: "backlog", tag: "t", title: "T", writtenAt: "2026-12-22T09:00:00Z", entries: [entry()], ...over });

// The files a reader sees: path -> text, or an Error for one that exists and cannot be read.
const filesOf = (held) => {
  const reads = [];
  return {
    reads,
    readText: async (p) => { reads.push(p); const v = held[p]; const text = typeof v === "function" ? v() : v; return typeof text === "string" ? text : null; },
    exists: async (p) => p in held,
  };
};

test("a tag names one file in herdr's app home, and never a path outside the plans folder", () => {
  assert.equal(planFilePath("C:\\Users\\me\\.config\\herdr-app\\", "+herdr-sources"), "C:/Users/me/.config/herdr-app/backlog/plans/herdr-sources.json");
  assert.equal(planSlug("herdr-sources"), "herdr-sources");
  for (const tag of [null, "", "+", "..", "+..", "+a/b", "+a\\b", "C:x"]) assert.equal(planFilePath("/h", tag), null, String(tag));
});

test("a plan file reads whole, from any source", () => {
  const plan = planFrom(file({ source: "github", entries: [entry({ status: "in-progress", after: ["b", "elsewhere"] })] }));
  assert.deepEqual(plan, {
    state: "read", problem: null, source: "github", title: "T", writtenAt: "2026-12-22T09:00:00Z",
    entries: [{ id: "a", title: "A", type: "prompt", status: "in-progress", effort: 3, after: ["b", "elsewhere"], repo: "o/r" }],
  });
});

test("a field of another type is left out, and an entry without an id is no entry", () => {
  const plan = planFrom(file({ writtenAt: "soon", title: 4, later: true, entries: [{ id: "a", status: null, effort: "3", after: "b", extra: 1 }, { title: "no id" }, null, entry({ id: "p", type: "plan" }), entry({ after: ["A", "b"] })] }));
  assert.equal(plan.writtenAt, null);
  assert.equal(plan.title, null);
  assert.deepEqual(plan.entries[0], { id: "a", title: "a", type: "prompt", status: "unknown", effort: null, after: [], repo: null });
  assert.deepEqual(plan.entries.map((e) => e.after), [[], ["b"]], "an entry never waits on itself");
});

test("a newer version and a file that is no plan are told apart, both without entries", () => {
  const newer = planFrom(file({ version: 2 }));
  assert.equal(newer.state, "newer");
  assert.equal(newer.entries, null);
  assert.match(newer.problem, /version 2/);
  for (const text of ["", "{", "null", "[]", "{}", file({ version: "1" }), file({ version: 0 }), file({ entries: null })]) {
    const plan = planFrom(text);
    assert.deepEqual([plan.state, plan.entries], ["unreadable", null], text);
  }
});

test("reading a tag: no file is no error, one caught half written is read again, one that stays broken says so", async () => {
  const at = planFilePath("/h", "+t");
  const none = await readPlan(filesOf({}), "/h", "+t");
  assert.deepEqual([none.state, none.problem, none.entries], ["none", null, null]);
  assert.equal((await readPlan(filesOf({}), "/h", null)).state, "none");
  assert.equal((await readPlan(filesOf({ [at]: file() }), "/h", "+t")).entries.length, 1);
  let reads = 0;
  assert.equal((await readPlan(filesOf({ [at]: () => (reads++ ? file() : "{") }), "/h", "+t")).state, "read");
  assert.equal((await readPlan(filesOf({ [at]: new Error("locked") }), "/h", "+t")).state, "unreadable");
});

test("between two writes a merged pull request is done and an open run in progress; done and archived stand", () => {
  const list = planFrom(file({ entries: ["ready", "ready", "ready", "done", "archived", "unknown"].map((status, i) => entry({ id: String(i), status })) })).entries;
  const facts = { 0: { merged: true, open: true }, 1: { merged: false, open: true }, 2: { merged: false, open: false }, 3: { merged: false, open: true }, 4: { merged: true, open: false } };
  assert.deepEqual(entriesNow(list, (e) => facts[e.id] ?? null).map((e) => e.status), ["done", "in-progress", "ready", "done", "archived", "unknown"]);
  assert.equal(entriesNow(null, () => null), null);
});

test("a merge once seen is kept for its plan's entry, in any case, after its session is gone", () => {
  const merged = new MergedEntries();
  merged.add("+t", "A-1");
  assert.deepEqual([merged.has("t", "a-1"), merged.has("+t", "a-2"), merged.has("+other", "a-1")], [true, false, false]);
  const list = planFrom(file({ entries: [entry({ id: "a-1", status: "in-progress" })] })).entries;
  assert.equal(entriesNow(list, (e) => ({ merged: merged.has("+t", e.id), open: false }))[0].status, "done");
});

test("the freshness line says when the file was written, that there is none, or what is wrong with it", () => {
  const now = Date.parse("2026-12-22T09:00:00Z");
  const before = (ms) => new Date(now - ms).toISOString();
  assert.deepEqual([-60_000, 59_000, 60_000, 59 * 60_000, 60 * 60_000, 24 * 3_600_000, 49 * 3_600_000].map((ms) => agoOf(before(ms), now)),
    ["just now", "just now", "1 min ago", "59 min ago", "1 h ago", "1 day ago", "2 days ago"]);
  assert.equal(freshnessOf(null), null);
  assert.equal(freshnessOf(planFrom(file()), now + 5 * 60_000), "Plan file written 5 min ago");
  assert.equal(freshnessOf(planFrom(file({ writtenAt: null })), now), "Plan file written at an unknown time");
  assert.match(freshnessOf(planFrom(file({ version: 2 })), now), /version 2/);
});

// The writer lives in backlog-herdr, in this repository for now; skipped once the IDE stands alone.
const WRITER = path.join(import.meta.dirname, "..", "..", "..", "backlog-herdr", "skills", "execute-plan", "assets", "write-plan-file.mjs");
test("what execute-plan writes is what this reads", { skip: fs.existsSync(WRITER) ? false : "backlog-herdr is not beside this plugin" }, async () => {
  const { writePlanFile } = await import(pathToFileURL(WRITER).href);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "plan-file-"));
  try {
    writePlanFile({ planId: "+demo", entries: [
      { id: "g1", planItemId: "first", title: "First", type: "Prompt", status: "in_progress", effort: 5, repositories: ["o/r"] },
      { id: "g2", planItemId: "second", title: "Second", type: "prompt", status: "ready", dependsOn: ["first", "outside"] },
    ] }, { appHome: home, title: "Demo" });
    const files = { readText: async (p) => fs.readFileSync(p, "utf8"), exists: async (p) => fs.existsSync(p) };
    const plan = await readPlan(files, home, "+demo");
    assert.equal(plan.title, "Demo");
    assert.equal(plan.source, "backlog");
    assert.deepEqual(plan.entries.map((e) => [e.id, e.status, e.effort, e.after, e.repo]), [["g1", "in-progress", 5, [], "o/r"], ["g2", "ready", null, ["g1", "outside"], null]]);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
