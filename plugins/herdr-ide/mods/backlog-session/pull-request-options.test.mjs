// node --test pull-request-options.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  KEEP_MS, archiveCommand, autoMergeArguments, fixText, hasBusyChild, mergeMethodArguments, mergeWhenReady, optionsFor, pullRequestProblem, toldOf, watchStep, watchedPullRequests, withOptions,
} from "./pull-request-options.js";

const URL = "https://github.com/Acme/Shop/pull/7";
const at = (now, sessionId = "s1") => ({ sessionId, url: URL, address: "t1", now });
const open = { state: "open", headOid: "c1", checks: { total: 5, failing: 0, pending: 0 }, conflicts: false };

test("options are kept per session and pull request, and go once none is set", () => {
  const all = withOptions(null, at(1), { fix: true });
  assert.equal(optionsFor(all, "s1", URL.toLowerCase()).fix, true);
  assert.deepEqual(optionsFor(all, "s2", URL), {});
  assert.equal(optionsFor(withOptions(all, at(2), { archive: true }), "s1", URL).fix, true);
  assert.deepEqual(withOptions(all, at(2), { fix: false }), {});
  assert.deepEqual(withOptions(withOptions(all, at(2), { fixed: "c1:checks" }), at(3), { fix: false }), {}, "what was told goes with Auto-fix");
  for (const broken of [undefined, "x", [], { s1: 3 }]) assert.deepEqual(optionsFor(broken, "s1", URL), {});
});

test("a session untouched for a month is forgotten at the next change", () => {
  const all = withOptions(null, at(1), { dismissed: true });
  assert.deepEqual(Object.keys(withOptions(all, at(KEEP_MS, "s2"), { fix: true })), ["s1", "s2"]);
  assert.deepEqual(Object.keys(withOptions(all, at(KEEP_MS + 1, "s2"), { fix: true })), ["s2"]);
});

test("only Auto-fix and Auto-archive are watched, in every session", () => {
  let all = withOptions(null, at(1), { dismissed: true });
  assert.deepEqual(watchedPullRequests(all), []);
  all = withOptions(all, at(2, "s2"), { archive: true });
  assert.deepEqual(watchedPullRequests(all), [{ url: URL, address: "t1", archive: true, sessionId: "s2" }]);
  assert.deepEqual(watchedPullRequests(null), []);
});

test("a problem is failed checks once none runs, or a conflict, and a push makes it a new one", () => {
  const failed = { ...open, checks: { total: 5, failing: 2, pending: 0 } };
  assert.equal(pullRequestProblem(open), null);
  assert.deepEqual(pullRequestProblem(failed), { keys: ["c1:checks"], text: "2 of 5 checks failed" });
  assert.equal(pullRequestProblem({ ...failed, checks: { total: 5, failing: 2, pending: 1 } }), null);
  assert.deepEqual(pullRequestProblem({ ...failed, conflicts: true }).keys, ["c1:checks", "c1:conflicts"]);
  assert.deepEqual(pullRequestProblem({ ...failed, headOid: "c2" }).keys, ["c2:checks"]);
  assert.equal(pullRequestProblem({ ...failed, state: "merged" }), null);
  assert.equal(pullRequestProblem(null), null);
});

test("an idle session is told of a problem once, and archived when the pull request ended", () => {
  const conflict = { ...open, conflicts: true };
  assert.equal(watchStep({ fix: true }, conflict, "idle").act, "fix");
  assert.equal(watchStep({ fix: true }, conflict, "done").act, "fix");
  assert.equal(watchStep({ fix: true, fixed: ["c1:conflicts"] }, conflict, "idle"), null);
  assert.equal(watchStep({ archive: true }, conflict, "idle"), null);
  for (const state of ["merged", "closed"]) {
    assert.deepEqual(watchStep({ archive: true }, { state }, "idle"), { act: "archive" });
    assert.equal(watchStep({ fix: true }, { state }, "idle"), null);
    for (const status of ["working", "blocked", undefined]) assert.equal(watchStep({ archive: true, fix: true }, { state }, status), null, String(status));
  }
  assert.equal(watchStep({ archive: true, fix: true }, null, "idle"), null);
});

test("a problem that comes and goes on one commit is told once", () => {
  const failed = { ...open, checks: { total: 5, failing: 2, pending: 0 } };
  const both = pullRequestProblem({ ...failed, conflicts: true });
  const fixed = toldOf(["c0:checks"], both);
  assert.deepEqual(fixed, ["c1:checks", "c1:conflicts"]);
  for (const pr of [failed, { ...failed, conflicts: true }, { ...open, conflicts: true }]) assert.equal(watchStep({ fix: true, fixed }, pr, "idle"), null);
  assert.equal(watchStep({ fix: true, fixed: ["c1:checks"] }, { ...failed, conflicts: true }, "idle").problem.text, "it conflicts with its base branch", "only what is new");
});

test("a session is not archived while a sub-agent it started is busy", () => {
  assert.equal(watchStep({ archive: true }, { state: "merged" }, "idle", true), null);
  const tree = (status) => [{ address: "t1" }, { address: "t2", parent: "t1", status: "idle" }, { address: "t3", parent: "t2", status }, { address: "t4", status: "working" }];
  assert.equal(hasBusyChild("t1", tree("working")), true);
  assert.equal(hasBusyChild("t1", tree("blocked")), true);
  assert.equal(hasBusyChild("t1", tree("done")), false);
});

test("Auto-fix names the pull request and the problem in one line and never asks for a merge", () => {
  const text = fixText(URL, { text: "2 of 5 checks failed" });
  assert.match(text, /pull\/7 needs a fix: 2 of 5 checks failed\./);
  assert.match(text, /Do not merge/);
  assert.doesNotMatch(text, /\n/);
});

test("archiving closes the session's own tab, and only its terminal in a tab it shares", () => {
  assert.deepEqual(archiveCommand("t1", [{ terminal: "t1", tab: "a" }, { terminal: "t2", tab: "b" }]), { command: "tab.close", args: { id: "a", confirmed: true } });
  const kill = { command: "terminal.kill", args: { terminal: "t1" } };
  assert.deepEqual(archiveCommand("t1", [{ terminal: "t1", tab: "a" }, { terminal: "t2", tab: "a" }]), kill);
  assert.deepEqual(archiveCommand("t1", []), kill);
});

test("Merge when ready is offered only while something blocks an open pull request", () => {
  const pr = { id: "PR_1", state: "open", mergeState: "blocked", autoMerge: false };
  const look = (change) => { const { on, disabled } = mergeWhenReady({ ...pr, ...change }); return [on, disabled]; };
  assert.deepEqual(look({}), [false, false]);
  assert.deepEqual(look({ autoMerge: true, mergeState: "clean" }), [true, false], "it can always be switched off");
  for (const off of [{ mergeState: "clean" }, { mergeState: "unstable" }, { mergeState: "has_hooks" }, { draft: true }, { state: "merged" }, { id: null }]) assert.deepEqual(look(off), [false, true], JSON.stringify(off));
  assert.equal(mergeWhenReady({}).disabled, true);
});

test("auto-merge goes through GitHub's mutation, never gh pr merge", () => {
  for (const args of [mergeMethodArguments("PR_1"), autoMergeArguments("PR_1", true, "SQUASH"), autoMergeArguments("PR_1", false)]) {
    assert.deepEqual(args.slice(0, 2), ["api", "graphql"]);
    assert.ok(args.includes("id=PR_1"));
  }
  assert.ok(autoMergeArguments("PR_1", true, "SQUASH").includes("method=SQUASH"));
  assert.match(autoMergeArguments("PR_1", false)[3], /disablePullRequestAutoMerge/);
});
