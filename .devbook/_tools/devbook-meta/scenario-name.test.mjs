// scenario-name.test.mjs — a test named after a case keeps that case's name.
//
// When a requirement's `tests` entry ends in a test title — a `#<title>` on a
// spec, the method of a fully-qualified .NET name written in snake_case, the
// function of a pytest node id — the title is compared with the requirement's
// `#### Scenario:` titles, as written or in snake_case. A title that names none
// of them has drifted, and is reported the way a journey's label drift is: a
// warning while `policy.testing.level` in `.devbook/config.json` is below 3, an
// error from 3. An entry that names only a file or a class, and the `e2e` entry
// a `Proved by:` case derives, carry no title to compare.
//
// Run: node plugins/devbook/tools/devbook-meta/scenario-name.test.mjs
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildGraph } from "./graph.mjs";
import { selectorTestTitle } from "./metadata.mjs";

let failed = 0;
const check = (ok, name, detail) => {
    if (!ok) failed++;
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : `\n        ${detail}`}`);
};
const fence = (body) => "```meta\n" + body + "```\n";
const dump = (list) => JSON.stringify(list, null, 2);

const REQUIREMENTS = ".devbook/domain/ordering/requirements.md";
const REQUIREMENT = `${REQUIREMENTS}#requirement-a-confirmed-order-is-acknowledged`;

const requirements = (tests) =>
    `# Requirements\n\n${fence("type: requirements\n")}\n## Checkout\n\n${fence("type: requirements\n")}\n` +
    `### Requirement: A confirmed order is acknowledged\n\n${fence(`type: requirement\ntests: ${tests}\n`)}\n` +
    "The system SHALL acknowledge every confirmed order.\n\n" +
    "#### Scenario: Confirm an order\n\n- **When** the order is confirmed\n- **Then** it is acknowledged\n\n" +
    "#### Scenario: Confirm a paid order\n\n- **When** a paid order is confirmed\n- **Then** it is acknowledged once\n";

async function graphOf(files, level) {
    const root = await mkdtemp(path.join(tmpdir(), "devbook-scenario-name-"));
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
const drift = (graph) => graph.problems.filter((p) => p.message.startsWith(REQUIREMENT) && p.message.includes("Scenario:"));

// ── Which selectors carry a test title ─────────────────────────────────────

for (const [entry, title] of [
    ["seam:playwright:tests/checkout.spec.ts#Confirm an order", "Confirm an order"],
    ["seam:vitest:src/checkout.test.ts#confirm_an_order", "confirm_an_order"],
    ["seam:jest:src/checkout.test.ts#Confirm an order", "Confirm an order"],
    ["seam:dotnet:Ordering.Tests.CheckoutTests.Confirm_an_order", "Confirm_an_order"],
    ["seam:pytest:tests/test_checkout.py::test_confirm_an_order", "confirm_an_order"],
    ["seam:pytest:tests/test_checkout.py::TestCheckout::test_confirm_an_order[paid]", "confirm_an_order"],
    ["seam:playwright:tests/checkout.spec.ts", null],
    ["seam:dotnet:Ordering.Tests.CheckoutTests", null],
    ["seam:dotnet:Ordering.Tests.CheckoutTests.ConfirmAnOrder", null],
    ["seam:pytest:tests/test_checkout.py", null],
    ["seam:mocha:test/checkout.js#Confirm an order", null],
    ["not a test entry", null],
]) {
    check(selectorTestTitle(entry) === title, `${entry} carries ${title === null ? "no test title" : `the title "${title}"`}`, JSON.stringify(selectorTestTitle(entry)));
}

// ── A title that is a case, as written or in snake_case, is clean ──────────

for (const entry of [
    "seam:playwright:tests/checkout.spec.ts#Confirm an order",
    "seam:vitest:src/checkout.test.ts#confirm an order",
    "seam:dotnet:Ordering.Tests.CheckoutTests.Confirm_an_order",
    "seam:dotnet:Ordering.Tests.CheckoutTests.confirm_a_paid_order",
    "seam:pytest:tests/test_checkout.py::test_confirm_a_paid_order",
    "seam:dotnet:Ordering.Tests.CheckoutTests",
    "seam:playwright:tests/checkout.spec.ts",
]) {
    const graph = await graphOf({ [REQUIREMENTS]: requirements(entry) });
    check(drift(graph).length === 0, `${entry} is clean`, dump(graph.problems));
}

// ── A title that names no case has drifted ─────────────────────────────────

{
    const entry = "seam:playwright:tests/checkout.spec.ts#Confirm the order";
    const graph = await graphOf({ [REQUIREMENTS]: requirements(entry) });
    const found = drift(graph);
    check(
        found.length === 1 && found[0].severity === "warning" && found[0].message.includes('"Confirm the order"') && found[0].message.includes("Confirm an order"),
        "a spec title that names no case warns at the default level, naming the title and the cases",
        dump(graph.problems)
    );
}
{
    const graph = await graphOf({ [REQUIREMENTS]: requirements("seam:dotnet:Ordering.Tests.CheckoutTests.Confirm_order_twice") });
    check(drift(graph).length === 1, "a snake_case method that names no case is reported", dump(graph.problems));
}
{
    const graph = await graphOf({
        [REQUIREMENTS]: requirements("[seam:dotnet:Ordering.Tests.CheckoutTests.Confirm_an_order, seam:dotnet:Ordering.Tests.CheckoutTests.Ship_an_order]"),
    });
    const found = drift(graph);
    check(found.length === 1 && found[0].message.includes("Ship_an_order"), "only the drifted entry of several is reported", dump(graph.problems));
}

// ── An invariant carries no case to compare ────────────────────────────────

{
    const INVARIANTS = ".devbook/domain/ordering/domain.invariants.md";
    const graph = await graphOf({
        [INVARIANTS]:
            `# Invariants\n\n${fence("type: invariants\n")}\n## Order\n\n${fence("type: invariants\n")}\n` +
            `### Invariant: An order cannot be confirmed twice\n\n${fence("type: invariant\ntests: unit:dotnet:Ordering.Domain.Tests.OrderTests.Rejects_a_second_confirm\n")}\n` +
            "An order that has been confirmed is not confirmed again.\n\nEnforced at: Confirm()\n",
    });
    check(!graph.problems.some((p) => p.message.includes("Scenario:")), "an invariant's test title is not compared", dump(graph.problems));
}

// ── policy.testing.level decides the severity ──────────────────────────────

for (const [level, severity] of [[1, "warning"], [2, "warning"], [3, "error"], [4, "error"]]) {
    const graph = await graphOf({ [REQUIREMENTS]: requirements("seam:playwright:tests/checkout.spec.ts#Confirm the order") }, level);
    const found = drift(graph);
    check(found.length === 1 && found[0].severity === severity, `at testing level ${level} name drift is ${severity === "error" ? "an error" : "a warning"}`, dump(graph.problems));
}

console.log(failed ? `\n${failed} case(s) failed.` : "\nAll cases passed.");
process.exit(failed ? 1 : 0);
