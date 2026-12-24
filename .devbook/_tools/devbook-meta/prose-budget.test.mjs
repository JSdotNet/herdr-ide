// prose-budget.test.mjs — a bounded context's spec reads at three short levels.
//
// A feature lead and a sub-feature are held to a word budget, flows and fenced
// blocks left out; feature prose names no code, file, decision record path, or
// endpoint, and uses no promise word; a requirement is one SHALL sentence under
// its own budget; a `#### Scenario:` has its budget and one clause per Given,
// When, and Then. Each budget is a `prose.*` policy value, and
// `policy["prose.level"]` decides the severity: 1 warns, 2 fails.
//
// Run: node --test plugins/devbook/tools/devbook-meta/prose-budget.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildGraph } from "./graph.mjs";
import { proseIssues, prosePolicyOf, PROSE_DEFAULTS } from "./prose-budget.mjs";

const fence = (body) => "```meta\n" + body + "```\n";
const words = (n, word = "word") => Array.from({ length: n }, () => word).join(" ");

const features = (lead, sub = "A short sub-feature.") =>
    `# Features\n\n${fence("type: features\n")}\n` +
    `## Checkout\n\n${fence("type: feature\n")}\n` +
    "```mermaid\nflowchart LR\n  A --> B\n```\n\n" +
    `${lead}\n\n` +
    `### Express checkout\n\n${fence("type: sub-feature\n")}\n${sub}\n`;

const requirements = (sentence, scenario = "- **When** the order is confirmed\n- **Then** it is acknowledged\n") =>
    `# Requirements\n\n${fence("type: requirements\n")}\n## Checkout\n\n${fence("type: requirements\n")}\n` +
    `### Requirement: A confirmed order is acknowledged\n\n${fence("type: requirement\n")}\n` +
    `${sentence}\n\n#### Scenario: Confirm an order\n\n${scenario}`;

const of = (markdown, policy = {}) => proseIssues("f.md", markdown, prosePolicyOf({ policy }));
const codes = (issues) => issues.map((i) => i.code);

test("the defaults are the decision record's", () => {
    assert.deepEqual(PROSE_DEFAULTS, { level: 1, "feature-lead": 120, "sub-feature": 60, shall: 40, scenario: 45 });
    assert.deepEqual(prosePolicyOf(null), PROSE_DEFAULTS);
});

test("a policy value replaces its default; a malformed one is ignored", () => {
    const policy = prosePolicyOf({ policy: { "prose.level": 2, "prose.feature-lead": 80, "prose.shall": "long", "prose.scenario": 0 } });
    assert.equal(policy.level, 2);
    assert.equal(policy["feature-lead"], 80);
    assert.equal(policy.shall, 40);
    assert.equal(policy.scenario, 45);
    assert.equal(prosePolicyOf({ policy: { "prose.level": 3 } }).level, 1);
});

test("a feature within its budgets is clean", () => {
    assert.deepEqual(of(features("A buyer pays for the basket in one step, so a sale is not lost at the till.")), []);
});

test("a feature lead over budget is reported; the flow does not count", () => {
    assert.deepEqual(codes(of(features(words(120)))), []);
    const issues = of(features(words(121)));
    assert.deepEqual(codes(issues), ["feature-lead"]);
    assert.match(issues[0].message, /121 words/);
    assert.match(issues[0].message, /prose\.feature-lead/);
    assert.equal(issues[0].severity, "warning");
});

test("a sub-feature over budget is reported", () => {
    assert.deepEqual(codes(of(features("Short.", words(61)))), ["sub-feature"]);
    assert.deepEqual(codes(of(features("Short.", words(61)), { "prose.sub-feature": 80 })), []);
});

test("feature prose naming code, a file, a decision record, or an endpoint is reported", () => {
    for (const text of [
        "A buyer pays through `CheckoutService`.",
        "A buyer pays, as context.md describes.",
        "A buyer pays, per adr/0012-payments.",
        "A buyer pays through POST /api/orders.",
        "A buyer pays through /api/orders/confirm.",
    ]) {
        assert.deepEqual(codes(of(features(text))), ["feature-mechanism"], text);
    }
});

test("a link's target is not prose; its visible text is", () => {
    assert.deepEqual(codes(of(features("A buyer [pays](requirements.md#checkout) at once."))), []);
    assert.deepEqual(codes(of(features("A buyer pays, see [requirements.md](requirements.md)."))), ["feature-mechanism"]);
});

test("a promise word in feature prose is reported", () => {
    for (const word of ["SHALL", "must", "never", "always", "cannot", "refuses"]) {
        const issues = of(features(`A buyer ${word} pay twice.`));
        assert.deepEqual(codes(issues), ["feature-promise"], word);
    }
    assert.deepEqual(codes(of(features("Short.", "The till never closes early."))), ["feature-promise"]);
});

test("a fenced block in a feature is neither counted nor searched", () => {
    const lead = "A buyer pays.\n\n```text\n`code` must POST /api/x context.md " + words(200) + "\n```";
    assert.deepEqual(of(features(lead)), []);
});

test("a requirement is one SHALL sentence within its budget", () => {
    assert.deepEqual(of(requirements("The system SHALL acknowledge every confirmed order.")), []);
    assert.deepEqual(codes(of(requirements("The system SHALL acknowledge every confirmed order. It does so at once."))), ["requirement-sentences"]);
    assert.deepEqual(codes(of(requirements(`The system SHALL ${words(37)}.`))), []);
    assert.deepEqual(codes(of(requirements(`The system SHALL ${words(38)}.`))), ["shall-sentence"]);
});

test("a scenario over budget, or a step with two clauses, is reported", () => {
    const long = `- **Given** ${words(20)}\n- **When** ${words(13)}\n- **Then** ${words(13)}\n`;
    assert.deepEqual(codes(of(requirements("The system SHALL acknowledge it.", long))), ["scenario"]);
    for (const step of [
        "- **When** the order is confirmed, and the buyer pays\n",
        "- **Then** it is acknowledged; the buyer is told\n",
        "- **Given** a paid order, but the stock has gone\n",
        "- **When** the order is confirmed and then cancelled\n",
    ]) {
        assert.deepEqual(codes(of(requirements("The system SHALL acknowledge it.", step))), ["scenario-step"], step);
    }
    assert.deepEqual(of(requirements("The system SHALL acknowledge it.", "- **Given** an order and its invoice\n")), []);
    assert.deepEqual(of(requirements("The system SHALL acknowledge it.", "Proved by: scenarios.md#confirm\n")), []);
});

test("prose.level 2 makes every finding an error", () => {
    const issues = of(features(words(121)), { "prose.level": 2 });
    assert.deepEqual(issues.map((i) => i.severity), ["error"]);
});

test("a chapter of another type is never measured", () => {
    const doc = `# Context\n\n${fence("type: context\n")}\n## Checkout\n\n${fence("type: user\n")}\n\`code\` must ${words(200)}\n`;
    assert.deepEqual(of(doc), []);
});

test("the check runs in the graph, at the committed level", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "devbook-prose-budget-"));
    try {
        const files = {
            ".devbook/domain/ordering/features.md": features(words(121)),
            ".devbook/config.json": JSON.stringify({ id: "r", policy: { "prose.level": 2 } }),
        };
        for (const [rel, body] of Object.entries(files)) {
            await mkdir(path.join(root, path.dirname(rel)), { recursive: true });
            await writeFile(path.join(root, rel), body, "utf8");
        }
        const graph = await buildGraph(root);
        const found = graph.problems.filter((p) => p.message.includes("prose.feature-lead"));
        assert.equal(found.length, 1, JSON.stringify(graph.problems, null, 2));
        assert.equal(found[0].severity, "error");
        assert.ok(found[0].message.startsWith(".devbook/domain/ordering/features.md#checkout "), found[0].message);
    } finally {
        await rm(root, { recursive: true, force: true });
    }
});
