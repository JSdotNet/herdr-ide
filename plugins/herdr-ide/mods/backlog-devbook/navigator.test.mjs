// node --test navigator.test.mjs — the areas, the state toggles and the tree rows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { AREAS, AREA_GLYPHS, DEFAULT_AREA, GLYPH_SIZE, VIEWS, areaCounts, areaFor, areaGlyphOf, areaOf, behaviourFilesOf, domainPartOf, isViewArea, kindTagOf, navigatorOf, placeLabel, relatedIn, shownOf, unitsOf } from "./navigator.js";
import { devbookOf, statusOf } from "./devbook-source.js";
import { chip, colors, delivery as tones, state, statusTones } from "./backlog-theme.js";
import { STATES } from "./delivery-state.js";

const chapter = (path, status = null) => ({ path, folder: path.split("/")[1], status: status ? statusOf(path.split("/")[1], status) : null });
const PATHS = [
  ".devbook/domain/work/context.md",
  ".devbook/domain/work/domain.md",
  ".devbook/domain/work/domain.task.md",
  ".devbook/domain/work/model.task.md",
  ".devbook/domain/work/domain.task.invariants.md",
  ".devbook/domain/work/features.task.md",
  ".devbook/domain/work/requirements.task.md",
  ".devbook/domain/work/domain.goal.md",
  ".devbook/domain/work/requirements.goals.md",
  ".devbook/domain/work/dependencies.md",
  ".devbook/arc42/01-introduction-and-goals.md",
  ".devbook/arc42/10-quality-requirements.md",
  ".devbook/arc42/adr/0001-local-first.md",
  ".devbook/arc42/adr/0002-sqlite.md",
  ".devbook/arc42/c4/containers.md",
  ".devbook/arc42/tdr/0001-debt.md",
  ".devbook/tech/desktop.md",
  ".devbook/design/color-scheme.md",
  ".devbook/ai/agents.md",
];
const tree = devbookOf(PATHS.map((p) => chapter(p, p.endsWith("context.md") ? "active" : null)),
  (p) => (p === ".devbook/domain/work/requirements.task.md" ? 3 : 0));
const counts = (built, building, planned, drift) => ({ built, building, planned, drift, total: built + building + planned + drift });
const DELIVERY = new Map([
  [".devbook/domain/work/requirements.task.md", { state: "building", counts: counts(50, 2, 25, 0) }],
  [".devbook/domain/work/domain.task.invariants.md", { state: "built", counts: counts(11, 0, 0, 0) }],
  [".devbook/domain/work/requirements.goals.md", { state: "drift", counts: counts(3, 0, 1, 1) }],
  [".devbook/domain/work/context.md", { state: "planned", counts: counts(0, 0, 0, 0) }],
  [".devbook/arc42/adr/0001-local-first.md", { state: "building", counts: counts(0, 0, 0, 0) }],
]);
const rowOf = (nav, label) => nav.rows.find((r) => r.label === label);

test("there is no area of everything: each chapter is in its folder's area, Quality is a view, and C4 is Architecture's", () => {
  assert.deepEqual(AREAS.map((a) => a.label), ["Domain", "Architecture", "Quality", "Tech", "Design", "AI"]);
  assert.deepEqual(AREAS.filter((a) => isViewArea(a.key)).map((a) => a.key), ["quality"]);
  assert.deepEqual(VIEWS.map((v) => [v.key, v.area]), [["c4", "arc42"]]);
  assert.deepEqual([placeLabel("arc42"), placeLabel("arc42", "c4"), placeLabel("tech")], ["Architecture", "C4", "Tech"]);
  assert.equal(DEFAULT_AREA, "domain");
  assert.equal(areaOf(".devbook/domain/work/context.md"), "domain");
  assert.equal(areaOf(".devbook/arc42/adr/0001-local-first.md"), "arc42");
  assert.equal(areaOf(".devbook/arc42/c4/containers.md"), "arc42");
  assert.equal(areaOf(".devbook/arc42/10-quality-requirements.md"), "arc42");
  assert.equal(areaOf(".devbook/arc42/tdr/0001-debt.md"), "arc42");
  assert.equal(areaOf(".devbook/ai/agents.md"), "ai");
});

test("kind tags: CTX, DOM, MOD, INV, FEAT, REQ in the domain; ADR, ARC, C4, QS in arc42; none elsewhere", () => {
  const tags = Object.fromEntries(PATHS.map((p) => [p.split("/").slice(2).join("/"), kindTagOf(p)]));
  assert.deepEqual(tags, {
    "work/context.md": "CTX", "work/domain.md": "DOM", "work/domain.task.md": "DOM", "work/model.task.md": "MOD",
    "work/domain.task.invariants.md": "INV", "work/features.task.md": "FEAT", "work/requirements.task.md": "REQ",
    "work/domain.goal.md": "DOM", "work/requirements.goals.md": "REQ", "work/dependencies.md": "CTX",
    "01-introduction-and-goals.md": "ARC", "10-quality-requirements.md": "QS", "adr/0001-local-first.md": "ADR",
    "adr/0002-sqlite.md": "ADR", "c4/containers.md": "C4", "tdr/0001-debt.md": "ARC",
    "desktop.md": "", "color-scheme.md": "", "agents.md": "",
  });
  assert.deepEqual(domainPartOf(".devbook/domain/work/domain.invariants.md"), { part: "invariants", aggregate: null });
  assert.deepEqual(domainPartOf(".devbook/domain/work/domain.task.invariants.md"), { part: "invariants", aggregate: "task" });
});

test("the area menu counts the chapters per list area, a view none; one is selected", () => {
  const nav = navigatorOf(tree, { delivery: DELIVERY, area: "domain" });
  assert.deepEqual(nav.areas.map((a) => [a.label, a.count]), [
    ["Domain", 10], ["Architecture", 6], ["Quality", null], ["Tech", 1], ["Design", 1], ["AI", 1],
  ]);
  assert.deepEqual(nav.areas.filter((a) => a.selected).map((a) => a.key), ["domain"]);
  assert.equal(navigatorOf(tree, { query: "sqlite" }).areas.find((a) => a.key === "arc42").count, 1);
  // A worktree's tree holds the picked area alone: the counts come from every path instead.
  const counted = areaCounts(PATHS);
  assert.deepEqual(counted, { domain: 10, arc42: 6, tech: 1, design: 1, ai: 1 });
  const arc42Only = devbookOf(PATHS.filter((p) => areaOf(p) === "arc42").map((p) => chapter(p)));
  assert.equal(navigatorOf(arc42Only, { area: "arc42", counts: counted }).areas.find((a) => a.key === "domain").count, 10);
  // A search counts only the tree: the picked area, the others unknown.
  const searched = navigatorOf(arc42Only, { area: "arc42", counts: counted, query: "intro" }).areas;
  assert.equal(searched.find((a) => a.key === "domain").count, null);
  assert.equal(searched.find((a) => a.key === "arc42").count, 1);
});

test("a session opens on the area of its first related chapter, else Domain", () => {
  assert.equal(areaFor([".devbook/arc42/01-introduction-and-goals.md", ".devbook/domain/work/context.md"]), "arc42");
  assert.equal(areaFor(["README.md", ".devbook/arc42/adr/0002-sqlite.md"]), "arc42");
  assert.equal(areaFor([]), "domain");
  assert.equal(areaFor(null), "domain");
  assert.deepEqual(navigatorOf(tree, { area: "quality" }).rows, [], "a view area lists nothing");
});

test("the domain groups by context, then by aggregate; one Behaviour row stands for the context's features, requirements and scenarios", () => {
  const nav = navigatorOf(tree, { delivery: DELIVERY, area: "domain" });
  assert.deepEqual(nav.rows.map((r) => `${"  ".repeat(r.depth)}${r.tag ? `${r.tag} ` : ""}${r.label}`), [
    "Work",
    "  CTX Context",
    "  DOM Domain",
    "  BEH Behaviour",
    "  Goal",
    "    DOM Domain",
    "  Task",
    "    DOM Domain",
    "    MOD Model",
    "    INV Invariants",
    "  CTX Dependencies",
  ]);
  const row = rowOf(nav, "Behaviour");
  assert.deepEqual([row.behaviour, row.context, row.path], ["work", "Work", null]);
});

test("a context's behaviour chapters: its own files alone, features, then requirements, then scenarios", () => {
  const more = [...PATHS, ".devbook/domain/work/scenarios.md", ".devbook/domain/work/import/requirements.md", ".devbook/domain/inbox/features.md"];
  assert.deepEqual(behaviourFilesOf(more, "work").map((p) => p.split("/").slice(3).join("/")),
    ["features.task.md", "requirements.goals.md", "requirements.task.md", "scenarios.md"]);
  // A file in a deeper folder is no part of the row: it lists under its folder.
  const nested = navigatorOf(devbookOf(more.map((p) => chapter(p))), { area: "domain" });
  assert.deepEqual(nested.rows.filter((r) => r.tag === "REQ").map((r) => r.path), [".devbook/domain/work/import/requirements.md"]);
  assert.equal(nested.rows.filter((r) => r.behaviour).length, 2);
  assert.equal(kindTagOf(".devbook/domain/work/scenarios.md"), "SCN");
});

test("a search finds the Behaviour row by its own name and by its files'", () => {
  for (const query of ["behaviour", "requirements", "work features"]) {
    assert.deepEqual(navigatorOf(tree, { area: "domain", query }).rows.map((r) => r.label), ["Work", "Behaviour"], query);
  }
});

test("rows carry the status, the notes, and a built/building bar on requirement and invariant rows only", () => {
  const nav = navigatorOf(tree, { delivery: DELIVERY, area: "domain" });
  const task = nav.rows.filter((r) => r.path?.includes(".task"));
  const behaviour = rowOf(nav, "Behaviour");
  assert.deepEqual(behaviour.bar, { built: 53, building: 2, total: 82 }, "both requirements files' rules");
  assert.equal(behaviour.notes, 3);
  assert.deepEqual(task.find((r) => r.tag === "INV").bar, { built: 11, building: 0, total: 11 });
  assert.equal(task.find((r) => r.tag === "DOM").bar, null);
  assert.equal(rowOf(nav, "Context").status.word, "active");
  assert.equal(rowOf(nav, "Context").bar, null);
});

test("the toggles count each requirement and invariant, and a chapter without any as one", () => {
  const nav = navigatorOf(tree, { delivery: DELIVERY, area: "domain" });
  assert.deepEqual(nav.states.map((s) => [s.label, s.count, s.on]), [
    ["Built", 64, true], ["Building", 2, true], ["Planned", 27, true], ["Drift", 1, true],
  ]);
  assert.deepEqual(navigatorOf(tree, { delivery: DELIVERY, area: "arc42" }).states.map((s) => s.count), [0, 1, 0, 0]);
  assert.equal(unitsOf(undefined), null);
  assert.deepEqual(unitsOf({ state: "drift", counts: counts(0, 0, 0, 0) }), counts(0, 0, 0, 1));
  // A verdict on the file itself drifts the chapter while every rule in it is built.
  const fileDrift = { state: "drift", counts: counts(4, 0, 0, 0) };
  assert.deepEqual(unitsOf(fileDrift), counts(4, 0, 0, 1));
  assert.deepEqual(shownOf(fileDrift, new Set(["built"])), { shown: true, units: counts(0, 0, 0, 1) });
  // …while its bar still counts only its rules.
  const drifted = new Map([[".devbook/domain/work/requirements.task.md", fileDrift]]);
  const row = navigatorOf(tree, { delivery: drifted, area: "domain" }).rows.find((r) => r.behaviour);
  assert.deepEqual(row.bar, { built: 4, building: 0, total: 4 });
});

test("a toggled-off state hides its chapters and drops its requirements from the bars", () => {
  const off = new Set(["planned", "building"]);
  const nav = navigatorOf(tree, { delivery: DELIVERY, area: "domain", off });
  assert.equal(nav.states.find((s) => s.key === "planned").on, false);
  assert.equal(rowOf(nav, "Context"), undefined, "a planned chapter is hidden");
  assert.deepEqual(rowOf(nav, "Behaviour").bar, { built: 53, building: 0, total: 54 });
  assert.ok(rowOf(nav, "Model"), "a chapter of unknown delivery always shows");
  const onlyDrift = navigatorOf(tree, { delivery: DELIVERY, area: "domain", off: new Set(["built", "building", "planned"]) });
  assert.deepEqual(onlyDrift.rows.filter((r) => r.bar).map((r) => [r.label, r.bar]), [["Behaviour", { built: 0, building: 0, total: 1 }]]);
  assert.deepEqual(shownOf({ state: "built", counts: counts(4, 0, 0, 0) }, new Set(["built"])), { shown: false, units: counts(0, 0, 0, 0) });
});

test("a closed group sums the notes and the bars under it; a search opens every group", () => {
  const collapsed = new Set([".devbook/domain/work#task"]);
  const nav = navigatorOf(tree, { delivery: DELIVERY, area: "domain", collapsed });
  const task = rowOf(nav, "Task");
  assert.equal(task.open, false);
  assert.deepEqual(task.bar, { built: 11, building: 0, total: 11 });
  assert.equal(task.notes, 0);
  const work = navigatorOf(tree, { delivery: DELIVERY, area: "domain", collapsed: new Set([".devbook/domain/work"]) }).rows[0];
  assert.deepEqual([work.bar, work.notes], [{ built: 64, building: 2, total: 93 }, 3], "the Behaviour files count in the context");
  assert.equal(nav.rows.some((r) => r.path?.endsWith("model.task.md")), false);
  assert.ok(navigatorOf(tree, { area: "domain", collapsed, query: "model" }).rows.some((r) => r.path?.endsWith("model.task.md")));
});

test("Architecture lists its views, its own chapters, then a group per subfolder, the decision records among them", () => {
  const rows = navigatorOf(tree, { area: "arc42" }).rows;
  assert.deepEqual(rows.map((r) => [r.depth, r.view ?? r.tag ?? r.label]), [
    [0, "c4"], [0, "ARC"], [0, "QS"],
    [0, "ADR"], [1, "ADR"], [1, "ADR"], [0, "C4 chapters"], [1, "C4"], [0, "TDR"], [1, "ARC"],
  ]);
  assert.equal(rows.find((r) => r.group && r.label === "ADR").key, ".devbook/arc42/adr");
});

test("a view row stays under the state toggles, follows the search, and leaves with Only these", () => {
  const viewsOf = (options) => navigatorOf(tree, { delivery: DELIVERY, area: "arc42", ...options }).rows.filter((r) => r.view).map((r) => r.view);
  assert.deepEqual(viewsOf({ off: new Set(["built", "building", "planned", "drift"]) }), ["c4"]);
  assert.deepEqual(viewsOf({ query: "c4" }), ["c4"]);
  assert.deepEqual(viewsOf({ query: "sqlite" }), []);
  assert.deepEqual(viewsOf({ related: new Set(), only: true }), []);
  assert.deepEqual(viewsOf({ area: "domain" }), []);
});

test("every colour the tab draws comes from the theme: the delivery scale, the chips and the status pills", () => {
  assert.deepEqual(Object.fromEntries(Object.entries(STATES).map(([k, s]) => [k, s.colour])),
    { built: tones.built, building: tones.building, planned: tones.planned, drift: tones.drift });
  assert.deepEqual([tones.built, tones.building, tones.planned, tones.drift], [state.done, state.working, state.idle, state.needsYou]);
  const calls = [];
  const el = new Proxy({}, { get: (_t, name) => (...args) => { calls.push([name, ...args]); if (name === "when" && args[0]) args[1](el); return el; } });
  chip(el, { selected: true });
  assert.ok(calls.some(([n, v]) => n === "bg" && v === colors.primary) && calls.some(([n, v]) => n === "text_color" && v === colors.textInverse));
  assert.equal(colors.primary, "#F2C14E");
  assert.equal(statusTones.active.bg, colors.primary);
});

test("a chapter related to the session, and each group holding one, carries the dot; Only these keeps them alone", () => {
  const related = new Set([".devbook/domain/work/requirements.task.md"]);
  const nav = navigatorOf(tree, { delivery: DELIVERY, area: "domain", related, collapsed: new Set([".devbook/domain/work#task"]) });
  assert.deepEqual(nav.rows.filter((r) => r.mine).map((r) => r.label), ["Work", "Behaviour"]);
  const only = navigatorOf(tree, { delivery: DELIVERY, area: "domain", related, only: true, collapsed: new Set([".devbook/domain/work#task"]) });
  assert.deepEqual(only.rows.map((r) => r.label), ["Work", "Behaviour"]);
  assert.ok(only.rows.every((r) => r.mine));
});

test("a legacy root-level .arc42/ chapter is in its area", () => {
  assert.equal(areaOf(".arc42/10-quality-requirements.md"), "arc42");
  assert.equal(kindTagOf(".arc42/10-quality-requirements.md"), "QS");
  assert.equal(areaOf(".arc42/adr/0001-local-first.md"), "arc42");
  assert.equal(areaOf(".arc42/05-building-block-view.md"), "arc42");
  assert.equal(kindTagOf(".domain/work/model.task.md"), "MOD");
  assert.equal(areaOf("README.md"), null);
});

test("a chapter at the top of the domain folder is labelled with its name, not its index", () => {
  const top = { contexts: [{ context: { key: "domain", path: ".devbook/domain" }, chapters: [{ path: ".devbook/domain/README.md" }, { path: ".devbook/domain/glossary.md" }] }] };
  assert.ok(navigatorOf(top).rows.filter((r) => !r.group).every((r) => typeof r.label === "string" && r.label));
});

test("the areas wear the desktop's glyphs in the area menu; no tree row does", async () => {
  const nav = navigatorOf(tree);
  assert.deepEqual(nav.areas.filter((a) => a.glyph).map((a) => a.key), ["domain", "arc42", "quality", "tech", "design", "ai"]);
  assert.equal(areaGlyphOf("domain"), "mods/backlog-devbook/area-domain.svg");
  assert.equal(areaGlyphOf("toString"), null);
  assert.ok(nav.rows.every((r) => !r.glyph), "an area's own tops are its subfolders");
  // Each glyph is a stroke outline on the 24 grid in currentColor, so the chip's ink draws it.
  for (const key of Object.keys(AREA_GLYPHS)) {
    const text = await readFile(new URL(`./area-${key}.svg`, import.meta.url), "utf8");
    assert.match(text, /viewBox="0 0 24 24"/);
    assert.match(text, /fill="none" stroke="currentColor" stroke-width="2"/);
    assert.doesNotMatch(text, /#[0-9a-f]{3,8}\b/i, `${key} carries no colour of its own`);
  }
  assert.equal(GLYPH_SIZE, 14);
});

test("This session lists the related chapters of the picked area alone", () => {
  const rows = [
    { path: ".devbook/arc42/01-introduction-and-goals.md" },
    { path: ".devbook/arc42/10-quality-requirements.md" },
    { path: ".devbook/arc42/adr/0002-sqlite.md" },
    { path: ".devbook/tech/shared.md" },
  ];
  assert.deepEqual(relatedIn(rows, "tech"), { rows: [rows[3]], elsewhere: [{ label: "Architecture", count: 3 }] });
  assert.deepEqual(relatedIn(rows, "arc42").rows, rows.slice(0, 3), "a decision record is Architecture's");
  assert.deepEqual(relatedIn(rows.slice(0, 2), "tech"), { rows: [], elsewhere: [{ label: "Architecture", count: 2 }] });
  assert.deepEqual(relatedIn(null, "tech"), { rows: [], elsewhere: [] }, "not read yet");
});

test("the change lines: each changed chapter, the closed or open group over it, its area and the C4 view", () => {
  const path = (p) => `.devbook/${p}`;
  const folder = (key, files) => ({ context: { key, path: path(key), available: true }, chapters: files.map((f) => ({ path: path(`${key}/${f}`) })) });
  const changeTree = { contexts: [folder("arc42", ["05-blocks.md", "adr/0001-a.md", "tdr/0028-b.md"])] };
  const changes = new Map([[path("arc42/tdr/0028-b.md"), "added"], [path("domain/work/domain.md"), "changed"]]);
  const lines = (nav) => Object.fromEntries(nav.rows.filter((r) => r.change).map((r) => [r.key, r.change]));
  const nav = navigatorOf(changeTree, { area: "arc42", changes, collapsed: new Set([path("arc42/tdr")]) });
  assert.deepEqual(lines(nav), { [path("arc42/tdr")]: "added" });
  // An area is marked from the paths alone, its chapters read or not.
  assert.deepEqual(nav.areas.filter((a) => a.change).map((a) => [a.key, a.change]), [["domain", "changed"], ["arc42", "added"]]);
  const c4 = navigatorOf(changeTree, { area: "arc42", changes, c4Change: "changed" });
  assert.deepEqual(lines(c4), { "view:c4": "changed", [path("arc42/tdr")]: "added", [path("arc42/tdr/0028-b.md")]: "added" });
  assert.equal(c4.areas.find((a) => a.key === "arc42").change, "changed");
  assert.deepEqual(navigatorOf(changeTree, { area: "arc42" }).areas.filter((a) => a.change), []);
});
