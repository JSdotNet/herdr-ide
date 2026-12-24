// node --test section-meta.test.mjs — the meta blocks under a chapter's headings, read for the pane.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { metaFencesOf, metaRowOf, metaRunsOf, sectionMetaOf } from "./section-meta.js";
import { bodyStart } from "./reading-header.js";
import { canonicalPath } from "./delivery-state.js";
import { chapterOf } from "./devbook-source.js";

const PATH = ".devbook/tech/ai-development.md";
const CHAPTER = `# AI-Assisted Development Stack

\`\`\`meta
rating: adopted
\`\`\`

> The agent harnesses.

## Claude Code

\`\`\`meta
rating: adopted
type: tool
related: [".devbook/tech/shared.md#anthropic-claude-platform"]
\`\`\`

The agent harness.

## Claude Code Plugins

\`\`\`meta
rating: trial
type: plugin
depends-on: [".devbook/tech/ai-development.md#claude-code"]
\`\`\`

The distribution unit.
`;

test("a Tech chapter's sections read as words and meta rows, no fence left in the words", () => {
  const offset = bodyStart(CHAPTER);
  const body = CHAPTER.slice(offset);
  const runs = metaRunsOf(body, offset, sectionMetaOf(PATH, CHAPTER, chapterOf(PATH, CHAPTER).headings));
  assert.deepEqual(runs.map((r) => r.kind), ["text", "meta", "text", "meta", "text"]);
  const words = runs.filter((r) => r.kind === "text").map((r) => CHAPTER.slice(r.start, r.end));
  assert.ok(words.every((w) => !w.includes("```") && !w.includes("rating:")));
  assert.match(words[0], /## Claude Code\n\n$/);
  assert.match(words[1], /^\nThe agent harness\.\n\n## Claude Code Plugins/);

  const [first, second] = runs.filter((r) => r.kind === "meta").map((r) => r.row);
  assert.deepEqual(first.status, { word: "adopted", tone: "active", modifier: "active" });
  assert.deepEqual(first.facts, [{ key: "type", value: "tool", tooltip: "tool" }]);
  assert.equal(first.links[0].key, "related");
  assert.equal(first.links[0].chips[0].target, canonicalPath(".devbook/tech/shared.md").toLowerCase());
  assert.equal(first.links[0].chips[0].here, false);
  assert.equal(second.status.modifier, "draft");
  assert.deepEqual(second.links[0].chips.map((c) => [c.label, c.here]), [["§ Claude Code", true]]);
});

test("a run with no meta block stays one Markdown view, and a block outside the run is not drawn in it", () => {
  const blocks = sectionMetaOf(PATH, CHAPTER);
  assert.equal(metaRunsOf("The agent harness.", CHAPTER.indexOf("The agent harness."), blocks), null);
});

test("a meta block with no field draws no row, and its source is left out all the same", () => {
  const text = "## Goals\n\n```meta\n```\n\nWords.\n";
  const runs = metaRunsOf(text, 0, sectionMetaOf(".devbook/arc42/01-introduction-and-goals.md", text));
  assert.deepEqual(runs.map((r) => [r.kind, text.slice(r.start, r.end)]), [["text", "## Goals\n\n"], ["text", "\nWords.\n"]]);
});

test("a meta block shown inside another fence is an example, and an unclosed one stays text", () => {
  assert.deepEqual(metaFencesOf("````md\n```meta\ntype: tool\n```\n````\n"), []);
  assert.deepEqual(metaFencesOf("## A\n\n```meta\ntype: tool\n"), []);
});

test("CRLF text keeps its offsets", () => {
  const text = "## A\r\n\r\n```meta\r\ntype: tool\r\n```\r\nWords.\r\n";
  const [block] = metaFencesOf(text);
  assert.equal(text.slice(block.end), "Words.\r\n");
  assert.deepEqual(block.meta, { type: "tool" });
});

test("tests are counted, a list is spelt out, an empty field is left out", () => {
  const row = metaRowOf({ type: "requirement", tests: ["unit:a", "unit:b"], aliases: ["X", "Y"], version: null, related: [".devbook/domain/work/domain.md#task"] }, { path: ".devbook/domain/work/requirements.md" });
  assert.equal(row.status, null);
  assert.deepEqual(row.facts.map((f) => [f.key, f.value]), [["type", "requirement"], ["tests", "2"], ["aliases", "X, Y"]]);
  assert.equal(row.facts[1].tooltip, "unit:a\nunit:b");
  assert.match(row.links[0].chips[0].label, /domain § task$/);
});

test("what feeds writes after its anchor stays in the tooltip", () => {
  const raw = ".devbook/ai/01-plan.md#import-plans: agreed spec";
  const [chip] = metaRowOf({ feeds: [raw] }, { path: ".devbook/ai/02-code.md" }).links[0].chips;
  assert.match(chip.label, /§ import-plans$/);
  assert.equal(chip.tooltip, raw);
});

test("the pane draws a chapter's words through words alone, so no area shows a meta block as code", () => {
  const here = new URL(".", import.meta.url);
  for (const file of readdirSync(here).filter((f) => f.endsWith(".js"))) {
    const calls = readFileSync(new URL(file, here), "utf8").match(/\b(?:this|tab|view)\.body\(/g) ?? [];
    assert.equal(calls.length, file === "main.js" ? 1 : 0, file);
  }
});
