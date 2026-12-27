// debt-list.test.mjs — chapter 11 lists every debt record, per devbook-architecture.md.
//
// A record under `architecture/tdr/` that `11-risks-and-technical-debt.md` does not
// link is a warning: the list is kept by hand, and nothing else reports a
// forgotten row. An index left in `tdr/` is no record and no substitute.
//
// Run: node plugins/devbook/tools/devbook-meta/debt-list.test.mjs
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildGraph } from "./graph.mjs";

let failed = 0;
const check = (ok, name, detail) => {
    if (!ok) failed++;
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : `\n        ${detail}`}`);
};
const dump = (list) => JSON.stringify(list, null, 2);
const fence = (body = "") => "```meta\n" + body + "```\n";

const A = ".devbook/architecture";
const CHAPTER = `${A}/11-risks-and-technical-debt.md`;
const RETRY = `${A}/tdr/0001-no-retry.md`;
const BUDGET = `${A}/tdr/0002-budget.md`;
const record = `# Debt\n\n${fence("date: 2026-12-24\nseverity: low\n")}\nProse.\n`;
const chapter = (body) => `# Risks and Technical Debt\n\n${fence()}\n## Technical Debt\n\n${fence()}\n${body}\n`;
const row = (target) => `| Record | Severity | In one line |\n| --- | --- | --- |\n| [A debt](${target}) | Low | One line. |`;

/** The unlisted-record findings of a repository holding `files`. */
async function unlisted(files) {
    const root = await mkdtemp(path.join(tmpdir(), "devbook-debt-list-"));
    try {
        for (const [rel, text] of Object.entries(files)) {
            await mkdir(path.dirname(path.join(root, rel)), { recursive: true });
            await writeFile(path.join(root, rel), text, "utf8");
        }
        return (await buildGraph(root)).problems.filter((p) => p.message.includes("is not listed in"));
    } finally {
        await rm(root, { recursive: true, force: true });
    }
}

for (const [where, target] of [
    ["a relative link", "tdr/0001-no-retry.md"],
    ["a `./` link", "./tdr/0001-no-retry.md"],
    ["a link to one of its sections", "tdr/0001-no-retry.md#the-debt"],
    ["a repository-rooted link", `/${RETRY}`],
]) {
    const found = await unlisted({ [CHAPTER]: chapter(row(target)), [RETRY]: record });
    check(found.length === 0, `${where} lists the record`, dump(found));
}
{
    const found = await unlisted({ [CHAPTER]: chapter(row("tdr/0001-no-retry.md")), [RETRY]: record, [BUDGET]: record });
    check(found.length === 1 && found[0].path === BUDGET, "only the record the chapter leaves out is reported", dump(found));
    check(found[0]?.severity === "warning", "it is a warning, so a repository still holding its list elsewhere passes", dump(found));
}
{
    const found = await unlisted({ [CHAPTER]: chapter("See `tdr/0001-no-retry.md`."), [RETRY]: record });
    check(found.length === 1, "a path in a code span is no link", dump(found));
}
{
    const index = `# Debt\n\n${fence("index: root\n")}\n${row("0001-no-retry.md")}\n`;
    const found = await unlisted({ [CHAPTER]: chapter("None."), [RETRY]: record, [`${A}/tdr/README.md`]: index });
    check(found.length === 1 && found[0].path === RETRY, "an index left in tdr/ neither lists the record nor is one", dump(found));
}
{
    const found = await unlisted({ [CHAPTER]: chapter("None.\n\n## Risks\n\nSee [the debt](tdr/0001-no-retry.md)."), [RETRY]: record });
    check(found.length === 0, "a link anywhere in the chapter counts: the check reads links, not the table", dump(found));
}
{
    const found = await unlisted({ [RETRY]: record });
    check(found.length === 1, "a record with no chapter 11 at all is reported", dump(found));
}
{
    const found = await unlisted({ [CHAPTER]: chapter("None."), [`${A}/adr/0001-storage.md`]: `# Storage\n\n${fence("date: 2026-12-24\n")}\nOne store.\n` });
    check(found.length === 0, "a decision record owes chapter 11 nothing", dump(found));
}

console.log(failed ? `\n${failed} case(s) failed.` : "\nAll cases passed.");
process.exit(failed ? 1 : 0);
