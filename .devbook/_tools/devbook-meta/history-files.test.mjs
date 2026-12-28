// history-files.test.mjs — a decision's history is a file of its own, per devbook-architecture.md.
//
// The history of `architecture/adr/<path>` is `architecture/adr/history/<path>`, a table headed
// `Date | Change | Why`. A `## History` section left in a record and a history
// file without its record are errors saying what to move by hand. A record without a
// history file is a warning, and so is another header: a table written before the
// header was fixed keeps validating until a person splits each row's reason out.
// Contract 51.
//
//   node --test plugins/devbook/tools/devbook-meta/history-files.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildGraph } from "./graph.mjs";
import { decisionFileKind, historyIssues, historyPathOf, recordPathOf, validateDocument, HISTORY_HEADER } from "./metadata.mjs";

const ADR = ".devbook/architecture/adr";
const RECORD = `${ADR}/0001-storage.md`;
const HISTORY = `${ADR}/history/0001-storage.md`;
const fence = (body = "") => "```meta\n" + body + "```\n";
const record = (rest = "") => `# Storage\n\n${fence("date: 2026-10-20\n")}\nOne store.\n\n## Why\n\n${fence()}\nBecause.\n${rest}`;
const THREE = "| Date | Change | Why |\n| --- | --- | --- |\n| 2026-10-20 | One store. | Two drifted. |\n";
const TWO = "| Date | Change |\n| --- | --- |\n| 2026-10-20 | One store, because two drifted. |\n";
const history = (table, owner = RECORD) => `# Storage History\n\n${fence(`related: ["${owner}"]\n`)}\n${table}`;

/** The problems the whole check reports about where a history sits. */
async function problems(files) {
    const root = await mkdtemp(path.join(tmpdir(), "devbook-history-"));
    try {
        for (const [file, text] of Object.entries(files)) {
            await mkdir(path.dirname(path.join(root, file)), { recursive: true });
            await writeFile(path.join(root, file), text);
        }
        return (await buildGraph(root)).problems;
    } finally {
        await rm(root, { recursive: true, force: true });
    }
}

test("a record's history file keeps its path below adr/, subfolders included", () => {
    assert.equal(historyPathOf(RECORD), HISTORY);
    assert.equal(historyPathOf(`${ADR}/guidelines/0001-platform.md`), `${ADR}/history/guidelines/0001-platform.md`);
    assert.equal(recordPathOf(`${ADR}/history/guidelines/0001-platform.md`), `${ADR}/guidelines/0001-platform.md`);
    assert.equal(decisionFileKind(RECORD, {}), "record");
    assert.equal(decisionFileKind(HISTORY, {}), "history");
    assert.equal(decisionFileKind(`${ADR}/README.md`, {}), null);
    assert.equal(decisionFileKind(`${ADR}/overview.md`, { index: "root" }), null);
    assert.equal(decisionFileKind(".devbook/architecture/tdr/0001-no-retry.md", {}), null);
});

test("a record beside its history file is clean", async () => {
    assert.deepEqual(await problems({ [RECORD]: record(), [HISTORY]: history(THREE) }), []);
});

test("a History section left in a record is one error naming the file its table moves to by hand", async () => {
    const found = (await problems({ [RECORD]: record(`\n## History\n\n${fence()}\n${THREE}`) })).filter((p) => p.path === RECORD);
    assert.equal(found.length, 1, JSON.stringify(found));
    assert.equal(found[0].severity, "error");
    assert.match(found[0].message, /`## History` section on line 16/);
    assert.ok(found[0].message.includes(`Move the table to ${HISTORY} by hand`), found[0].message);
    assert.ok(!found[0].message.includes("051-history-files"), found[0].message);
});

test("a heading in a fence, below level 2, or in a debt record is no History section", () => {
    const sample = "\n````markdown\n## History\n````\n\n### History\n\nProse.\n";
    assert.deepEqual(historyIssues(RECORD, record(sample), {}), []);
    assert.deepEqual(historyIssues(".devbook/architecture/tdr/0001-no-retry.md", record(`\n## History\n\n${THREE}`), {}), []);
    assert.deepEqual(historyIssues(`${ADR}/README.md`, record(`\n## History\n\n${THREE}`), { index: "root" }), []);
});

test("a history file without its record is an error naming the folder it moves in by hand", async () => {
    const orphan = `${ADR}/history/0002-api.md`;
    const found = await problems({ [RECORD]: record(), [HISTORY]: history(THREE), [orphan]: history(THREE) });
    assert.equal(found.length, 1, JSON.stringify(found));
    assert.equal(found[0].severity, "error");
    assert.ok(found[0].message.includes(`${ADR}/0002-api.md does not exist`), found[0].message);
    assert.ok(found[0].message.includes(`Move it by hand to its record's path under ${ADR}/history/`), found[0].message);
    assert.ok(!found[0].message.includes("051-history-files"), found[0].message);
});

test("a record without a history file is a warning", async () => {
    const found = await problems({ [RECORD]: record() });
    assert.equal(found.length, 1, JSON.stringify(found));
    assert.equal(found[0].severity, "warning");
    assert.ok(found[0].message.includes(`write ${HISTORY}`));
});

test("a history file claims no record number", async () => {
    const nested = `${ADR}/guidelines/0001-platform.md`;
    const found = await problems({
        [RECORD]: record(),
        [HISTORY]: history(THREE),
        [nested]: record(),
        [historyPathOf(nested)]: history(THREE, nested),
    });
    assert.deepEqual(found.filter(({ severity }) => severity === "error"), []);
});

test("the table's header is Date | Change | Why, cell by cell, and anything else a warning", () => {
    assert.equal(HISTORY_HEADER.join(" | "), "Date | Change | Why");
    const issues = (table) => validateDocument(HISTORY, history(table));
    assert.deepEqual(issues(THREE), []);
    assert.deepEqual(issues("|Date|Change|Why|\n|---|---|---|\n"), []);
    for (const [table, needle] of [
        [TWO, "table headed `Date | Change` on line"],
        ["Date | Change\n--- | ---\n2026-10-20 | One store.\n", "table headed `Date | Change` on line"],
        ["No table yet.\n", "has no table"],
    ]) {
        const found = issues(table);
        assert.equal(found.length, 1, JSON.stringify(found));
        assert.equal(found[0].severity, "warning");
        assert.ok(found[0].message.includes(needle), found[0].message);
    }
});

test("a table inside a fence is not the history", () => {
    assert.deepEqual(historyIssues(HISTORY, history("```text\n| Date | Change |\n| --- | --- |\n```\n\n" + THREE), {}), []);
    assert.deepEqual(historyIssues(HISTORY, history("````markdown\n```\n| Date | Change |\n| --- | --- |\n```\n````\n\n" + THREE), {}), []);
});
