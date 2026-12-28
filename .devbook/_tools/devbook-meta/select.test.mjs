// `--select` answers which decisions, chapters, and journeys a task names, within a size a session can read.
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
        const decisions = run.stdout.split(/^selected: /m)[0];
        return {
            ...run,
            chapters: run.stdout.split("\n").filter((line) => line.startsWith(".devbook/")),
            decisions,
            decided: [...decisions.matchAll(/^ {2}path: \.devbook\/architecture\/adr\/(.+)\.md$/gm)].map((match) => match[1]),
        };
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
    const files = { ".devbook/architecture/01-introduction.md": `# Introduction\n\n${fence("")}\nA voucher shop.\n` };
    const { chapters } = await select(["voucher"], { files, args: ["--scope", "architecture"] });
    assert.deepEqual(chapters.map((line) => line.split(" ")[0]), [".devbook/architecture/01-introduction.md"]);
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

// ── decisions ──────────────────────────────────────────────────────────────

const ADR = ".devbook/architecture/adr";
const record = (title, body, meta = "") => `# ${title}\n\n${fence(meta)}\n${body}\n`;
const HISTORY = "| Date | Change | Why |\n| --- | --- | --- |\n";
// One system holding a container that holds a component, and a second container.
const MODEL = {
    ".devbook/architecture/workspace.dsl":
        'workspace "Shop" {\n    !identifiers hierarchical\n    model {\n        shop = softwareSystem "Shop" "Sells things." {\n' +
        '            web = container "Web" "Serves pages." {\n                cart = component "Cart" "Holds items."\n            }\n' +
        '            db = container "Database" "Holds orders."\n        }\n    }\n}\n',
    ".devbook/architecture/building-blocks/web.md": record("Web", "The pages.", "c4: [shop.web]\ncode: [src/Shop]\n"),
};

test("the answer opens with the decisions, one entry for a record named in two sections", async () => {
    const files = { [`${ADR}/0007-storage.md`]: record("ADR 0007: Storage", `Orders live in a zeppelin.\n\n## Why\n\n${fence("")}\nA zeppelin is cheap.`) };
    const { stdout, status } = await select(["zeppelin"], { files });
    assert.equal(status, 0);
    assert.ok(stdout.startsWith(
        "decisions: 1 records\n0007 Storage\n  choice: Orders live in a zeppelin.\n  path: .devbook/architecture/adr/0007-storage.md\n  matched: zeppelin\n\nselected: 0 chapters\n"
    ), stdout);
    assert.doesNotMatch(stdout, /no chapter names/);
});

test("no matching decision is a count of zero, with or without records", async () => {
    const files = { [`${ADR}/0007-storage.md`]: record("Storage", "Orders live in SQLite.") };
    for (const run of [await select(["voucher"], { files }), await select(["voucher"])]) {
        assert.equal(run.status, 0);
        assert.match(run.stdout, /^decisions: 0 records\n\nselected: 1 chapters$/m);
    }
});

/** The standing choice of every record in `files` that says "zeppelin", by number. */
async function choices(files) {
    const { decisions } = await select(["zeppelin"], { files });
    return Object.fromEntries([...decisions.matchAll(/^(\d{4}) .*\n {2}choice: (.*)$/gm)].map((match) => [match[1], match[2]]));
}

test("the standing choice comes from the Decision section, else from under the title", async () => {
    const files = {
        [`${ADR}/0001-lead.md`]: record("Lead", "The zeppelin leads.\n\n## Why\n\nBecause."),
        [`${ADR}/0002-decision.md`]: record("Decided", "A zeppelin introduction.\n\n## Context\n\nOnce.\n\n## Decision\n\nWe fly daily."),
        [`${ADR}/0003-parts.md`]: record("Parts", "A zeppelin lead.\n\n## Decision\n\n### 1. Fly at dawn\n\nEarly.\n\n#### Never at noon\n\nHot.\n\n### Land at dusk\n\nLate.\n\n## Consequences\n\n### Noise\n\nSome."),
        [`${ADR}/0004-bare.md`]: record("A zeppelin", "## Decision\n"),
    };
    assert.deepEqual(await choices(files), { "0001": "The zeppelin leads.", "0002": "We fly daily.", "0003": "Fly at dawn; Land at dusk", "0004": "A zeppelin" });
});

const TABLE = "| § | Decides |\n| --- | --- |\n| 1 | Where it lands |\n";
const DIAGRAM = "```mermaid\nflowchart LR\n  a --> b\n```\n";
const PARTS = "\n### 1. Fly at dawn\n\nEarly.\n\n### 2. Land at dusk\n\nLate.\n";

test("a Decision that opens with a table gives its headings, else its prose, and never a row", async () => {
    const files = {
        [`${ADR}/0001-headings.md`]: record("Headings", `A zeppelin lead.\n\n## Decision\n\n${TABLE}\nThe table sums it up.\n${PARTS}`),
        [`${ADR}/0002-prose.md`]: record("Prose", `A zeppelin lead.\n\n## Decision\n\n${TABLE}\nWe fly daily.`),
        [`${ADR}/0003-table.md`]: record("Table", `${TABLE}\nA zeppelin lead.\n\n## Decision\n\n${TABLE}`),
        [`${ADR}/0004-only.md`]: record("A zeppelin", `## Decision\n\n${TABLE}`),
        [`${ADR}/0005-joined.md`]: record("Joined", `A zeppelin lead.\n\n## Decision\n\nWe fly by the table:\n${TABLE}`),
    };
    assert.deepEqual(await choices(files), { "0001": "Fly at dawn; Land at dusk", "0002": "We fly daily.", "0003": "A zeppelin lead.", "0004": "A zeppelin", "0005": "We fly by the table:" });
});

test("a Decision that opens with a diagram gives its headings before the caption, above it or below", async () => {
    const block = fence("type: decision\n");
    const files = {
        [`${ADR}/0001-headings.md`]: record("Headings", `A zeppelin lead.\n\n## Decision\n\n${DIAGRAM}\nEach arrow is a flight.\n${PARTS}`),
        [`${ADR}/0002-block.md`]: record("Block", `A zeppelin lead.\n\n## Decision\n\n${block}\nWe fly daily.\n${PARTS}`),
        [`${ADR}/0003-above.md`]: record("Above", `A zeppelin lead.\n\n## Decision\n\nA flight, start to end:\n\n${DIAGRAM}${PARTS}`),
        [`${ADR}/0004-stated.md`]: record("Stated", `A zeppelin lead.\n\n## Decision\n\nWe fly daily.\n\n${DIAGRAM}${PARTS}`),
    };
    assert.deepEqual(await choices(files), { "0001": "Fly at dawn; Land at dusk", "0002": "We fly daily.", "0003": "Fly at dawn; Land at dusk", "0004": "We fly daily." });
});

test("a Decision that opens with a diagram and has no headings gives its first prose", async () => {
    const files = { [`${ADR}/0001-prose.md`]: record("Prose", `A zeppelin lead.\n\n## Decision\n\n${DIAGRAM}\nWe fly daily.\n\nAnd land.`) };
    assert.deepEqual(await choices(files), { "0001": "We fly daily." });
});

test("a Decision that opens with an image gives its headings, never the image's markup", async () => {
    const image = "![The flight](c4:flight)\n";
    const files = {
        [`${ADR}/0001-headings.md`]: record("Headings", `A zeppelin lead.\n\n## Decision\n\n${image}${PARTS}`),
        [`${ADR}/0002-prose.md`]: record("Prose", `A zeppelin lead.\n\n## Decision\n\n${image}\nWe fly daily.\n`),
    };
    assert.deepEqual(await choices(files), { "0001": "Fly at dawn; Land at dusk", "0002": "We fly daily." });
});

test("a long standing choice is shortened", async () => {
    const files = { [`${ADR}/0001-long.md`]: record("Long", "A zeppelin flies on and on. ".repeat(40)) };
    const { decisions } = await select(["zeppelin"], { files });
    const choice = /^ {2}choice: (.*)$/m.exec(decisions)[1];
    assert.ok(choice.length <= 200 && choice.endsWith("…"), choice);
});

test("an impacted path brings in the decisions on its element: direct, then touching, then inside or holding it", async () => {
    const files = {
        ...MODEL,
        [`${ADR}/0001-holding.md`]: record("Holding", "One.", "c4: [shop]\n"),
        [`${ADR}/0002-inside.md`]: record("Inside", "Two.", "c4-touches: [shop.web.cart]\n"),
        [`${ADR}/0003-touching.md`]: record("Touching", "Three.", "c4: [shop]\nc4-touches: [shop.web]\n"),
        [`${ADR}/0004-direct.md`]: record("Direct", "Four.", "c4: [Shop.Web]\n"),
        [`${ADR}/0005-beside.md`]: record("Beside", "Five.", "c4: [shop.db]\n"),
    };
    const { stdout, decided, decisions } = await select(["src/Shop/Pages/Pay.razor"], { files });
    assert.deepEqual(decided, ["0004-direct", "0003-touching", "0001-holding", "0002-inside"]);
    assert.match(decisions, /0004-direct\.md\n {2}matched: c4 shop\.web, from src\/Shop$/m);
    assert.match(decisions, /0003-touching\.md\n {2}matched: c4-touches shop\.web, from src\/Shop$/m);
    assert.match(decisions, /0001-holding\.md\n {2}matched: c4 shop, which holds shop\.web, from src\/Shop$/m);
    assert.match(decisions, /0002-inside\.md\n {2}matched: c4-touches shop\.web\.cart, inside shop\.web, from src\/Shop$/m);
    assert.doesNotMatch(stdout, /no chapter names/);
});

test("the longest code folder decides, on a context page as on a building block", async () => {
    const files = {
        ...MODEL,
        ".devbook/domain/shop/context.md": record("Shop", "The shop.", "index: root\ntype: context\nc4: [shop.db]\ncode: [src/Shop/Data]\n"),
        [`${ADR}/0001-web.md`]: record("Web", "One.", "c4: [shop.web]\n"),
        [`${ADR}/0002-data.md`]: record("Data", "Two.", "c4: [shop.db]\n"),
    };
    assert.deepEqual((await select(["src/Shop/Data/Orders.cs"], { files })).decided, ["0002-data"]);
    assert.deepEqual((await select(["src/Shop"], { files })).decided, ["0001-web"]);
});

test("a code folder matches whole path segments only", async () => {
    const files = { ...MODEL, [`${ADR}/0001-web.md`]: record("Web", "One.", "c4: [shop.web]\n") };
    assert.deepEqual((await select(["src/Shopping/Cart.cs"], { files })).decided, []);
    assert.deepEqual((await select(["src/Shop/Cart.cs"], { files })).decided, ["0001-web"]);
});

test("without a workspace a path links nothing, and text still finds a decision", async () => {
    const files = {
        ".devbook/architecture/building-blocks/web.md": MODEL[".devbook/architecture/building-blocks/web.md"],
        [`${ADR}/0001-web.md`]: record("Web", "One.", "c4: [shop.web]\n"),
        [`${ADR}/0002-pay.md`]: record("Pay", "A zeppelin pays."),
    };
    const { status, decided } = await select(["src/Shop/Pay.cs", "zeppelin"], { files });
    assert.equal(status, 0);
    assert.deepEqual(decided, ["0002-pay"]);
});

test("a text match raises a linked decision within its rank and never across it", async () => {
    const files = {
        ...MODEL,
        [`${ADR}/0001-quiet.md`]: record("Quiet", "One.", "c4: [shop.web]\n"),
        [`${ADR}/0002-named.md`]: record("Named", "A zeppelin.", "c4: [shop.web]\n"),
        [`${ADR}/0003-zeppelin.md`]: record("Zeppelin", "A zeppelin.", "c4-touches: [shop.web]\n"),
        [`${ADR}/0004-holding.md`]: record("Holding", "Four.", "c4: [shop]\n"),
    };
    // Named by its heading, a record outranks one that is only linked to the system above.
    files[`${ADR}/0005-text.md`] = record("Zeppelin", "A zeppelin, by text alone.");
    const { decided } = await select(["src/Shop", "zeppelin"], { files });
    assert.deepEqual(decided, ["0002-named", "0001-quiet", "0003-zeppelin", "0005-text", "0004-holding"]);
});

test("a record's best section counts, so length alone does not win", async () => {
    const section = (n) => `## Part ${n}\n\n${fence("")}\nA zeppelin.\n\n`;
    const files = {
        [`${ADR}/0001-long.md`]: record("Long", Array.from({ length: 30 }, (_, n) => section(n)).join("")),
        [`${ADR}/0002-zeppelin.md`]: record("ADR 0002: Zeppelin", "The zeppelin flies."),
    };
    assert.deepEqual((await select(["zeppelin"], { files })).decided, ["0002-zeppelin", "0001-long"]);
});

test("a decision's history is left out unless --scope names its folder", async () => {
    const files = {
        [`${ADR}/0001-plain.md`]: record("Plain", "A basket."),
        [`${ADR}/history/0001-plain.md`]: `# Plain History\n\n${fence(`related: [${ADR}/0001-plain.md]\n`)}\n${HISTORY}| 2026-01-01 | A zeppelin basket basket basket. | — |\n`,
    };
    for (const args of [[], ["--scope", "architecture"], ["--scope", "."]]) {
        const { stdout, decided, chapters } = await select(["zeppelin"], { files, args });
        assert.deepEqual([decided, chapters], [[], []], args.join(" "));
        assert.match(stdout, /^no chapter names: zeppelin$/m);
    }
    assert.deepEqual((await select(["basket"], { files })).decided, ["0001-plain"]);
    for (const scope of ["architecture/adr/history", `${ADR}/history/`]) {
        const { chapters, status } = await select(["zeppelin"], { files, args: ["--scope", scope] });
        assert.equal(status, 0);
        assert.equal(chapters.length, 1);
        assert.ok(chapters[0].startsWith(`${ADR}/history/0001-plain.md`));
    }
});

test("the history scope is refused where there is no such folder", async () => {
    const { status, stderr } = await select(["basket"], { args: ["--scope", "architecture/adr/history"] });
    assert.equal(status, 2);
    assert.match(stderr, /Unknown or unadopted scope/);
});

test("a path or phrase a decision names as written takes no fallback", async () => {
    const files = { [`${ADR}/0001-pay.md`]: record("Pay", "See src/Shop/Pages/Pay.razor for the voucher rule on price.") };
    const { stdout, decided } = await select(["src/Shop/Pages/Pay.razor"], { files });
    assert.deepEqual(decided, ["0001-pay"]);
    assert.match(stdout, /^selected: 0 chapters$/m);
    const fallback = await select(["voucher price"], { files });
    assert.match(fallback.decisions, /^ {2}matched: voucher price \(its words\)$/m);
});

test("decisions keep to their share of the budget and leave room for chapters and journeys", async () => {
    const chapter = (n) => `## Voucher ${n}\n\n${fence("type: feature\n")}\n${"A voucher lowers the price of an item. ".repeat(5)}\n\n`;
    const files = { ".devbook/domain/shop/features.vouchers.md": `# Vouchers\n\n${fence("type: features\n")}\n${Array.from({ length: 400 }, (_, n) => chapter(n)).join("")}` };
    for (let n = 1; n <= 60; n++) files[`${ADR}/${String(n).padStart(4, "0")}-voucher.md`] = record(`Voucher ${n}`, "A voucher lowers the price of an item. ".repeat(10));
    const { stdout, decisions, decided, chapters } = await select(["voucher", "scenario:shop/scenarios.md#declined"], { files });
    assert.ok(Buffer.byteLength(stdout) < SELECT_BUDGET + 2000, `${Buffer.byteLength(stdout)} bytes`);
    assert.ok(Buffer.byteLength(decisions) < SELECT_BUDGET / 4 + 200, `${Buffer.byteLength(decisions)} bytes`);
    const [, all, shown, rest] = /^decisions: (\d+) records, (\d+) shown: narrow the terms for the other (\d+)$/m.exec(decisions);
    assert.deepEqual([Number(all), Number(shown), Number(rest)], [60, decided.length, 60 - decided.length]);
    assert.ok(decided.length > 0 && chapters.length > 10);
    assert.match(stdout, /^journeys: 1 journeys/m);
});

test("records are listed as decisions only, a guideline included, and a debt record or an index stays a chapter", async () => {
    const files = {
        [`${ADR}/README.md`]: record("Decision Records", "The zeppelin set.", "index: root\n"),
        [`${ADR}/guidelines/README.md`]: record("Guidelines", "The zeppelin guidelines."),
        [`${ADR}/overview.md`]: record("Overview", "The zeppelin overview.", "index: root\n"),
        [`${ADR}/0001-storage.md`]: record("Storage", "A zeppelin."),
        [`${ADR}/guidelines/0001-naming.md`]: record("Naming", "A zeppelin."),
        ".devbook/architecture/tdr/0001-debt.md": record("Debt", "A zeppelin.", "date: 2026-01-01\nseverity: low\n"),
    };
    const { decided, chapters } = await select(["zeppelin"], { files });
    assert.deepEqual(decided, ["0001-storage", "guidelines/0001-naming"]);
    assert.deepEqual(chapters.map((line) => line.split(" ")[0]).sort(), [
        ".devbook/architecture/adr/README.md", ".devbook/architecture/adr/guidelines/README.md", ".devbook/architecture/adr/overview.md", ".devbook/architecture/tdr/0001-debt.md",
    ]);
});

test("--scope limits the chapters and leaves the decisions", async () => {
    const files = { [`${ADR}/0001-voucher.md`]: record("Voucher", "A voucher is a code.") };
    const { decided, chapters } = await select(["voucher"], { files, args: ["--scope", "domain"] });
    assert.deepEqual(decided, ["0001-voucher"]);
    assert.match(chapters[0], /features\.md#basket/);
});
