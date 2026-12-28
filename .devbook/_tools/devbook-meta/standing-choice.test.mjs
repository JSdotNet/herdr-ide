// standing-choice.test.mjs — a decision record states its choice in at most 100 words.
//
// The choice is the text between the title and the first section, or the
// `## Decision` section where a record has one. Fenced blocks and headings do
// not count. A longer choice is a warning, never an error, whatever
// `policy["prose.level"]` says, per devbook-architecture.md.
//
//   node --test plugins/devbook/tools/devbook-meta/standing-choice.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildGraph } from "./graph.mjs";
import { standingChoiceIssues, STANDING_CHOICE_WORDS } from "./prose-budget.mjs";

const ADR = ".devbook/architecture/adr";
const RECORD = `${ADR}/0001-storage.md`;
const fence = (body = "") => "```meta\n" + body + "```\n";
const words = (n) => Array.from({ length: n }, () => "word").join(" ");
const record = (choice, rest = `## Why\n\n${fence()}\n${words(300)}\n`) => `# Storage\n\n${fence("date: 2026-12-25\n")}\n${choice}\n\n${rest}`;
const issues = (markdown, file = RECORD) => standingChoiceIssues(file, markdown);

test("a choice of 100 words passes, and one more is a warning naming the count and the rule", () => {
    assert.equal(STANDING_CHOICE_WORDS, 100);
    assert.deepEqual(issues(record(words(100))), []);
    const found = issues(record(words(101)));
    assert.equal(found.length, 1);
    assert.equal(found[0].severity, "warning");
    assert.match(found[0].message, /101 words between its title and its first section, over 100/);
    assert.match(found[0].message, /devbook-architecture\.md/);
});

test("every paragraph, list, table, and subheading's text up to the first section counts", () => {
    const parts = `${words(60)}\n\n- ${words(20)}\n\n| ${words(10)} | ${words(5)} |\n| --- | --- |\n\n### Detail\n\n${words(6)}`;
    assert.match(issues(record(parts))[0].message, /101 words/);
});

test("fenced blocks and headings do not count", () => {
    assert.deepEqual(issues(record(`${words(100)}\n\n\`\`\`mermaid\nflowchart LR\n  a --> b\n## Not a section\n\`\`\`\n\n### A heading of its own`)), []);
});

test("a record with a Decision section is measured there and nowhere else", () => {
    const decision = (lead, choice) => record(lead, `## Context\n\n${words(300)}\n\n## Decision\n\n${choice}\n\n## Consequences\n\n${words(300)}\n`);
    assert.deepEqual(issues(decision(words(300), words(100))), []);
    const found = issues(decision("Short.", `${words(50)}\n\n### Part\n\n${words(51)}`));
    assert.equal(found.length, 1);
    assert.match(found[0].message, /101 words in its `## Decision` section/);
});

test("a record with no section at all is measured to its end", () => {
    assert.match(issues(record(words(101), ""))[0].message, /101 words/);
    assert.match(issues(record("Short.", `## Decision\n\n${words(101)}`))[0].message, /101 words/);
});

test("an index, a history file, a debt record, and any other chapter are not measured", () => {
    const long = record(words(300));
    for (const file of [`${ADR}/README.md`, `${ADR}/history/0001-storage.md`, ".devbook/architecture/tdr/0001-no-retry.md", ".devbook/architecture/04-solution-strategy.md"]) {
        assert.deepEqual(issues(long, file), [], file);
    }
    assert.deepEqual(issues(long.replace("date: 2026-12-25", "index: root"), `${ADR}/overview.md`), []);
    assert.equal(issues(long, `${ADR}/guidelines/0001-platform.md`).length, 1);
});

test("the check reports it as a warning on the record, at the strictest prose level too", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "devbook-choice-"));
    try {
        const files = {
            ".devbook/config.json": JSON.stringify({ policy: { "prose.level": 2 } }),
            [RECORD]: record(words(101)),
            [`${ADR}/history/0001-storage.md`]: `# Storage History\n\n${fence(`related: ["${RECORD}"]\n`)}\n| Date | Change | Why |\n| --- | --- | --- |\n| 2026-12-25 | One store. | Two drifted. |\n`,
        };
        for (const [file, text] of Object.entries(files)) {
            await mkdir(path.dirname(path.join(root, file)), { recursive: true });
            await writeFile(path.join(root, file), text);
        }
        const { problems } = await buildGraph(root);
        assert.deepEqual(problems.map(({ severity, path: file }) => [severity, file]), [["warning", RECORD]], JSON.stringify(problems));
        assert.ok(problems[0].message.startsWith(`${RECORD} states its choice in 101 words`), problems[0].message);
    } finally {
        await rm(root, { recursive: true, force: true });
    }
});
