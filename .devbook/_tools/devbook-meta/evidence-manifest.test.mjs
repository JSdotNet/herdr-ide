// The evidence manifest, version 1: `validateManifest` accepts the shape the
// C4 model and test evidence record fixes and rejects every way out of it, and
// the JSON Schema beside it carries exactly the same value sets, so a tool that
// reads the schema and one that calls the validator never disagree.
//
// Run: `node --test evidence-manifest.test.mjs`
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEPTHS, KINDS, OUTCOMES, ROLES, VERDICTS, validateManifest } from "./evidence-manifest.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const schema = JSON.parse(readFileSync(path.join(here, "evidence-manifest.schema.json"), "utf8"));

const valid = () => ({
    version: 1,
    branch: "claude/guest-checkout",
    commit: "3f9c2e1",
    ranAt: "2026-12-04T15:02:06Z",
    depth: "full",
    items: [
        { claim: ".devbook/domain/ordering/requirements.md#guest-pays", kind: "test", path: "tests/results.trx", outcome: "passed" },
        { claim: ".devbook/domain/ordering/requirements.md#guest-pays", kind: "red-run", path: "tests/red.trx", outcome: "failed" },
        { claim: ".devbook/domain/ordering/requirements.md#guest-pays", kind: "screenshot", role: "after", path: "capture/03-paid.png", outcome: "captured" },
        { kind: "log", path: "logs/apphost.txt", outcome: "captured" },
    ],
});

test("a manifest in the version 1 shape is valid", () => {
    assert.deepEqual(validateManifest(valid()), []);
});

test("every kind, role, outcome, and depth the record names is accepted", () => {
    const own = { proof: { verdict: "PROVEN" }, perf: { value: 3, budget: 5, unit: "queries" } };
    for (const kind of KINDS) assert.deepEqual(validateManifest({ ...valid(), items: [{ kind, path: "x", outcome: "passed", ...own[kind] }] }), [], kind);
    for (const role of ROLES) assert.deepEqual(validateManifest({ ...valid(), items: [{ kind: "screenshot", role, path: "x", outcome: "captured" }] }), [], role);
    for (const outcome of OUTCOMES) assert.deepEqual(validateManifest({ ...valid(), items: [{ kind: "test", path: "x", outcome }] }), [], outcome);
    for (const depth of DEPTHS) assert.deepEqual(validateManifest({ ...valid(), depth }), [], depth);
});

test("only a test or perf item with a claim names the link it answers", () => {
    const link = "unit:dotnet:Ordering.Tests.Pays";
    const perf = { value: 3, budget: 5, unit: "queries" };
    const errorsOf = (item) => validateManifest({ ...valid(), items: [{ path: "x", outcome: "passed", ...item }] });
    assert.deepEqual(errorsOf({ claim: "a.md#b", link, kind: "test" }), []);
    assert.deepEqual(errorsOf({ claim: "a.md#b", link, kind: "perf", ...perf }), []);
    assert.ok(errorsOf({ claim: "a.md#b", link, kind: "journey" }).includes("items[0].link: only a test or perf item carries one"));
    assert.ok(errorsOf({ link, kind: "test" }).some((line) => line.startsWith("items[0].link: needs the `claim`")));
    assert.ok(errorsOf({ claim: "a.md#b", link: "", kind: "test" }).includes("items[0].link: must be a non-empty string"));
});

test("an empty item list is a valid run that produced nothing", () => {
    assert.deepEqual(validateManifest({ ...valid(), items: [] }), []);
});

test("claim and role are optional, kind, path, and outcome are not", () => {
    assert.deepEqual(validateManifest({ ...valid(), items: [{ kind: "red-run", path: "red.trx", outcome: "failed" }] }), []);
    const errors = validateManifest({ ...valid(), items: [{ claim: "a.md#b" }] });
    for (const key of ["kind", "path", "outcome"]) assert.ok(errors.includes(`items[0]: missing \`${key}\``), key);
});

test("each missing top-level field is named", () => {
    for (const key of ["version", "branch", "commit", "ranAt", "depth", "items"]) {
        const manifest = valid();
        delete manifest[key];
        assert.ok(validateManifest(manifest).includes(`manifest: missing \`${key}\``), key);
    }
});

test("values outside the fixed sets are rejected", () => {
    const cases = [
        [{ version: 2 }, /^version:/],
        [{ branch: "" }, /^branch:/],
        [{ commit: "HEAD" }, /^commit:/],
        [{ ranAt: "yesterday" }, /^ranAt:/],
        [{ depth: "deep" }, /^depth:/],
        [{ items: {} }, /^items:/],
        [{ items: [{ kind: "trace", path: "x", outcome: "passed" }] }, /^items\[0\]\.kind:/],
        [{ items: [{ kind: "screenshot", role: "during", path: "x", outcome: "captured" }] }, /^items\[0\]\.role:/],
        [{ items: [{ kind: "test", path: "x", outcome: "green" }] }, /^items\[0\]\.outcome:/],
        [{ items: [{ claim: "", kind: "test", path: "x", outcome: "passed" }] }, /^items\[0\]\.claim:/],
    ];
    for (const [patch, pattern] of cases) {
        const errors = validateManifest({ ...valid(), ...patch });
        assert.ok(errors.some((e) => pattern.test(e)), `${JSON.stringify(patch)} → ${errors.join("; ")}`);
    }
});

test("an unknown field is rejected at the top and on an item", () => {
    assert.ok(validateManifest({ ...valid(), runner: "xunit" }).includes("manifest: unknown field `runner`"));
    assert.ok(validateManifest({ ...valid(), items: [{ kind: "test", path: "x", outcome: "passed", level: "unit" }] }).includes("items[0]: unknown field `level`"));
});

test("an item path stays inside the manifest's folder", () => {
    for (const bad of ["/tmp/red.trx", "C:/evidence/red.trx", "../other/red.trx", "tests\\..\\..\\red.trx"]) {
        const errors = validateManifest({ ...valid(), items: [{ kind: "red-run", path: bad, outcome: "failed" }] });
        assert.ok(errors.some((e) => e.startsWith("items[0].path:")), bad);
    }
});

test("artifact is optional and, when present, the https URL of the CI artifact holding the files", () => {
    assert.deepEqual(validateManifest({ ...valid(), artifact: "https://github.com/o/r/actions/runs/1/artifacts/2" }), []);
    for (const bad of ["", "artifacts/2", "http://example.com/a", 7]) {
        const errors = validateManifest({ ...valid(), artifact: bad });
        assert.ok(errors.some((e) => e.startsWith("artifact:")), JSON.stringify(bad));
    }
});

test("a proof item carries its verdict, and only PROVEN passes", () => {
    const proof = (verdict, outcome) => ({ ...valid(), items: [{ claim: "rule:ordering.order.total-not-negative", kind: "proof", path: "proof/report.json", outcome, verdict }] });
    for (const verdict of VERDICTS) assert.deepEqual(validateManifest(proof(verdict, verdict === "PROVEN" ? "passed" : "failed")), [], verdict);
    assert.ok(validateManifest(proof("PROVEN", "failed")).some((e) => e.startsWith("items[0].outcome:")));
    assert.ok(validateManifest(proof("VACUOUS", "passed")).some((e) => e.startsWith("items[0].outcome:")));
    assert.ok(validateManifest(proof("BROKEN", "failed")).some((e) => e.startsWith("items[0].verdict:")));
    const bare = validateManifest({ ...valid(), items: [{ kind: "proof", path: "x", outcome: "passed" }] });
    assert.ok(bare.includes("items[0]: missing `verdict`"));
    assert.ok(validateManifest({ ...valid(), items: [{ kind: "test", path: "x", outcome: "passed", verdict: "PROVEN" }] }).includes("items[0].verdict: only a proof item carries one"));
});

test("a perf item carries its value, budget, and unit, and passes only within budget", () => {
    // A patch value of undefined drops the field, as JSON would never carry it.
    const perf = (patch) => ({ ...valid(), items: [JSON.parse(JSON.stringify({ claim: ".devbook/architecture/10-quality-requirements.md#search-under-200ms", kind: "perf", path: "perf/bench.json", outcome: "passed", value: 142.5, budget: 200, unit: "ms", ...patch }))] });
    assert.deepEqual(validateManifest(perf({})), []);
    assert.deepEqual(validateManifest(perf({ value: 200 })), []);
    assert.deepEqual(validateManifest(perf({ value: 7, budget: 5, outcome: "failed" })), []);
    assert.deepEqual(validateManifest(perf({ value: undefined, outcome: "skipped" })), []);
    assert.ok(validateManifest(perf({ value: 250 })).some((e) => e.startsWith("items[0].outcome:")));
    assert.ok(validateManifest(perf({ outcome: "failed" })).some((e) => e.startsWith("items[0].outcome:")));
    assert.ok(validateManifest(perf({ value: undefined })).includes("items[0]: missing `value`"));
    assert.ok(validateManifest(perf({ budget: undefined })).includes("items[0]: missing `budget`"));
    assert.ok(validateManifest(perf({ unit: undefined })).includes("items[0]: missing `unit`"));
    for (const [key, bad] of [["value", "fast"], ["budget", -1], ["unit", ""]]) {
        assert.ok(validateManifest(perf({ [key]: bad })).some((e) => e.startsWith(`items[0].${key}:`)), key);
    }
    for (const key of ["value", "budget", "unit"]) {
        assert.ok(validateManifest({ ...valid(), items: [{ kind: "test", path: "x", outcome: "passed", [key]: key === "unit" ? "ms" : 1 }] }).includes(`items[0].${key}: only a perf item carries one`), key);
    }
});

test("a non-object manifest is one error", () => {
    assert.deepEqual(validateManifest([]), ["manifest: must be a JSON object"]);
});

test("the JSON Schema carries the validator's value sets and required fields", () => {
    const item = schema.$defs.item;
    assert.equal(schema.properties.version.const, 1);
    assert.deepEqual(schema.properties.depth.enum, DEPTHS);
    assert.deepEqual(item.properties.kind.enum, KINDS);
    assert.deepEqual(item.properties.role.enum, ROLES);
    assert.deepEqual(item.properties.outcome.enum, OUTCOMES);
    assert.deepEqual(schema.required, ["version", "branch", "commit", "ranAt", "depth", "items"]);
    assert.deepEqual(Object.keys(schema.properties), ["version", "branch", "commit", "ranAt", "depth", "artifact", "items"]);
    assert.equal(schema.properties.artifact.pattern, "^https://");
    assert.deepEqual(item.required, ["kind", "path", "outcome"]);
    assert.deepEqual(Object.keys(item.properties), ["claim", "link", "kind", "role", "path", "outcome", "verdict", "value", "budget", "unit"]);
    assert.deepEqual(item.properties.verdict.enum, VERDICTS);
    assert.equal(schema.additionalProperties, false);
    assert.equal(item.additionalProperties, false);
});

test("the command line exits 0 on a valid manifest and 1 on an invalid one", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "evidence-manifest-"));
    try {
        const good = path.join(dir, "good.json");
        const bad = path.join(dir, "bad.json");
        writeFileSync(good, JSON.stringify(valid()));
        writeFileSync(bad, JSON.stringify({ ...valid(), depth: "deep" }));
        const cli = path.join(here, "evidence-manifest.mjs");
        assert.equal(spawnSync(process.execPath, [cli, good]).status, 0);
        const run = spawnSync(process.execPath, [cli, bad], { encoding: "utf8" });
        assert.equal(run.status, 1);
        assert.match(run.stderr, /depth:/);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
