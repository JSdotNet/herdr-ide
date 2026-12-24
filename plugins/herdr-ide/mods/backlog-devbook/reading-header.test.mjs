// node --test reading-header.test.mjs — the reading pane's header, its body start and its LINKS row.
import { test } from "node:test";
import assert from "node:assert/strict";
import { VERDICTS, backlogLinkOf, bodyStart, chapterLabel, chapterVerdict, headerOf, linksOf } from "./reading-header.js";
import { chapterOf } from "./devbook-source.js";
import { colors, state } from "./backlog-theme.js";
import { noteSection } from "./devbook.js";

const meta = (lines) => ["```meta", ...lines, "```"].join("\n");
const file = (title, lines = [], body = "## Context\n\nText.\n") => `# ${title}\n\n${meta(lines)}\n\n${body}`;

test("each verdict draws in the tones the design gives it", () => {
  assert.deepEqual({ ink: VERDICTS.aligned.ink, bg: VERDICTS.aligned.bg }, { ink: "#72C086", bg: "#1A3A22" });
  assert.deepEqual({ ink: VERDICTS["code-ahead"].ink, bg: VERDICTS["code-ahead"].bg }, { ink: "#F0A868", bg: "#3D2E00" });
  assert.deepEqual({ ink: VERDICTS["spec-ahead"].ink, bg: VERDICTS["spec-ahead"].bg }, { ink: "#7FD1C1", bg: "#0A2C31" });
  assert.deepEqual({ ink: VERDICTS.conflict.ink, bg: VERDICTS.conflict.bg }, { ink: "#EC8E97", bg: "#3D0A0D" });
  assert.equal(VERDICTS.aligned.ink, colors.successText);
  assert.equal(VERDICTS["spec-ahead"].ink, state.working);
});

test("the badge shows the file's own verdict, else the most serious section's, never unresolved", () => {
  const v = (anchor, verdict) => ({ anchor, verdict });
  assert.equal(chapterVerdict([]), null);
  assert.equal(chapterVerdict([v("", "unresolved")]), null);
  assert.equal(chapterVerdict([v("a", "aligned"), v("", "spec-ahead")]).key, "spec-ahead");
  assert.equal(chapterVerdict([v("title", "aligned"), v("b", "conflict")], "title").key, "aligned");
  assert.equal(chapterVerdict([v("a", "aligned"), v("b", "conflict"), v("c", "code-ahead")]).key, "conflict");
});

test("the header shows a rated chapter's rating as its status", () => {
  const path = ".devbook/tech/shared.md";
  assert.deepEqual(headerOf(path, chapterOf(path, file("Shared", ["rating: trial"]))).status, { word: "trial", tone: "provisional", modifier: "draft" });
});

test("the body starts after the title and its meta block, so the header is not drawn twice", () => {
  const md = file("ADR 0003: SQLite", ["related: []"]);
  const start = bodyStart(md);
  assert.equal(md.slice(start).trimStart().startsWith("## Context"), true);
  assert.equal(bodyStart("Intro first\n# Title\n"), 0);
  assert.equal(bodyStart("# Title only\nText\n"), "# Title only\n".length);
  assert.equal(bodyStart("# Title\n\n```meta\nstatus: active\n"), "# Title\n".length, "an unclosed meta block stays in the body");
  const crlf = md.replace(/\n/g, "\r\n");
  assert.equal(crlf.slice(bodyStart(crlf)).trimStart().startsWith("## Context"), true);
});

test("a selection in the body still finds its section once the body's start is added back", () => {
  const md = file("Desktop", [], "## Desktop App\n\nThe client.\n\n## Mobile App\n\nThe phone.\n");
  const start = bodyStart(md);
  const body = md.slice(start);
  assert.equal(noteSection(md, { start: start + body.indexOf("The phone") }).section, "mobile-app");
});

test("the header carries the path, the kind tag, the title and the status", () => {
  const path = ".devbook/arc42/adr/0003-sqlite.md";
  const h = headerOf(path, chapterOf(path, file("ADR 0003: SQLite", ["status: active"])));
  assert.deepEqual({ path: h.path, tag: h.tag, title: h.title, status: h.status.word }, { path, tag: "ADR", title: "ADR 0003: SQLite", status: "active" });
  const bare = headerOf(".devbook/tech/desktop.md", null, null);
  assert.deepEqual({ tag: bare.tag, title: bare.title, status: bare.status }, { tag: "", title: "desktop", status: null });
  assert.equal(headerOf(".devbook/tech/desktop.md", chapterOf(".devbook/tech/desktop.md", file("Desktop", ["type: technology"]))).tag, "TECH");
});

test("chip labels name a decision by its number and any other chapter by kind and name", () => {
  assert.equal(chapterLabel(".devbook/arc42/adr/0072-the-tasks-pane.md"), "ADR 0072");
  assert.equal(chapterLabel(".devbook/arc42/adr/guidelines/0012-modules.md"), "Guideline 0012");
  assert.equal(chapterLabel(".devbook/arc42/05-building-block-view.md", "desktop-app"), "ARC · 05 building block view § desktop-app");
  assert.equal(chapterLabel(".devbook/domain/work/requirements.task.md"), "REQ · requirements.task");
});

const ARC = ".devbook/arc42/05-building-block-view.md";
const models = [
  chapterOf(ARC, file("Building block view", [
    "c4: [backlog.desktop]",
    "c4-touches: [backlog.mobile]",
    'related: [".devbook/arc42/06-runtime-view.md#task-to-github-issue", ".devbook/arc42/adr/0001-desktop.md"]',
    'depends-on: [".devbook/domain/work/domain.task.md"]',
  ])),
  chapterOf(".devbook/arc42/06-runtime-view.md", file("Runtime view")),
  chapterOf(".devbook/arc42/c4/containers.md", file("Containers", ["c4: [backlog.desktop, backlog.mobile]"])),
  chapterOf(".devbook/arc42/adr/0001-desktop.md", file("ADR 0001", ['related: [".devbook/arc42/05-building-block-view.md"]'])),
  chapterOf(".devbook/arc42/adr/0003-sqlite.md", file("ADR 0003", ['related: [".devbook/arc42/05-building-block-view.md#desktop-app"]'])),
  chapterOf(".devbook/arc42/adr/0004-other.md", file("ADR 0004", ['related: [".devbook/arc42/06-runtime-view.md"]'])),
  chapterOf(".devbook/domain/work/domain.task.md", file("Task")),
];

test("the LINKS row: C4 elements, citing decisions, related and depends-on chapters, then entries", () => {
  const entries = [
    { id: "E1", title: "Draw the header", devbookReferences: [".devbook/arc42/05-building-block-view.md#desktop-app"] },
    { id: "E2", title: "Brain only", devbookReferences: ["#brain:.devbook/arc42/05-building-block-view.md"] },
    { id: "E3", title: "Elsewhere", devbookReferences: [".devbook/arc42/06-runtime-view.md"] },
  ];
  const chips = linksOf(models[0], { models, entries });
  assert.deepEqual(chips.map((c) => [c.kind, c.label, c.path ?? c.entryId ?? null]), [
    ["c4", "C4 · backlog.desktop", ".devbook/arc42/c4/containers.md"],
    ["c4", "C4 · backlog.mobile", ".devbook/arc42/c4/containers.md"],
    ["adr", "ADR 0003", ".devbook/arc42/adr/0003-sqlite.md"],
    ["related", "ARC · 06 runtime view § task-to-github-issue", ".devbook/arc42/06-runtime-view.md"],
    ["related", "ADR 0001", ".devbook/arc42/adr/0001-desktop.md"],
    ["dependsOn", "DOM · domain.task", ".devbook/domain/work/domain.task.md"],
    ["entry", "Entry · Draw the header", "E1"],
  ]);
});

test("a link the tree does not hold is shown but opens nothing", () => {
  const lone = chapterOf(ARC, file("Building block view", ["c4: [backlog.cloud]", 'related: [".devbook/arc42/99-missing.md"]']));
  const chips = linksOf(lone, { models: [lone] });
  assert.deepEqual(chips.map((c) => [c.label, c.path]), [["C4 · backlog.cloud", null], ["ARC · 99 missing", null]]);
  // A C4 chip names its element, which opens the C4 view whether or not a chapter documents it.
  assert.equal(chips[0].element, "backlog.cloud");
  assert.deepEqual(linksOf(null), []);
});

test("Open in Backlog is the app's own window link, each key and value escaped", () => {
  assert.equal(
    backlogLinkOf("devbook", [["chapter", ".devbook/arc42/05 view.md"], ["scope", "JSdotNet/Backlog"]]),
    "backlog://window/devbook?chapter=.devbook%2Farc42%2F05%20view.md&scope=JSdotNet%2FBacklog",
  );
  assert.equal(backlogLinkOf("tasks", [["entry", "17c9d3b3"], ["plan", null]]), "backlog://window/tasks?entry=17c9d3b3");
  assert.equal(backlogLinkOf("devbook"), "backlog://window/devbook");
});

test("a C4 chip falls back to the C4 chapter documenting its element, before a numbered one or a decision", () => {
  const c4 = file("X", ["c4: [backlog.cloud]"]);
  const models = [".devbook/arc42/05-other.md", ".devbook/arc42/adr/0001-a.md", ".devbook/arc42/c4/containers.md"].map((p) => chapterOf(p, c4));
  const chip = (list) => linksOf(chapterOf(".devbook/domain/work/context.md", c4), { models: list }).find((x) => x.kind === "c4").path;
  assert.equal(chip(models), ".devbook/arc42/c4/containers.md");
  assert.equal(chip(models.slice(0, 2)), ".devbook/arc42/05-other.md");
});
