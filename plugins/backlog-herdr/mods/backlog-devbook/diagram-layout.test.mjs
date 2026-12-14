// node --test diagram-layout.test.mjs — the layered layout: ranks, the root on top, cycles,
// crossings, box widths, orthogonal routes clear of boxes, labels clear of boxes, and tags.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LAYOUT, assignRanks, backEdges, boxWidth, countCrossings, layoutGraph, layoutTags, normalize, orderRanks, placeLabel } from "./diagram-layout.js";
import { METRICS, boxHeight, layoutOf, textWidth } from "./diagram.js";

const node = (id, extra = {}) => ({ id, title: id, ...extra });
const graphOf = (ids, pairs, extra = {}) => ({ nodes: ids.map((id) => node(id)), edges: pairs.map(([from, to, label]) => ({ from, to, ...(label ? { label } : {}) })), ...extra });
const rankOf = (layout, id) => layout.ranks.findIndex((r) => r.includes(id));
const boxOf = (layout, id) => layout.boxes.find((b) => b.id === id);
const rectOf = (b) => ({ x: b.x, y: b.y, w: b.w, h: boxHeight(b) });
const routeOf = (c) => [c.from, ...c.via, c.to].map(([x, y]) => ({ x, y }));
const EPS = 1e-6;

// True when segment a–b runs through the inside of rect r (its edge does not count).
function crossesInside(a, b, r) {
  const x0 = r.x + 0.5, x1 = r.x + r.w - 0.5, y0 = r.y + 0.5, y1 = r.y + r.h - 0.5;
  if (Math.abs(a.x - b.x) < EPS) {
    const lo = Math.min(a.y, b.y), hi = Math.max(a.y, b.y);
    return a.x > x0 && a.x < x1 && hi > y0 && lo < y1;
  }
  const lo = Math.min(a.x, b.x), hi = Math.max(a.x, b.x);
  return a.y > y0 && a.y < y1 && hi > x0 && lo < x1;
}
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function assertClean(layout) {
  const rects = layout.boxes.map(rectOf);
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) assert.ok(!overlap(rects[i], rects[j]), `boxes ${layout.boxes[i].id} and ${layout.boxes[j].id} overlap`);
  for (const c of layout.connectors) {
    const route = routeOf(c);
    for (let i = 1; i < route.length; i++) {
      const [a, b] = [route[i - 1], route[i]];
      assert.ok(Math.abs(a.x - b.x) < EPS || Math.abs(a.y - b.y) < EPS, `${c.id} segment ${i} is not orthogonal`);
      layout.boxes.forEach((box, k) => assert.ok(!crossesInside(a, b, rects[k]), `${c.id} segment ${i} crosses box ${box.id}`));
    }
    for (const p of route) assert.ok(p.x >= 0 && p.y >= 0, `${c.id} has a negative point`);
  }
}

test("a box is as wide as its widest text, held between the minimum and the maximum", () => {
  const pad = 2 * METRICS.padX + 2;
  assert.equal(boxWidth(node("A")), LAYOUT.minWidth);
  const long = "status : TaskStatusWithAVeryLongName";
  assert.equal(boxWidth(node("Task", { lines: [long] })), Math.ceil(textWidth(long, METRICS.body.size, { mono: true }) + pad));
  assert.equal(boxWidth(node("Tasks pane", { state: "building", stateNote: "changed here and more" })), Math.ceil(textWidth("building · changed here and more", METRICS.state.size) + pad));
  assert.equal(boxWidth(node("x".repeat(200))), LAYOUT.maxWidth);
  assert.equal(boxWidth(node("A", { w: 90 })), 90);
});

test("ranks follow the edges' direction, top to bottom", () => {
  const l = layoutGraph(graphOf(["a", "b", "c", "d"], [["a", "b"], ["b", "c"], ["a", "c"], ["a", "d"]]));
  assert.deepEqual([rankOf(l, "a"), rankOf(l, "b"), rankOf(l, "c"), rankOf(l, "d")], [0, 1, 2, 1]);
  assert.ok(boxOf(l, "a").y < boxOf(l, "b").y && boxOf(l, "b").y < boxOf(l, "c").y);
  assert.equal(boxOf(l, "b").y, boxOf(l, "d").y);
  assert.deepEqual(l.reversed, []);
  assertClean(l);
});

test("the chosen root is forced to the top rank, an edge into it turned round", () => {
  const g = graphOf(["Port", "Task", "Store"], [["Port", "Task"], ["Port", "Store"]], { root: "Task" });
  const l = layoutGraph(g);
  assert.deepEqual(l.ranks, [["Task"], ["Port"], ["Store"]]);
  // Without the root, Port would be the top rank.
  assert.deepEqual(layoutGraph({ ...g, root: undefined }).ranks.map((r) => [...r].sort()), [["Port"], ["Store", "Task"]]);
  assert.deepEqual(l.reversed, ["edge-0"]);
  // The turned edge still points at its own target: Port → Task arrives at Task from below.
  const c = l.connectors.find((x) => x.id === "edge-0");
  const task = rectOf(boxOf(l, "Task"));
  assert.equal(c.to[1], task.y + task.h);
  assert.ok(c.to[1] < c.from[1]);
  assertClean(l);
});

test("a cycle is broken by turning its back edge round, every edge kept and routed", () => {
  const g = graphOf(["Draft", "Ready", "Doing", "Done"], [["Draft", "Ready", "refine"], ["Ready", "Doing", "start"], ["Doing", "Ready", "pause"], ["Doing", "Done", "finish"], ["Done", "Draft", "reopen"]], { root: "Draft" });
  const l = layoutGraph(g);
  assert.deepEqual(l.ranks.map((r) => [...r].sort()), [["Draft"], ["Ready"], ["Doing"], ["Done"]]);
  assert.deepEqual([...l.reversed].sort(), ["edge-2", "edge-4"]);
  assert.equal(l.connectors.length, 5);
  for (const id of ["edge-2", "edge-4"]) {
    const c = l.connectors.find((x) => x.id === id);
    const e = g.edges[Number(id.slice(5))];
    const target = rectOf(boxOf(l, e.to));
    const source = rectOf(boxOf(l, e.from));
    assert.equal(c.to[1], target.y + target.h, `${id} enters its target's bottom`);
    assert.equal(c.from[1], source.y, `${id} leaves its source's top`);
  }
  // Done → Draft spans three ranks: it passes Ready and Doing beside them, never through.
  assertClean(l);
});

test("backEdges and assignRanks answer the same for a cycle with no root", () => {
  const { nodes, edges } = normalize(graphOf(["a", "b", "c"], [["a", "b"], ["b", "c"], ["c", "a"]]));
  const reversed = backEdges(nodes, edges);
  assert.deepEqual([...reversed], ["edge-2"]);
  const dag = edges.map((e) => (reversed.has(e.id) ? { from: e.to, to: e.from } : e));
  assert.deepEqual([...assignRanks(nodes, dag).entries()], [["a", 0], ["b", 1], ["c", 2]]);
});

test("barycentre sweeps take the crossings out of an order that has them", () => {
  const layers = [["a1", "a2"], ["b1", "b2"]];
  const segments = [{ from: "a1", to: "b2" }, { from: "a2", to: "b1" }];
  assert.equal(countCrossings(layers, segments), 1);
  const ordered = orderRanks(layers, segments);
  assert.equal(countCrossings(ordered, segments), 0);

  const l = layoutGraph(graphOf(["a1", "a2", "b1", "b2", "c1", "c2"], [["a1", "b2"], ["a2", "b1"], ["b1", "c2"], ["b2", "c1"], ["a1", "c1"]]));
  const segs = [];
  // Crossings between the boxes' own order: upper rank's x order against lower rank's.
  const layers2 = l.ranks.map((r) => [...r].sort((p, q) => boxOf(l, p).x - boxOf(l, q).x));
  for (const [from, to] of [["a1", "b2"], ["a2", "b1"], ["b1", "c2"], ["b2", "c1"]]) segs.push({ from, to });
  assert.equal(countCrossings(layers2, segs), 0);
  assertClean(l);
});

test("a long edge goes round the boxes of the ranks it passes", () => {
  const l = layoutGraph(graphOf(["a", "b", "c", "x", "y"], [["a", "b"], ["b", "c"], ["a", "c"], ["a", "x"], ["x", "y"], ["a", "y"]]));
  assertClean(l);
  const c = l.connectors.find((x) => x.id === "edge-2");
  assert.ok(c.via.length >= 2, "the long edge bends round");
});

// True when two orthogonal segments cross at a point inside both.
function cross(a, b, c, d) {
  const hv = (h1, h2, v1, v2) => Math.abs(h1.y - h2.y) < EPS && Math.abs(v1.x - v2.x) < EPS
    && v1.x > Math.min(h1.x, h2.x) + EPS && v1.x < Math.max(h1.x, h2.x) - EPS
    && h1.y > Math.min(v1.y, v2.y) + EPS && h1.y < Math.max(v1.y, v2.y) - EPS;
  return hv(a, b, c, d) || hv(c, d, a, b);
}

test("ports spread along a side and each jog runs on its own track, a fan crossing nothing", () => {
  const l = layoutGraph(graphOf(["root", "a", "b", "c", "d", "e"], ["a", "b", "c", "d", "e"].map((k) => ["root", k]), { root: "root" }));
  const starts = l.connectors.map((c) => c.from[0]);
  assert.equal(new Set(starts).size, 5);
  const routes = l.connectors.map(routeOf);
  for (let i = 0; i < routes.length; i++) for (let j = i + 1; j < routes.length; j++) {
    for (let p = 1; p < routes[i].length; p++) for (let q = 1; q < routes[j].length; q++) {
      assert.ok(!cross(routes[i][p - 1], routes[i][p], routes[j][q - 1], routes[j][q]), `${l.connectors[i].id} crosses ${l.connectors[j].id}`);
    }
  }
  const r = rectOf(boxOf(l, "root"));
  for (const c of l.connectors) assert.equal(c.from[1], r.y + r.h);
  const tracks = l.connectors.filter((c) => c.via.length).map((c) => c.via[0][1]);
  assert.equal(new Set(tracks).size, tracks.length);
  assertClean(l);
});

test("labels sit beside a segment of their connector and overlap no box and no other label", () => {
  const g = graphOf(["Task", "SubItem", "Recurrence", "AgendaTime", "ProjectionRef"], [
    ["Task", "SubItem", "0..*  contains"], ["Task", "Recurrence", "0..1  repeats by"],
    ["Task", "AgendaTime", "0..1  placed in My Day"], ["Task", "ProjectionRef", "0..*  projects to"],
  ], { root: "Task" });
  const l = layoutGraph(g);
  assertClean(l);
  const rects = l.boxes.map(rectOf);
  const labels = l.connectors.map((c) => {
    const at = { x: c.labelAt[0], y: c.labelAt[1], w: textWidth(c.label, METRICS.label.size) + 2 * METRICS.label.padX, h: METRICS.label.line };
    for (const r of rects) assert.ok(!overlap(at, r), `${c.label} overlaps a box`);
    const route = routeOf(c);
    const beside = route.slice(1).some((b, i) => {
      const a = route[i];
      const near = { x: Math.min(a.x, b.x) - LAYOUT.labelGap - 1, y: Math.min(a.y, b.y) - LAYOUT.labelGap - 1, w: Math.abs(a.x - b.x) + 2 * LAYOUT.labelGap + 2, h: Math.abs(a.y - b.y) + 2 * LAYOUT.labelGap + 2 };
      return overlap(at, near);
    });
    assert.ok(beside, `${c.label} is beside its connector`);
    return at;
  });
  for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) assert.ok(!overlap(labels[i], labels[j]), "two labels overlap");
  // diagram.js draws the label where the layout put it.
  const drawn = layoutOf(l);
  drawn.connectors.forEach((c, i) => assert.deepEqual([c.label.x, c.label.y], l.connectors[i].labelAt));
});

test("diagram.js draws the layout's routes as given", () => {
  const l = layoutGraph(graphOf(["a", "b", "c"], [["a", "b"], ["a", "c"], ["b", "c"]]));
  const drawn = layoutOf(l);
  drawn.connectors.forEach((c, i) => assert.deepEqual(c.route.map((p) => [p.x, p.y]), routeOf(l.connectors[i]).map((p) => [p.x, p.y])));
  assert.ok(drawn.connectors.every((c) => c.head));
});

test("placeLabel tries both sides, then falls back to the centre of the longest segment", () => {
  const route = [{ x: 0, y: 0 }, { x: 0, y: 100 }];
  const size = { w: 20, h: 10 };
  assert.deepEqual(placeLabel(route, size), { x: LAYOUT.labelGap, y: 45, w: 20, h: 10 });
  assert.deepEqual(placeLabel(route, size, [{ x: 1, y: 0, w: 50, h: 100 }]), { x: -LAYOUT.labelGap - 20, y: 45, w: 20, h: 10 });
  assert.deepEqual(placeLabel(route, size, [{ x: -50, y: 0, w: 100, h: 100 }]), { x: -10, y: 45, w: 20, h: 10 });
  assert.equal(placeLabel([{ x: 0, y: 0 }], size), null);
});

test("a self-loop, an unknown end, a duplicate node and an empty graph", () => {
  const l = layoutGraph({ nodes: [node("a"), node("a", { title: "dup" }), node("b")], edges: [{ from: "a", to: "a", label: "retry" }, { from: "a", to: "zzz" }, { from: "a", to: "b", arrow: false }] });
  assert.equal(l.boxes.length, 2);
  assert.equal(boxOf(l, "a").title, "a");
  assert.equal(l.connectors.length, 2);
  const loop = l.connectors[0];
  const r = rectOf(boxOf(l, "a"));
  assert.equal(loop.from[0], r.x + r.w);
  assert.equal(loop.to[0], r.x + r.w);
  assert.equal(l.connectors[1].arrow, false);
  assertClean(l);
  assert.deepEqual(layoutGraph({}), { boxes: [], connectors: [], tags: [], ranks: [], reversed: [] });
});

test("tags wrap in rows under the graph", () => {
  const l = layoutGraph({ nodes: [node("Task")], edges: [], tags: ["TaskType", "TaskStatus", "Priority", "SubItemStatus", "EntryView"] });
  const box = rectOf(l.boxes[0]);
  assert.equal(l.tags.length, 5);
  assert.ok(l.tags.every((t) => t.y > box.y + box.h));
  assert.ok(new Set(l.tags.map((t) => t.y)).size > 1, "they wrap");
  const rows = layoutTags(["a", "b"], 10, 20, 1000);
  assert.equal(rows[0].x, 10);
  assert.equal(rows[1].y, 20);
  assert.ok(rows[1].x > rows[0].x);
});

const labelBox = (c) => ({ x: c.labelAt[0], y: c.labelAt[1], w: textWidth(c.label, METRICS.label.size) + 2 * METRICS.label.padX, h: METRICS.label.line });

test("a self-loop's label sits right of its loop, clear of its own box and its neighbour", () => {
  for (const g of [
    { nodes: [node("A"), node("B")], edges: [{ from: "A", to: "A", label: "retries on failure" }] },
    graphOf(["R", "A", "B"], [["R", "A"], ["R", "B"], ["A", "A", "again"]]),
  ]) {
    const l = layoutGraph(g);
    const loop = l.connectors.find((c) => c.from[0] === c.to[0] && c.label);
    for (const b of l.boxes) assert.ok(!overlap(labelBox(loop), rectOf(b)), `the loop's label overlaps ${b.id}`);
    assertClean(l);
  }
});

test("no label and no point is placed at a negative coordinate", () => {
  const l = layoutGraph({ nodes: [node("A"), node("B")], edges: [{ from: "A", to: "B", label: "a quite long label here, longer" }, { from: "A", to: "B", label: "another long label here, longer" }] });
  for (const c of l.connectors) {
    assert.ok(c.labelAt[0] >= 0 && c.labelAt[1] >= 0, `${c.label} at ${c.labelAt}`);
    for (const [x, y] of [c.from, ...c.via, c.to]) assert.ok(x >= 0 && y >= 0);
  }
  assertClean(l);
});

test("edges sharing an id each keep their own route", () => {
  const l = layoutGraph({ nodes: [node("A"), node("B"), node("C")], edges: [{ id: "x", from: "A", to: "B" }, { id: "x", from: "A", to: "C" }, { id: "edge-1", from: "B", to: "C" }] });
  assert.equal(new Set(l.connectors.map((c) => c.id)).size, 3);
  assert.equal(l.connectors[0].to[1], boxOf(l, "B").y);
  assert.equal(l.connectors[1].to[1], boxOf(l, "C").y);
  assert.notEqual(l.connectors[0].to.join(), l.connectors[1].to.join());
});

test("tags of a graph with no node share rows", () => {
  const l = layoutGraph({ tags: ["A", "B", "C"] });
  assert.equal(new Set(l.tags.map((t) => t.y)).size, 1);
});
