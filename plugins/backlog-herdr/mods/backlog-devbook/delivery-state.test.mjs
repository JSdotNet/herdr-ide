// node --test delivery-state.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  ORDER, STATES, canonicalPath, chapterDelivery, chapterKey, deliveryContext, enforcedPlace, rulesOf, stateOf, tally, verdictsOf,
} from "./delivery-state.js";

const REPO = "JSdotNet/Backlog";
const PATH = ".devbook/domain/work/requirements.task.md";

const REQUIREMENTS = `# Task

\`\`\`meta
type: requirements
\`\`\`

## My Day

\`\`\`meta
type: requirements
\`\`\`

### Requirement: Today is one open list

\`\`\`meta
type: requirement
tests: [unit:dotnet:A.B]
\`\`\`

The phone's Today SHALL show one list.

#### Scenario: Two timed tasks

- **Given** a day

### Requirement: A tick on the phone is the desktop's tick

\`\`\`meta
type: requirement
\`\`\`

The system SHALL write a phone tick the way the desktop does.

### Requirement: Focus counts down

\`\`\`meta
type: requirement
tests: []
\`\`\`

Focus SHALL count down.

## Plans view

### Requirement: Plans group by tag

\`\`\`meta
type: requirement
tests: unit:dotnet:C.D
\`\`\`

The pane SHALL group by plan.
`;

const INVARIANTS = `# Invariants

## Task

#### Invariant: A new task starts in draft

\`\`\`meta
type: invariant
tests: unit:dotnet:X.Y
\`\`\`

A task starts at \`draft\`.

Enforced at: constructor

#### Invariant: A title is never blank

A title is trimmed.

Enforced at: \`open\`

#### Invariant: Sub-items keep their order

Order holds.

**Enforced at:** \`TaskItem.Reorder\`.

#### Invariant: No place yet

Nothing says where.
`;

const verdictsFile = (rows) => JSON.stringify(rows.map((r) => ({
  repository: REPO, chapterPath: ".domain/work/requirements.task.md", anchor: "", verdict: "aligned",
  unit: ".domain/work/requirements.task.md", recordedAt: "2026-12-01T10:00:00+00:00", ...r,
})));

test("one four-colour scale, in the order the tab lists it", () => {
  assert.deepEqual(ORDER, ["built", "building", "planned", "drift"]);
  assert.deepEqual(ORDER.map((s) => [STATES[s].label, STATES[s].colour]), [
    ["Built", "#72C086"], ["Building", "#7FD1C1"], ["Planned", "#8595AD"], ["Drift", "#F0A868"],
  ]);
});

test("a chapter path keys the way DevbookChapterKey.Canonical keys a devbook-layout path", () => {
  assert.equal(canonicalPath(".devbook/domain/work/requirements.task.md"), ".domain/work/requirements.task.md");
  assert.equal(canonicalPath("./.devbook\\arc42\\adr\\0001.md#context"), ".arc42/adr/0001.md");
  assert.equal(canonicalPath("/.devbook/AI/agents.md"), ".ai/agents.md");
  assert.equal(canonicalPath(".domain/work/context.md"), ".domain/work/context.md");
  assert.equal(canonicalPath(".devbook/scenarios/profiles.json"), ".devbook/scenarios/profiles.json");
  assert.equal(canonicalPath("devbook/tech/desktop.md"), ".tech/desktop.md");
  assert.equal(canonicalPath("domain/work/context.md"), ".domain/work/context.md");
  assert.equal(canonicalPath(".agent/rules/naming.md"), ".agents/rules/naming.md");
  assert.equal(canonicalPath(".arc42-old/x.md"), ".arc42-old/x.md");
  assert.equal(canonicalPath(".devbook/domain"), ".devbook/domain");
  assert.deepEqual(chapterKey(".devbook/domain/work/requirements.task.md#My-Day "), { path: ".domain/work/requirements.task.md", anchor: "my-day" });
});

test("verdicts: this repository's rows only, the latest per chapter, drift for code-ahead, spec-ahead and conflict", () => {
  const text = verdictsFile([
    { anchor: "requirement-focus-counts-down", verdict: "aligned", recordedAt: "2026-12-01T10:00:00+00:00" },
    { anchor: "requirement-focus-counts-down", verdict: "code-ahead", recordedAt: "2026-12-05T10:00:00+00:00" },
    { anchor: "my-day", verdict: "conflict", recordedAt: "2026-12-04T10:00:00+00:00" },
    { anchor: "my-day", verdict: "aligned", recordedAt: "2026-12-02T10:00:00+00:00" },
    { anchor: "plans-view", verdict: "unresolved" },
    { repository: "other/repo", anchor: "requirement-plans-group-by-tag", verdict: "spec-ahead" },
  ]);
  const verdicts = verdictsOf(text, "jsdotnet/backlog");
  const ctx = deliveryContext({ verdicts });
  assert.equal(ctx.verdict(PATH, "requirement-focus-counts-down").verdict, "code-ahead");
  assert.equal(ctx.verdict(PATH, "requirement-focus-counts-down").drift, true);
  assert.equal(ctx.verdict(PATH, "my-day").verdict, "conflict");
  assert.equal(ctx.verdict(PATH, "plans-view").drift, false);
  assert.equal(ctx.verdict(PATH, "requirement-plans-group-by-tag"), null);
  assert.equal(verdictsOf(verdictsFile([{ verdict: "spec-ahead" }]), REPO).get(".domain/work/requirements.task.md#").drift, true);
});

test("a missing, unreadable or foreign verdicts file gives no verdicts", () => {
  assert.equal(verdictsOf(null, REPO).size, 0);
  assert.equal(verdictsOf("", REPO).size, 0);
  assert.equal(verdictsOf("{not json", REPO).size, 0);
  assert.equal(verdictsOf("{}", REPO).size, 0);
  assert.equal(verdictsOf(verdictsFile([{ verdict: "conflict" }]), "").size, 0);
});

test("a requirement is built when its meta lists tests", () => {
  const rules = rulesOf(REQUIREMENTS);
  assert.deepEqual(rules.map((r) => [r.kind, r.title, r.anchor, r.built]), [
    ["requirement", "Today is one open list", "requirement-today-is-one-open-list", true],
    ["requirement", "A tick on the phone is the desktop's tick", "requirement-a-tick-on-the-phone-is-the-desktops-tick", false],
    ["requirement", "Focus counts down", "requirement-focus-counts-down", false],
    ["requirement", "Plans group by tag", "requirement-plans-group-by-tag", true],
  ]);
});

test("an invariant is built when Enforced at names a place, not open", () => {
  assert.deepEqual(rulesOf(INVARIANTS).map((r) => [r.title, r.enforcedAt, r.built]), [
    ["A new task starts in draft", "constructor", true],
    ["A title is never blank", "`open`", false],
    ["Sub-items keep their order", "`TaskItem.Reorder`.", true],
    ["No place yet", null, false],
  ]);
  assert.equal(enforcedPlace("Open."), null);
  assert.equal(enforcedPlace("`DevbookSubjectStateRules.Next`"), "DevbookSubjectStateRules.Next");
});

test("building: an open session's entry names it, or the branch changes its file", () => {
  const tick = rulesOf(REQUIREMENTS)[1];
  const entries = [
    { status: "in_progress", devbookReferences: [`${PATH}#requirement-a-tick-on-the-phone-is-the-desktops-tick`, "#brain:notes/x.md"] },
    { status: "done", devbookReferences: [`${PATH}#requirement-focus-counts-down`] },
    { status: "archived", devbookReferences: [`${PATH}#requirement-focus-counts-down`] },
  ];
  const focus = rulesOf(REQUIREMENTS)[2];
  assert.equal(stateOf(PATH, tick, deliveryContext({ entries })), "building");
  assert.equal(stateOf(PATH, focus, deliveryContext({ entries })), "planned");
  // An entry whose status its session never read, or read as ready, is still worked on.
  for (const status of [null, "ready", "draft"]) {
    assert.equal(stateOf(PATH, focus, deliveryContext({ entries: [{ status, devbookReferences: [`${PATH}#requirement-focus-counts-down`] }] })), "building");
  }
  assert.equal(stateOf(PATH, focus, deliveryContext({ changedFiles: [".devbook/domain/work/requirements.task.md"] })), "building");
  assert.equal(stateOf(PATH, focus, deliveryContext({ changedFiles: [".devbook/domain/work/features.task.md"] })), "planned");
});

test("a reference to a heading over a rule, or to its file, names the rule", () => {
  const [, tick, focus, plans] = rulesOf(REQUIREMENTS);
  assert.deepEqual(focus.within, ["", "task", "my-day"]);
  const section = deliveryContext({ entries: [{ status: "in_progress", devbookReferences: [`${PATH}#my-day`] }] });
  assert.deepEqual([tick, focus, plans].map((r) => stateOf(PATH, r, section)), ["building", "building", "built"]);
  const chapter = chapterDelivery(PATH, REQUIREMENTS, section);
  assert.equal(chapter.state, "building");
  assert.equal(chapter.counts.building, 2);
  assert.equal(chapter.sections.find((s) => s.anchor === "my-day").state, "building");
  const file = deliveryContext({ entries: [{ status: "in_progress", devbookReferences: [PATH] }] });
  assert.equal(stateOf(PATH, focus, file), "building");
});

test("drift outranks built, and built outranks building", () => {
  const [today] = rulesOf(REQUIREMENTS);
  const entries = [{ status: "in-progress", devbookReferences: [`${PATH}#requirement-today-is-one-open-list`] }];
  assert.equal(stateOf(PATH, today, deliveryContext({ entries })), "built");
  const verdicts = verdictsOf(verdictsFile([{ anchor: "requirement-today-is-one-open-list", verdict: "spec-ahead" }]), REPO);
  assert.equal(stateOf(PATH, today, deliveryContext({ entries, verdicts })), "drift");
});

test("a chapter rolls its requirements up per section and as built / building / total", () => {
  const entries = [{ status: "in_progress", devbookReferences: [`${PATH}#requirement-a-tick-on-the-phone-is-the-desktops-tick`] }];
  const chapter = chapterDelivery(PATH, REQUIREMENTS, deliveryContext({ entries }));
  assert.deepEqual(chapter.counts, { built: 2, building: 1, planned: 1, drift: 0, total: 4 });
  assert.equal(chapter.state, "building");
  assert.deepEqual(chapter.sections.map((s) => [s.text, s.state, s.counts.built, s.counts.building, s.counts.total]), [
    ["Task", "building", 2, 1, 4],
    ["My Day", "building", 1, 1, 3],
    ["Plans view", "built", 1, 0, 1],
  ]);
  assert.equal(chapterDelivery(PATH, REQUIREMENTS).state, "planned");
});

test("a chapter drifts when any verdict in it does; it is built when every rule is", () => {
  const verdicts = verdictsOf(verdictsFile([{ anchor: "my-day", verdict: "conflict" }]), REPO);
  const chapter = chapterDelivery(PATH, REQUIREMENTS, deliveryContext({ verdicts }));
  assert.equal(chapter.state, "drift");
  assert.equal(chapter.sections.find((s) => s.anchor === "my-day").state, "drift");
  assert.equal(chapter.sections.find((s) => s.anchor === "plans-view").state, "built");
  assert.equal(chapterDelivery(".devbook/domain/work/domain.task.invariants.md", INVARIANTS).counts.built, 2);
});

test("the file's own verdict is the level-1 heading's, as DevbookSyncAdornment draws it", () => {
  const verdicts = verdictsOf(verdictsFile([{ anchor: "", verdict: "conflict" }]), REPO);
  const chapter = chapterDelivery(PATH, REQUIREMENTS, deliveryContext({ verdicts }));
  assert.equal(chapter.state, "drift");
  assert.equal(chapter.sections.find((s) => s.anchor === "task").state, "drift");
  assert.equal(chapter.sections.find((s) => s.anchor === "my-day").state, "planned");
});

test("a chapter with no rules is building when referenced or changed, else planned", () => {
  const path = ".devbook/domain/work/context.md";
  const md = "# Work\n\n## Structure\n\nProse.\n";
  assert.equal(chapterDelivery(path, md).state, "planned");
  assert.equal(chapterDelivery(path, md, deliveryContext({ changedFiles: [path] })).state, "building");
  assert.equal(chapterDelivery(path, md, deliveryContext({ entries: [{ status: "in_progress", devbookReferences: [path] }] })).state, "building");
  assert.deepEqual(chapterDelivery(path, md).counts, tally([]));
});

test("the Task requirements file: built is the requirements whose meta lists tests, out of every requirement", () => {
  const file = fileURLToPath(new URL("../../../../.devbook/domain/work/requirements.task.md", import.meta.url));
  const md = readFileSync(file, "utf8");
  const total = md.match(/^### Requirement/gm).length;
  const withTests = md.match(/^tests:/gm).length;
  const chapter = chapterDelivery(PATH, md);
  assert.equal(chapter.counts.total, total);
  assert.equal(chapter.counts.built, withTests);
  assert.equal(chapter.counts.planned, total - withTests);
});
