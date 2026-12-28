// trace.test.mjs — the trace table: chapters' `tests` joined with one run's
// evidence manifest, its flags, the severity `policy.testing.level` gives each,
// and the Markdown and JSON `build.mjs --results` writes beside the manifest.
//
// Run: node plugins/devbook/tools/devbook-meta/trace.test.mjs
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildGraph } from "./graph.mjs";
import { buildTrace, journeyRuns, traceMarkdown, BLOCKS_FROM } from "./trace.mjs";
import { parseScenariosFile } from "../scenarios/parse.mjs";
import { signatureOf } from "../scenarios/signature.mjs";

let failed = 0;
const check = (ok, name, detail) => {
    if (!ok) failed++;
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : `\n        ${detail}`}`);
};
const fence = (body) => "```meta\n" + body + "```\n";
const dump = (value) => JSON.stringify(value, null, 2);
const BUILD = path.join(path.dirname(fileURLToPath(import.meta.url)), "build.mjs");

const REQUIREMENTS = ".devbook/domain/ordering/requirements.md";
const INVARIANTS = ".devbook/domain/ordering/domain.invariants.md";
const QUALITY = ".devbook/architecture/10-quality-requirements.md";
const ACK = `${REQUIREMENTS}#requirement-a-confirmed-order-is-acknowledged`;
const REFUND = `${REQUIREMENTS}#requirement-a-cancelled-order-is-refunded`;
const ONCE = `${INVARIANTS}#invariant-an-order-cannot-be-confirmed-twice`;
const LINES = `${INVARIANTS}#invariant-an-order-has-lines`;
const SEARCH = `${QUALITY}#search-answers-in-200-ms`;

const requirement = (title, tests, scenario) =>
    `### Requirement: ${title}\n\n${fence(`type: requirement\n${tests ? `tests: ${tests}\n` : ""}`)}\n` +
    `The system SHALL do it.\n\n#### Scenario: ${scenario}\n\n- **When** it happens\n- **Then** it is done\n\n`;

const FILES = {
    [REQUIREMENTS]:
        `# Requirements\n\n${fence("type: requirements\n")}\n## Checkout\n\n${fence("type: requirements\n")}\n` +
        requirement("A confirmed order is acknowledged", "seam:dotnet:Ordering.Tests.AckTests.confirm_an_order", "Confirm an order") +
        requirement("A cancelled order is refunded", "seam:dotnet:Ordering.Tests.RefundTests.refund_on_cancel", "Cancel a paid order"),
    [INVARIANTS]:
        `# Invariants\n\n${fence("type: invariants\n")}\n## Order\n\n${fence("type: invariants\n")}\n` +
        `### Invariant: An order cannot be confirmed twice\n\n${fence("type: invariant\nrule: ordering.order.confirm-once\ntests: unit:dotnet:Ordering.Domain.Tests.ConfirmTests\n")}\n` +
        "An order is confirmed once (`order-already-confirmed`).\n\nEnforced at: Confirm()\n\n" +
        `### Invariant: An order has lines\n\n${fence("type: invariant\n")}\nAn order has at least one line (\`order-empty\`).\n\nEnforced at: Order()\n`,
    [QUALITY]:
        `# Quality Requirements\n\n${fence("")}\nThe chapter.\n\n## Search answers in 200 ms\n\n${fence("tests: bench:dotnet:Catalog.Benchmarks.SearchBenchmarks\n")}\n` +
        "Search answers within 200 ms.\n",
};

const manifestOf = (items) => ({ version: 1, branch: "feature/x", commit: "3f9c2e1", ranAt: "2026-12-06T10:00:00Z", depth: "full", items });
const TESTS = [
    { claim: ACK, kind: "test", path: "tests/a.trx", outcome: "passed" },
    { claim: ONCE, kind: "test", path: "tests/a.trx", outcome: "failed" },
    { claim: SEARCH, kind: "perf", path: "perf/b.json", outcome: "skipped", budget: 200, unit: "ms" },
];

async function inRepo(level, run, files = FILES) {
    const root = await mkdtemp(path.join(tmpdir(), "devbook-trace-"));
    try {
        const all = { ...files };
        if (level !== undefined) all[".devbook/config.json"] = JSON.stringify({ id: "r", policy: { "testing.level": level } });
        for (const [rel, body] of Object.entries(all)) {
            await mkdir(path.join(root, path.dirname(rel)), { recursive: true });
            await writeFile(path.join(root, rel), body, "utf8");
        }
        return await run(root);
    } finally {
        await rm(root, { recursive: true, force: true });
    }
}
const traceAt = (level, items) => inRepo(level, async (root) => buildTrace(await buildGraph(root), manifestOf(items)));
const row = (trace, id) => trace.rows.find((r) => r.chapter === id);
const flagsOf = (trace, id) => (row(trace, id)?.flags ?? []).map((f) => f.flag);

// ── The rows and their columns ─────────────────────────────────────────────

{
    const trace = await traceAt(undefined, TESTS);
    const ack = row(trace, ACK);
    check(
        ack && ack.kind === "requirement" && dump(ack.expected) === dump(["seam", "integration", "e2e"]) && dump(ack.linked) === dump(["seam"]) && ack.result === "passed" && ack.proof === null && ack.flags.length === 0,
        "a requirement whose linked seam test passed reads clean",
        dump(ack)
    );
    check(row(trace, ONCE)?.result === "failed" && flagsOf(trace, ONCE).includes("failed"), "a failed linked test is flagged failed", dump(row(trace, ONCE)));
    const search = row(trace, SEARCH);
    check(search?.kind === "quality" && dump(search.expected) === dump(["count", "bench"]) && search.result === "skipped" && flagsOf(trace, SEARCH).includes("skipped"), "a quality scenario's skipped perf item is flagged skipped", dump(search));
    check(dump(flagsOf(trace, LINES)) === dump(["no test linked"]) && row(trace, LINES).result === null, "an invariant with no tests is flagged no test linked", dump(row(trace, LINES)));
    check(flagsOf(trace, REFUND).includes("linked test missing"), "a link no test item answered is flagged linked test missing", dump(row(trace, REFUND)));
    check(flagsOf(trace, REFUND).includes("name drift") && !flagsOf(trace, ACK).includes("name drift"), "a test title naming no case is flagged name drift", dump(trace.rows));
    check(trace.rows.every((r) => r.proof === null), "a manifest without proof items leaves the proof column empty", dump(trace.rows.map((r) => r.proof)));
    check(trace.problems.some((p) => p.severity === "info" && p.message.includes("no `proof` item")), "a missing proof column is noted once", dump(trace.problems));
}

// ── One chapter, several links ─────────────────────────────────────────────

{
    const links = ["seam:dotnet:Ordering.Tests.AckTests.confirm_an_order", "integration:dotnet:Ordering.Tests.AckMailTests.confirm_an_order"];
    const files = { ...FILES, [REQUIREMENTS]: FILES[REQUIREMENTS].replace(`tests: ${links[0]}`, `tests: [${links.join(", ")}]`) };
    const traced = (items) => inRepo(2, async (root) => buildTrace(await buildGraph(root), manifestOf(items)), files);
    const answer = (link, outcome = "passed") => ({ claim: ACK, kind: "test", path: "tests/a.trx", outcome, ...(link ? { link } : {}) });

    const one = await traced([answer(links[0])]);
    check(flagsOf(one, ACK).includes("linked test missing"), "a second link no item answered is flagged linked test missing", dump(row(one, ACK)));
    check(one.problems.some((p) => p.severity === "error" && p.message.includes(links[1]) && !p.message.includes(links[0])), "the problem names the unanswered link alone", dump(one.problems));
    const both = await traced(links.map((link) => answer(link)));
    check(row(both, ACK).result === "passed" && row(both, ACK).flags.length === 0, "every link answered reads clean", dump(row(both, ACK)));
    const skipped = await traced([answer(links[0]), answer(links[1], "skipped")]);
    check(dump(flagsOf(skipped, ACK)) === dump(["skipped"]), "a link answered by a skip is skipped, not missing", dump(row(skipped, ACK)));
    const unnamed = await traced([answer(null)]);
    check(!flagsOf(unnamed, ACK).includes("linked test missing"), "an item naming no link answers for the whole chapter, as before", dump(row(unnamed, ACK)));
    const stray = await traced([...links.map((link) => answer(link)), answer("unit:dotnet:Gone.Tests")]);
    check(stray.problems.some((p) => p.severity === "warning" && p.message.includes("unit:dotnet:Gone.Tests")), "an item naming a link its chapter does not carry is a warning", dump(stray.problems));
}

// ── Proof items ────────────────────────────────────────────────────────────

{
    const trace = await traceAt(undefined, [
        ...TESTS,
        { claim: "rule:ordering.order.confirm-once", kind: "proof", path: "proof/r.json", outcome: "failed", verdict: "VACUOUS" },
        { claim: ACK, kind: "proof", path: "proof/r.json", outcome: "failed", verdict: "MISWIRED" },
        { claim: ACK, kind: "proof", path: "proof/r.json", outcome: "failed", verdict: "INCONCLUSIVE" },
    ]);
    check(row(trace, ONCE)?.proof === "VACUOUS" && flagsOf(trace, ONCE).includes("vacuous"), "a `rule:` claim lands on the invariant naming the rule", dump(row(trace, ONCE)));
    check(row(trace, ACK)?.proof === "MISWIRED" && flagsOf(trace, ACK).includes("miswired") && !flagsOf(trace, ACK).includes("inconclusive"), "a chapter's proof is its weakest verdict", dump(row(trace, ACK)));
}
{
    const trace = await traceAt(undefined, [{ claim: ACK, kind: "proof", path: "p.json", outcome: "passed", verdict: "PROVEN" }]);
    check(row(trace, ONCE)?.proof === "not run", "a declared rule no proof item reached reads not run", dump(row(trace, ONCE)));
    check(row(trace, ACK)?.proof === "PROVEN" && row(trace, ACK).flags.length === 0, "a PROVEN chapter carries no flag", dump(row(trace, ACK)));
    check(!flagsOf(trace, REFUND).includes("linked test missing"), "with no test item at all, no link is flagged missing", dump(row(trace, REFUND)));
}
{
    const trace = await traceAt(undefined, [{ claim: ".devbook/domain/ordering/requirements.md#nothing", kind: "test", path: "a.trx", outcome: "passed" }]);
    check(trace.problems.some((p) => p.severity === "warning" && p.message.includes("names no chapter")), "an item claiming nothing is a warning", dump(trace.problems));
}

// ── policy.testing.level decides what blocks ───────────────────────────────

check(
    dump(BLOCKS_FROM) === dump({ "no test linked": 2, "wrong level": 2, "linked test missing": 2, skipped: 2, failed: 2, "name drift": 3, "no run": 3, "stale run": 3, vacuous: 4, miswired: 4, inconclusive: 4 }),
    "each flag blocks from the level the decision record gives it",
    dump(BLOCKS_FROM)
);
for (const [level, expect] of [[1, { failed: "warning", "name drift": "warning", vacuous: "warning" }], [2, { failed: "error", "name drift": "warning", vacuous: "warning" }], [3, { failed: "error", "name drift": "error", vacuous: "warning" }], [4, { failed: "error", "name drift": "error", vacuous: "error" }]]) {
    const trace = await traceAt(level, [...TESTS, { claim: ONCE, kind: "proof", path: "p.json", outcome: "failed", verdict: "VACUOUS" }]);
    const sev = (id, flag) => row(trace, id).flags.find((f) => f.flag === flag)?.severity;
    const got = { failed: sev(ONCE, "failed"), "name drift": sev(REFUND, "name drift"), vacuous: sev(ONCE, "vacuous") };
    check(dump(got) === dump(expect), `at testing level ${level}, flags block as the table says`, dump(got));
    const nameDriftProblem = trace.problems.some((p) => p.message.includes("name drift"));
    check(!nameDriftProblem, `at testing level ${level}, the check's own flags are not counted twice`, dump(trace.problems));
}

// ── Journey runs: a journey no run reached, a run older than its journey ───

const SCENARIOS = ".devbook/domain/ordering/scenarios.md";
const journeyOf = (title, part) =>
    `## ${title}\n\n${fence("type: scenario\n")}\nA buyer walks it.\n\n### ${part}\n\n- **Given** a basket\n- **When** I ${part.toLowerCase()}\n- **Then** it is done\n\n`;
const PLACE = `${SCENARIOS}#place-an-order`;
const RETURN = `${SCENARIOS}#return-an-order`;
const SHIP = `${REQUIREMENTS}#requirement-a-placed-order-is-shipped`;
const TAKE = `${REQUIREMENTS}#requirement-a-returned-order-is-taken-back`;
const provedBy = (title, scenario, part) =>
    `### Requirement: ${title}\n\n${fence("type: requirement\n")}\nThe system SHALL do it.\n\n#### Scenario: ${scenario}\n\nProved by: scenarios.md#${part}\n\n`;
const JOURNEY_FILES = {
    [REQUIREMENTS]:
        `# Requirements\n\n${fence("type: requirements\n")}\n## Checkout\n\n${fence("type: requirements\n")}\n` +
        provedBy("A placed order is shipped", "Place it", "the-order-is-placed") +
        provedBy("A returned order is taken back", "Return it", "the-order-is-returned"),
    [SCENARIOS]: `# Scenarios\n\n${fence("type: scenarios\n")}\nThe journeys of ordering.\n\n` + journeyOf("Place an order", "The order is placed") + journeyOf("Return an order", "The order is returned"),
};
const signatureIn = (files, anchor) => signatureOf(parseScenariosFile(files[SCENARIOS], SCENARIOS).journeys.find((j) => j.slug === anchor));
const runJson = (journey, signature) => JSON.stringify({ version: 3, journey, signature, ranAt: "2026-12-06T09:00:00Z", parts: [], shots: {} });
const COMMITTED = (anchor) => `.devbook/domain/ordering/scenarios/${anchor}/run.json`;

async function journeyTrace(level, { files = {}, items = [], manifestDir = "" } = {}) {
    return inRepo(
        level,
        async (root) => {
            const graph = await buildGraph(root);
            const manifest = manifestOf(items);
            const runs = await journeyRuns(root, graph, manifest, path.join(root, manifestDir));
            return buildTrace(graph, manifest, { runs });
        },
        { ...JOURNEY_FILES, ...files }
    );
}

{
    const place = signatureIn(JOURNEY_FILES, "place-an-order");
    const trace = await journeyTrace(undefined, { files: { [COMMITTED("place-an-order")]: runJson(PLACE, place) } });
    check(!flagsOf(trace, SHIP).includes("no run") && !flagsOf(trace, SHIP).includes("stale run"), "a journey whose committed run signs as the journey reads clean", dump(row(trace, SHIP)));
    check(flagsOf(trace, TAKE).includes("no run"), "a journey with no run in the manifest or beside its scenarios file is flagged no run", dump(row(trace, TAKE)));
    check(trace.problems.some((p) => p.severity === "warning" && p.message.includes(`${TAKE} is flagged in the trace: no run`)), "below level 3 a journey with no run warns", dump(trace.problems));
}
{
    const trace = await journeyTrace(undefined, { files: { [COMMITTED("place-an-order")]: runJson(PLACE, "0badc0de") } });
    check(flagsOf(trace, SHIP).includes("stale run") && !flagsOf(trace, SHIP).includes("no run"), "a run whose signature is not the journey's is flagged stale run", dump(row(trace, SHIP)));
    check(trace.problems.some((p) => p.message.includes("stale run") && p.message.includes("0badc0de")), "the stale run's problem names the signature it ran at", dump(trace.problems));
}
{
    const trace = await journeyTrace(undefined, { files: { [COMMITTED("place-an-order")]: runJson(PLACE, null) } });
    check(flagsOf(trace, SHIP).includes("stale run"), "a run with no signature cannot prove today's journey and is flagged stale run", dump(row(trace, SHIP)));
}
{
    const ret = signatureIn(JOURNEY_FILES, "return-an-order");
    const trace = await journeyTrace(undefined, {
        manifestDir: ".evidence",
        files: { [COMMITTED("return-an-order")]: runJson(RETURN, "0badc0de"), [".evidence/runs/return/run.json"]: runJson(RETURN, ret) },
        items: [{ claim: RETURN, kind: "journey", path: "runs/return/run.json", outcome: "passed" }],
    });
    check(!flagsOf(trace, TAKE).includes("no run") && !flagsOf(trace, TAKE).includes("stale run") && row(trace, TAKE).result === "passed", "the manifest's run of a journey wins over the committed one", dump(row(trace, TAKE)));
}
for (const [level, severity] of [[2, "warning"], [3, "error"]]) {
    const trace = await journeyTrace(level, { files: { [COMMITTED("place-an-order")]: runJson(PLACE, "0badc0de") } });
    const sev = (id, flag) => row(trace, id).flags.find((f) => f.flag === flag)?.severity;
    check(sev(SHIP, "stale run") === severity && sev(TAKE, "no run") === severity, `at testing level ${level}, no run and stale run are ${severity}s`, dump(trace.rows));
}

// ── The Markdown ───────────────────────────────────────────────────────────

{
    const trace = await traceAt(2, TESTS);
    const md = traceMarkdown(trace, manifestOf(TESTS));
    check(md.includes("| Chapter | Kind | Expected | Linked | Result | Proof | Flag |"), "the Markdown has the seven columns", md);
    check(md.includes(`| \`${ONCE}\` | invariant | unit | unit | failed | — | **failed** |`), "a blocking flag is bold, an empty cell a dash", md);
}

// ── build.mjs --results ────────────────────────────────────────────────────

await inRepo(2, async (root) => {
    await mkdir(path.join(root, ".evidence"), { recursive: true });
    await writeFile(path.join(root, ".evidence/manifest.json"), JSON.stringify(manifestOf(TESTS)), "utf8");
    const run = spawnSync(process.execPath, [BUILD, "--check", "--root", root, "--results", ".evidence/manifest.json"], { encoding: "utf8" });
    check(run.status === 1 && run.stdout.includes("flagged in the trace: failed"), "--results fails the check on a blocking trace flag", run.stdout + run.stderr);
    const json = JSON.parse(await readFile(path.join(root, ".evidence/trace.json"), "utf8"));
    check(json.version === 1 && json.commit === "3f9c2e1" && json.testingLevel === 2 && json.rows.length === 5, "trace.json is written beside the manifest", dump(json));
    check(existsSync(path.join(root, ".evidence/trace.md")), "trace.md is written beside the manifest");

    await writeFile(path.join(root, ".evidence/bad.json"), JSON.stringify({ version: 2 }), "utf8");
    const bad = spawnSync(process.execPath, [BUILD, "--check", "--root", root, "--results", ".evidence/bad.json"], { encoding: "utf8" });
    check(bad.status === 1 && bad.stdout.includes("version: must be 1"), "an invalid manifest fails the check and writes no trace", bad.stdout + bad.stderr);
});
await inRepo(1, async (root) => {
    await writeFile(path.join(root, "manifest.json"), JSON.stringify(manifestOf(TESTS)), "utf8");
    const run = spawnSync(process.execPath, [BUILD, "--check", "--root", root, "--results", "manifest.json"], { encoding: "utf8" });
    // The fixture's own pairing errors come before the trace; the trace's lines follow it.
    const traced = run.stdout.split("wrote   trace.md, trace.json")[1] ?? "";
    check(traced.includes("[warning]") && !traced.includes("[error]"), "at level 1 the trace only warns", run.stdout + run.stderr);
});

if (failed) {
    console.log(`\n${failed} check(s) failed.`);
    process.exit(1);
}
console.log("\nAll trace checks passed.");
