// The Quality area's reading, held to the desktop app's own tests: DevbookQualityBoundaryTests,
// DevbookQualityKindLevelsTests, DevbookQualityLadderTests, DevbookQualityLevelsTests,
// DevbookQualityShapeTests and the reading half of DevbookQualityViewTests, case for case, then
// one pass over the trace evidence/main publishes.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ARCHITECTURE, BLOCKS_FROM, NOTHING_BLOCKS, QUALITY_LEVELS, SHAPES, TEST_LEVELS,
  blocksFrom, boundariesOf, boundaryOf, checkExpected, checkFlags, claimOf, claimsOfChapter, configuredTestingLevel,
  beginProofRead, expectedLevels, flagLabel, headlineOf, ladderOf, levelName, parseTrace, pickRunFolder, pickTrace, proofMarkOf, proofReadDue,
  proofReadingInSlices, proofReadingOf,
  ruleDocumentsOf, severity, shapeOf, sourceLineOf, runFoldersOf, traceFilesOf, withContexts,
} from "./quality-proof.js";

const REQUIREMENT_LEVELS = ["seam", "integration", "e2e"];
let n = 0;
const flagsOf = (flags) => flags.map((flag) => ({ flag, severity: "warning" }));

// DevbookQualityBoundaryTests.Claim
const claim = (anchor, boundary = "devbook", ...flags) => claimOf({
  path: `.domain/${boundary}/requirements.md`, anchor, title: anchor, kind: "requirement", boundary,
  linkedLevels: ["seam"], expectedLevels: REQUIREMENT_LEVELS, flags: flagsOf(flags.flat()), rung: "linked", traced: true,
});
const titles = (claims) => claims.map((c) => c.title);

// ---- DevbookQualityBoundaryTests -------------------------------------------------------------

test("Architecture comes first, then the contexts in the order given", () => {
  const b = boundariesOf([claim("a", "work"), claim("b", "brain"), claim("q", "architecture")], 1, ["brain", "work"]);
  assert.deepEqual(b.map((x) => x.key), ["architecture", "brain", "work"]);
  assert.equal(b[0].label, "Architecture");
});

test("Architecture is listed even with no claim", () => {
  const b = boundariesOf([claim("a", "work")], 1, ["work"]);
  assert.equal(b[0].key, "architecture");
  assert.deepEqual(b[0].claims, []);
  assert.equal(b[0].blockingCount, 0);
});

test("a claim outside Architecture and the contexts given belongs to none, unless it names a domain context of its own", () => {
  // The desktop app leaves a design claim out; here a claim only reaches a boundary through
  // boundaryOfPath, which gives design none, so an unknown boundary is a domain context the list
  // missed and is listed after it.
  const b = boundariesOf([claim("a", "work")], 1, ["brain"]);
  assert.deepEqual(b.map((x) => x.key), ["architecture", "brain", "work"]);
  assert.deepEqual(b[1].claims, []);
  // A design chapter is no rule document: it gives no claim at all.
  assert.deepEqual(claimsOfChapter(".devbook/design/accessibility.md", "### Requirement: X\n\n```meta\ntype: requirement\n```\n"), []);
});

test("the next level is one above the testing level and never above Guarded", () => {
  assert.equal(boundaryOf("work", "work", [], 1).nextLevel, 2);
  assert.equal(boundaryOf("work", "work", [], 4).nextLevel, 4);
});

test("a claim blocks the next level when a flag blocks from it or below", () => {
  const b = boundaryOf("work", "work", [claim("untested", "devbook", "no test linked"), claim("unrun", "devbook", "no run"), claim("vacuous", "devbook", "vacuous"), claim("clean")], 2);
  assert.deepEqual(titles(b.claims.filter(b.blocks)), ["untested", "unrun"]);
  assert.equal(b.blockingCount, 2);
});

test("a flag devbook does not list blocks nothing", () => {
  assert.equal(boundaryOf("work", "work", [claim("flaky", "devbook", "flaky")], 4).blockingCount, 0);
});

test("claims are grouped under their first blocking flag in blocks-from order", () => {
  const b = boundaryOf("work", "work", [
    claim("stale", "devbook", "stale run"),
    claim("failed-and-unrun", "devbook", ["no run", "failed"]),
    claim("untested", "devbook", "no test linked"),
    claim("clean"),
    claim("also-untested", "devbook", ["name drift", "no test linked"]),
    claim("vacuous-only", "devbook", "vacuous"),
  ], 2);
  assert.deepEqual(b.groups.map((g) => [g.label, titles(g.claims)]), [
    ["no test linked", ["untested", "also-untested"]],
    ["failed", ["failed-and-unrun"]],
    ["stale run", ["stale"]],
    [NOTHING_BLOCKS, ["clean", "vacuous-only"]],
  ]);
});

test("the group of claims nothing blocks names no flag and comes last", () => {
  const b = boundaryOf("work", "work", [claim("clean"), claim("untested", "devbook", "no test linked")], 1);
  const last = b.groups.at(-1);
  assert.equal(last.flag, null);
  assert.equal(last.blocksFrom, null);
  assert.equal(last.label, "nothing blocks");
  assert.equal(b.groups[0].blocksFrom, 2);
});

test("without a trace the check flags alone count and group", () => {
  const untraced = claimOf({ ...claim("unlinked", "devbook", "no test linked"), traced: false, linkedLevels: [], rung: "unlinked" });
  const linked = claimOf({ ...claim("linked"), traced: false });
  const b = boundariesOf([untraced, linked], 1, ["devbook"])[1];
  assert.equal(b.blockingCount, 1);
  assert.deepEqual(b.groups.map((g) => g.label), ["no test linked", NOTHING_BLOCKS]);
  assert.ok(b.claims.every((c) => ["unlinked", "linked"].includes(c.rung)));
});

// ---- DevbookQualityKindLevelsTests -----------------------------------------------------------

const kindClaim = (kind, expected, ...linked) => claimOf({ path: ".domain/work/x.md", anchor: `c${n++}`, title: "claim", kind, boundary: "work", linkedLevels: linked, expectedLevels: expected, rung: "linked", traced: true });
const requirement = (...l) => kindClaim("requirement", REQUIREMENT_LEVELS, ...l);
const invariant = (...l) => kindClaim("invariant", ["unit"], ...l);
const scenario = (...l) => kindClaim("quality", ["count", "bench"], ...l);
const bar = (k) => k.segments.map((s) => [s.level, s.count, s.belowLevel, s.noTest]);

test("a requirement counts at its highest linked level, and unit alone is below its level", () => {
  const b = boundaryOf("work", "work", [requirement("unit"), requirement("unit"), requirement("seam"), requirement("unit", "e2e"), requirement()], 1);
  assert.equal(b.kindLevels.length, 1);
  const r = b.kindLevels[0];
  assert.equal(r.kind, "requirement");
  assert.deepEqual(bar(r), [["unit", 2, true, false], ["seam", 1, false, false], ["e2e", 1, false, false], ["no test", 1, false, true]]);
  assert.equal(r.total, 5);
  assert.equal(r.belowLevelCount, 2);
  assert.equal(r.noTestCount, 1);
});

test("kinds run requirement, invariant, quality, and a kind with no claim is left out", () => {
  const b = boundaryOf("work", "work", [invariant("unit"), requirement("seam")], 1);
  assert.deepEqual(b.kindLevels.map((k) => k.kind), ["requirement", "invariant"]);
});

test("an invariant proved at unit is at its level", () => {
  assert.deepEqual(bar(boundaryOf("work", "work", [invariant("unit")], 1).kindLevels[0]), [["unit", 1, false, false]]);
});

test("a quality scenario is below its level unless a count or bench measures it", () => {
  const b = boundaryOf(ARCHITECTURE.key, ARCHITECTURE.label, [scenario("e2e"), scenario("bench"), scenario("count", "unit")], 1);
  assert.equal(b.kindLevels.length, 1);
  assert.deepEqual(bar(b.kindLevels[0]), [["e2e", 1, true, false], ["count/bench", 2, false, false]]);
  assert.equal(b.kindLevels[0].belowLevelCount, 1);
});

test("a boundary with no claim draws no bar", () => {
  assert.deepEqual(boundaryOf("work", "work", [], 1).kindLevels, []);
});

// ---- DevbookQualityLadderTests ---------------------------------------------------------------

const ladderClaim = (...flags) => claimOf({ path: ".domain/work/requirements.md", anchor: `l${n++}`, title: "claim", kind: "requirement", boundary: "work", linkedLevels: ["seam"], expectedLevels: REQUIREMENT_LEVELS, flags: flagsOf(flags), traced: true });
const WORK = boundaryOf("work", "work", [ladderClaim("no test linked"), ladderClaim("no run", "failed"), ladderClaim("vacuous"), ladderClaim()], 2);

test("the ladder names four levels and marks the current one", () => {
  assert.deepEqual(ladderOf(WORK, 2).map((s) => [s.level, s.name, s.state]), [
    [1, "Foundation", "reached"], [2, "Traceable", "current"], [3, "Reviewable", "next"], [4, "Guarded", "ahead"],
  ]);
});

test("each level above the current lists the flags that block it with their counts", () => {
  const ladder = ladderOf(WORK, 2);
  assert.deepEqual(ladder[2].blockers.map((b) => [b.flag, b.blocksFrom, b.count]), [["no test linked", 2, 1], ["failed", 2, 1], ["no run", 3, 1]]);
  assert.equal(ladder[2].claimCount, 2);
  assert.deepEqual(ladder[3].blockers.map((b) => b.flag), ["no test linked", "failed", "no run", "vacuous"]);
  assert.equal(ladder[3].claimCount, 3);
});

test("a level reached lists no blocker", () => {
  for (const s of ladderOf(WORK, 2).slice(0, 2)) {
    assert.deepEqual(s.blockers, []);
    assert.equal(s.claimCount, 0);
  }
});

test("at Guarded there is no next level", () => {
  assert.deepEqual(ladderOf(WORK, 4).map((s) => s.state), ["reached", "reached", "reached", "current"]);
});

test("a repository at Foundation reads Traceable as next", () => {
  const ladder = ladderOf(WORK, 1);
  assert.equal(ladder[1].state, "next");
  assert.deepEqual(ladder[1].blockers.map((b) => b.flag), ["no test linked", "failed"]);
});

// ---- DevbookQualityLevelsTests ---------------------------------------------------------------

test("the blocks-from table is devbook's own in its order", () => {
  const expected = [["no test linked", 2], ["wrong level", 2], ["linked test missing", 2], ["skipped", 2], ["failed", 2], ["name drift", 3], ["no run", 3], ["stale run", 3], ["vacuous", 4], ["miswired", 4], ["inconclusive", 4]];
  assert.deepEqual(BLOCKS_FROM.map((e) => [e.flag, e.level]), expected);
  for (const [flag, level] of expected) assert.equal(blocksFrom(flag), level);
});

test("a flag devbook does not list blocks no level", () => {
  assert.equal(blocksFrom("flaky"), null);
});

test("the four testing levels are named as the ladder shows them", () => {
  assert.deepEqual([1, 2, 3, 4].map(levelName), ["Foundation", "Traceable", "Reviewable", "Guarded"]);
  assert.throws(() => levelName(5), RangeError);
});

test("test levels run from unit to e2e and quality is measured by count or bench", () => {
  assert.deepEqual(TEST_LEVELS, ["unit", "seam", "integration", "e2e"]);
  assert.deepEqual(QUALITY_LEVELS, ["count", "bench"]);
});

test("a claim is expected at the levels its folder and kind imply", () => {
  assert.deepEqual(expectedLevels("domain", "requirement"), ["seam", "integration", "e2e"]);
  assert.deepEqual(expectedLevels("domain", "invariant"), ["unit"]);
  assert.deepEqual(expectedLevels("arc42", "quality"), ["count", "bench"]);
});

test("a flag is an error from the level it blocks and a warning below it", () => {
  assert.equal(severity("no run", 2), "warning");
  assert.equal(severity("no run", 3), "error");
  assert.equal(severity("flaky", 4), "warning");
});

const plain = (flags) => flags.map((f) => ({ flag: f.flag, severity: f.severity }));

test("a claim with no link and no journey has no test linked", () => {
  assert.deepEqual(plain(checkFlags([], 0, REQUIREMENT_LEVELS, 2)), [{ flag: "no test linked", severity: "error" }]);
});

test("a requirement linked only at unit is at the wrong level", () => {
  assert.deepEqual(plain(checkFlags(["unit"], 0, REQUIREMENT_LEVELS, 1)), [{ flag: "wrong level", severity: "warning" }]);
});

test("a quality scenario is held to no level, so the check flags none of its links", () => {
  const expected = checkExpected("arc42", "quality");
  assert.deepEqual(expected, []);
  assert.deepEqual(checkFlags([], 0, expected, 2), []);
  assert.deepEqual(checkFlags(["integration"], 0, expected, 2), []);
  assert.deepEqual(expectedLevels("arc42", "quality"), ["count", "bench"]);
});

test("a Proved by journey counts as e2e", () => {
  assert.deepEqual(checkFlags(["unit"], 1, REQUIREMENT_LEVELS, 1), []);
  assert.deepEqual(checkFlags([], 1, REQUIREMENT_LEVELS, 1), []);
});

test("the run flags passed through take the severity of the testing level", () => {
  assert.deepEqual(plain(checkFlags(["seam"], 1, REQUIREMENT_LEVELS, 3, ["no run", "stale run"])), [{ flag: "no run", severity: "error" }, { flag: "stale run", severity: "error" }]);
});

// ---- DevbookQualityShapeTests ----------------------------------------------------------------

const shapeClaim = (...linked) => claimOf({ path: ".domain/work/requirements.md", anchor: `s${n++}`, title: "claim", kind: "requirement", boundary: "work", linkedLevels: linked, expectedLevels: REQUIREMENT_LEVELS, traced: true });
const shape = (...claims) => shapeOf(boundaryOf("work", "work", claims, 1)).kind;

test("every linked claim proved by unit alone is unit-only", () => {
  assert.equal(shape(shapeClaim("unit"), shapeClaim("unit"), shapeClaim()), "unit-only");
});

test("more than half the linked claims reaching e2e at most is an ice-cream cone", () => {
  assert.equal(shape(shapeClaim("e2e"), shapeClaim("e2e"), shapeClaim("integration")), "ice-cream-cone");
});

test("exactly half reaching e2e is no ice-cream cone", () => {
  assert.notEqual(shape(shapeClaim("e2e"), shapeClaim("integration")), "ice-cream-cone");
});

test("units and e2e with nothing at the seam is an hourglass", () => {
  assert.equal(shape(shapeClaim("unit"), shapeClaim("unit"), shapeClaim("e2e"), shapeClaim("integration")), "hourglass");
});

test("a quarter of the linked claims proved at more than one level is repeat proof", () => {
  assert.equal(shape(shapeClaim("seam", "integration"), shapeClaim("seam"), shapeClaim("seam"), shapeClaim("integration")), "repeat-proof");
});

test("a suite with no pattern or no link has no shape", () => {
  assert.equal(shape(shapeClaim("seam"), shapeClaim("integration"), shapeClaim("seam")), "none");
  assert.equal(shape(shapeClaim(), shapeClaim()), "none");
  assert.equal(shape(), "none");
});

test("an ice-cream cone wins over an hourglass and repeat proof", () => {
  assert.equal(shape(shapeClaim("unit", "e2e"), shapeClaim("e2e"), shapeClaim("unit")), "ice-cream-cone");
});

test("every shape explains itself in one sentence", () => {
  for (const s of Object.values(SHAPES)) {
    assert.ok(s.name.trim());
    assert.ok(s.explanation.endsWith("."));
  }
  assert.match(SHAPES["repeat-proof"].explanation, /keep the lowest/i);
});

// ---- DevbookQualityViewTests (the reading; drawing is quality-proof-pane.js) -----------------

const DOCUMENT = ".devbook/domain/orders/requirements.md";
const BODY = `# Requirements

## Checkout

\`\`\`meta
type: requirements
\`\`\`

### Requirement: Guest pays

\`\`\`meta
type: requirement
tests: [seam:dotnet:Orders.Tests.CheckoutTests.Guest_pays]
\`\`\`

The system SHALL let a guest pay.

#### Scenario: A guest at the till

Proved by: scenarios.md#pay

### Requirement: Invoice follows payment

\`\`\`meta
type: requirement
\`\`\`

The system SHALL send the invoice after payment.

### Requirement: Refund returns the money

\`\`\`meta
type: requirement
tests: [unit:dotnet:Orders.Tests.RefundTests.Refund_returns_the_money]
\`\`\`

The system SHALL return the money on a refund.
`;
const TRACE = JSON.stringify({
  version: 1, branch: "main", commit: "3f9c2e1aa0b", ranAt: "2026-12-06T10:00:00Z", depth: "full", testingLevel: 1,
  rows: [
    { chapter: ".devbook/domain/orders/requirements.md#requirement-guest-pays", kind: "requirement", expected: ["seam", "integration", "e2e"], linked: ["seam", "e2e"], result: "passed", proof: "PROVEN", flags: [] },
    { chapter: ".devbook/domain/orders/requirements.md#requirement-invoice-follows-payment", kind: "requirement", expected: ["seam", "integration", "e2e"], linked: [], result: null, proof: null, flags: [{ flag: "no test linked", severity: "warning" }] },
    { chapter: ".devbook/domain/orders/requirements.md#requirement-refund-returns-the-money", kind: "requirement", expected: ["seam", "integration", "e2e"], linked: ["unit"], result: "passed", proof: null, flags: [{ flag: "wrong level", severity: "warning" }, { flag: "no run", severity: "warning" }] },
  ],
});
const CONTEXTS = [{ key: "orders", label: "Orders" }, { key: "billing", label: "Billing" }];
const traced = () => proofReadingOf({ trace: parseTrace(TRACE), chapters: [{ path: DOCUMENT, markdown: BODY }], contexts: CONTEXTS });

test("the menu lists Architecture first, then each context with its blocking count, and opens on the first with a claim", () => {
  const r = traced();
  assert.deepEqual(r.boundaries.map((b) => [b.key, b.label, b.blockingCount]), [["architecture", "Architecture", 0], ["orders", "Orders", 2], ["billing", "Billing", 0]]);
  assert.equal(r.opening, "orders");
  assert.equal(proofReadingOf({ contexts: CONTEXTS }).opening, "architecture");
});

test("a boundary opens on its blocking count, kinds by level, shape and ladder", () => {
  const r = traced();
  const orders = r.boundaries[1];
  assert.equal(headlineOf(orders), "2 claims block L2 Traceable");
  const segments = orders.kindLevels[0].segments;
  assert.equal(segments.filter((s) => s.belowLevel).length, 1);
  assert.equal(segments.filter((s) => s.noTest).length, 1);
  assert.equal(segments.find((s) => s.belowLevel).level, "unit");
  assert.ok(shapeOf(orders).name);
  const ladder = ladderOf(orders, r.testingLevel);
  assert.deepEqual(ladder.map((s) => s.state), ["current", "next", "ahead", "ahead"]);
  assert.deepEqual(ladder[1].blockers.map((b) => `${b.flag} (${b.count})`), ["no test linked (1)", "wrong level (1)"]);
  assert.equal(r.sourceLine.split(" · ")[0], "Proof from evidence/main");
  assert.match(r.sourceLine, /^Proof from evidence\/main · trace of 3f9c2e1, run \d+ Dec 2026 · testing level 1$/);
  assert.equal(headlineOf(boundaryOf("x", "x", [], 4)), "0 claims block L4 Guarded, the repository's level");
});

test("claims are grouped by their first blocking flag, each row with its parts and level-tagged flags", () => {
  const orders = traced().boundaries[1];
  assert.deepEqual(orders.groups.map((g) => g.flag ?? "none"), ["no test linked", "wrong level", "none"]);
  const refund = orders.groups[1].claims[0];
  assert.equal(refund.kind, "requirement");
  assert.equal(refund.title, "Refund returns the money");
  assert.deepEqual(refund.levels, ["unit"]);
  assert.equal(refund.isBelowLevel, true);
  assert.equal(proofMarkOf(refund.row).rung, "passed");
  assert.deepEqual(refund.flags.map(flagLabel), ["L2 · wrong level", "L3 · no run"]);
  assert.equal(refund.path, DOCUMENT);
  assert.equal(refund.anchor, "requirement-refund-returns-the-money");
});

test("without a trace the claims keep their links and check flags and show no proof mark", () => {
  const r = proofReadingOf({ trace: null, chapters: [{ path: DOCUMENT, markdown: BODY }], contexts: CONTEXTS });
  assert.ok(r.sourceLine.startsWith("No trace on evidence/main"));
  const claims = r.boundaries[1].claims;
  assert.equal(claims.length, 3);
  assert.equal(r.rows.size, 0);
  assert.ok(claims.every((c) => !c.traced && c.row === null));
  assert.deepEqual(claims.map((c) => (c.isLinked ? "linked" : "no test")).sort(), ["linked", "linked", "no test"]);
  const flags = claims.flatMap((c) => c.flags.map(flagLabel));
  assert.ok(flags.includes("L2 · no test linked"));
  assert.ok(flags.includes("L2 · wrong level"));
  // The journey under Guest pays counts as e2e.
  assert.deepEqual(claims[0].levels, ["seam", "e2e"]);
});

test("a claim opens its chapter at its heading", () => {
  const invoice = traced().boundaries[1].claims.find((c) => c.title === "Invoice follows payment");
  assert.equal(invoice.path, ".devbook/domain/orders/requirements.md");
  assert.equal(invoice.anchor, "requirement-invoice-follows-payment");
  assert.equal(invoice.address, ".domain/orders/requirements.md#requirement-invoice-follows-payment");
});

test("a rule row whose chapter was not read is a claim titled from its anchor", () => {
  const r = proofReadingOf({ trace: parseTrace(TRACE), contexts: CONTEXTS });
  assert.deepEqual(titles(r.boundaries[1].claims), ["Guest pays", "Invoice follows payment", "Refund returns the money"]);
});

test("the trace reader refuses what it cannot read and the store's pick prefers the default branch's latest run", () => {
  assert.equal(parseTrace(""), null);
  assert.equal(parseTrace("{"), null);
  assert.equal(parseTrace(JSON.stringify({ version: 2, rows: [] })), null);
  assert.equal(parseTrace(JSON.stringify({ version: 1 })), null);
  const t = parseTrace(JSON.stringify({ version: 1, rows: [{ kind: "requirement" }, { chapter: "a.md#x", flags: ["flaky", { flag: "failed", severity: "error" }, {}] }] }));
  assert.equal(t.rows.length, 1);
  assert.deepEqual(t.rows[0].flags.map((f) => [f.flag, f.blocks]), [["flaky", false], ["failed", true]]);
  assert.equal(t.testingLevel, 1);
  const at = (branch, ranAt) => parseTrace(JSON.stringify({ version: 1, branch, ranAt, rows: [] }));
  const older = at("main", "2026-01-01T00:00:00Z");
  const newer = at("main", "2026-02-01T00:00:00Z");
  assert.equal(pickTrace([older, at("feature", "2026-03-01T00:00:00Z"), newer]), newer);
  const unnamed = at(null, "2026-01-01T00:00:00Z");
  assert.equal(pickTrace([unnamed, at("feature", "2026-03-01T00:00:00Z")]), unnamed);
  assert.equal(pickTrace([]), null);
  assert.deepEqual(traceFilesOf("3662c3ffc/trace.json\n3662c3ffc/manifest.json\ntrace.json\n"), ["3662c3ffc/trace.json", "trace.json"]);
  assert.equal(sourceLineOf(null, 2), "No trace on evidence/main · ran, passed and proven show once a run publishes one · testing level 2");
});

test("the proof mark climbs linked, ran, passed, proven", () => {
  assert.equal(proofMarkOf({ result: "passed", proof: "PROVEN", linked: ["unit"] }).rung, "proven");
  assert.equal(proofMarkOf({ result: "failed", linked: ["unit"] }).slug, "failed");
  const skipped = proofMarkOf({ result: "skipped", linked: ["e2e"] });
  assert.deepEqual([skipped.rung, skipped.slug], ["linked", "skipped"]);
  assert.equal(proofMarkOf({ result: null, linked: [] }).rung, "unlinked");
  assert.deepEqual(proofMarkOf({ result: "passed", linked: ["unit"] }).words.map((w) => w.reached), [true, true, true, false]);
});

test("rule documents are the domain requirements and invariants files and arc42's quality chapter", () => {
  assert.deepEqual(ruleDocumentsOf([
    ".devbook/domain/work/requirements.task.md", ".devbook/domain/work/domain.plan.invariants.md", ".devbook/domain/work/features.md",
    ".devbook/arc42/10-quality-requirements.md", ".devbook/arc42/adr/0001-x.md", ".devbook/design/accessibility.md",
  ].join("\n")), [".devbook/domain/work/requirements.task.md", ".devbook/domain/work/domain.plan.invariants.md", ".devbook/arc42/10-quality-requirements.md"]);
});

test("an arc42 quality scenario measured by a count is an Architecture claim", () => {
  const md = "# Quality\n\n## Q1 Fast start\n\n```meta\ntests: [bench:dotnet:Perf.Start]\n```\n\n## Q2 Untested\n\nNo meta.\n";
  const r = proofReadingOf({ chapters: [{ path: ".devbook/arc42/10-quality-requirements.md", markdown: md }] });
  assert.deepEqual(r.boundaries[0].claims.map((c) => [c.title, c.kind, c.segment, c.flags.length]), [["Q1 Fast start", "quality", "count/bench", 0]]);
});

test("the testing level comes from the config's policy when no trace names one", () => {
  assert.equal(configuredTestingLevel('{ "policy": { "testing.level": 3 } }'), 3);
  assert.equal(configuredTestingLevel('{ "policy": { "testing": { "level": 2, }, } }'), 2);
  assert.equal(configuredTestingLevel("not json"), 1);
  assert.equal(configuredTestingLevel(null), 1);
  assert.equal(proofReadingOf({ testingLevel: 3 }).testingLevel, 3);
  assert.equal(proofReadingOf({ testingLevel: 9 }).testingLevel, 4);
});

test("journey runs without a trace are read from the default branch's newest run folder", () => {
  const listing = ["old/journeys/a/run.json", "new/journeys/a/run.json", "new/journeys/b/run.json", "side/journeys/a/run.json", "none/manifest.json"].join("\n");
  assert.deepEqual(runFoldersOf(listing), ["old", "new", "side"]);
  const at = (folder, branch, ranAt) => ({ folder, text: JSON.stringify({ branch, ranAt, commit: `${folder}456789abc` }) });
  assert.deepEqual(pickRunFolder([at("old", "main", "2026-12-01T00:00:00Z"), at("new", "main", "2026-12-20T00:00:00Z"), at("side", "topic", "2026-12-22T00:00:00Z")]), { folder: "new", commit: "new4567" });
  assert.deepEqual(pickRunFolder([{ folder: "051a37c50", text: null }]), { folder: "051a37c50", commit: "051a37c" });
  assert.equal(pickRunFolder([]), null);
});

// herdr stops a script turn that runs too long, without an exception and without its finally.
test("a reading in slices hands over each rule document, then what they add up to, as its own piece of work", async () => {
  const chapters = [
    { path: DOCUMENT, markdown: BODY },
    { path: ".devbook/arc42/10-quality-requirements.md", markdown: "# Quality\n" },
    { path: "README.md", markdown: "no rule document" },
  ];
  const input = { trace: parseTrace(TRACE), chapters, contexts: CONTEXTS };
  const pieces = [];
  const sliced = await proofReadingInSlices(input, async (items, work) => {
    const out = [];
    for (const item of items) { await null; pieces.push(item.path ?? "reading"); out.push(work(item)); }
    return out;
  });
  assert.deepEqual(pieces, [".devbook/arc42/10-quality-requirements.md", DOCUMENT, "reading"]);
  const shape = (r) => JSON.stringify([r.boundaries, r.testingLevel, r.traced, [...r.rows], r.sourceLine, r.opening]);
  assert.equal(shape(sliced), shape(proofReadingOf(input)));
});

test("a reading takes the contexts that arrive after it without reading a document again", () => {
  const input = { trace: parseTrace(TRACE), chapters: [{ path: DOCUMENT, markdown: BODY }] };
  const late = withContexts(proofReadingOf(input), CONTEXTS);
  const whole = proofReadingOf({ ...input, contexts: CONTEXTS });
  assert.equal(JSON.stringify(late.boundaries), JSON.stringify(whole.boundaries));
  assert.equal(late.opening, whole.opening);
  assert.equal(late.rows.size, whole.rows.size);
});

test("a read under way is not begun twice, and one stopped mid-way is", () => {
  const begun = beginProofRead(null, "/a", 1_000, 500);
  assert.equal(begun.loadingSince, 1_000);
  assert.equal(begun.reason, null);
  assert.equal(beginProofRead(begun, "/a", 1_499, 500), null);
  assert.equal(proofReadDue(begun, "/a", 1_499, 500), false);

  assert.equal(proofReadDue(begun, "/a", 1_500, 500), true);
  const again = beginProofRead(begun, "/a", 1_500, 500);
  assert.equal(again.loadingSince, 1_500);
  assert.match(again.reason, /stopped before it finished/);
});

test("a finished read keeps its reading and boundary while the same checkout is read again", () => {
  const done = { root: "/a", reading: { boundaries: [] }, selected: "work", reason: "No trace", pickOpen: true, loadingSince: null };
  assert.equal(proofReadDue(done, "/a", 9_000, 500), false);
  const again = beginProofRead(done, "/a", 9_000, 500);
  assert.deepEqual(again, { ...done, reason: null, pickOpen: false, loadingSince: 9_000 });
});

test("another checkout's proof is due at once and keeps nothing of the last one", () => {
  const busy = beginProofRead({ root: "/a", reading: {}, selected: "work", loadingSince: null }, "/a", 1_000, 500);
  assert.equal(proofReadDue(busy, "/b", 1_001, 500), true);
  assert.deepEqual(beginProofRead(busy, "/b", 1_001, 500), { root: "/b", reading: null, selected: null, reason: null, pickOpen: false, loadingSince: 1_001 });
});
