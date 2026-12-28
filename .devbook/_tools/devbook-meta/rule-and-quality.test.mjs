// rule-and-quality.test.mjs — two optional proof links.
//
// An invariant's `rule` names one code rule, and no two invariants in the
// corpus name the same one. A quality scenario — a chapter of arc42 chapter 10
// — may carry `tests` at the `count` or `bench` level and an `slo` naming the
// production alert that watches it; no other chapter may. Both are optional:
// a chapter without them reports nothing.
//
// Run: node plugins/devbook/tools/devbook-meta/rule-and-quality.test.mjs
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildGraph } from "./graph.mjs";
import { qualityTestLevels, testLevels, validateDocument } from "./metadata.mjs";

let failed = 0;
const check = (ok, name, detail) => {
    if (!ok) failed++;
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : `\n        ${detail}`}`);
};
const fence = (body) => "```meta\n" + body + "```\n";
const dump = (list) => JSON.stringify(list, null, 2);

async function graphOf(files) {
    const root = await mkdtemp(path.join(tmpdir(), "devbook-rule-quality-"));
    try {
        for (const [rel, body] of Object.entries(files)) {
            await mkdir(path.join(root, path.dirname(rel)), { recursive: true });
            await writeFile(path.join(root, rel), body, "utf8");
        }
        return await buildGraph(root);
    } finally {
        await rm(root, { recursive: true, force: true });
    }
}

// ---- rule: unique across the corpus ----------------------------------------

const invariants = (context, rule) =>
    `# Invariants\n\n${fence("type: invariants\n")}\n## Order\n\n${fence("type: invariants\n")}\n` +
    `### Invariant: An order cannot be confirmed twice\n\n${fence(`type: invariant\n${rule ? `rule: ${rule}\n` : ""}tests: unit:dotnet:Ordering.Tests.OrderTests\n`)}\n` +
    "An order that has been confirmed is not confirmed again.\n\nEnforced at: Confirm()\n";

const ORDERING = ".devbook/domain/ordering/domain.invariants.md";
const BILLING = ".devbook/domain/billing/domain.invariants.md";
const ruleProblems = (graph) => graph.problems.filter((p) => /`rule`/.test(p.message));

{
    const graph = await graphOf({
        [ORDERING]: invariants("ordering", "ordering.order.confirm-once"),
        [BILLING]: invariants("billing", "billing.order.confirm-once"),
    });
    const found = ruleProblems(graph);
    check(found.length === 0, "distinct rule ids report nothing", dump(found));
}

{
    const graph = await graphOf({
        [ORDERING]: invariants("ordering", "ordering.order.confirm-once"),
        [BILLING]: invariants("billing", "ordering.order.confirm-once"),
    });
    const found = ruleProblems(graph).filter((p) => p.message.includes("ordering.order.confirm-once"));
    check(
        found.length === 1 && found[0].severity === "error" && found[0].message.includes(ORDERING) && found[0].message.includes(BILLING),
        "a rule id two invariants name is one error naming both",
        dump(found)
    );
}

{
    const graph = await graphOf({ [ORDERING]: invariants("ordering", null), [BILLING]: invariants("billing", null) });
    const found = ruleProblems(graph);
    check(found.length === 0, "invariants without a rule report nothing", dump(found));
}

// ---- quality scenarios: count, bench, slo ----------------------------------

const QUALITY = ".devbook/architecture/10-quality-requirements.md";
const RUNTIME = ".devbook/architecture/06-runtime-view.md";

const numbered = (title, sectionMeta) =>
    `# ${title}\n\n${fence("")}\nThe chapter.\n\n## Search answers in 200 ms\n\n${fence(sectionMeta)}\n` +
    "A person searching the catalogue sees results within 200 ms at the 95th percentile.\n";

const issuesOf = (rel, md) => validateDocument(rel, md).filter((i) => i.severity !== "info");

check(
    JSON.stringify(qualityTestLevels()) === JSON.stringify(["count", "bench"]),
    "the quality levels are count and bench",
    dump(qualityTestLevels())
);
check(!testLevels().includes("count") && !testLevels().includes("bench"), "the behaviour levels stay unit, seam, integration, e2e", dump(testLevels()));

{
    const found = issuesOf(
        QUALITY,
        numbered(
            "Quality Requirements",
            "tests: [count:dotnet:Catalog.Tests.SearchQueryCountTests, bench:dotnet:Catalog.Benchmarks.SearchBenchmarks]\nslo: catalog-search-latency-p95\n"
        )
    );
    check(found.length === 0, "a quality scenario carries count, bench, and slo", dump(found));
}

{
    const found = issuesOf(QUALITY, numbered("Quality Requirements", ""));
    check(found.length === 0, "a quality scenario with no tests and no slo reports nothing", dump(found));
}

{
    const found = issuesOf(QUALITY, numbered("Quality Requirements", "tests: e2e:playwright:tests/search.spec.ts\n"));
    check(found.length === 0, "a quality scenario may also name a behaviour level", dump(found));
}

{
    const found = issuesOf(RUNTIME, numbered("Runtime View", "tests: bench:dotnet:Catalog.Benchmarks.SearchBenchmarks\n"));
    check(
        found.length === 1 && found[0].severity === "error" && found[0].message.includes("quality scenario"),
        "count or bench outside chapter 10 is an error",
        dump(found)
    );
}

{
    const rel = ".devbook/domain/ordering/domain.invariants.md";
    const md =
        `# Invariants\n\n${fence("type: invariants\n")}\n## Order\n\n${fence("type: invariants\n")}\n` +
        `### Invariant: An order cannot be confirmed twice\n\n${fence("type: invariant\ntests: count:dotnet:Ordering.Tests.QueryCount\n")}\n` +
        "An order is confirmed once.\n\nEnforced at: Confirm()\n";
    const found = issuesOf(rel, md).filter((i) => i.message.includes("count"));
    check(found.length === 1 && found[0].severity === "error", "count on a domain chapter is an error", dump(found));
}

{
    const found = issuesOf(RUNTIME, numbered("Runtime View", "slo: catalog-search-latency-p95\n"));
    check(
        found.length === 1 && found[0].severity === "error" && found[0].message.includes("`slo`"),
        "slo outside chapter 10 is an error",
        dump(found)
    );
}

{
    const md = `# Quality Requirements\n\n${fence("slo: catalog-search-latency-p95\n")}\nThe chapter.\n`;
    const found = issuesOf(QUALITY, md);
    check(
        found.length === 1 && found[0].severity === "error" && found[0].message.includes("`slo`"),
        "slo on chapter 10's file-level block is an error",
        dump(found)
    );
}

{
    const found = issuesOf(QUALITY, numbered("Quality Requirements", "slo: [a-alert, b-alert]\n"));
    check(
        found.length === 1 && found[0].severity === "error" && found[0].message.includes("`slo`"),
        "slo names one alert, not a list",
        dump(found)
    );
}

{
    const graph = await graphOf({
        [QUALITY]: numbered("Quality Requirements", "tests: bench:dotnet:Catalog.Benchmarks.SearchBenchmarks\nslo: catalog-search-latency-p95\n"),
    });
    const node = [...graph.nodes].find((n) => n.id === `${QUALITY}#search-answers-in-200-ms`);
    check(
        node?.slo === "catalog-search-latency-p95" && (graph.edges ?? []).every((e) => !String(e.to).includes("catalog-search")),
        "the graph keeps slo as an attribute and draws no edge",
        dump(node)
    );
    const found = graph.problems.filter((p) => p.severity !== "info");
    check(found.length === 0, "a quality scenario's links pass the graph build", dump(found));
}

process.exit(failed ? 1 : 0);
