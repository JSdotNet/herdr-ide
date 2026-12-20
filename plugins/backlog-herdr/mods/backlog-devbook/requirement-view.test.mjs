// node --test requirement-view.test.mjs — a requirements or invariants chapter read as built,
// building and planned: the bar's counts, the sections, the rule card and its chips.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { barWidths, pickedOf, plainText, ruleKindOf, ruleViewOf } from "./requirement-view.js";
import { chapterDelivery, deliveryContext } from "./delivery-state.js";
import { chapterOf } from "./devbook-source.js";

const REQ = ".devbook/domain/work/requirements.task.md";
const INV = ".devbook/domain/work/domain.task.invariants.md";
const FEAT = ".devbook/domain/work/features.task.md";

const requirements = [
  "# Task",
  "",
  "```meta",
  "type: requirements",
  `related: [${FEAT}]`,
  "```",
  "",
  "> What the task's features guarantee.",
  "",
  "## My Day",
  "",
  "```meta",
  "type: requirements",
  `related: [${FEAT}#my-day, .devbook/arc42/adr/0032-my-day.md]`,
  "```",
  "",
  "> A carried task is defined under [My Day](domain.md#my-day).",
  "",
  "### Requirement: Today is one open list",
  "",
  "```meta",
  "type: requirement",
  "tests: [unit:dotnet:A.B.C, unit:dotnet:A.B.D]",
  "```",
  "",
  "The phone's Today SHALL show today's open My Day tasks as **one list**,",
  "with `Done today` below it.",
  "",
  "#### Scenario: Two timed tasks",
  "",
  "- **Given** two timed tasks",
  "- **When** the phone opens Today",
  "- **Then** the timed ones come first",
  "- **And** no heading shows",
  "",
  "### Requirement: A tick on the phone is the desktop's tick",
  "",
  "```meta",
  "type: requirement",
  "```",
  "",
  "The system SHALL write a phone tick the way the desktop writes it.",
  "",
  "#### Scenario: Unticking a task",
  "",
  "- **Given** a ticked task",
  "- **when** the phone unticks it",
  "  and waits",
  "- **Then** both show it open",
  "",
  "## Focus",
  "",
  "```meta",
  "type: requirements",
  "```",
  "",
  "### Requirement: Focus counts down",
  "",
  "```meta",
  "type: requirement",
  "```",
  "",
  "Focus SHALL count down to the end of the block.",
  "",
].join("\n");

const invariants = [
  "# Invariants",
  "",
  "```meta",
  "type: invariants",
  "```",
  "",
  "## Task",
  "",
  "```meta",
  "type: invariants",
  "related: [.devbook/domain/work/domain.task.md#task]",
  "```",
  "",
  "### How a task moves",
  "",
  "#### Invariant: A new task starts in draft",
  "",
  "```meta",
  "type: invariant",
  "tests: unit:dotnet:X.Y",
  "```",
  "",
  "A task created by hand starts at `draft`.",
  "",
  "Enforced at: constructor",
  "",
  "#### Invariant: Readiness is derived",
  "",
  "```meta",
  "type: invariant",
  "```",
  "",
  "Readiness is never stored.",
  "",
  "Enforced at: open",
  "",
].join("\n");

const paths = [REQ, INV, FEAT, ".devbook/domain/work/domain.task.md"];
const view = (path, md, options = {}) => ruleViewOf(chapterOf(path, md), md, { paths, ...options });

test("a requirements or invariants chapter opens as the Requirement view, any other as Markdown", () => {
  assert.equal(ruleKindOf(chapterOf(REQ, requirements)), "requirement");
  assert.equal(ruleKindOf(chapterOf(INV, invariants)), "invariant");
  assert.equal(ruleKindOf(chapterOf(FEAT, "# Features\n\n```meta\ntype: features\n```\n")), null);
  assert.equal(view(FEAT, "# Features\n"), null);
});

test("the bar counts every requirement built, building or planned, with what each means", () => {
  const entries = [{ id: "e1", title: "Phone ticks", status: "in_progress", devbookReferences: [`${REQ}#requirement-a-tick-on-the-phone-is-the-desktops-tick`] }];
  const delivery = chapterDelivery(REQ, requirements, deliveryContext({ entries }));
  const v = view(REQ, requirements, { delivery, entries });
  assert.equal(v.total, 3);
  assert.deepEqual({ built: v.counts.built, building: v.counts.building, planned: v.counts.planned }, { built: 1, building: 1, planned: 1 });
  assert.deepEqual([v.meanings.built, v.meanings.building, v.meanings.planned], ["tests linked", "open entry or branch change", "no tests yet"]);
});

test("one section per ## heading, each with its rules and built/total", () => {
  const v = view(REQ, requirements);
  assert.deepEqual(v.sections.map((s) => [s.name, s.counts.built, s.counts.total]), [["My Day", 1, 2], ["Focus", 0, 1]]);
  assert.deepEqual(v.sections[0].rules.map((r) => [r.title, r.stateLabel]), [
    ["Today is one open list", "Built"], ["A tick on the phone is the desktop's tick", "Planned"],
  ]);
});

test("a section carries the session dot when the session's entry or its changes touch it", () => {
  const byRule = view(REQ, requirements, { session: { references: [`${REQ}#requirement-focus-counts-down`] } });
  assert.deepEqual(byRule.sections.map((s) => s.mine), [false, true]);
  const bySection = view(REQ, requirements, { session: { references: [`${REQ}#my-day`, "#brain:notes/x.md#my-day"] } });
  assert.deepEqual(bySection.sections.map((s) => s.mine), [true, false]);
  const byChange = view(REQ, requirements, { session: { changed: ["requirement-focus-counts-down"] } });
  assert.deepEqual(byChange.sections.map((s) => s.mine), [false, true]);
  assert.deepEqual(view(REQ, requirements).sections.map((s) => s.mine), [false, false]);
});

test("the card holds the SHALL sentence and each scenario's Given / When / Then / And", () => {
  const [built, building] = view(REQ, requirements).sections[0].rules;
  assert.equal(built.statement, "The phone's Today SHALL show today's open My Day tasks as one list, with Done today below it.");
  assert.deepEqual(built.scenarios, [{
    title: "Two timed tasks",
    steps: [
      { keyword: "Given", text: "two timed tasks" }, { keyword: "When", text: "the phone opens Today" },
      { keyword: "Then", text: "the timed ones come first" }, { keyword: "And", text: "no heading shows" },
    ],
  }]);
  assert.deepEqual(building.scenarios[0].steps[1], { keyword: "When", text: "the phone unticks it and waits" });
});

test("the chips: the entry building it, its tests or none linked yet, and its feature", () => {
  const entries = [
    { id: "e1", title: "Phone ticks", status: "in_progress", devbookReferences: [`${REQ}#my-day`] },
    { id: "e2", title: "Elsewhere", status: "in_progress", devbookReferences: [`${REQ}#focus`, `#brain:${REQ}#my-day`] },
  ];
  const [built, planned] = view(REQ, requirements, { entries, session: { entryId: "E1" } }).sections[0].rules;
  assert.deepEqual(built.chips.map((c) => c.label), ["Entry “Phone ticks” · this session", "Tests · 2 linked", "Feature · My day"]);
  assert.equal(built.chips[0].entryId, "e1");
  assert.equal(built.chips.at(-1).path, FEAT);
  assert.deepEqual(planned.chips.map((c) => c.kind), ["entry", "tests", "feature"]);
  assert.equal(planned.chips[1].label, "Tests · none linked yet");
});

test("an entry chip is an open session's entry, or the session's own whatever its status", () => {
  const entries = [
    { id: "d1", title: "Finished", status: "done", devbookReferences: [`${REQ}#my-day`] },
    { id: "o1", title: "Elsewhere", status: "ready", devbookReferences: [`${REQ}#my-day`] },
    { id: "s1", title: "Mine", status: "done", devbookReferences: [`${REQ}#my-day`] },
  ];
  const [rule] = view(REQ, requirements, { entries, session: { entryId: "s1" } }).sections[0].rules;
  assert.deepEqual(rule.chips.filter((c) => c.kind === "entry").map((c) => c.label), ["Entry “Elsewhere” · open session", "Entry “Mine” · this session"]);
});

test("a reference to a heading between the section and its rules lights the section's dot", () => {
  const v = view(INV, invariants, { session: { references: [`${INV}#how-a-task-moves`] } });
  assert.deepEqual(v.sections.map((s) => s.mine), [true]);
});

test("an invariants page lists its Invariant rows with their Enforced at line", () => {
  const v = view(INV, invariants);
  assert.equal(v.kind, "invariant");
  assert.deepEqual(v.sections.map((s) => [s.name, s.counts.built, s.counts.total]), [["Task", 1, 2]]);
  const [enforced, open] = v.sections[0].rules;
  assert.deepEqual([enforced.title, enforced.stateLabel, enforced.enforcedAt, enforced.statement], ["A new task starts in draft", "Built", "constructor", "A task created by hand starts at draft."]);
  assert.deepEqual([open.stateLabel, open.enforcedAt], ["Planned", "open"]);
  assert.equal(v.meanings.planned, "not enforced yet");
  assert.equal(enforced.chips.at(-1).label, "DOM · domain.task § task");
});

test("the picked section falls back to the session's, then the first; a rule only once picked", () => {
  const v = view(REQ, requirements, { session: { references: [`${REQ}#focus`] } });
  assert.equal(pickedOf(v).section.name, "Focus");
  assert.equal(pickedOf(v).rule, null);
  assert.equal(pickedOf(v, { section: "my-day", rule: "requirement-today-is-one-open-list" }).rule.title, "Today is one open list");
  assert.equal(pickedOf(v, { section: "gone" }).section.name, "Focus");
  // A rule picked alone, as a claim opened from Quality, opens the section that holds it.
  assert.equal(pickedOf(v, { rule: "requirement-today-is-one-open-list" }).section.anchor, "my-day");
  assert.equal(pickedOf(v, { rule: "requirement-today-is-one-open-list" }).rule.title, "Today is one open list");
  assert.deepEqual(pickedOf(null), { section: null, rule: null });
});

test("the bar's widths add up to its width", () => {
  const w = barWidths({ built: 50, building: 3, planned: 24, drift: 0, total: 77 }, 300);
  assert.equal(w.built + w.building + w.planned + w.drift, 300);
  assert.deepEqual(barWidths({ total: 0 }, 90), { built: 0, building: 0, planned: 0, drift: 0 });
});

test("plain text drops links, emphasis and code marks", () => {
  assert.equal(plainText("See [My Day](domain.md#my-day), **bold** and `code`  here"), "See My Day, bold and code here");
  assert.equal(plainText("Keeps `a_b_c` and `*.md` as written"), "Keeps a_b_c and *.md as written");
});

test("Backlog's own requirements and invariants chapters read without losing a rule", () => {
  const root = new URL("../../../../", import.meta.url);
  for (const path of [REQ, INV]) {
    let md;
    try {
      md = readFileSync(new URL(path, root), "utf8");
    } catch {
      continue; // the plugin is tested outside the repository
    }
    const v = view(path, md);
    const listed = v.sections.reduce((n, s) => n + s.rules.length, 0);
    assert.equal(listed, v.total, path);
    assert.ok(v.total > 0, path);
    assert.ok(v.sections[0].rules.every((r) => r.statement.length > 0), path);
  }
});
