// node --test runs.test.mjs
// The reader against recorded run files (tests/fixtures/runs-home, free text removed) and against small
// made-up folders for what the recordings do not hold. Its file reads are claude-files.js's
// { list, readText }; here plain node reads, or a map of paths to text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { RunFiles, folderKey, folderKeys, mergeRuns, placesOf, runFrom } from "./runs.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(HERE, "..", "..", "tests", "fixtures", "runs-home").replace(/\\/g, "/");
const PRICING = "D:\\work\\shop-pricing";
const CHECKOUT = "D:\\work\\shop-checkout";
const CLONE = "D:\\work\\shop";
const S1 = "11111111-0000-4000-8000-111111111111";
const S2 = "22222222-0000-4000-8000-222222222222";

const diskFiles = {
  list: async (dir) => { try { return fs.readdirSync(dir); } catch { return []; } },
  readText: async (file) => { try { return fs.readFileSync(file, "utf8"); } catch { return null; } },
};
// No environment: the dashboard's folder is not moved.
const noNode = async () => ({ code: 1, stdout: "" });

// A home of made-up files: { "<path under home>": text }.
function memoryFiles(tree, reads = []) {
  const at = (p) => p.replace(/^\/home\//, "");
  return {
    list: async (dir) => [...new Set(Object.keys(tree).filter((p) => p.startsWith(`${at(dir)}/`)).map((p) => p.slice(at(dir).length + 1).split("/")[0]))],
    readText: async (file) => { reads.push(at(file)); return tree[at(file)] ?? null; },
  };
}
const runFile = (fields) => JSON.stringify({ title: "A run", status: "in_progress", startedAt: "2026-12-01T10:00:00.000Z", updatedAt: "2026-12-01T10:05:00.000Z", stages: [], ...fields });
const backlogPath = (worktree, id) => `.claude/backlog/${folderKey(worktree)}/runs/${id}.json`;
const dashboardPath = (worktree, id) => `.claude/delivery-surface-dashboard/${folderKey(worktree)}/runs/${id}.json`;

test("a worktree's folder key is Backlog's: the leaf, then the SHA-1 of the lower-cased backslashed path", () => {
  assert.equal(folderKey("D:\\worktrees\\claude\\Backlog\\blissful-boyd-55fa55"), "blissful-boyd-55fa55-e81ac705");
  assert.equal(folderKey("D:/worktrees/claude/Backlog/blissful-boyd-55fa55/"), "blissful-boyd-55fa55-e81ac705", "git's spelling");
  const sha = createHash("sha1").update("d:\\work\\a b+c").digest("hex").slice(0, 8);
  assert.equal(folderKey("D:\\work\\a b+c"), `a-b-c-${sha}`);
  assert.equal(folderKey("  "), null);
});

test("a Windows worktree has a folder key per spelling, another path one", () => {
  const sha = (path) => createHash("sha1").update(path).digest("hex").slice(0, 8);
  const both = [`shop-${sha("d:\\work\\shop")}`, `shop-${sha("d:/work/shop")}`];
  assert.deepEqual(folderKeys("D:\\work\\shop"), both);
  assert.deepEqual(folderKeys("D:/work/shop/"), both, "however it is asked");
  assert.deepEqual(folderKeys("/home/me/shop"), [`shop-${sha("/home/me/shop")}`]);
  assert.deepEqual(folderKeys(""), []);
});

for (const surface of ["backlog", "delivery-surface-dashboard"]) {
  test(`a run ${surface} filed under the slashed spelling is the worktree's, and is read again`, async () => {
    const [, slashed] = folderKeys(PRICING);
    const tree = { [`.claude/${surface}/${slashed}/runs/r1.json`]: runFile({ id: "r1", sessionIds: [S1] }) };
    const reader = new RunFiles({ files: memoryFiles(tree), exec: noNode, home: "/home" });
    const [run, ...rest] = await reader.list(PRICING, { sessions: [S1] });
    assert.equal(run?.id, "r1");
    assert.equal(rest.length, 0);
    assert.equal(run.worktree, folderKey(PRICING), "known by the one key");
    assert.equal((await reader.again(run))?.id, "r1");
  });
}

test("a dashboard run under the clone's slashed spelling joins by its session", async () => {
  const [, slashed] = folderKeys(CLONE);
  const tree = { [`.claude/delivery-surface-dashboard/${slashed}/runs/r1.json`]: runFile({ id: "r1", sessionIds: [S1] }) };
  const reader = new RunFiles({ files: memoryFiles(tree), exec: noNode, home: "/home" });
  assert.deepEqual((await reader.list(PRICING, { sessions: [S1], clone: CLONE })).map((r) => r.id), ["r1"]);
});

test("git's places answer the worktree and its clone", () => {
  assert.deepEqual(placesOf("D:/work/shop/.git\nD:/work/shop-pricing\n"), { worktree: "D:/work/shop-pricing", clone: "D:/work/shop" });
  assert.deepEqual(placesOf("D:/work/plain\n"), { worktree: null, clone: null });
  assert.deepEqual(placesOf(""), { worktree: null, clone: null });
});

test("a run both surfaces wrote in one folder is one run, filed under both ids", async () => {
  const reader = new RunFiles({ files: diskFiles, exec: noNode, home: FIXTURES });
  const runs = await reader.list(PRICING);
  assert.equal(runs.length, 1);
  const [run] = runs;
  assert.deepEqual(run.runIds, ["run-muic0pov-tn1jbm", "run-muic0puh-vd131v"]);
  assert.equal(run.worktree, folderKey(PRICING));
  assert.equal(run.status, "done");
  assert.equal(run.inProgress, false);
  assert.deepEqual(run.sessionIds, [S1]);
  assert.equal(run.approval.decision, "approved");
  assert.equal(run.stages.length, 11);
  assert.equal(run.updatedAt, "2026-09-26T12:03:01.856Z", "the later of the two files");
  assert.equal((await reader.find(PRICING, "run-muic0puh-vd131v"))?.id, run.id, "found by either id");
});

test("a run the dashboard filed under the clone joins the worktree's own by their session", async () => {
  const reader = new RunFiles({ files: diskFiles, exec: noNode, home: FIXTURES });
  const [run] = await reader.list(CHECKOUT, { clone: CLONE });
  assert.deepEqual(run.runIds, ["run-muv95r4x-altiyy", "run-muv95qxl-s2m05c"]);
  assert.deepEqual(run.sessionIds, [S2]);
  assert.equal(run.repo, "example/shop");
  const alone = await reader.list(CHECKOUT);
  assert.deepEqual(alone.map((r) => r.runIds), [["run-muv95qxl-s2m05c"]], "without the clone, the worktree's own file");
  assert.deepEqual(await reader.list(CLONE, { clone: CLONE }), [], "the clone does not show a run that belongs to a worktree");
  assert.equal((await reader.list(CLONE, { clone: CLONE, sessions: [S2] })).length, 1, "unless a session there ran it");
});

test("each surface's approval field reads as the decision", () => {
  assert.equal(runFrom(runFile({ id: "a", approval: { personalValidation: "approved", decidedAt: "2026-12-01T10:04:00Z" } }), { surface: "backlog" }).approval.decision, "approved");
  assert.equal(runFrom(runFile({ id: "b", approval: { state: "approved" } }), { surface: "delivery-surface-dashboard" }).approval.decision, "approved");
  assert.equal(runFrom(runFile({ id: "p", approval: { state: "pending" } }), { surface: "delivery-surface-dashboard" }).approval, null, "the dashboard writes pending at the start of every run");
  assert.equal(runFrom(runFile({ id: "c", approval: {} }), { surface: "backlog" }).approval, null);
});

test("a run file is read for the fields it has: unknown ones ignored, a wrong type left out", () => {
  const run = runFrom(runFile({ id: "r", status: "in_progress", newField: { deep: [1] }, title: 7, changeKind: ["x"], sessionIds: [S1, 3, "", S1],
    stages: [{ name: "undefined", status: "done", durationMs: 1234.6 }, { status: 9 }, "not a stage"], phaseDoneCounts: { Scope: 1, Implement: 0 } }), { surface: "backlog" });
  assert.equal(run.title, "r", "the id stands in for a title");
  assert.equal(run.changeKind, null);
  assert.equal(run.inProgress, true);
  assert.deepEqual(run.sessionIds, [S1]);
  assert.deepEqual(run.stages.map((s) => [s.name, s.status, s.durationMs, s.doneCount]), [["Scope", "done", 1235, 0], ["Implement", "", null, 0]]);
  assert.equal(runFrom("{ half", { surface: "backlog" }), null);
  assert.equal(runFrom(JSON.stringify({ title: "no id" }), { surface: "backlog" }), null);
  assert.equal(runFrom("[1]", { surface: "backlog" }), null);
});

test("a file that is not a run costs that run alone", async () => {
  const W = "D:\\work\\w";
  const files = memoryFiles({
    [backlogPath(W, "good")]: runFile({ id: "good" }),
    [backlogPath(W, "half")]: "{ \"id\": \"half\", ",
    [backlogPath(W, "noid")]: runFile({}),
    [`.claude/backlog/${folderKey(W)}/runs/notes.txt`]: "not json",
  });
  const runs = await new RunFiles({ files, exec: noNode, home: "/home" }).list(W);
  assert.deepEqual(runs.map((r) => r.id), ["good"]);
});

test("a worktree's runs are the last updated first, with a run elsewhere that names one of its sessions", async () => {
  const W = "D:\\work\\w";
  const files = memoryFiles({
    [backlogPath(W, "old")]: runFile({ id: "old", updatedAt: "2026-12-01T09:00:00Z" }),
    [backlogPath(W, "new")]: runFile({ id: "new", updatedAt: "2026-12-02T09:00:00Z", sessionIds: [S1] }),
    [dashboardPath(CLONE, "theirs")]: runFile({ id: "theirs", sessionIds: [S2] }),
    [dashboardPath(CLONE, "mine")]: runFile({ id: "mine", sessionIds: [S1], startedAt: "2026-11-01T00:00:00Z", updatedAt: "2026-12-03T09:00:00Z" }),
  });
  const reader = new RunFiles({ files, exec: noNode, home: "/home" });
  assert.deepEqual((await reader.list(W, { clone: CLONE })).map((r) => r.id), ["new", "old"], "the clone's run is the clone's");
  assert.deepEqual((await reader.list(W, { clone: CLONE, sessions: [S1] })).map((r) => r.id), ["mine", "new", "old"]);
  assert.deepEqual((await reader.list(W, { clone: CLONE, sessions: [S2] })).map((r) => r.id), ["new", "theirs", "old"]);
});

test("a dashboard folder moved by DELIVERY_SURFACE_DASHBOARD_STATE_DIR is read in place of the keyed ones", async () => {
  const W = "D:\\work\\w";
  const calls = [];
  const exec = async (cmd, args) => { calls.push([cmd, ...args]); return { code: 0, stdout: "/home/state\n" }; };
  const files = memoryFiles({
    [backlogPath(W, "rec")]: runFile({ id: "rec", sessionIds: [S1] }),
    "state/runs/dash.json": runFile({ id: "dash", sessionIds: [S1], startedAt: "2026-12-01T10:01:00.000Z" }),
    "state/runs/other.json": runFile({ id: "other", sessionIds: [S2] }),
    [dashboardPath(W, "keyed")]: runFile({ id: "keyed" }),
  });
  const reader = new RunFiles({ files, exec, home: "/home" });
  assert.deepEqual((await reader.list(W)).map((r) => r.runIds), [["dash", "rec"]]);
  await reader.list(W);
  assert.equal(calls.length, 1, "node is asked once");
  assert.equal(calls[0][0], "node");
});

test("a shown run is read again from its own files, and an ended one is held a while", async () => {
  const W = "D:\\work\\w";
  const tree = { [backlogPath(W, "r")]: runFile({ id: "r" }) };
  const reads = [];
  let now = 0;
  const reader = new RunFiles({ files: memoryFiles(tree, reads), exec: noNode, home: "/home", now: () => now });
  const [run] = await reader.list(W);
  tree[backlogPath(W, "r")] = runFile({ id: "r", status: "done", updatedAt: "2026-12-01T11:00:00.000Z" });
  assert.equal((await reader.again(run)).status, "done");
  reads.length = 0;
  await reader.list(W);
  assert.deepEqual(reads, [], "an ended run is not read again within five minutes");
  now += 6 * 60_000;
  await reader.list(W);
  assert.equal(reads.length, 1);
  delete tree[backlogPath(W, "r")];
  assert.equal(await reader.again(run), null, "gone with its file");
});

test("runs pair only across surfaces, within five minutes, and by a session across folders", () => {
  const at = (surface, key, fields) => ({ ...runFrom(runFile(fields), { surface, key, file: `${key}/${fields.id}` }) });
  const merged = mergeRuns([
    at("backlog", "a", { id: "b1", sessionIds: [S1] }),
    at("delivery-surface-dashboard", "a", { id: "d1", sessionIds: [S1], startedAt: "2026-12-01T10:04:00.000Z" }),
    at("delivery-surface-dashboard", "a", { id: "late", sessionIds: [S1], startedAt: "2026-12-01T10:06:00.000Z" }),
    at("backlog", "b", { id: "b2", sessionIds: [] }),
    at("delivery-surface-dashboard", "c", { id: "d2", sessionIds: [] }),
  ]);
  assert.deepEqual(merged.map((r) => r.runIds).sort(), [["b2"], ["d1", "b1"], ["d2"], ["late"]]);
  assert.equal(merged.find((r) => r.id === "d1").worktree, "a", "the worktree the record names");
});

test("a run only the dashboard wrote shows in its own worktree, whichever session asks", async () => {
  const W = "D:\\work\\w";
  const files = memoryFiles({ [dashboardPath(W, "d")]: runFile({ id: "d", sessionIds: [S1] }) });
  const reader = new RunFiles({ files, exec: noNode, home: "/home" });
  assert.deepEqual((await reader.list(W, { clone: CLONE })).map((r) => r.id), ["d"]);
  assert.deepEqual((await reader.list(W, { clone: CLONE, sessions: [S2] })).map((r) => r.id), ["d"]);
});

test("a listing is never older than the shown run, though the clone's folder is held a while", async () => {
  const W = "D:\\work\\w";
  const stage = (status) => [{ name: "Scope", status }];
  const tree = {
    [backlogPath(W, "b")]: runFile({ id: "b", sessionIds: [S1] }),
    [dashboardPath(CLONE, "d")]: runFile({ id: "d", sessionIds: [S1], stages: stage("in_progress") }),
  };
  const reader = new RunFiles({ files: memoryFiles(tree), exec: noNode, home: "/home", now: () => 0 });
  const [run] = await reader.list(W, { clone: CLONE });
  assert.equal(run.stages[0].status, "in_progress");
  tree[dashboardPath(CLONE, "d")] = runFile({ id: "d", sessionIds: [S1], stages: stage("done") });
  assert.equal((await reader.again(run)).stages[0].status, "done");
  assert.equal((await reader.list(W, { clone: CLONE }))[0].stages[0].status, "done");
});

test("a file being replaced is tried twice, and a run missing half its files is not answered", async () => {
  const W = "D:\\work\\w";
  const tree = {
    [backlogPath(W, "b")]: runFile({ id: "b", sessionIds: [S1], approval: { personalValidation: "approved", decidedAt: "2026-12-01T10:04:00Z" } }),
    [dashboardPath(W, "d")]: runFile({ id: "d", sessionIds: [S1] }),
  };
  const files = memoryFiles(tree);
  let failing = 0;
  const flaky = { ...files, readText: async (f) => (f.endsWith("/b.json") && failing-- > 0 ? null : files.readText(f)) };
  const reader = new RunFiles({ files: flaky, exec: noNode, home: "/home" });
  const [run] = await reader.list(W);
  failing = 1;
  assert.equal((await reader.again(run)).approval.decision, "approved");
  failing = 2;
  assert.equal(await reader.again(run), null);
});

test("node failing to name the moved folder is asked again later", async () => {
  let now = 0;
  let calls = 0;
  const exec = async () => { calls += 1; if (calls === 1) throw new Error("timed out"); return { code: 0, stdout: "/home/state\n" }; };
  const reader = new RunFiles({ files: memoryFiles({}), exec, home: "/home", now: () => now });
  assert.equal(await reader.movedTo(), null);
  assert.equal(await reader.movedTo(), null);
  assert.equal(calls, 1);
  now += 5 * 60_000;
  assert.equal(await reader.movedTo(), "/home/state");
});

test("a run carries the question Backlog has open at its gate, and the project manager's hold before it", () => {
  const read = (validationQuestion) => runFrom(JSON.stringify({ id: "r", status: "in_progress", validationQuestion }), { surface: "backlog" }).validation;
  assert.deepEqual(read({ notificationId: "q1", answered: false, closed: false, armed: false }), { question: "q1", dismissed: false, heldUntil: null });
  assert.deepEqual(read({ armed: true, heldAt: "2026-12-24T01:39:59.909Z", heldUntil: "2026-12-24T02:09:16.930Z" }), { question: null, dismissed: false, heldUntil: "2026-12-24T02:09:16.930Z" });
  assert.deepEqual(read({ notificationId: "q1", dismissed: true }), { question: null, dismissed: true, heldUntil: null });
  for (const settled of ["answered", "closed"]) assert.equal(read({ notificationId: "q1", [settled]: true }), null, settled);
  assert.equal(read(undefined), null);
  assert.equal(read({ armed: true }), null);
  const times = { skillId: "flow-code", startedAt: "2026-12-24T01:08:14Z", sessionIds: [S1], status: "in_progress" };
  const [both] = mergeRuns([
    runFrom(JSON.stringify({ id: "b", ...times, validationQuestion: { notificationId: "q1" } }), { surface: "backlog", key: "k" }),
    runFrom(JSON.stringify({ id: "d", ...times }), { surface: "delivery-surface-dashboard", key: "k" }),
  ]);
  assert.equal(both.validation.question, "q1", "the dashboard's record keeps what only Backlog's file has");
});
