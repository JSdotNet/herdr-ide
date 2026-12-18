// node --test c4-source.test.mjs — where the C4 view reads its inputs: the worktree off the disk,
// else the checkout's remote default branch through git, with a fake exec.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FALLBACK_REF, c4SourceOf, defaultRef, refSource, worktreeSource } from "./c4-source.js";

// A fake exec answering by the git subcommand; records every call.
function fakeExec(answers) {
  const calls = [];
  const exec = async (cmd, args) => {
    calls.push([cmd, ...args]);
    const sub = args.slice(2).find((a) => !a.startsWith("-") && !a.includes("=")) ?? "";
    const answer = answers[sub];
    if (typeof answer === "function") return answer(args);
    return answer ?? { code: 128, stdout: "" };
  };
  return { exec, calls };
}

const verify = (ok) => (args) => ({ code: ok.includes(args.at(-1).replace("^{commit}", "")) ? 0 : 1, stdout: "" });

test("defaultRef takes origin/HEAD when it names a branch that resolves", async () => {
  const { exec, calls } = fakeExec({ "symbolic-ref": { code: 0, stdout: "origin/develop\n" }, "rev-parse": verify(["origin/develop"]) });
  assert.equal(await defaultRef("/repo", exec), "origin/develop");
  assert.deepEqual(calls[0], ["git", "-C", "/repo", "symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]);
});

test("defaultRef falls back to origin/main without origin/HEAD", async () => {
  const { exec } = fakeExec({ "rev-parse": verify([FALLBACK_REF]) });
  assert.equal(await defaultRef("/repo", exec), "origin/main");
});

test("defaultRef falls back to origin/main when origin/HEAD does not resolve", async () => {
  const { exec } = fakeExec({ "symbolic-ref": { code: 0, stdout: "origin/gone" }, "rev-parse": verify([FALLBACK_REF]) });
  assert.equal(await defaultRef("/repo", exec), "origin/main");
});

test("defaultRef is null off a git checkout", async () => {
  const { exec } = fakeExec({});
  assert.equal(await defaultRef("/nowhere", exec), null);
  const throwing = async () => { throw new Error("no git"); };
  assert.equal(await defaultRef("/nowhere", throwing), null);
});

test("refSource reads through git show and lists through git ls-tree", async () => {
  const { exec, calls } = fakeExec({
    show: (args) => (args.at(-1) === "origin/main:.devbook/arc42/workspace.dsl" ? { code: 0, stdout: "workspace {}" } : { code: 128, stdout: "" }),
    "ls-tree": { code: 0, stdout: "src/A.cs\r\nsrc/B.cs\n" },
  });
  const source = refSource("/repo", "origin/main", { exec });
  assert.equal(source.from, "origin/main");
  assert.equal(await source.read(".devbook/arc42/workspace.dsl"), "workspace {}");
  assert.equal(await source.read("missing.dsl"), null);
  assert.deepEqual(await source.list(["src"]), ["src/A.cs", "src/B.cs"]);
  assert.deepEqual(calls.at(-1), ["git", "-C", "/repo", "-c", "core.quotePath=false", "ls-tree", "-r", "--full-tree", "--name-only", "origin/main", "--", "src"]);
});

test("refSource lists null when git cannot", async () => {
  const { exec } = fakeExec({});
  assert.equal(await refSource("/repo", "origin/main", { exec }).list(["src"]), null);
});

test("worktreeSource reads the disk and lists through git ls-files", async () => {
  const { exec, calls } = fakeExec({ "ls-files": { code: 0, stdout: "src/A.cs\n" } });
  const readTextFile = async (p) => { if (p === "/wt/a.dsl") return "x"; throw new Error("ENOENT"); };
  const source = worktreeSource("/wt", { exec, readTextFile });
  assert.equal(source.from, "worktree");
  assert.equal(await source.read("a.dsl"), "x");
  assert.equal(await source.read("b.dsl"), null);
  assert.deepEqual(await source.list(["src"]), ["src/A.cs"]);
  assert.ok(calls[0].includes("ls-files"));
});

test("c4SourceOf picks the worktree, else the default branch, else none", async () => {
  const { exec, calls } = fakeExec({ "rev-parse": verify([FALLBACK_REF]) });
  const readTextFile = async () => "";
  assert.equal((await c4SourceOf({ source: "worktree", root: "/wt" }, { exec, readTextFile })).from, "worktree");
  assert.equal(calls.length, 0, "a worktree asks git for no ref");
  assert.equal((await c4SourceOf({ source: "default", root: "/repo" }, { exec, readTextFile })).from, "origin/main");
  assert.equal(await c4SourceOf({ source: "default", root: null }, { exec, readTextFile }), null);
  assert.equal(await c4SourceOf({ source: "default", root: "/x" }, { exec: fakeExec({}).exec, readTextFile }), null);
});
