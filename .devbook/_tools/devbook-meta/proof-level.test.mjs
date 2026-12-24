// proof-level.test.mjs — what proves a rule chapter, read by the graph build
// once every `tests` entry a `Proved by:` case derives is in place.
//
// A requirement is proved `seam`, `integration`, or `e2e`; one with a
// `Proved by:` case also by its journey's `e2e` link; an invariant `unit`; a
// design requirement `e2e`. A rule chapter with no `tests` link, or with links
// only at another level, is reported — a warning while `policy.testing.level`
// in `.devbook/config.json` is below 2, an error from 2.
//
// Run: node plugins/devbook/tools/devbook-meta/proof-level.test.mjs
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildGraph } from "./graph.mjs";
import { testLevels } from "./metadata.mjs";

let failed = 0;
const check = (ok, name, detail) => {
    if (!ok) failed++;
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : `\n        ${detail}`}`);
};
const fence = (body) => "```meta\n" + body + "```\n";
const dump = (list) => JSON.stringify(list, null, 2);

const REQUIREMENTS = ".devbook/domain/ordering/requirements.md";
const INVARIANTS = ".devbook/domain/ordering/domain.invariants.md";
const DESIGN = ".devbook/design/component-libraries.md";
const REQUIREMENT = `${REQUIREMENTS}#requirement-a-confirmed-order-is-acknowledged`;
const INVARIANT = `${INVARIANTS}#invariant-an-order-cannot-be-confirmed-twice`;

const requirements = (tests) =>
    `# Requirements\n\n${fence("type: requirements\n")}\n## Checkout\n\n${fence("type: requirements\n")}\n` +
    `### Requirement: A confirmed order is acknowledged\n\n${fence(`type: requirement\n${tests ? `tests: ${tests}\n` : ""}`)}\n` +
    "The system SHALL acknowledge every confirmed order.\n\n#### Scenario: Confirm an order\n\n- **When** the order is confirmed\n- **Then** it is acknowledged\n";

const invariants = (tests) =>
    `# Invariants\n\n${fence("type: invariants\n")}\n## Order\n\n${fence("type: invariants\n")}\n` +
    `### Invariant: An order cannot be confirmed twice\n\n${fence(`type: invariant\n${tests ? `tests: ${tests}\n` : ""}`)}\n` +
    "An order that has been confirmed is not confirmed again (`order-already-confirmed`).\n\nEnforced at: Confirm()\n";

const design = (tests) =>
    `# Component Libraries\n\n${fence("")}\n## Sortable List\n\n${fence("")}\nThe list the product reorders items in.\n\n` +
    `### Requirement: Reorder by keyboard\n\n${fence(`type: requirement\n${tests ? `tests: ${tests}\n` : ""}`)}\n` +
    "The sortable list SHALL let every item be moved without a pointer.\n\n#### Scenario: Move an item down\n\n- **When** the person presses Alt+ArrowDown\n- **Then** the item moves one place down\n";

async function graphOf(files, level) {
    const root = await mkdtemp(path.join(tmpdir(), "devbook-proof-level-"));
    try {
        const all = { ...files };
        if (level !== undefined) all[".devbook/config.json"] = JSON.stringify({ id: "r", policy: { "testing.level": level } });
        for (const [rel, body] of Object.entries(all)) {
            await mkdir(path.join(root, path.dirname(rel)), { recursive: true });
            await writeFile(path.join(root, rel), body, "utf8");
        }
        return await buildGraph(root);
    } finally {
        await rm(root, { recursive: true, force: true });
    }
}
const about = (graph, id, needle) => graph.problems.filter((p) => p.message.startsWith(id) && p.message.includes(needle));

// ── The levels ─────────────────────────────────────────────────────────────

check(
    JSON.stringify(testLevels()) === JSON.stringify(["unit", "seam", "integration", "e2e"]),
    "the levels are unit, seam, integration, and e2e, in order of reach",
    dump(testLevels())
);

// ── What a requirement accepts ─────────────────────────────────────────────

for (const level of ["seam", "integration", "e2e"]) {
    const graph = await graphOf({ [REQUIREMENTS]: requirements(`${level}:dotnet:Ordering.Tests.Acknowledge`) });
    check(about(graph, REQUIREMENT, "tests").length === 0, `a requirement proved \`${level}\` is clean`, dump(graph.problems));
}
{
    const graph = await graphOf({ [REQUIREMENTS]: requirements("unit:dotnet:Ordering.Tests.Acknowledge") });
    const found = about(graph, REQUIREMENT, "reach only `unit`");
    check(found.length === 1 && found[0].severity === "warning", "a requirement proved only `unit` warns at the default level", dump(graph.problems));
}
{
    const graph = await graphOf({ [REQUIREMENTS]: requirements("") });
    const found = about(graph, REQUIREMENT, "names no test");
    check(found.length === 1 && found[0].severity === "warning", "a requirement with no `tests` link warns at the default level", dump(graph.problems));
}

// ── What an invariant accepts ──────────────────────────────────────────────

{
    const graph = await graphOf({ [INVARIANTS]: invariants("unit:dotnet:Ordering.Domain.Tests.OrderTests.ConfirmTwice") });
    check(about(graph, INVARIANT, "tests").length === 0, "an invariant proved `unit` is clean", dump(graph.problems));
}
for (const level of ["seam", "e2e"]) {
    const graph = await graphOf({ [INVARIANTS]: invariants(`${level}:dotnet:Ordering.Tests.ConfirmTwice`) });
    const found = about(graph, INVARIANT, `reach only \`${level}\``);
    check(found.length === 1 && found[0].severity === "warning", `an invariant proved only \`${level}\` warns`, dump(graph.problems));
}
{
    const graph = await graphOf({ [INVARIANTS]: invariants("") });
    check(about(graph, INVARIANT, "names no test").length === 1, "an invariant with no `tests` link is reported", dump(graph.problems));
}

// ── A design requirement stays `e2e` ───────────────────────────────────────

{
    const graph = await graphOf({ [DESIGN]: design("seam:vitest:src/sortable.test.ts") });
    check(about(graph, `${DESIGN}#requirement-reorder-by-keyboard`, "reach only `seam`").length === 1, "a design requirement proved only `seam` warns", dump(graph.problems));
}
{
    const graph = await graphOf({ [DESIGN]: design("e2e:playwright:tests/sortable.spec.ts") });
    check(about(graph, `${DESIGN}#requirement-reorder-by-keyboard`, "tests").length === 0, "a design requirement proved `e2e` is clean", dump(graph.problems));
}

// ── policy.testing.level decides the severity ──────────────────────────────

for (const [level, severity] of [[1, "warning"], [2, "error"], [4, "error"]]) {
    const graph = await graphOf(
        { [REQUIREMENTS]: requirements(""), [INVARIANTS]: invariants("e2e:playwright:tests/x.spec.ts") },
        level
    );
    const missing = about(graph, REQUIREMENT, "names no test");
    const wrong = about(graph, INVARIANT, "reach only `e2e`");
    check(
        missing.length === 1 && missing[0].severity === severity && wrong.length === 1 && wrong[0].severity === severity,
        `at testing level ${level} a missing link and a wrong level are each ${severity === "error" ? "an error" : "a warning"}`,
        dump(graph.problems)
    );
}
{
    const graph = await graphOf({ [REQUIREMENTS]: requirements("seam:dotnet:Ordering.Tests.Acknowledge") }, 4);
    check(about(graph, REQUIREMENT, "tests").length === 0, "a requirement proved at its level stays clean at testing level 4", dump(graph.problems));
}

console.log(failed ? `\n${failed} case(s) failed.` : "\nAll cases passed.");
process.exit(failed ? 1 : 0);
