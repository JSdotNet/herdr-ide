// structural-sections.test.mjs — a structural document's `##` sections are
// sections, not chapters, so a heading there without a `meta` block is what the
// folder rules ask for and draws no warning.
//
// The rules name the files: `model.md`, its
// splits, `dependencies.md`, and any additional page in `domain/`;
// `technology-graph.md` in `tech/`; `adoption-map.md` in `ai/`. Everywhere else
// a heading without a block is still reported.
//
// Run: node plugins/devbook/tools/devbook-meta/structural-sections.test.mjs

import { isStructuralDocument, validateDocument } from "./metadata.mjs";

let failed = 0;
const check = (ok, name, detail) => {
    if (ok) console.log(`PASS  ${name}`);
    else { failed++; console.log(`FAIL  ${name}${detail ? `\n${detail}` : ""}`); }
};

const doc = (fileMeta) =>
    "# Title\n\n```meta\n" + fileMeta + "```\n\nProse.\n\n## A Section\n\nMore prose.\n";
const missing = (path, fileMeta) =>
    validateDocument(path, doc(fileMeta)).filter((i) => i.message.includes("has no `meta` block"));
const dump = (list) => JSON.stringify(list, null, 2);

for (const [path, fileMeta] of [
    [".devbook/tech/technology-graph.md", "status: adopt\nindex: root\n"],
    [".devbook/ai/adoption-map.md", "status: trial\nindex: root\ntype: adoption-map\n"],
    [".devbook/domain/ordering/model.md", "type: model\n"],
    [".devbook/domain/ordering/model.order.md", "type: model\n"],
    [".devbook/domain/ordering/dependencies.md", "type: dependencies\n"],
    [".devbook/domain/ordering/import.md", "type: import\n"],
]) {
    const m = missing(path, fileMeta);
    check(m.length === 0, `${path}: a section without a block is not reported`, dump(m));
}

for (const [path, fileMeta] of [
    [".devbook/tech/backend.md", "status: adopt\n"],
    [".devbook/ai/01-plan.md", "status: trial\ntype: stage\n"],
    [".devbook/domain/ordering/context.md", "index: root\ntype: context\n"],
    [".devbook/domain/ordering/domain.md", "type: domain\n"],
    [".devbook/architecture/05-building-block-view.md", "index: root\n"],
]) {
    const m = missing(path, fileMeta);
    check(m.length === 1, `${path}: a chapter without a block is still reported`, dump(m));
}

// In a layer file the warning also names the home of a section that is no
// technology, so nobody answers it with a block that invents one.
{
    const home = "belongs in `technology-graph.md`";
    const tech = missing(".devbook/tech/backend.md", "rating: adopted\n");
    check(tech.length === 1 && tech[0].message.includes(home), "a tech layer section without a block is pointed at technology-graph.md", dump(tech));
    const ai = missing(".devbook/ai/01-plan.md", "rating: trial\ntype: stage\n");
    check(ai.length === 1 && !ai[0].message.includes(home), "another folder's warning does not name technology-graph.md", dump(ai));
}

// Only the folder root's own file is structural: a same-named file deeper in
// the tree is an ordinary document.
check(!isStructuralDocument(".devbook/tech/sub/technology-graph.md"), "technology-graph.md below the tech root is not structural");
check(!isStructuralDocument(".devbook/ai/sub/adoption-map.md"), "adoption-map.md below the ai root is not structural");

// A journey's `###` parts are sections too, although the file is not
// structural: its `##` journeys are chapters and carry a block.
{
    const journeys = "# Scenarios\n\n```meta\ntype: scenarios\n```\n\nProse.\n\n## Set up\n\n```meta\ntype: scenario\n```\n\n### A part\n\n- **Then** done\n\n#### A note\n\nProse.\n";
    const m = validateDocument(".devbook/domain/work/scenarios.md", journeys).filter((i) => i.message.includes("has no `meta` block"));
    check(m.length === 0, "a journey's part, and a heading under it, without a block is not reported", dump(m));
}
check(!isStructuralDocument(".devbook/domain/work/scenarios.md"), "a scenarios file is not structural: its journeys are chapters");
{
    const m = missing(".devbook/domain/work/journeys/notes.md", "type: notes\n");
    check(m.length === 1, "a deeper page still reports a section without a block", dump(m));
}

// A section that does carry a block is still validated: a block on a section
// of dependencies.md is read as a chapter's, and a bad type there is an error.
{
    const md = "# Dependencies\n\n```meta\ntype: dependencies\n```\n\n## Ordering\n\n```meta\ntype: nonsense\n```\n\nProse.\n";
    const e = validateDocument(".devbook/domain/ordering/dependencies.md", md).filter((i) => i.severity === "error");
    check(e.length === 1 && e[0].message.includes("nonsense"), "a block on a structural section is still validated", dump(e));
}


// The flow page is retired by contract 37: a file typed `flow` is an error that
// names the migration, split or not.
for (const path of [".devbook/domain/ordering/flow.md", ".devbook/domain/ordering/flow.fulfilment.md"]) {
    const errors = validateDocument(path, doc("type: flow\n")).filter((i) => i.severity === "error" && i.message.includes("037-flows-in-their-chapters"));
    check(errors.length === 1, `${path}: a flow page is an error naming the migration`, dump(errors));
}
if (failed) {
    console.log(`\n${failed} failed`);
    process.exit(1);
}
console.log("\nall passed");
