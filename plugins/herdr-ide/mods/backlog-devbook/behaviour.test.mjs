// node --test behaviour.test.mjs — the Behaviour view's graph, its marks and the lines it draws.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { addressOf, behaviourOf, canonicalText, countsOf, foldedIds, parseBehaviourFile, parseRun, rowsOf, rungCounts, runFileOf, shortHash, weakestOf } from "./behaviour.js";

const DIR = ".devbook/domain/shop";
const meta = (...lines) => ["```meta", ...lines, "```", ""].join("\n");
const FEATURES = `# Features

${meta("type: features")}
## Checkout

${meta("type: feature", `related: [${DIR}/requirements.md#paying]`)}
A person pays for what is in the basket. It ends in an order.

### Invoice

${meta("type: sub-feature")}
Sent afterwards.

## Browse

${meta("type: feature")}
Looking around, by:

- shelf;
- author.
`;
const REQUIREMENTS = `# Requirements

${meta("type: requirements")}
## Paying

### Requirement: Card payment

${meta("type: requirement", "tests: [e2e:Shop.Tests:PayTests.Pays_by_card]")}
The system SHALL take a card.

#### Scenario: Pays by card

Proved by: scenarios.md#pay

#### Scenario: Card refused

- **Given** a blocked card
- **When** it is used
- **Then** the order waits

### Requirement: Receipt

${meta("type: requirement")}
The system SHALL send a receipt.

## Looking

### Requirement: Search

${meta("type: requirement", "related: [features.md#browse]", "tests: [unit:Shop.Tests:SearchTests.Finds]")}
The system SHALL find a product.

## Loose

### Requirement: Uptime

${meta("type: requirement", "tests: [seam:Shop.Tests:UpTests.Stays_up]")}
The system SHALL stay up.
`;
const SCENARIOS = `# Scenarios

${meta("type: scenarios")}
## Buy a book

${meta("type: scenario", "related: [features.md#checkout]")}
Someone buys a book. It arrives.

### Find

- **Given** a shop
- **When** they search

### Pay

- **When** they pay
  by card
- **Then** an order exists

![The order](shot:order)
`;
const FILES = [["features", FEATURES], ["requirements", REQUIREMENTS], ["scenarios", SCENARIOS]].map(([n, text]) => parseBehaviourFile(`${DIR}/${n}.md`, text));
const JOURNEY = FILES[2].journeys[0];
const runOf = (over = {}) => parseRun(JSON.stringify({
  version: 3, journey: "buy-a-book", signature: JOURNEY.signature, ranAt: "2026-12-23T12:00:00Z",
  parts: [{ title: "Find", anchor: "find", outcome: "passed" }, { title: "Pay", anchor: "pay", outcome: "passed" }], ...over,
}));
const graphOf = ({ run = null, trace = null } = {}) =>
  behaviourOf({ files: FILES, trace, runs: run ? new Map([[JOURNEY.key, { run, commit: null }]]) : new Map() });
const rule = (graph, title) => graph.requirements.find((r) => r.title === title);
const row = (anchor, over) => ({ kind: "requirement", chapter: `${DIR}/requirements.md#${anchor}`, linked: ["e2e"], expected: ["seam", "integration", "e2e"], flags: [], result: "passed", proof: null, ...over });

test("a journey signs as devbook's own signature.mjs signs it: the shared vector", async () => {
  const vector = JSON.parse(await readFile(new URL("../../tests/fixtures/frozen-devbook/.devbook/_tools/scenarios/scenario-page.vector.json", import.meta.url), "utf8"));
  assert.ok(vector.cases.length > 0);
  for (const c of vector.cases) {
    const journey = parseBehaviourFile(c.path, c.markdown).journeys.find((j) => j.slug === c.journey);
    const text = canonicalText(journey, (name) => c.dataHashes?.[name]);
    assert.equal(text, c.canonical);
    assert.equal(shortHash(text), c.signature);
  }
});

test("the hash is sha256's first eight hex, over every padding length and beyond ASCII", () => {
  for (const text of ["", "a", "é — 🙂", ..."x".repeat(130).split("").map((_, i) => "x".repeat(i))]) {
    assert.equal(shortHash(text), createHash("sha256").update(text).digest("hex").slice(0, 8), JSON.stringify(text));
  }
});

test("a reference resolves from its file's folder, or as a repository path", () => {
  assert.equal(addressOf(`${DIR}/requirements.md`, "scenarios.md#Pay"), `${DIR}/scenarios.md#pay`);
  assert.equal(addressOf(`${DIR}/requirements.md`, "../work/features.md#task"), ".devbook/domain/work/features.md#task");
  assert.equal(addressOf(`${DIR}/requirements.md`, "`.devbook/domain/work/scenarios.md`"), ".devbook/domain/work/scenarios.md#");
  assert.equal(addressOf(`${DIR}/requirements.md`, "../../../../out.md"), null);
  assert.equal(addressOf(`${DIR}/requirements.md`, "docs/x.txt"), null);
});

test("features, requirements and journeys join: by a named group, by the requirement's own related, by Proved by", () => {
  const graph = graphOf();
  assert.deepEqual(countsOf(graph), { features: 2, requirements: 4, journeys: 1 });
  const [checkout, browse] = graph.groups[0].features;
  assert.equal(graph.groups[0].caption, null, "one features file needs no caption");
  assert.deepEqual([checkout.summary, checkout.subFeatures], ["A person pays for what is in the basket.", 1]);
  assert.deepEqual(browse.lead, ["Looking around, by:", "• shelf;", "• author."], "a list keeps its items apart");
  assert.deepEqual(checkout.requirements.map((r) => r.title), ["Card payment", "Receipt"]);
  assert.deepEqual(checkout.journeys.map((j) => j.title), ["Buy a book"]);
  assert.deepEqual(browse.requirements.map((r) => r.title), ["Search"]);
  assert.equal(rule(graph, "Uptime").feature, null);
  const [card, refused] = rule(graph, "Card payment").cases;
  assert.equal(card.proof.number, 2);
  assert.equal(card.test, "e2e · PayTests.Pays_by_card");
  assert.deepEqual(refused.steps.map((s) => s.keyword), ["Given", "When", "Then"]);
  assert.deepEqual(graph.journeys[0].parts[1].proves.map((p) => p.case), ["Pays by card"]);
  assert.equal(graph.journeys[0].parts[1].steps[0].text, "they pay by card");
});

test("split features files head their features with a caption", () => {
  const split = [parseBehaviourFile(`${DIR}/features.my-day.md`, FEATURES), parseBehaviourFile(`${DIR}/features.md`, FEATURES.replace("# Features", "# Shop"))];
  assert.deepEqual(behaviourOf({ files: split }).groups.map((g) => g.caption), ["My day", "Shop"]);
});

test("without a trace a mark stops at linked, unit only or no test", () => {
  const graph = graphOf();
  assert.deepEqual(graph.requirements.map((r) => [r.title, r.mark.level, r.mark.rung]), [
    ["Card payment", "e2e", "linked"], ["Receipt", null, "no test"], ["Search", "unit", "unit only"], ["Uptime", "seam", "linked"],
  ]);
  assert.match(rule(graph, "Search").note, /^wrong level/);
  assert.deepEqual(rungCounts(graph), [{ rung: "no test", count: 1 }, { rung: "unit only", count: 1 }, { rung: "linked", count: 2 }]);
  assert.deepEqual(weakestOf(graph.groups[0].features[0].requirements), { rung: "no test", label: "1 no test" });
  assert.equal(weakestOf([]), null);
  assert.deepEqual([graph.source, graph.sourceLine], ["none", "No evidence yet · marks stop at linked"]);
});

test("with a trace a requirement reads its row, and a stale journey holds a proven one at passed", () => {
  const trace = { commit: "051a37c50", evidenceRef: "evidence/main", testingLevel: 2, rows: [row("requirement-card-payment", { proof: "proven" }), row("requirement-uptime", { linked: ["seam"], result: "failed" })] };
  const fresh = graphOf({ trace, run: runOf() });
  assert.equal(fresh.source, "evidence");
  assert.equal(rule(fresh, "Card payment").mark.rung, "proven");
  assert.deepEqual(rule(fresh, "Card payment").cases.map((c) => c.result), ["proven", "passed"]);
  assert.equal(rule(fresh, "Uptime").mark.rung, "failed");
  const stale = graphOf({ trace, run: runOf({ signature: "00000000" }) });
  assert.equal(rule(stale, "Card payment").mark.rung, "passed");
  assert.equal(rule(stale, "Card payment").cases[0].result, "passed");
});

test("a journey reads never run, passed, failed or stale, and says why it is stale", () => {
  const [state, label] = ["state", "label"].map((k) => (run) => graphOf({ run }).journeys[0][k]);
  assert.deepEqual([state(null), label(null)], ["never run", "never run"]);
  assert.deepEqual([state(runOf()), label(runOf())], ["passed", "passed · 23 Dec · 2/2"]);
  const failed = runOf({ parts: [{ title: "Find", outcome: "passed" }, { title: "Pay", outcome: "failed" }] });
  assert.equal(label(failed), "failed · 23 Dec · 1/2");
  assert.deepEqual(graphOf({ run: failed }).journeys[0].parts.map((p) => p.state), ["passed", "failed"]);
  const missing = runOf({ parts: [{ title: "Find", outcome: "passed" }] });
  assert.equal(state(missing), "failed", "a part the run never reached");
  const stale = graphOf({ run: runOf({ signature: "00000000" }) }).journeys[0];
  assert.equal(stale.state, "stale");
  assert.ok(stale.stale.includes(JOURNEY.signature) && stale.stale.includes("00000000"));
  assert.match(graphOf({ run: runOf({ signature: undefined }) }).journeys[0].stale, /predates page signatures/);
});

test("a journey that imports data sets cannot be checked, so its run reads stale and says so", () => {
  const file = parseBehaviourFile(`${DIR}/scenarios.md`, SCENARIOS.replace("type: scenario\n", "type: scenario\ndata: [books]\n"));
  const journey = file.journeys[0];
  assert.equal(journey.signature, null);
  const graph = behaviourOf({ files: [file], runs: new Map([[journey.key, { run: runOf(), commit: null }]]) });
  assert.match(graph.journeys[0].stale, /imports data sets/);
});

test("a run is read beside its scenarios file; one of another version, or no JSON, is none", () => {
  assert.equal(runFileOf(JOURNEY), `${DIR}/scenarios/buy-a-book/run.json`);
  for (const text of ["", null, "{", "[]", JSON.stringify({ version: 9 })]) assert.equal(parseRun(text), null);
  assert.match(graphOf({ run: runOf() }).sourceLine, /run committed beside scenarios\.md \(23 Dec 2026\)/);
});

test("every root lists folded, unfolds a level at a time and folds under its own ids", () => {
  const graph = graphOf({ run: runOf() });
  const features = rowsOf(graph);
  assert.deepEqual(features.map((r) => [r.kind, r.open]), [["feature", false], ["feature", false]]);
  const one = rowsOf(graph, { unfolded: new Set(foldedIds(features)) });
  assert.deepEqual(one.map((r) => r.kind), ["feature", "text", "requirement", "requirement", "walks", "feature", "text", "text", "text", "requirement"]);
  const two = rowsOf(graph, { unfolded: new Set([...foldedIds(features), ...foldedIds(one)]) });
  assert.equal(two.filter((r) => r.kind === "case").length, 2);
  assert.equal(new Set(two.map((r) => r.id)).size, two.length, "each line has its own id");

  const journeys = rowsOf(graph, { root: "journeys", unfolded: new Set([JOURNEY.key, `${JOURNEY.key}/pay`]) });
  assert.deepEqual(journeys.map((r) => r.kind), ["journey", "part", "part", "steps", "shots", "proves"]);
});

test("the Requirements root heads each with its feature, and a mark narrows it", () => {
  const graph = graphOf();
  const captions = (rows) => rows.filter((r) => r.kind === "caption").map((r) => r.text);
  assert.deepEqual(captions(rowsOf(graph, { root: "requirements" })), ["Checkout", "Browse", "No feature"]);
  const narrowed = rowsOf(graph, { root: "requirements", rung: "unit only" });
  assert.deepEqual(captions(narrowed), ["Browse"]);
  assert.deepEqual(narrowed.filter((r) => r.requirement).map((r) => r.requirement.title), ["Search"]);
});

test("another file of the context, or an empty one, adds nothing", () => {
  assert.equal(parseBehaviourFile(`${DIR}/domain.md`, "# Domain"), null);
  const graph = behaviourOf({ files: [parseBehaviourFile(`${DIR}/features.md`, "")] });
  assert.deepEqual(countsOf(graph), { features: 0, requirements: 0, journeys: 0 });
  assert.deepEqual(rowsOf(graph), []);
});

test("a case nothing tests reads no test, though a journey walks its requirement's other case", () => {
  const requirements = parseBehaviourFile(`${DIR}/requirements.md`, REQUIREMENTS.replace("\ntests: [e2e:Shop.Tests:PayTests.Pays_by_card]", ""));
  const graph = behaviourOf({ files: [requirements, parseBehaviourFile(`${DIR}/scenarios.md`, SCENARIOS)] });
  const [card] = graph.requirements;
  assert.equal(card.mark.rung, "linked");
  assert.deepEqual(card.cases.map((c) => c.result), ["linked", "no test"]);
});

test("runs published without a readable trace keep the evidence branch the source", () => {
  const files = [parseBehaviourFile(`${DIR}/scenarios.md`, SCENARIOS)];
  const graph = behaviourOf({ files, runs: new Map([[JOURNEY.key, { run: runOf(), commit: "051a37c" }]]) });
  assert.equal(graph.source, "evidence");
  assert.equal(graph.sourceLine, "Proof from evidence/main · runs of 051a37c, run 23 Dec 2026 · no readable trace");
});

test("a feature led by a quote shows the quote's text", () => {
  const file = parseBehaviourFile(`${DIR}/features.md`, FEATURES.replace("A person pays", "> A person pays"));
  assert.equal(file.features[0].summary, "A person pays for what is in the basket.");
});
