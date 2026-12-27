// record-number.test.mjs — decision and debt records are numbered, per devbook-architecture.md.
//
// A file under `architecture/adr/` or `architecture/tdr/` other than the index is
// `NNNN-<slug>.md`, carries no `number` field, and holds a number no other
// record in its folder holds. Each is an error: a record is cited by its number.
// Contract 45.
//
// Run: node plugins/devbook/tools/devbook-meta/record-number.test.mjs
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { validateDocument, recordNumberIssues, recordFolder } from "./metadata.mjs";
import { buildGraph } from "./graph.mjs";

let failed = 0;
const check = (ok, name, detail) => {
    if (!ok) failed++;
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : `\n        ${detail}`}`);
};
const fence = (body = "") => "```meta\n" + body + "```\n";
const dump = (list) => JSON.stringify(list, null, 2);
const errors = (issues) => issues.filter((i) => i.severity === "error");
const has = (issues, needle) => issues.some((i) => i.message.includes(needle));

const adr = (meta = "date: 2026-10-20\n") => `# Storage\n\n${fence(meta)}\nOne store.\n`;
const tdr = (meta = "date: 2026-10-20\nseverity: low\n") => `# 7. No Retry\n\n${fence(meta)}\nProse.\n`;

for (const [where, relPath, markdown] of [
    ["a numbered decision record", ".devbook/architecture/adr/0001-storage.md", adr()],
    ["a numbered debt record", ".devbook/architecture/tdr/0007-no-retry.md", tdr()],
    ["the adr/ index", ".devbook/architecture/adr/README.md", `# Decisions\n\n${fence("index: root\n")}\nThe set.\n`],
    ["an unmarked README", ".devbook/architecture/tdr/README.md", `# Debt\n\n${fence()}\nThe set.\n`],
    ["a numbered chapter", ".devbook/architecture/09-architecture-decisions.md", `# 09. Decisions\n\n${fence()}\nSee the index.\n`],
]) {
    check(!has(validateDocument(relPath, markdown), "NNNN-<slug>.md"), `${where} owes no record number`);
}

for (const [where, relPath, markdown] of [
    ["an unnumbered decision record", ".devbook/architecture/adr/storage.md", adr()],
    ["an unpadded debt record", ".devbook/architecture/tdr/7-no-retry.md", tdr()],
    ["a labelled record", ".devbook/architecture/adr/ADR-0001-storage.md", adr()],
    ["a five-digit record", ".devbook/architecture/tdr/00007-no-retry.md", tdr()],
]) {
    const issues = validateDocument(relPath, markdown);
    check(has(errors(issues), "is not named `NNNN-<slug>.md`") && has(issues, "045-numbered-records"), `${where} is an error naming the migration`, dump(issues));
}

{
    const issues = validateDocument(".devbook/architecture/tdr/0007-no-retry.md", tdr("number: 7\ndate: 2026-10-20\nseverity: low\n"));
    check(has(errors(issues), "carries `number`"), "a `number` field on a record is an error", dump(issues));
}

check(recordFolder(".devbook/architecture/adr/0001-storage.md", {}) === "adr", "an adr/ record is a decision record");
check(recordFolder(".devbook/architecture/tdr/0001-no-retry.md", {}) === "tdr", "a tdr/ record is a debt record");
check(recordFolder(".devbook/architecture/adr/notes/x.md", {}) === null, "a file below a record folder is not a record");
check(recordFolder(".devbook/changes/pg/architecture/adr/storage.md", {}) === null, "a change's copy is not a record");
check(recordNumberIssues(".devbook/architecture/adr/overview.md", { index: "root" }).length === 0, "an index marked root owes no number");

// ── the gate: two records claiming one number ──────────────────────────────

const repoRoot = await mkdtemp(path.join(tmpdir(), "devbook-record-number-"));
try {
    for (const folder of ["adr", "tdr"]) await mkdir(path.join(repoRoot, ".devbook", "architecture", folder), { recursive: true });
    const put = (rel, text) => writeFile(path.join(repoRoot, rel), text, "utf8");
    await put(".devbook/architecture/adr/0001-storage.md", adr());
    await put(".devbook/architecture/adr/0001-api.md", adr());
    await put(".devbook/architecture/adr/0002-hosting.md", adr());
    await put(".devbook/architecture/tdr/0001-no-retry.md", tdr());

    const { problems } = await buildGraph(repoRoot);
    const claims = problems.filter((p) => p.severity === "error" && p.message.includes("already holds"));
    check(claims.length === 1, "one number claimed by two decision records is one error", dump(problems));
    check(claims.length === 1 && claims[0].message.includes("`adr/`"), "the error names the folder", dump(claims));
    check(!problems.some((p) => p.path === ".devbook/architecture/tdr/0001-no-retry.md" && p.message.includes("already holds")), "adr/ and tdr/ number apart: TDR 0001 beside ADR 0001 is fine", dump(problems));
} finally {
    await rm(repoRoot, { recursive: true, force: true });
}

console.log(failed ? `\n${failed} case(s) failed.` : "\nAll cases passed.");
process.exit(failed ? 1 : 0);
