// Tests for the lock on delivered copies: a rule, wrapper, or tool that differs
// from its stamp fails the check, and nothing the repository owns does.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { checkDelivered } from "./delivered.mjs";

const BUILD = path.join(path.dirname(fileURLToPath(import.meta.url)), "build.mjs");
// sha256 of "rule\n", and of the folder rule over a.mjs ("a\n") and lib/b.mjs ("b\n"):
// printf 'rule\n' | sha256sum; printf 'a.mjs\na\n\nlib/b.mjs\nb\n\n' | sha256sum
const RULE = "sha256:6b79867175a1f0160044a8adb8b1b4f7a7e6f3ef76efeeaa633191f1f6c83d7d";
const TOOL = "sha256:4340930844039dd323ebd5439f6514251b441ed2d79a2d6f8caf2f7635bb4a9d";

function repo(t, files, components) {
    const root = mkdtempSync(path.join(os.tmpdir(), "devbook-delivered-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const all = { ...files };
    if (components) all[".devbook/config.json"] = JSON.stringify({ components });
    for (const [rel, text] of Object.entries(all)) {
        mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
        writeFileSync(path.join(root, rel), text);
    }
    return root;
}

const devbook = (materialized) => ({ devbook: { materialized } });
const messages = async (root) => (await checkDelivered(root)).problems.map((p) => `${p.severity} ${p.message}`);

test("a copy as it landed passes, whatever its line endings", async (t) => {
    const root = repo(
        t,
        { ".agents/rules/devbook-a.md": "rule\r\n", ".devbook/_tools/x/a.mjs": "a\r\n", ".devbook/_tools/x/lib/b.mjs": "b\n" },
        devbook({ ".agents/rules/devbook-a.md": { hash: RULE }, ".devbook/_tools/x": { hash: TOOL } })
    );
    assert.deepEqual(await checkDelivered(root), { copies: 2, problems: [] });
});

for (const key of [".agents/rules/devbook-a.md", ".claude/rules/devbook-a.md", ".github/instructions/devbook-a.instructions.md"]) {
    test(`an edit to ${key} is an error`, async (t) => {
        const root = repo(t, { [key]: "rule\nours\n" }, devbook({ [key]: { hash: RULE } }));
        const [message, ...rest] = await messages(root);
        assert.ok(message.startsWith(`error ${key} was edited here`));
        assert.deepEqual(rest, []);
    });
}

test("an edited, added, or removed file in a tool folder is an error", async (t) => {
    const whole = { ".devbook/_tools/x/a.mjs": "a\n", ".devbook/_tools/x/lib/b.mjs": "b\n" };
    const { ".devbook/_tools/x/a.mjs": _, ...removed } = whole;
    for (const files of [{ ...whole, ".devbook/_tools/x/a.mjs": "z\n" }, { ...whole, ".devbook/_tools/x/c.mjs": "c\n" }, removed]) {
        assert.equal((await messages(repo(t, files, devbook({ ".devbook/_tools/x": { hash: TOOL } })))).length, 1);
    }
});

test("a deleted copy is an error", async (t) => {
    const root = repo(t, {}, devbook({ ".agents/rules/devbook-a.md": { hash: RULE } }));
    assert.match((await messages(root))[0], /^error \.agents\/rules\/devbook-a\.md is stamped .* and missing/);
});

test("managed: false does not unlock a rule", async (t) => {
    const root = repo(t, { ".agents/rules/devbook-a.md": "ours\n" }, devbook({ ".agents/rules/devbook-a.md": { hash: RULE, managed: false } }));
    assert.equal((await messages(root)).length, 1);
});

test("another component's rule is locked too", async (t) => {
    const root = repo(t, { ".agents/rules/devbook-lane.md": "ours\n" }, { changes: { materialized: { ".agents/rules/devbook-lane.md": { hash: RULE } } } });
    assert.match((await messages(root))[0], /components\.changes restores it/);
});

test("what the repository owns is not checked", async (t) => {
    const stamped = [".agents/skills/run.md", ".claude/skills/run/SKILL.md", ".github/workflows/devbook-meta.yml", ".devbook/design/demo-template.html"];
    const files = Object.fromEntries([...stamped, ".agents/rules/ours.md", "AGENTS.md"].map((f) => [f, "ours\n"]));
    const root = repo(t, files, devbook(Object.fromEntries([...stamped, "AGENTS.md#devbook"].map((f) => [f, { hash: RULE }]))));
    assert.deepEqual(await checkDelivered(root), { copies: 0, problems: [] });
});

test("a repository without a stamp, or without a config, passes", async (t) => {
    assert.deepEqual(await messages(repo(t, { ".agents/rules/devbook-a.md": "x\n" }, { delivery: { pluginVersion: "1.0.0" } })), []);
    assert.deepEqual(await messages(repo(t, { "README.md": "x\n" })), []);
});

test("build.mjs --check fails on an edited rule", (t) => {
    const chapter = "# Introduction\n\n```meta\n```\n\nText.\n";
    const files = (rule) => ({ ".devbook/architecture/01-introduction.md": chapter, ".agents/rules/devbook-a.md": rule });
    const stamp = devbook({ ".agents/rules/devbook-a.md": { hash: RULE } });
    const run = (rule) => spawnSync(process.execPath, [BUILD, "--check", "--root", repo(t, files(rule), stamp)], { encoding: "utf8" });
    const clean = run("rule\n");
    assert.equal(clean.status, 0, clean.stdout + clean.stderr);
    const edited = run("ours\n");
    assert.equal(edited.status, 1);
    assert.match(edited.stdout, /\[error\] \.agents\/rules\/devbook-a\.md was edited here/);
});
