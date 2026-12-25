// The plan a branch was started from, against real git repositories.
//   node --test plugins/herdr-ide/mods/backlog-changes/plan-base.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { planBaseOfHead, planBranchName } from "./plan-base.js";

const MAIN = "refs/remotes/origin/main";

function repository(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "plan-base-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const calls = [];
  const run = (args) => {
    const r = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args], { cwd: root, encoding: "utf8" });
    return { code: r.status, stdout: r.stdout, stderr: r.stderr };
  };
  const must = (...args) => { const r = run(args); assert.equal(r.code, 0, `git ${args.join(" ")}: ${r.stderr}`); return r.stdout.trim(); };
  const commit = (message) => must("commit", "-q", "--allow-empty", "-m", message);
  // What a fetch leaves: origin's copy of a branch, at the commit checked out.
  const pushed = (name) => must("update-ref", `refs/remotes/origin/${name}`, "HEAD");
  must("init", "-q", "-b", "main");
  commit("start");
  pushed("main");
  return { must, commit, pushed, calls, git: async (args) => { calls.push(args[0]); return run(args); } };
}

test("a plan item's branch is compared with the plan it was started from, not with main", async (t) => {
  const r = repository(t);
  r.must("switch", "-qc", "plan/other"); r.commit("another plan"); r.pushed("plan/other");
  r.must("switch", "-qc", "plan/x", "main"); r.commit("plan work"); r.pushed("plan/x");
  r.must("switch", "-qc", "claude/item"); r.commit("item work");
  assert.equal(await planBaseOfHead(r.git, { base: MAIN }), "refs/remotes/origin/plan/x");
});

test("a branch started from main has no plan, though plans are on origin", async (t) => {
  const r = repository(t);
  r.must("switch", "-qc", "plan/x"); r.commit("plan work"); r.pushed("plan/x");
  r.must("switch", "-qc", "claude/task", "main"); r.commit("task work");
  assert.equal(await planBaseOfHead(r.git, { base: MAIN }), null);
});

test("a plan that landed on main is no longer the base", async (t) => {
  const r = repository(t);
  r.must("switch", "-qc", "plan/x"); r.commit("plan work"); r.pushed("plan/x"); r.pushed("main");
  r.must("switch", "-qc", "claude/item"); r.commit("item work");
  assert.equal(await planBaseOfHead(r.git, { base: MAIN }), null);
});

test("a plan's own branch is not its own base", async (t) => {
  const r = repository(t);
  r.must("switch", "-qc", "plan/x"); r.commit("plan work"); r.pushed("plan/x"); r.commit("not pushed");
  assert.equal(await planBaseOfHead(r.git, { base: MAIN }), null);
});

test("a plan branch only this checkout has is found too", async (t) => {
  const r = repository(t);
  r.must("switch", "-qc", "plan/x"); r.commit("plan work");
  r.must("switch", "-qc", "claude/item"); r.commit("item work");
  assert.equal(await planBaseOfHead(r.git, { base: MAIN }), "refs/heads/plan/x");
});

test("the repository's own integrationBranch pattern names the plans", async (t) => {
  const r = repository(t);
  r.must("switch", "-qc", "integration/x"); r.commit("plan work"); r.pushed("integration/x");
  r.must("switch", "-qc", "claude/item"); r.commit("item work");
  assert.equal(await planBaseOfHead(r.git, { base: MAIN }), null);
  assert.equal(await planBaseOfHead(r.git, { base: MAIN, config: { integrationBranch: "integration/{slug}" } }), "refs/remotes/origin/integration/x");
});

test("nothing is counted again until a branch moves", async (t) => {
  const r = repository(t), memo = new Map();
  r.must("switch", "-qc", "plan/x"); r.commit("plan work"); r.pushed("plan/x");
  r.must("switch", "-qc", "claude/item"); r.commit("item work");
  const counted = () => r.calls.filter((c) => c === "rev-list").length;
  const first = await planBaseOfHead(r.git, { base: MAIN, memo }), once = counted();
  assert.equal(await planBaseOfHead(r.git, { base: MAIN, memo }), first);
  assert.equal(counted(), once);
  r.commit("more");
  await planBaseOfHead(r.git, { base: MAIN, memo });
  assert.ok(counted() > once);
});

test("a pattern that cannot be filled names no plan", () => {
  assert.equal(planBranchName("x"), "plan/x");
  assert.equal(planBranchName("x", { integrationBranch: "{ticket}/{slug}" }), null);
  assert.equal(planBranchName("x", { integrationBranch: "plan/latest" }), null);
  assert.equal(planBranchName(null), null);
});
