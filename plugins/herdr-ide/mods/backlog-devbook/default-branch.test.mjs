// node --test default-branch.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { DefaultBranch, chapterBlobs, defaultLabel, movedAt } from "./default-branch.js";

const TREE = [
  "100644 blob aaa111\t.devbook/arc42/01-introduction.md",
  "100644 blob bbb222\t.devbook/domain/work/model.md",
  "100644 blob ccc333\t.devbook/_tools/devbook-meta/README.md",
  "100644 blob ddd444\t.devbook/config.json",
  "040000 tree eee555\t.devbook/arc42",
].join("\n");

// A git that answers from a table: commit per ref, the tree per commit, a text per blob.
function fakeGit({ head = "origin/main", commit = "c1", tree = TREE, log = "origin/main@{1797790651}\n", blobs = {} } = {}) {
  const calls = [];
  const exec = async (_cmd, args) => {
    const a = args.slice(args.indexOf("-C") + 2).filter((x) => x !== "-c" && x !== "core.quotePath=false");
    calls.push(a.join(" "));
    const ok = (stdout) => ({ code: 0, stdout, stderr: "" });
    if (a[0] === "symbolic-ref") return head ? ok(`${head}\n`) : { code: 1, stdout: "", stderr: "" };
    if (a[0] === "rev-parse") return commit ? ok(`${commit}\n`) : { code: 128, stdout: "", stderr: "" };
    if (a[0] === "ls-tree") return tree === null ? { code: 128, stdout: "", stderr: "bad" } : ok(tree);
    if (a[0] === "log") return log === null ? { code: 128, stdout: "", stderr: "" } : ok(log);
    if (a[0] === "cat-file") return a[2] in blobs ? ok(blobs[a[2]]) : { code: 128, stdout: "", stderr: "" };
    throw new Error(`unexpected git ${a.join(" ")}`);
  };
  return { exec, calls };
}

test("a listing names the chapters under .devbook/, never _tools or a file that is no chapter", () => {
  assert.deepEqual([...chapterBlobs(TREE)], [[".devbook/arc42/01-introduction.md", "aaa111"], [".devbook/domain/work/model.md", "bbb222"]]);
  assert.deepEqual([...chapterBlobs("")], []);
});

test("the default branch is listed once per commit and each blob read once", async () => {
  const git = fakeGit({ blobs: { aaa111: "# Introduction\n" } });
  const branch = new DefaultBranch(git.exec);
  const listing = await branch.list("D:/r");
  assert.deepEqual([listing.ref, listing.commit, listing.at], ["origin/main", "c1", 1797790651000]);
  assert.equal(await branch.read(listing, ".devbook/arc42/01-introduction.md"), "# Introduction\n");
  assert.equal(await branch.read(listing, ".devbook/arc42/01-introduction.md"), "# Introduction\n");
  assert.equal(await branch.read(listing, ".devbook/arc42/missing.md"), null);
  assert.equal(await branch.read(listing, ".devbook/domain/work/model.md"), null, "a blob git cannot read is null");
  assert.equal(await branch.list("D:/r"), listing, "the same commit is not listed again");
  assert.equal(git.calls.filter((c) => c.startsWith("ls-tree")).length, 1);
  assert.equal(git.calls.filter((c) => c.startsWith("cat-file")).length, 2);
});

test("no remote default branch is no listing; one git cannot list throws", async () => {
  assert.equal(await new DefaultBranch(fakeGit({ head: null, commit: null }).exec).list("D:/r"), null);
  await assert.rejects(new DefaultBranch(fakeGit({ tree: null }).exec).list("D:/r"), /could not list the devbook of origin\/main/);
});

test("the footer names the ref and when it last moved here, when the reflog says", () => {
  assert.equal(movedAt("origin/main@{1797790651}"), 1797790651000);
  assert.equal(movedAt(""), null);
  assert.equal(defaultLabel(null), "Default branch");
  assert.equal(defaultLabel({ ref: "origin/main", at: null }), "Default branch · origin/main");
  const at = new Date(2026, 11, 20, 9, 5).getTime();
  assert.equal(defaultLabel({ ref: "origin/main", at }), "Default branch · origin/main as of 2026-12-20 09:05");
});
