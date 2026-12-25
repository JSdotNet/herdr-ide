// A checkout's parts and their bases, against real git repositories; gh is answered here.
//   node --test plugins/herdr-ide/mods/backlog-changes/checkout.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { Checkouts } from "./checkout.js";

// A repository on claude/item, one file past plan/x, which is one file past main; `pr` is what gh says.
function item(t, pr = null) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "checkout-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const git = (args) => {
    const r = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args], { cwd: root, encoding: "utf8" });
    return { code: r.status, stdout: r.stdout, stderr: r.stderr };
  };
  const add = (name) => { fs.writeFileSync(path.join(root, name), name); git(["add", name]); assert.equal(git(["commit", "-qm", name]).code, 0); };
  const pushed = (name) => assert.equal(git(["update-ref", `refs/remotes/origin/${name}`, "HEAD"]).code, 0);
  git(["init", "-q", "-b", "main"]); add("start"); pushed("main");
  git(["switch", "-qc", "plan/x"]); add("plan"); pushed("plan/x");
  git(["switch", "-qc", "claude/item"]); add("item");
  const asked = [];
  const exec = async (program, args) => {
    if (program === "git") return git(args);
    asked.push(args);
    return pr ? { code: 0, stdout: JSON.stringify(pr) } : { code: 1, stdout: "" };
  };
  const claude = path.join(root, ".claude");
  const checkouts = new Checkouts({ exec, claude, readFile, readdir, exists: async (file) => fs.existsSync(file) });
  return { root, asked, claude, checkouts };
}

test("with no pull request, a plan item's branch is compared with the plan it was started from", async (t) => {
  const { root, checkouts } = item(t);
  const parts = await checkouts.partsFor(root);
  assert.equal(parts.source.base, "refs/remotes/origin/plan/x");
  assert.equal(parts.parts.find((p) => p.kind === "branch").label, "Branch · 1");
});

test("the pull request's base wins over the plan, and gh is asked once", async (t) => {
  const { root, asked, checkouts } = item(t, { baseRefName: "main", number: 7, state: "OPEN", url: "https://github.com/o/r/pull/7" });
  const parts = await checkouts.partsFor(root);
  await checkouts.partsFor(root);
  assert.equal(parts.source.base, "refs/remotes/origin/main");
  assert.equal(parts.parts.find((p) => p.kind === "branch").label, "Branch · 2");
  assert.equal(parts.pr.number, 7);
  assert.equal(asked.length, 1);
});

test("a session works in its transcript's latest folder", async (t) => {
  const { claude, checkouts } = item(t);
  fs.mkdirSync(path.join(claude, "projects", "p"), { recursive: true });
  fs.writeFileSync(path.join(claude, "projects", "p", "s1.jsonl"), '{"type":"user","cwd":"/a"}\n{"type":"user","cwd":"/b/é"}\n');
  assert.equal(await checkouts.transcriptCwd("s1"), "/b/é");
  assert.equal(await checkouts.transcriptCwd("none"), null);
});
