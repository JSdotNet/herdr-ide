// node --test diagram.test.mjs — the diagram surface's geometry: box sizes and styles, routes,
// arrow heads, labels, bounds, fit, zoom and hit-testing.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BORDERS, MAX_ZOOM, METRICS, MIN_ZOOM, STATE_BOXES, SURFACE, ZOOMS, arrowHead, boundsOf, diagramKey, boxHeight, boxStyle, fitView, hitTest,
  initialView, labelRect, nextView, routeOf, scene, tagRect, toDiagram, toScreen, zoomAt, zoomLabel, zoomStep,
} from "./diagram.js";

const pts = (route) => route.map((p) => [p.x, p.y]);
const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg ?? ""} ${a} ≈ ${b}`);

test("the surface and its parts draw in the artboards' colours", () => {
  assert.equal(SURFACE.bg, "#18181B");
  assert.equal(SURFACE.border, "#353539");
  assert.equal(SURFACE.box, "#202023");
  assert.equal(SURFACE.line, "#737379");
  assert.deepEqual([BORDERS.solid.line, BORDERS.accent.line, BORDERS.teal.line, BORDERS.dashed.line], ["#545459", "#F2C14E", "#7FD1C1", "#737379"]);
  assert.deepEqual([BORDERS.solid.dashed, BORDERS.accent.dashed, BORDERS.teal.dashed, BORDERS.dashed.dashed], [false, false, false, true]);
});

test("a box's state outranks its border and draws on the delivery scale", () => {
  assert.equal(boxStyle({ border: "accent" }), BORDERS.accent);
  assert.equal(boxStyle({}), BORDERS.solid);
  assert.equal(boxStyle({ border: "nonsense" }), BORDERS.solid);
  assert.equal(boxStyle({ border: "accent", state: "planned" }), STATE_BOXES.planned);
  assert.deepEqual({ ...STATE_BOXES.built }, { line: "#72C086", dashed: false, bg: "#202023", ink: "#72C086", word: "built" });
  assert.deepEqual({ ...STATE_BOXES.building }, { line: "#7FD1C1", dashed: false, bg: "#0A2C31", ink: "#7FD1C1", word: "building" });
  assert.deepEqual({ ...STATE_BOXES.planned }, { line: "#8595AD", dashed: true, bg: null, ink: "#8595AD", word: "planned" });
  assert.equal(STATE_BOXES.drift.line, "#F0A868");
});

test("a box is as tall as its stereotype, title, body and state, unless the diagram says", () => {
  const m = METRICS;
  const bare = 2 + m.padY * 2 + m.title.line;
  assert.equal(boxHeight({ title: "Task" }), bare);
  assert.equal(boxHeight({ title: "Task", stereotype: "«aggregate root»" }), bare + m.stereotype.line);
  assert.equal(boxHeight({ title: "Task", lines: ["a", { text: "b", muted: true }] }), bare + 1 + m.padY * 2 + 2 * m.body.line);
  assert.equal(boxHeight({ title: "Task", state: "built" }), bare + m.state.gap + m.state.line + m.padY);
  assert.equal(boxHeight({ title: "Task", lines: ["a"], h: 90 }), 90);
});

test("two points in line are one segment", () => {
  assert.deepEqual(pts(routeOf({ from: [0, 0], to: [100, 0] })), [[0, 0], [100, 0]]);
  assert.deepEqual(pts(routeOf({ from: { x: 5, y: 0 }, to: { x: 5, y: 40 } })), [[5, 0], [5, 40]]);
});

test("two points out of line bend halfway, leaving along the longer distance or `start`", () => {
  assert.deepEqual(pts(routeOf({ from: [0, 0], to: [100, 40] })), [[0, 0], [50, 0], [50, 40], [100, 40]]);
  assert.deepEqual(pts(routeOf({ from: [0, 0], to: [40, 100] })), [[0, 0], [0, 50], [40, 50], [40, 100]]);
  assert.deepEqual(pts(routeOf({ from: [0, 0], to: [100, 40], start: "v" })), [[0, 0], [0, 20], [100, 20], [100, 40]]);
});

test("through via points each pair out of line bends once, and every segment is straight", () => {
  const route = routeOf({ from: [0, 0], via: [[50, 30]], to: [120, 60], start: "h" });
  assert.deepEqual(pts(route), [[0, 0], [50, 0], [50, 30], [120, 30], [120, 60]]);
  for (let i = 1; i < route.length; i++) {
    assert.ok(route[i].x === route[i - 1].x || route[i].y === route[i - 1].y, "orthogonal");
  }
  // A via already on the line adds no bend and no point.
  assert.deepEqual(pts(routeOf({ from: [0, 0], via: [[50, 0]], to: [100, 0] })), [[0, 0], [100, 0]]);
});

test("the arrow head's tip is the end, pointing along the last segment", () => {
  const head = arrowHead([{ x: 0, y: 0 }, { x: 0, y: 50 }]);
  assert.deepEqual(head[0], { x: 0, y: 50 });
  close(head[1].y, 50 - METRICS.arrow.length);
  close(head[2].y, 50 - METRICS.arrow.length);
  close(Math.abs(head[1].x - head[2].x), 2 * METRICS.arrow.half);
  assert.equal(arrowHead([{ x: 1, y: 1 }]), null);
});

test("a label sits on the middle of the longest segment", () => {
  const route = routeOf({ from: [0, 0], via: [[0, 20]], to: [200, 20] });
  const r = labelRect(route, "0..* contains");
  close(r.x + r.w / 2, 100);
  close(r.y + r.h / 2, 20);
  // Of equal segments, the first.
  const even = labelRect(routeOf({ from: [0, 0], to: [200, 20] }), "x");
  close(even.x + even.w / 2, 50);
  assert.equal(labelRect(route, ""), null);
});

test("the bounds take in every box, tag, route and label; an empty diagram has none", () => {
  assert.equal(boundsOf({}), null);
  const b = boundsOf({
    boxes: [{ x: 10, y: 20, w: 100, h: 50 }],
    tags: [{ x: 0, y: 200, text: "Priority" }],
    connectors: [{ from: [60, 70], to: [300, 120] }],
  });
  assert.equal(b.x, 0);
  assert.equal(b.y, 20);
  assert.equal(b.w, 300);
  assert.equal(b.y + b.h, 200 + tagRect({ text: "Priority" }).h);
});

test("fit centres the whole diagram at the largest zoom that fits, held in range", () => {
  const bounds = { x: 100, y: 50, w: 400, h: 200 };
  const v = fitView(bounds, { w: 232, h: 400 }, { padding: 16 });
  close(v.zoom, 0.5);
  const tl = toScreen(v, { x: 100, y: 50 });
  const br = toScreen(v, { x: 500, y: 250 });
  close(tl.x, 16);
  close(br.x, 216);
  close((tl.y + br.y) / 2, 200);
  // Fit, like opening, draws a small diagram at its size; it enlarges one only when asked to.
  assert.equal(fitView(bounds, { w: 5000, h: 5000 }).zoom, 1);
  assert.equal(fitView(bounds, { w: 5000, h: 5000 }, { max: 2 }).zoom, 2);
  assert.equal(fitView(bounds, { w: 10, h: 10 }).zoom, MIN_ZOOM);
  assert.equal(initialView(bounds, { w: 5000, h: 5000 }).zoom, 1);
  // A diagram too large for 25% is fitted below it.
  assert.ok(MIN_ZOOM < 0.25);
  close(fitView({ x: 0, y: 0, w: 4000, h: 4000 }, { w: 432, h: 432 }).zoom, 0.1);
  assert.equal(fitView(null, { w: 100, h: 100 }).zoom, 1);
  // The controls' strip at the foot is kept clear.
  const footed = fitView(bounds, { w: 1000, h: 232 + 34 }, { padding: 16, foot: 34 });
  close(footed.zoom, 1);
  close(toScreen(footed, { x: 500, y: 250 }).y, 232 - 16);
});

test("a different diagram on the same surface: fitted afresh, or its zoom kept and centred", () => {
  const viewport = { w: 600, h: 400 };
  const small = { x: 0, y: 0, w: 200, h: 100 };
  const large = { x: 0, y: 0, w: 2400, h: 1600 };
  // Still fitted: the new diagram's own fit.
  assert.deepEqual(nextView({ zoom: 1, x: 200, y: 150 }, true, small, large, viewport), initialView(large, viewport));
  // No view yet: the fit.
  assert.deepEqual(nextView(null, false, null, small, viewport), initialView(small, viewport));
  // Zoomed or panned, the same bounds (another focus on one level): the view kept.
  const panned = { zoom: 0.5, x: -40, y: 12 };
  assert.equal(nextView(panned, false, small, { ...small }, viewport), panned);
  // Zoomed, other bounds: the zoom kept, a small diagram centred, a large one's corner in sight.
  const centred = nextView(panned, false, large, small, viewport);
  assert.equal(centred.zoom, 0.5);
  close(centred.x, (600 - 100) / 2);
  close(centred.y, (400 - 50) / 2);
  const cornered = nextView(panned, false, small, large, viewport);
  assert.deepEqual([cornered.zoom, cornered.x, cornered.y], [0.5, 16, 16]);
});

test("the bounds take in an arrow head that reaches past its route", () => {
  const b = boundsOf({ connectors: [{ from: [10, 10], to: [10, 60] }] });
  close(b.x, 10 - METRICS.arrow.half);
  close(b.w, 2 * METRICS.arrow.half);
});

test("− and + walk the zoom steps and hold at the ends; the label is a whole percentage", () => {
  assert.equal(zoomStep(1, 1), 1.1);
  assert.equal(zoomStep(1, -1), 0.9);
  assert.equal(zoomStep(0.95, 1), 1);
  assert.equal(zoomStep(0.95, -1), 0.9);
  assert.equal(zoomStep(MAX_ZOOM, 1), MAX_ZOOM);
  assert.equal(zoomStep(MIN_ZOOM, -1), MIN_ZOOM);
  assert.deepEqual(ZOOMS, [...ZOOMS].sort((a, b) => a - b));
  assert.equal(zoomLabel(1), "100%");
  assert.equal(zoomLabel(0.333), "33%");
});

test("zooming about a point keeps that point over the same diagram point", () => {
  const view = { zoom: 1, x: 20, y: 30 };
  const at = { x: 150, y: 90 };
  const before = toDiagram(view, at);
  const next = zoomAt(view, 2, at);
  assert.equal(next.zoom, 2);
  const after = toDiagram(next, at);
  close(after.x, before.x);
  close(after.y, before.y);
  assert.equal(zoomAt(view, 99, at).zoom, MAX_ZOOM);
});

test("hit-testing finds the topmost box, then a tag, then a connector near its route", () => {
  const diagram = {
    boxes: [{ id: "under", x: 0, y: 0, w: 100, h: 100 }, { id: "over", x: 50, y: 50, w: 100, h: 100 }],
    tags: [{ id: "enum", x: 300, y: 0, text: "TaskStatus" }],
    connectors: [{ id: "c", from: [0, 300], to: [200, 300], label: "contains" }],
  };
  assert.equal(hitTest(diagram, { x: 75, y: 75 }).id, "over");
  assert.equal(hitTest(diagram, { x: 10, y: 10 }).id, "under");
  assert.equal(hitTest(diagram, { x: 305, y: 5 }).kind, "tag");
  assert.equal(hitTest(diagram, { x: 30, y: 303 }).id, "c");
  assert.equal(hitTest(diagram, { x: 30, y: 310 }), null);
  assert.equal(hitTest(diagram, { x: 30, y: 310 }, { tolerance: 12 }).id, "c");
  assert.equal(hitTest(diagram, { x: 900, y: 900 }), null);
  // A point in the surface goes through the view first.
  const view = { zoom: 2, x: 10, y: 10 };
  assert.equal(hitTest(diagram, toDiagram(view, { x: 160, y: 160 })).id, "over");
});

test("the scene multiplies every rectangle, route and head by the zoom", () => {
  const diagram = { boxes: [{ x: 10, y: 20, w: 100, h: 40 }], connectors: [{ from: [0, 0], to: [0, 50], label: "x" }], tags: [{ x: 4, y: 8, text: "T" }] };
  const s = scene(diagram, 2);
  assert.deepEqual(s.boxes[0].rect, { x: 20, y: 40, w: 200, h: 80 });
  assert.deepEqual(s.connectors[0].route, [{ x: 0, y: 0 }, { x: 0, y: 100 }]);
  assert.deepEqual(s.connectors[0].head[0], { x: 0, y: 100 });
  assert.equal(s.tags[0].rect.x, 8);
  assert.equal(scene({ connectors: [{ from: [0, 0], to: [9, 0], arrow: false }] }, 1).connectors[0].head, null);
});

test("diagramKey is equal for equal diagrams, rebuilt or not, and differs when a route moves", () => {
  const build = (y) => ({ boxes: [{ id: "a", x: 0, y: 0, w: 40, h: 20 }], connectors: [{ id: "c", route: [[0, 0], [0, y]] }], labelAt: new Map([["c", { x: 1, y }]]) });
  assert.equal(diagramKey(build(10)), diagramKey(build(10)));
  assert.notEqual(diagramKey(build(10)), diagramKey(build(12)));
});
