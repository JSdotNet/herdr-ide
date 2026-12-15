// node --test arc42-view.test.mjs — a numbered arc42 chapter read as the arc42 view: the 01–12
// strip, the sections and their C4 marks, the breadcrumb, the body's blocks, the module chips and
// the chapter "Open view" falls back to.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { arc42NumberOf, blocksOf, breadcrumbOf, c4ChapterOf, contextsOf, modulesIn, sectionsOf, stripOf } from "./arc42-view.js";
import { bodyStart } from "./reading-header.js";

const CH05 = ".devbook/arc42/05-building-block-view.md";
const paths = [
  ".devbook/arc42/01-introduction-and-goals.md",
  CH05,
  ".devbook/arc42/09-architecture-decisions.md",
  ".devbook/arc42/adr/0001-desktop-stack.md",
  ".devbook/domain/work/context.md",
  ".devbook/domain/sessions/context.md",
  ".devbook/domain/dev-pc-management/context.md",
  ".devbook/domain/work/features.task.md",
];
const contexts = contextsOf(paths);

const chapter = [
  "# 05. Building Block View",
  "",
  "```meta",
  "status: active",
  "```",
  "",
  "Intro words.",
  "",
  "## Desktop App",
  "",
  "```meta",
  "related: [.devbook/domain/work/context.md, .devbook/domain/sessions/context.md]",
  "```",
  "",
  "The desktop app.",
  "",
  "![Component Diagram — Desktop App](c4:components-desktop)",
  "",
  "```mermaid",
  "graph TB",
  '  Work["Backlog.Modules.Work"]',
  '  DevPc["Backlog.Modules.DevPc"]',
  '  Factory["Backlog.Modules.Factory"]',
  "```",
  "",
  "### MCP channel",
  "",
  "Only Backlog.Modules.Work here.",
  "",
  "```text",
  "![not a view](c4:inside-a-fence)",
  "```",
  "",
  "## Mobile App",
  "",
  "See [Sessions](../domain/sessions/context.md) and [Work](../domain/work/context.md).",
  "",
].join("\n");

test("only a numbered arc42 chapter is one", () => {
  assert.equal(arc42NumberOf(CH05), 5);
  assert.equal(arc42NumberOf(".devbook\\arc42\\12-glossary.md"), 12);
  assert.equal(arc42NumberOf(".devbook/arc42/adr/0001-desktop-stack.md"), null);
  assert.equal(arc42NumberOf(".devbook/arc42/c4/components-desktop.md"), null);
  assert.equal(arc42NumberOf(".devbook/arc42/13-extra.md"), null);
  assert.equal(arc42NumberOf(".devbook/domain/work/context.md"), null);
});

test("the strip has twelve cells: the open one, the session's, and the missing ones", () => {
  const strip = stripOf(CH05, { paths, related: [".devbook/arc42/09-architecture-decisions.md#adrs"] });
  assert.equal(strip.length, 12);
  assert.deepEqual(strip.map((c) => c.n), ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"]);
  assert.equal(strip[4].open, true);
  assert.equal(strip[4].path, CH05);
  assert.equal(strip.filter((c) => c.open).length, 1);
  assert.equal(strip[8].mine, true);
  assert.equal(strip[8].path, ".devbook/arc42/09-architecture-decisions.md");
  assert.equal(strip[1].path, null);
  assert.equal(strip[1].mine, false);
  assert.equal(strip[1].title, "Constraints");
});

test("the sections are the ## and ### headings, a C4 view marked on the one holding it", () => {
  const sections = sectionsOf(chapter);
  assert.deepEqual(sections.map((s) => [s.anchor, s.level, s.views.map((v) => v.view)]), [
    ["desktop-app", 2, ["components-desktop"]],
    ["mcp-channel", 3, []],
    ["mobile-app", 2, []],
  ]);
  assert.equal(sections[0].views[0].title, "Component Diagram — Desktop App");
});

test("the breadcrumb names the chapter by its number and the picked section", () => {
  assert.deepEqual(breadcrumbOf(CH05, "05. Building Block View"), { chapter: "05 Building Block View", section: null });
  assert.deepEqual(breadcrumbOf(CH05, null, { name: "Desktop App" }), { chapter: "05 Building block view", section: "Desktop App" });
});

test("the whole body splits into Markdown, a C4 card and the module chips, offsets kept", () => {
  const blocks = blocksOf(chapter, { start: bodyStart(chapter), contexts });
  assert.deepEqual(blocks.map((b) => b.kind), ["markdown", "c4", "markdown", "modules", "markdown", "modules"]);
  for (const b of blocks.filter((x) => x.kind === "markdown")) assert.equal(chapter.slice(b.offset, b.offset + b.text.length), b.text);
  assert.ok(blocks[0].text.trimStart().startsWith("Intro words."));
  assert.ok(!blocks.some((b) => b.kind === "markdown" && b.text.includes("](c4:components-desktop)")));
  assert.deepEqual({ view: blocks[1].view, anchor: blocks[1].anchor }, { view: "components-desktop", anchor: "desktop-app" });
  // The fenced image line stays Markdown; the heading's meta `related` is no listing.
  assert.ok(blocks[4].text.includes("c4:inside-a-fence"));
  assert.equal(blocks[3].anchor, "desktop-app");
  assert.deepEqual(blocks[3].chips.map((c) => [c.label, c.path]), [
    ["Work", ".devbook/domain/work/context.md"],
    ["DevPc", ".devbook/domain/dev-pc-management/context.md"],
  ]);
  assert.equal(blocks[5].anchor, "mobile-app");
  assert.deepEqual(blocks[5].chips.map((c) => c.key), ["sessions", "work"]);
});

test("a picked section shows itself and its subsections only", () => {
  const blocks = blocksOf(chapter, { start: bodyStart(chapter), anchor: "desktop-app", contexts });
  const text = blocks.filter((b) => b.kind === "markdown").map((b) => b.text).join("");
  assert.ok(text.startsWith("## Desktop App"));
  assert.ok(text.includes("### MCP channel"));
  assert.ok(!text.includes("## Mobile App"));
  assert.ok(!text.includes("Intro words."));
  const sub = blocksOf(chapter, { anchor: "mcp-channel", contexts });
  assert.deepEqual(sub.map((b) => b.kind), ["markdown"]);
});

test("one module named is no listing, and a session's context is marked", () => {
  const lines = ["Backlog.Modules.Work and Backlog.Modules.Sessions"];
  assert.deepEqual(modulesIn(["Only Backlog.Modules.Work"], 0, 1, contexts), []);
  const chips = modulesIn(lines, 0, 1, contexts, [".devbook/domain/sessions/context.md"]);
  assert.deepEqual(chips.map((c) => [c.key, c.mine]), [["work", false], ["sessions", true]]);
});

test("Open view falls back to a c4/ chapter named for the view, or one whose c4 lists it", () => {
  const models = [
    { path: ".devbook/arc42/c4/containers.md", meta: { c4: ["container-view"] } },
    { path: ".devbook/arc42/c4/components-desktop.md", meta: null },
    { path: CH05, meta: { c4: ["components-mobile"] } },
  ];
  assert.equal(c4ChapterOf("components-desktop", models), ".devbook/arc42/c4/components-desktop.md");
  assert.equal(c4ChapterOf("container-view", models), ".devbook/arc42/c4/containers.md");
  assert.equal(c4ChapterOf("components-mobile", models), null);
  assert.equal(c4ChapterOf("", models), null);
});

test("Backlog's own chapter 05 reads with its views and the Desktop App's modules", () => {
  const root = new URL("../../../../", import.meta.url);
  const markdown = readFileSync(new URL(CH05, root), "utf8");
  const own = readdirSync(new URL(".devbook/domain/", root), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => `.devbook/domain/${d.name}/context.md`);
  const sections = sectionsOf(markdown);
  const marked = sections.filter((s) => s.views.length).map((s) => s.anchor);
  for (const a of ["container-view", "desktop-app", "mobile-app", "cloud-service"]) assert.ok(marked.includes(a), a);
  const blocks = blocksOf(markdown, { start: bodyStart(markdown), anchor: "desktop-app", contexts: contextsOf(own) });
  assert.ok(blocks.some((b) => b.kind === "c4" && b.view === "components-desktop"));
  const modules = blocks.find((b) => b.kind === "modules" && b.anchor === "desktop-app");
  assert.ok(modules, "the Desktop App lists its modules");
  for (const key of ["work", "inbox", "devbook", "sessions"]) assert.ok(modules.chips.some((c) => c.key === key), key);
});

test("a heading below ### counts its modules toward the section over it", () => {
  const md = ["## Adapters", "", "Words.", "", "#### Sessions adapters", "", "Backlog.Modules.Sessions and Backlog.Modules.Work", ""].join("\n");
  const blocks = blocksOf(md, { contexts });
  assert.deepEqual(blocks.map((b) => b.kind), ["markdown", "modules"]);
  assert.equal(blocks[1].anchor, "adapters");
});

test("a legacy root-level .arc42/ devbook is recognised", () => {
  assert.equal(arc42NumberOf(".arc42/05-building-block-view.md"), 5);
  assert.equal(arc42NumberOf(".arc42/adr/0001-desktop-stack.md"), null);
  assert.equal(c4ChapterOf("containers", [{ path: ".arc42/c4/containers.md" }]), ".arc42/c4/containers.md");
  assert.deepEqual(contextsOf([".domain/work/context.md"]), [{ key: "work", path: ".domain/work/context.md" }]);
});

test("a c4 image line inside any fence, backticks or tildes, is no view and no card", () => {
  const md = "## Views\n\n~~~md\n![Web](c4:web)\n```\n![Db](c4:db)\n~~~\n\n![Api](c4:api)\n";
  assert.deepEqual(sectionsOf(md)[0].views.map((v) => v.view), ["api"]);
  assert.deepEqual(blocksOf(md).filter((b) => b.kind === "c4").map((b) => b.view), ["api"]);
});
