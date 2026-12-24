// publish-evidence-workflow.test.mjs — the nightly job of the workflow the
// publish-evidence seed carries: it runs the check with --results on the
// manifest before the push, so trace.md and trace.json land on evidence/main
// beside it, appends trace.md to the run summary, and fails on a blocking flag
// only after the push, so the evidence still lands.
//
// The cleanup job's nightly sweep deletes the evidence branch of a pull request
// closed without an event — one the workflow token merged starts no workflow.
//
// Each case runs the step's own script under bash in a scratch repository with
// a bare origin, the check and the validator stubbed: the trace itself is
// trace.test.mjs's to prove, the plumbing around it is this file's.
//
// Run: node --test plugins/devbook/tools/devbook-meta/publish-evidence-workflow.test.mjs

import { test as nodeTest } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const SEED = "plugins/devbook/assets/procedures/skills/publish-evidence.md";
// The seed ships with the devbook plugin source. A vendored copy under
// .devbook/_tools/ runs without it, so there every case is skipped.
const rootOf = (dir) => {
    for (let at = dir; ; at = path.dirname(at)) {
        try {
            readFileSync(path.join(at, SEED));
            return at;
        } catch {
            if (path.dirname(at) === at) return null;
        }
    }
};
const root = rootOf(here);
const hasBash = spawnSync("bash", ["-c", "command -v git"]).status === 0;
const skip = !root ? "the devbook plugin's procedure seeds are not in this repository" : !hasBash ? "no bash with git on PATH" : false;
const test = (name, fn) => nodeTest(name, { skip }, fn);

/** The `run:` script of the named step of the seed's workflow, dedented. */
function stepScript(name) {
    const lines = readFileSync(path.join(root, SEED), "utf8").replace(/\r\n/g, "\n").split("\n");
    const at = lines.findIndex((line) => line.trim() === `- name: ${name}`);
    assert.ok(at >= 0, `the seed's workflow has a step named "${name}"`);
    const run = lines.findIndex((line, index) => index > at && /^\s*run: \|\s*$/.test(line));
    const indent = lines[run].search(/\S/);
    const body = [];
    for (const line of lines.slice(run + 1)) {
        if (line.trim() && line.search(/\S/) <= indent) break;
        body.push(line);
    }
    const margin = Math.min(...body.filter((line) => line.trim()).map((line) => line.search(/\S/)));
    return body.map((line) => line.slice(margin)).join("\n");
}

const git = (cwd, ...args) => {
    const result = spawnSync("git", args, { cwd, encoding: "utf8" });
    assert.equal(result.status, 0, `git ${args.join(" ")}: ${result.stderr}`);
    return result.stdout.trim();
};

// The check stub writes the trace beside the manifest --results names and exits
// with STUB_CHECK_EXIT; the validator stub passes.
const CHECK_STUB = `import { writeFileSync } from "node:fs";
import path from "node:path";
const args = process.argv.slice(2);
if (!args.includes("--check")) process.exit(2);
const manifest = args[args.indexOf("--results") + 1];
const dir = path.dirname(manifest);
writeFileSync(path.join(dir, "trace.md"), "| Chapter | Flag |\\n| --- | --- |\\n| ordering.checkout | failed |\\n");
writeFileSync(path.join(dir, "trace.json"), JSON.stringify({ version: 1, rows: [] }));
process.exit(Number(process.env.STUB_CHECK_EXIT ?? 0));
`;

async function runNightly(checkExit) {
    const scratch = await mkdtemp(path.join(tmpdir(), "publish-evidence-"));
    const origin = path.join(scratch, "origin.git");
    const work = path.join(scratch, "work");
    git(scratch, "init", "-q", "--bare", origin);
    await mkdir(path.join(work, ".devbook/_tools/devbook-meta"), { recursive: true });
    git(work, "init", "-q", "-b", "main");
    git(work, "config", "user.name", "test");
    git(work, "config", "user.email", "test@example.invalid");
    git(work, "config", "core.autocrlf", "false");
    await writeFile(path.join(work, ".devbook/_tools/devbook-meta/build.mjs"), CHECK_STUB);
    await writeFile(path.join(work, ".devbook/_tools/devbook-meta/evidence-manifest.mjs"), "process.exit(0);\n");
    await writeFile(path.join(work, ".gitignore"), ".evidence/\n");
    git(work, "add", "-A");
    git(work, "commit", "-q", "-m", "code");
    git(work, "remote", "add", "origin", origin);
    const sha = git(work, "rev-parse", "--short", "HEAD");
    const run = path.join(work, ".evidence/publish", sha);
    await mkdir(run, { recursive: true });
    await writeFile(path.join(run, "manifest.json"), JSON.stringify({ version: 1, items: [] }));
    const summary = path.join(scratch, "summary.md");
    await writeFile(summary, "");
    const script = path.join(scratch, "step.sh");
    await writeFile(script, stepScript("Publish to evidence/main"));
    // How GitHub Actions runs a `run:` step on ubuntu-latest.
    const result = spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", script], {
        cwd: work,
        encoding: "utf8",
        env: { ...process.env, GITHUB_STEP_SUMMARY: summary, STUB_CHECK_EXIT: String(checkExit) },
    });
    const published = spawnSync("git", ["ls-tree", "-r", "--name-only", "evidence/main"], { cwd: origin, encoding: "utf8" });
    const files = published.status === 0 ? published.stdout.trim().split("\n") : [];
    const summaryText = await readFile(summary, "utf8");
    await rm(scratch, { recursive: true, force: true });
    return { status: result.status, output: result.stdout + result.stderr, files, sha, summary: summaryText };
}

test("the nightly job publishes trace.md and trace.json beside the manifest", async () => {
    const run = await runNightly(0);
    assert.equal(run.status, 0, run.output);
    for (const name of ["manifest.json", "trace.md", "trace.json"]) {
        assert.ok(run.files.includes(`${run.sha}/${name}`), `${name} on evidence/main: ${run.files.join(", ")}`);
    }
});

test("the nightly job appends trace.md to the run summary", async () => {
    const run = await runNightly(0);
    assert.match(run.summary, /\| ordering\.checkout \| failed \|/);
});

test("a blocking flag fails the job after the evidence is pushed", async () => {
    const run = await runNightly(1);
    assert.equal(run.status, 1, run.output);
    assert.ok(run.files.includes(`${run.sha}/trace.json`), `the trace still lands: ${run.files.join(", ")}`);
    assert.match(run.summary, /ordering\.checkout/);
});

// `gh` answers from files, as the real one prints after its --jq, and logs each deletion.
const GH_STUB = `#!/usr/bin/env bash
case "$*" in
  *"-X DELETE"*) echo "\${*: -1}" >> "$STUB/deleted"; [ "\${*: -1}" != "$STUB_GONE" ] || exit 1 ;;
  *matching-refs/heads/*) [ -z "$STUB_REFS_FAIL" ] || exit 1; cat "$STUB/refs" ;;
  *"--state closed"*"sort:updated-desc"*) cat "$STUB/closed" ;;
  *) echo "unexpected: $*" >&2; exit 2 ;;
esac
`;
const refOf = (slug) => `repos/o/r/git/refs/heads/evidence/${slug}`;

async function sweep({ refs, closed, gone = "", refsFail = "" }) {
    const scratch = await mkdtemp(path.join(tmpdir(), "sweep-evidence-"));
    await writeFile(path.join(scratch, "gh"), GH_STUB, { mode: 0o755 });
    for (const [name, lines] of Object.entries({ refs, closed, deleted: [] })) {
        await writeFile(path.join(scratch, name), lines.map((line) => `${line}\n`).join(""));
    }
    await writeFile(path.join(scratch, "step.sh"), stepScript("Delete the evidence branches closed pull requests left"));
    // How GitHub Actions runs a `run:` step that names no shell; the stub's folder leads PATH.
    // The script deletes branches, so it runs only once `gh` is shown to be the stub.
    const guard = 'PATH="$PWD:$PATH"; STUB="$PWD"; export PATH STUB; [ "$(command -v gh)" = "$PWD/gh" ] || { echo "gh is not the stub" >&2; exit 3; }; exec bash -e step.sh';
    const result = spawnSync("bash", ["-c", guard], {
        cwd: scratch,
        encoding: "utf8",
        env: { ...process.env, REPOSITORY: "o/r", STUB_GONE: gone, STUB_REFS_FAIL: refsFail },
    });
    const deleted = (await readFile(path.join(scratch, "deleted"), "utf8")).split("\n").filter(Boolean);
    await rm(scratch, { recursive: true, force: true });
    return { status: result.status, output: result.stdout + result.stderr, deleted };
}

test("the nightly sweep deletes a closed pull request's evidence branch and keeps every other", async () => {
    const run = await sweep({
        refs: ["main", "Claude/Used_Again", "evidence/main", "evidence/claude-merged-1", "evidence/claude-used-again", "evidence/claude-no-pr-yet"],
        closed: ["Claude/merged_1", "claude/used-again", "main"],
    });
    assert.equal(run.status, 0, run.output);
    assert.deepEqual(run.deleted, [refOf("claude-merged-1")]);
});

test("the nightly sweep with no closed pull request deletes nothing and passes", async () => {
    const run = await sweep({ refs: ["evidence/main", "evidence/claude-a"], closed: [] });
    assert.equal(run.status, 0, run.output);
    assert.deepEqual(run.deleted, []);
});

test("one branch the nightly sweep cannot delete leaves the rest swept", async () => {
    const run = await sweep({ refs: ["evidence/claude-a", "evidence/claude-b"], closed: ["claude/a", "claude/b"], gone: refOf("claude-a") });
    assert.equal(run.status, 0, run.output);
    assert.deepEqual(run.deleted, [refOf("claude-a"), refOf("claude-b")]);
    assert.match(run.output, /::warning::could not delete evidence\/claude-a/);
});

test("the nightly sweep deletes nothing when the branches cannot be read", async () => {
    const run = await sweep({ refs: ["evidence/claude-a"], closed: ["claude/a"], refsFail: "1" });
    assert.notEqual(run.status, 0, run.output);
    assert.deepEqual(run.deleted, []);
});
