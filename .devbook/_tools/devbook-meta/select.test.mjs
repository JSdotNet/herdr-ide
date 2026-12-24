// `--select` answers which chapters and journeys a task names, within a size a session can read.
//
//   node --test plugins/devbook/tools/devbook-meta/select.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseTerms, SELECT_BUDGET } from "./select.mjs";

const BUILD = fileURLToPath(new URL("./build.mjs", import.meta.url));
const fence = (body) => "```meta\n" + body + "```\n";
const FEATURES =
    `# Features\n\n${fence("type: features\n")}\n` +
    `## Checkout\n\n${fence("type: feature\nrelated: [.devbook/domain/shop/requirements.md#checkout]\ndepends-on: [.devbook/domain/shop/features.md#basket]\n")}\n` +
    `A buyer pays for the basket. The page is built in src/Shop/Pages.\n\n` +
    `## Basket\n\n${fence("type: feature\n")}\nA buyer collects items. A voucher lowers the price.\n`;
const REQUIREMENTS =
    `# Requirements\n\n${fence("type: requirements\n")}\n## Checkout\n\n${fence("type: requirements\nrelated: [.devbook/domain/shop/features.md#checkout]\n")}\n` +
    `### Requirement: A declined card can be retried\n\n${fence("type: requirement\n")}\nThe shop SHALL offer a retry.\n\n` +
    `#### Scenario: Declined\nProved by: scenarios.md#the-card-is-declined\n`;
const SCENARIOS =
    `# Scenarios\n\n${fence("type: scenarios\n")}\nThe journeys.\n\n## Pay for a basket\n\n${fence("type: scenario\nprofile: tenant-acme\n")}\nA buyer pays.\n\n` +
    `### The card is declined\n\n- **Given** a basket\n- **When** I pay\n- **Then** the card is declined\n\n![Declined](shot:declined)\n\n` +
    `### The order is placed\n\n- **When** I retry\n- **Then** the order is placed\n`;

async function select(terms, { files = {}, args = [] } = {}) {
    const root = await mkdtemp(path.join(tmpdir(), "devbook-select-"));
    try {
        const corpus = {
            ".devbook/domain/shop/features.md": FEATURES,
            ".devbook/domain/shop/requirements.md": REQUIREMENTS,
            ".devbook/domain/shop/scenarios.md": SCENARIOS,
            ...files,
        };
        for (const [file, text] of Object.entries(corpus)) {
            await mkdir(path.dirname(path.join(root, file)), { recursive: true });
            await writeFile(path.join(root, file), text);
        }
        const run = spawnSync(process.execPath, [BUILD, "--root", root, "--select", ...terms, ...args], { encoding: "utf8" });
        return { ...run, chapters: run.stdout.split("\n").filter((line) => line.startsWith(".devbook/")) };
    } finally {
        await rm(root, { recursive: true, force: true });
    }
}

test("terms split on commas, with slashes normalized and repeats dropped", () => {
    assert.deepEqual(parseTerms(["src\\Shop, ./src/Shop ,, voucher", "voucher"]), ["src/Shop", "voucher"]);
});

test("a chapter that names a term is listed with its type, first sentence, and direct links", async () => {
    const { stdout, status } = await select(["src/Shop/Pages"]);
    assert.equal(status, 0);
    assert.match(stdout, /^selected: 1 chapters$/m);
    assert.match(stdout, /^\.devbook\/domain\/shop\/features\.md#checkout \[feature\] A buyer pays for the basket\./m);
    assert.match(stdout, /^ {2}related: \.devbook\/domain\/shop\/requirements\.md#checkout$/m);
    assert.match(stdout, /^ {2}depends-on: \.devbook\/domain\/shop\/features\.md#basket$/m);
});

test("the chapter headed by a term comes before one that only mentions it", async () => {
    const { chapters } = await select(["basket"]);
    assert.match(chapters[0], /features\.md#basket/);
});

test("a path no chapter names falls back to the nearest parent folder one does", async () => {
    const { stdout } = await select(["src/Shop/Pages/Pay.razor"]);
    assert.match(stdout, /names: src\/Shop\/Pages \(above src\/Shop\/Pages\/Pay\.razor\)/);
});

test("a phrase no chapter holds falls back to the chapters holding all its words", async () => {
    const { stdout } = await select(["voucher price"]);
    assert.match(stdout, /^selected: 1 chapters$/m);
    assert.match(stdout, /names: voucher price \(its words\)/);
});

test("a selected requirement brings in the journey part that proves it", async () => {
    const { stdout } = await select(["offer a retry"]);
    assert.match(stdout, /scenarios\.md#pay-for-a-basket \[journey\] profile: tenant-acme\n {2}parts referenced: the-card-is-declined \(of 2\)/);
});

test("a journey is named by its label, and never by a word it shares", async () => {
    assert.match((await select(["scenario:shop/scenarios.md#declined"])).stdout, /^journeys: 1 journeys named by the terms or the chapters shown$/m);
    assert.match((await select(["order is placed"])).stdout, /^journeys: 0 journeys named by the terms or the chapters shown$/m);
});

test("a term no chapter names is said, and the run still succeeds", async () => {
    const { stdout, status } = await select(["zeppelin"]);
    assert.equal(status, 0);
    assert.match(stdout, /^no chapter names: zeppelin$/m);
});

test("a broken reference elsewhere does not withhold the answer", async () => {
    const files = { ".devbook/domain/shop/model.md": `# Model\n\n${fence("type: model\nrelated: [.devbook/domain/shop/gone.md]\n")}\n` };
    const { stdout, status } = await select(["voucher"], { files });
    assert.equal(status, 0);
    assert.match(stdout, /features\.md#basket/);
});

test("the answer stays within its budget and counts what it left out", async () => {
    const chapter = (n) => `## Voucher ${n}\n\n${fence("type: feature\n")}\n${"A voucher lowers the price of an item. ".repeat(5)}\n\n`;
    const files = { ".devbook/domain/shop/features.vouchers.md": `# Vouchers\n\n${fence("type: features\n")}\n${Array.from({ length: 400 }, (_, n) => chapter(n)).join("")}` };
    const { stdout } = await select(["voucher"], { files });
    assert.ok(Buffer.byteLength(stdout) < SELECT_BUDGET + 2000, `${Buffer.byteLength(stdout)} bytes`);
    const [, all, shown, rest] = /^selected: (\d+) chapters, (\d+) shown: .* the other (\d+)$/m.exec(stdout);
    assert.equal(Number(all), Number(shown) + Number(rest));
});

test("--scope limits the chapters to one folder", async () => {
    const files = { ".devbook/arc42/01-introduction.md": `# Introduction\n\n${fence("")}\nA voucher shop.\n` };
    const { chapters } = await select(["voucher"], { files, args: ["--scope", "arc42"] });
    assert.deepEqual(chapters.map((line) => line.split(" ")[0]), [".devbook/arc42/01-introduction.md"]);
});

test("--select without a term is refused", async () => {
    assert.equal((await select([])).status, 2);
});

test("a journey part's address brings in its journey and nothing that names only its folder", async () => {
    const files = { ".devbook/domain/shop/context.md": `# Shop\n\n${fence("index: root\ntype: context\n")}\nSee .devbook/domain/shop for the rest.\n` };
    const { stdout } = await select([".devbook/domain/shop/scenarios.md#the-card-is-declined"], { files });
    assert.match(stdout, /^selected: 0 chapters$/m);
    assert.match(stdout, /scenarios\.md#pay-for-a-basket \[journey\]/);
    assert.doesNotMatch(stdout, /no chapter names/);
});

test("a folder matches with or without its trailing slash", async () => {
    assert.deepEqual(parseTerms(["src/Shop/"]), ["src/Shop"]);
});

test("text under a heading without a block belongs to the file, not to the chapter above it", async () => {
    const files = { ".devbook/domain/shop/context.md": `# Shop\n\n${fence("index: root\ntype: context\n")}\nThe shop.\n\n## Cashier\n\n${fence("type: user\n")}\nTakes money.\n\n## Structure\n\nThe till is src/Till/Drawer.\n` };
    const { chapters } = await select(["src/Till/Drawer"], { files });
    assert.equal(chapters.length, 1);
    assert.match(chapters[0], /^\.devbook\/domain\/shop\/context\.md \[/);
});
