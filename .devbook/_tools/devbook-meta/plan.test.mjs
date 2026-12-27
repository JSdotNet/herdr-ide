// The plan reader against its shared cases, `plan.vector.json`: every case's
// entries and problems, in-process and through the CLI. A reader outside devbook
// runs the same cases, per `resources/plan.md` in the devbook plugin.
//
// Run: `node --test plan.test.mjs`

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { readPlan } from "./plan.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const vector = JSON.parse(await readFile(path.join(here, "plan.vector.json"), "utf8"));
const codes = (problems) => problems.map(({ line, code }) => ({ line, code }));

for (const sample of vector.cases) {
    test(sample.name, () => {
        const { entries, problems } = readPlan(sample.text);
        assert.deepEqual(entries, sample.entries);
        assert.deepEqual(codes(problems), sample.problems);
    });
}

test("the vector holds valid and invalid cases under unique names, and every problem code", async () => {
    assert.ok(vector.cases.some((sample) => sample.problems.length === 0));
    assert.equal(new Set(vector.cases.map((sample) => sample.name)).size, vector.cases.length);
    const source = await readFile(path.join(here, "plan.mjs"), "utf8");
    const reported = new Set([...source.matchAll(/report\((?:[^"()]+(?:\([^()]*\))?, )?"([a-z-]+)"/g)].map((match) => match[1]));
    const covered = new Set(vector.cases.flatMap((sample) => sample.problems.map((problem) => problem.code)));
    assert.deepEqual([...reported].sort(), [...covered].sort());
});

test("the CLI prints each problem with its line, and exits 1 only when there is one", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "plan-"));
    const run = async (text, ...flags) => {
        const file = path.join(root, "plan.md");
        await writeFile(file, text);
        return spawnSync(process.execPath, [path.join(here, "plan.mjs"), file, ...flags], { encoding: "utf8" });
    };
    try {
        const valid = await run(vector.cases[0].text, "--json");
        assert.equal(valid.status, 0);
        assert.deepEqual(JSON.parse(valid.stdout), { entries: vector.cases[0].entries, problems: [] });

        const invalid = await run("# 1 - One\n`task !ready +a`\n");
        assert.equal(invalid.status, 1);
        assert.match(invalid.stdout, /plan\.md:2 tokens-share-backticks: /);

        const missing = spawnSync(process.execPath, [path.join(here, "plan.mjs"), path.join(root, "none.md")], { encoding: "utf8" });
        assert.equal(missing.status, 1);
        assert.match(missing.stderr, /Cannot read/);
    } finally {
        await rm(root, { recursive: true, force: true });
    }
});
