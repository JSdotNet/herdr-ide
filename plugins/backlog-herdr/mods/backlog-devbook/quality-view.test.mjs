// node --test quality-view.test.mjs — the quality-scenario table read as the Quality artboard.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { STATES, caveatOf, isQualityChapter, journeysOf, qualityViewOf, testReferencesOf } from "./quality-view.js";
import { chapterOf } from "./devbook-source.js";

const PATH = ".devbook/arc42/10-quality-requirements.md";
// Built in two parts, so this test file is never itself a test reference to Backlog's chapter.
const CHAPTER = ["10-quality", "requirements"].join("-");

const chapter = ({ meta = [], tests = null, after = [] } = {}) => [
  "# 10. Quality Requirements",
  "",
  "```meta",
  ...meta,
  "```",
  "",
  "The target values are indicative and need validation against real usage.",
  "",
  "## Quality Scenarios",
  "",
  "```meta",
  ...(tests ? [`tests: [${tests.join(", ")}]`] : []),
  "```",
  "",
  "| # | Quality attribute | Scenario | Target |",
  "|---|---|---|---|",
  "| Q1 | **Availability (offline)** | Network is unavailable. | All core workflows succeed with no cloud calls. |",
  "| Q8 | **Search performance** | Full-text search on the desktop. | Returns from the local devbook SQLite database with no cloud round-trip. |",
  "| Q9 | **Portability** | Same data at every scope. | The dot-folder contract (`.inbox/`) resolves consistently. |",
  "",
  ...after,
].join("\n");

const view = (markdown, facts) => qualityViewOf(chapterOf(PATH, markdown), markdown, facts);

test("a chapter of the quality area with a Quality Scenarios table is a quality chapter; another is not", () => {
  assert.equal(isQualityChapter(chapterOf(PATH, chapter())), true);
  assert.equal(isQualityChapter(chapterOf(".devbook/arc42/09-architecture-decisions.md", chapter())), false);
  assert.equal(isQualityChapter(chapterOf(PATH, "# 10. Quality Requirements\n\n## Quality Tree\n\nText.")), false);
  assert.equal(isQualityChapter(null), false);
});

test("the opening caveat is the text between the title's meta and the first section", () => {
  assert.equal(caveatOf(chapter()), "The target values are indicative and need validation against real usage.");
  assert.equal(caveatOf("# Title\n\n## Section\n\nText."), "");
});

test("one card per table row: id, plain attribute, scenario and target, unproved with no evidence", () => {
  const v = view(chapter());
  assert.deepEqual(v.cards.map((c) => c.id), ["Q1", "Q8", "Q9"]);
  const q1 = v.cards[0];
  assert.equal(q1.attribute, "Availability (offline)");
  assert.equal(q1.scenario, "Network is unavailable.");
  assert.equal(q1.target, "All core workflows succeed with no cloud calls.");
  assert.equal(q1.state, "unproved");
  assert.equal(q1.colour, "#8595AD");
  assert.deepEqual(q1.evidence, []);
  assert.equal(v.cards[2].target, "The dot-folder contract (.inbox/) resolves consistently.");
  assert.deepEqual(v.counts, { proved: 0, unproved: 3 });
  assert.equal(v.caveat, "The target values are indicative and need validation against real usage.");
});

test("the columns are found by their header words, each taken once, an exact name first", () => {
  const table = (header) => [
    "# 10. Quality", "", "## Quality Scenarios", "", header, "|---|---|---|---|---|", "| Q1 | **Speed** | A user searches. | Results shown. | Under 200 ms. |",
  ].join("\n");
  const goal = view(table("| ID | Quality goal | Stimulus | Response | Response measure |")).cards[0];
  assert.deepEqual({ ...goal, evidence: undefined, notes: undefined, state: undefined, label: undefined, colour: undefined, anchor: undefined },
    { id: "Q1", attribute: "Speed", scenario: "A user searches.", target: "Under 200 ms.", evidence: undefined, notes: undefined, state: undefined, label: undefined, colour: undefined, anchor: undefined });
});

test("there are two states only, proved and unproved", () => {
  assert.deepEqual(Object.keys(STATES), ["proved", "unproved"]);
  assert.equal(STATES.proved.colour, "#72C086");
  assert.equal(STATES.unproved.colour, "#8595AD");
});

test("a tests: entry that names the id proves that scenario alone, and is its evidence", () => {
  const v = view(chapter({ tests: ["integration:dotnet:Backlog.Tests.DevbookBuilderParityTests#Q8"] }));
  const q8 = v.cards.find((c) => c.id === "Q8");
  assert.equal(q8.state, "proved");
  assert.equal(q8.colour, "#72C086");
  assert.deepEqual(q8.evidence, [{ kind: "tests", text: "Backlog.Tests.DevbookBuilderParityTests#Q8" }]);
  assert.equal(v.cards.find((c) => c.id === "Q1").state, "unproved");
  assert.deepEqual(v.counts, { proved: 1, unproved: 2 });
});

test("an id is matched whole: Q1 is not named by Q10 or Q12", () => {
  const v = view(chapter({ tests: ["unit:dotnet:Foo.Q10Tests", "unit:dotnet:Bar#Q12"] }));
  assert.equal(v.cards.find((c) => c.id === "Q1").state, "unproved");
});

test("the file's own tests: meta counts too", () => {
  const v = view(chapter({ meta: ["tests: unit:node:tools/check.test.mjs#Q9 portability"] }));
  assert.equal(v.cards.find((c) => c.id === "Q9").state, "proved");
});

test("a bullet under the table that opens with a scenario id shows inside that card, continuation lines joined", () => {
  const v = view(chapter({
    after: [
      "- **Q9:** The Brain is one folder per user outside every repository (local ADRs 0026 and",
      "  0027), so it has no per-scope copy.",
      "- **Note:** not a scenario.",
      "",
      "These scenarios should be reviewed once MVP scope is defined.",
    ],
  }));
  assert.deepEqual(v.cards.find((c) => c.id === "Q9").notes, [
    "The Brain is one folder per user outside every repository (local ADRs 0026 and 0027), so it has no per-scope copy.",
  ]);
  assert.deepEqual(v.cards.find((c) => c.id === "Q1").notes, []);
  assert.equal(v.after, "- **Note:** not a scenario.\n\nThese scenarios should be reviewed once MVP scope is defined.");
});

const JOURNEYS = [
  "# Scenarios",
  "",
  "```meta",
  "type: scenarios",
  "```",
  "",
  "## Capture while offline",
  "",
  "```meta",
  "type: scenario",
  `related: [.devbook/arc42/${CHAPTER}.md#quality-scenarios]`,
  "```",
  "",
  "Proves quality scenario Q1 on the phone.",
  "",
  "### The item is stored",
  "",
  "- **When** the phone is offline",
  "",
  "## Search a chapter",
  "",
  "```meta",
  "type: scenario",
  "related: [.devbook/domain/devbook/features.md#search]",
  "```",
  "",
  "Mentions Q8 but does not point at the quality chapter.",
].join("\n");

test("a journey related to the quality chapter names the ids its text carries; one not related names none", () => {
  const journeys = journeysOf([{ path: ".devbook/domain/work/scenarios.md", markdown: JOURNEYS }], PATH);
  assert.equal(journeys.length, 1);
  assert.equal(journeys[0].title, "Capture while offline");
  assert.equal(journeys[0].anchor, "capture-while-offline");
  const v = view(chapter(), { journeys });
  const q1 = v.cards.find((c) => c.id === "Q1");
  assert.equal(q1.state, "proved");
  assert.deepEqual(q1.evidence, [{ kind: "journey", text: "Capture while offline", path: ".devbook/domain/work/scenarios.md", anchor: "capture-while-offline" }]);
  assert.equal(v.cards.find((c) => c.id === "Q8").state, "unproved");
});

test("a test line that names the quality chapter's file is a test reference for each id on it", () => {
  const output = [
    `tests/Backlog.Search.Tests/SearchTests.cs:12:    // ${CHAPTER} Q8: answered locally`,
    `tests/e2e/offline.spec.ts:4:// ${CHAPTER}.md#quality-scenarios Q1 and Q3`,
    "tests/Other.cs:9:// quality scenario Q9, without the chapter",
    "",
  ].join("\n");
  const refs = testReferencesOf(output, PATH);
  assert.deepEqual(refs, [
    { file: "tests/Backlog.Search.Tests/SearchTests.cs", line: 12, text: `// ${CHAPTER} Q8: answered locally` },
    { file: "tests/e2e/offline.spec.ts", line: 4, text: `// ${CHAPTER}.md#quality-scenarios Q1 and Q3` },
  ]);
  const v = view(chapter(), { testRefs: refs });
  assert.deepEqual(v.cards.find((c) => c.id === "Q8").evidence, [{ kind: "test", text: "tests/Backlog.Search.Tests/SearchTests.cs:12", path: "tests/Backlog.Search.Tests/SearchTests.cs", line: 12 }]);
  assert.equal(v.cards.find((c) => c.id === "Q1").state, "proved");
  assert.equal(v.cards.find((c) => c.id === "Q9").state, "unproved");
});

test("Backlog's own chapter 10 reads as nine cards under its caveat, Q9's note inside its card", () => {
  const file = fileURLToPath(new URL(`../../../../.devbook/arc42/${CHAPTER}.md`, import.meta.url));
  const markdown = readFileSync(file, "utf8");
  const model = chapterOf(PATH, markdown);
  assert.equal(isQualityChapter(model), true);
  const v = qualityViewOf(model, markdown);
  assert.deepEqual(v.cards.map((c) => c.id), ["Q1", "Q2", "Q3", "Q4", "Q5", "Q6", "Q7", "Q8", "Q9"]);
  assert.match(v.caveat, /indicative/);
  assert.equal(v.cards[8].notes.length, 1);
  assert.match(v.cards[8].notes[0], /^The Brain is one folder per user/);
  assert.ok(v.cards.every((c) => c.attribute && c.target));
});

test("a sub-bullet indented under a scenario's bullet stays inside its card", () => {
  const v = view(chapter({
    after: [
      "- **Q1:** Offline first.",
      "  - The sync queue holds every write.",
      "- **Note:** not a scenario.",
    ],
  }));
  assert.deepEqual(v.cards.find((c) => c.id === "Q1").notes, ["Offline first. · The sync queue holds every write."]);
  assert.match(v.after, /Note/);
  assert.doesNotMatch(v.after, /sync queue/);
});

test("two rows with the same id give their cards different anchors", () => {
  const md = chapter().replace("| Q9 |", "| Q1 |");
  assert.deepEqual(view(md).cards.map((c) => c.anchor), ["q1", "q8", "q1-1"]);
});
