// scenario.test.mjs — the two spec shapes that derive a requirement's `e2e`
// entry: a Playwright spec with a `// scenario:` header, and a class of an
// xUnit suite marked `[Journey("<address>", "<signature>")]`. Each must find its
// journey the way the coverage check in `../scenarios/check.mjs` does, and
// derive the entry on the runner the spec runs on.
//
// Run: node plugins/devbook/tools/devbook-meta/scenario.test.mjs
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildGraph } from "./graph.mjs";
import { derivedEntry, specJourneys } from "./scenario.mjs";
import { csharpJourneys, parseSpecHeader } from "../scenarios/parse.mjs";

let failed = 0;
const check = (ok, name, detail) => {
    if (!ok) failed++;
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : `\n        ${detail}`}`);
};
const fence = (body) => "```meta\n" + body + "```\n";
const dump = (value) => JSON.stringify(value, null, 2);

const FILE = ".devbook/domain/work/scenarios.md";
const JOURNEY = `${FILE}#set-up-and-fill-the-backlog`;
const PLAYWRIGHT_SPEC = "e2e/tests/work/set-up-and-fill-the-backlog.spec.ts";
const CSHARP_SPEC = "tests/Work.EndToEndTests/Journeys/SetUpAndFillTheBacklogJourney.cs";
const CLASS = "Work.EndToEndTests.Journeys.SetUpAndFillTheBacklogJourney";

const playwrightSource = `// scenario: ${JOURNEY}\n// signature: 9c41e2a0\nimport { test } from "@playwright/test";\n`;
const csharpSource = (attribute = `[Journey("${JOURNEY}", "9c41e2a0")]`) =>
    `using Xunit;\n\nnamespace Work.EndToEndTests.Journeys;\n\n/// <summary>The journey [Journey("${FILE}#not-this-one", "00000000")] in a comment.</summary>\n` +
    `${attribute}\n[Collection("evidence")]\npublic sealed class SetUpAndFillTheBacklogJourney\n{\n    [Fact]\n    public async Task Set_up_and_fill_the_backlog() { await run.Shot("statuses-set-up"); }\n}\n`;

// ── One spec file, read ────────────────────────────────────────────────────

{
    const found = specJourneys(PLAYWRIGHT_SPEC, playwrightSource);
    check(dump(found) === dump([{ address: JOURNEY, runner: "playwright", selector: PLAYWRIGHT_SPEC }]), "a Playwright spec names its journey in its header", dump(found));
    check(found[0].address === parseSpecHeader(playwrightSource).page, "the header reads as the coverage check reads it");
}
{
    const found = specJourneys(CSHARP_SPEC, csharpSource());
    check(dump(found) === dump([{ address: JOURNEY, runner: "dotnet", selector: CLASS }]), "an xUnit class names its journey in a [Journey] attribute, by its fully qualified name", dump(found));
    check(dump(found.map((spec) => spec.address)) === dump(csharpJourneys(csharpSource()).map((spec) => spec.page)), "the attribute reads as the coverage check reads it, a commented one skipped");
}
{
    const named = specJourneys(CSHARP_SPEC, csharpSource(`[JourneyAttribute(address: "./${JOURNEY}", signature: "9C41E2A0")]`));
    check(named[0]?.address === JOURNEY && named[0]?.selector === CLASS, "JourneyAttribute with named arguments is read, the address normalized", dump(named));
    const shared = specJourneys(CSHARP_SPEC, csharpSource(`[Trait("kind", "journey"), Journey("${JOURNEY}", "9c41e2a0")]`));
    check(shared[0]?.selector === CLASS, "an attribute in a shared attribute list is read", dump(shared));
    const block = specJourneys(CSHARP_SPEC, csharpSource().replace("namespace Work.EndToEndTests.Journeys;", "namespace Work.EndToEndTests.Journeys\n{").concat("}\n"));
    check(block[0]?.selector === CLASS, "a block-scoped namespace qualifies the class too", dump(block));
}
{
    const attribute = `[Journey("${JOURNEY}", "9c41e2a0")]`;
    const nestedNamespaces = specJourneys(CSHARP_SPEC, `namespace Work {\n namespace Journeys {\n  ${attribute}\n  public class Fill { }\n }\n}\n`);
    check(nestedNamespaces[0]?.selector === "Work.Journeys.Fill", "nested namespace blocks qualify the class in full", dump(nestedNamespaces));
    const nestedClass = specJourneys(CSHARP_SPEC, `namespace Work;\npublic static class Journeys\n{\n    ${attribute}\n    public sealed class Fill { }\n}\n`);
    check(nestedClass[0]?.selector === "Work.Journeys+Fill", "a nested class is named Outer+Inner, as dotnet test and a TRX result name it", dump(nestedClass));
    const recordClass = specJourneys(CSHARP_SPEC, `namespace Work;\n${attribute}\npublic sealed record class Fill(string Name);\n`);
    check(recordClass[0]?.selector === "Work.Fill", "a record class is named by its name, not its keyword", dump(recordClass));
    const onMethod = specJourneys(CSHARP_SPEC, `namespace Work;\npublic class Fill\n{\n    ${attribute}\n    public void Run() { }\n}\npublic class Later { }\n`);
    check(onMethod.length === 0, "an attribute on a method marks no class, so it derives nothing", dump(onMethod));
    const inString = specJourneys(CSHARP_SPEC, `namespace Work;\n${attribute}\n[Trait("about", "class Decoy")]\npublic class Fill { }\n`);
    check(inString[0]?.selector === "Work.Fill", "a keyword inside a string literal is no declaration", dump(inString));
}
{
    check(specJourneys("tests/Helpers.cs", "namespace A;\npublic class Helpers {}\n").length === 0, "a C# file without a [Journey] attribute names no journey");
    check(specJourneys("e2e/x.spec.ts", "import { test } from 'x';\n").length === 0, "a spec without a header names no journey");
}
{
    check(derivedEntry({ runner: "playwright", selector: PLAYWRIGHT_SPEC }, "Statuses are set up") === `e2e:playwright:${PLAYWRIGHT_SPEC}#Statuses are set up`, "a Playwright spec derives one entry per part");
    check(derivedEntry({ runner: "dotnet", selector: CLASS }, "Statuses are set up") === `e2e:dotnet:${CLASS}`, "an xUnit class derives the class, which runs every part");
}

// ── Through the graph build ────────────────────────────────────────────────

const REQUIREMENTS = ".devbook/domain/work/requirements.md";
const files = (spec) => ({
    ".devbook/config.json": JSON.stringify({ policy: { "testing.level": 2 } }),
    ".devbook/domain/work/context.md": `# Work\n\n${fence("type: context\n")}\nThe work context.\n`,
    ".devbook/domain/work/features.md": `# Features\n\n${fence("type: features\n")}\nWhat it does.\n\n## Backlog Board\n\n${fence("type: feature\n")}\nThe board.\n`,
    [FILE]:
        `# Scenarios\n\n${fence("type: scenarios\n")}\nThe journeys of the work context.\n\n` +
        `## Set up and fill the backlog\n\n${fence("type: scenario\n")}\nA product owner sets up the backlog.\n\n` +
        `### Statuses are set up\n\n- **Given** a product with no statuses\n- **When** I create "New" and "Done"\n- **Then** they appear as columns in that order\n`,
    [REQUIREMENTS]:
        `# Requirements\n\n${fence("type: requirements\n")}\n## Backlog board\n\n${fence("type: requirements\nrelated: [.devbook/domain/work/features.md#backlog-board]\n")}\n` +
        `### Requirement: Columns follow the status order\n\n${fence("type: requirement\ntests: seam:dotnet:Work.Tests.ColumnOrder\n")}\nThe board SHALL show one column per status.\n\n` +
        `#### Scenario: Statuses are set up\nProved by: scenarios.md#statuses-are-set-up\n`,
    ...spec,
});

async function graphOf(tree) {
    const root = await mkdtemp(path.join(tmpdir(), "devbook-spec-shape-"));
    try {
        for (const [relPath, content] of Object.entries(tree)) {
            await mkdir(path.join(root, path.dirname(relPath)), { recursive: true });
            await writeFile(path.join(root, relPath), content, "utf8");
        }
        return await buildGraph(root);
    } finally {
        await rm(root, { recursive: true, force: true });
    }
}
const requirementOf = (graph) => graph.nodes.find((node) => node.id === `${REQUIREMENTS}#requirement-columns-follow-the-status-order`);
const missingE2e = (graph) => graph.problems.filter((problem) => problem.message.includes("has a `Proved by:` case but no `e2e` entry"));

for (const [shape, spec, entry] of [
    ["a Playwright spec", { [PLAYWRIGHT_SPEC]: playwrightSource }, `e2e:playwright:${PLAYWRIGHT_SPEC}#Statuses are set up`],
    ["an xUnit [Journey] class", { [CSHARP_SPEC]: csharpSource() }, `e2e:dotnet:${CLASS}`],
]) {
    const graph = await graphOf(files(spec));
    const tests = requirementOf(graph)?.tests ?? [];
    check(tests.includes(entry), `${shape} derives the requirement's e2e entry`, dump(tests));
    check(missingE2e(graph).length === 0, `${shape} leaves no missing-e2e finding at testing.level 2`, dump(missingE2e(graph)));
}
{
    const graph = await graphOf(files({}));
    check(missingE2e(graph).some((problem) => problem.severity === "error"), "without either spec, the missing e2e entry is an error at testing.level 2", dump(graph.problems));
}

console.log(`\n${failed ? `${failed} failed` : "all passed"}`);
process.exit(failed ? 1 : 0);
