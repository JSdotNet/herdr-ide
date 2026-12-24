// A layered layout for the diagram surface (design artboards Model and C4): the model, C4 and
// state views hand it a graph and get back a diagram ./diagram.js draws — every box placed, every
// connector routed. Pure functions, no herdr import, so node --test reads it.
//
// A graph is what the views know, with no coordinate in it:
//
//   { nodes: [{ id, title, stereotype?, lines?, border?, state?, stateNote?, badge?, w? }],
//     edges: [{ id?, from, to, label?, arrow?, both?, dashed? }],
//     root?:  the node id forced to the top rank,
//     tags?:  [text…] }
//
// layoutGraph(graph) answers { boxes, connectors, tags } in diagram.js's shape, px at 100%:
//
//   1. Ranks. A cycle is broken by turning its back edges round (a depth-first walk from the root,
//      then from each node in order); every edge into the root is turned round first, so the root
//      has nothing above it. Each node's rank is its longest path from a source, so every edge
//      runs down at least one rank. An edge across several ranks gets a slot in each rank between.
//   2. Order. Barycentre sweeps, down then up, order each rank by the mean position of its
//      neighbours in the rank before; the order with the fewest crossings is kept.
//   3. Boxes. Each is as wide as its widest text and as tall as diagram.js says, ranks top to
//      bottom, each box pulled toward the centre of its neighbours without overlapping the next.
//   4. Connectors. Each leaves its box's bottom and enters the other's top, ports spread along the
//      side in the order of the other ends, and runs on its own horizontal track in the gap
//      between two ranks, so it crosses no box; a turned-round edge runs up, its arrow at the
//      original target. A label sits beside one of its segments where it overlaps no box and no
//      other label.
//
// Tags — enums on a class diagram — wrap in rows under the graph, as wide as it is.

import { METRICS, STATE_BOXES, badgeWidth, boxHeight, tagRect, textWidth } from "./diagram.js";

export const LAYOUT = Object.freeze({
  margin: 16,
  nodeGap: 24,
  rankGap: 48,
  trackGap: 10,
  minWidth: 112,
  maxWidth: 280,
  sweeps: 8,
  loop: 16,
  tagGap: 6,
  labelGap: 3,
});

const EPSILON = 1e-6;
// How wide the tag rows of a graph with no node run.
const EMPTY_TAG_ROW = 480;
const lineText = (l) => (typeof l === "string" ? l : String(l?.text ?? ""));

// A box's width from its text: the widest of its stereotype, title and badge, body lines and
// state line, with its padding and 1 px edges, held in [minWidth, maxWidth]. A node's own `w` wins.
export function boxWidth(node, { minWidth = LAYOUT.minWidth, maxWidth = LAYOUT.maxWidth } = {}) {
  if (Number.isFinite(node?.w) && node.w > 0) return node.w;
  const m = METRICS;
  const widths = [textWidth(node?.title ?? node?.id, m.title.size) + badgeWidth(node?.badge)];
  if (node?.stereotype) widths.push(textWidth(node.stereotype, m.stereotype.size));
  for (const l of Array.isArray(node?.lines) ? node.lines : []) widths.push(textWidth(lineText(l), m.body.size, { mono: true }));
  const s = STATE_BOXES[node?.state];
  if (s) widths.push(textWidth(node.stateNote ? `${s.word} · ${node.stateNote}` : s.word, m.state.size));
  const w = Math.ceil(Math.max(...widths) + 2 * m.padX + 2);
  return Math.min(maxWidth, Math.max(minWidth, w));
}

// The graph's nodes and edges cleaned: a duplicate node id after the first dropped, an edge to or
// from an unknown node dropped, an edge id already taken made unique with a suffix.
export function normalize(graph) {
  const nodes = [];
  const seen = new Set();
  for (const n of Array.isArray(graph?.nodes) ? graph.nodes : []) {
    const id = n?.id == null ? "" : String(n.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    nodes.push({ ...n, id });
  }
  const ids = new Set();
  const edges = (Array.isArray(graph?.edges) ? graph.edges : [])
    .map((e, i) => {
      let id = String(e?.id ?? `edge-${i}`);
      while (ids.has(id)) id = `${id}~${i}`;
      ids.add(id);
      return { ...e, id, from: String(e?.from ?? ""), to: String(e?.to ?? "") };
    })
    .filter((e) => seen.has(e.from) && seen.has(e.to));
  const root = graph?.root != null && seen.has(String(graph.root)) ? String(graph.root) : null;
  return { nodes, edges, root };
}

// The ids of the edges turned round to leave no cycle: every edge into the root, then each back
// edge a depth-first walk finds, starting at the root and then at each unvisited node in order.
// A self-loop is not in it: it takes no rank.
export function backEdges(nodes, edges, root = null) {
  const reversed = new Set();
  const out = new Map(nodes.map((n) => [n.id, []]));
  for (const e of edges) {
    if (e.from === e.to) continue;
    if (root && e.to === root) {
      reversed.add(e.id);
      continue;
    }
    out.get(e.from).push(e);
  }
  const state = new Map(); // 1 on the walk's stack, 2 done
  const visit = (start) => {
    const stack = [{ id: start, i: 0 }];
    state.set(start, 1);
    while (stack.length) {
      const top = stack.at(-1);
      const next = out.get(top.id)[top.i++];
      if (!next) {
        state.set(top.id, 2);
        stack.pop();
        continue;
      }
      const s = state.get(next.to);
      if (s === 1) reversed.add(next.id);
      else if (!s) {
        state.set(next.to, 1);
        stack.push({ id: next.to, i: 0 });
      }
    }
  };
  if (root) visit(root);
  for (const n of nodes) if (!state.get(n.id)) visit(n.id);
  return reversed;
}

// Each node's rank, its longest path from a source along the acyclic edges ({ from, to }).
export function assignRanks(nodes, dag) {
  const indeg = new Map(nodes.map((n) => [n.id, 0]));
  const out = new Map(nodes.map((n) => [n.id, []]));
  for (const e of dag) {
    out.get(e.from).push(e.to);
    indeg.set(e.to, indeg.get(e.to) + 1);
  }
  const rank = new Map(nodes.map((n) => [n.id, 0]));
  const queue = nodes.filter((n) => indeg.get(n.id) === 0).map((n) => n.id);
  for (let q = 0; q < queue.length; q++) {
    const u = queue[q];
    for (const v of out.get(u)) {
      rank.set(v, Math.max(rank.get(v), rank.get(u) + 1));
      indeg.set(v, indeg.get(v) - 1);
      if (indeg.get(v) === 0) queue.push(v);
    }
  }
  return rank;
}

// How many pairs of segments cross between each two adjacent ranks. `layers` is the order of each
// rank, `segments` the { from, to } between a rank and the next.
export function countCrossings(layers, segments) {
  const pos = new Map();
  const rankOf = new Map();
  layers.forEach((layer, r) => layer.forEach((id, i) => { pos.set(id, i); rankOf.set(id, r); }));
  const byRank = new Map();
  for (const s of segments) {
    const r = rankOf.get(s.from);
    if (!byRank.has(r)) byRank.set(r, []);
    byRank.get(r).push([pos.get(s.from), pos.get(s.to)]);
  }
  let crossings = 0;
  for (const list of byRank.values()) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const [a1, b1] = list[i];
        const [a2, b2] = list[j];
        if ((a1 - a2) * (b1 - b2) < 0) crossings++;
      }
    }
  }
  return crossings;
}

// Each rank's order after barycentre sweeps: down, each rank by its upper neighbours' mean
// position, then up by its lower neighbours'; a node with none keeps its place. Answers the order
// with the fewest crossings seen, the first of equals.
export function orderRanks(layers, segments, { sweeps = LAYOUT.sweeps } = {}) {
  const up = new Map();
  const down = new Map();
  for (const s of segments) {
    if (!down.has(s.from)) down.set(s.from, []);
    if (!up.has(s.to)) up.set(s.to, []);
    down.get(s.from).push(s.to);
    up.get(s.to).push(s.from);
  }
  let current = layers.map((l) => [...l]);
  let best = current.map((l) => [...l]);
  let bestCount = countCrossings(best, segments);
  const reorder = (layer, neighbours, fixed) => {
    const pos = new Map(fixed.map((id, i) => [id, i]));
    const keyed = layer.map((id, i) => {
      const ns = (neighbours.get(id) ?? []).filter((n) => pos.has(n));
      const bary = ns.length ? ns.reduce((sum, n) => sum + pos.get(n), 0) / ns.length : null;
      return { id, i, bary };
    });
    // A node with no neighbour holds its index; the rest sort around it by barycentre.
    const placed = keyed.map((k) => ({ ...k, key: k.bary ?? (k.i * Math.max(1, fixed.length - 1)) / Math.max(1, layer.length - 1) }));
    placed.sort((a, b) => a.key - b.key || a.i - b.i);
    return placed.map((k) => k.id);
  };
  for (let s = 0; s < sweeps && bestCount > 0; s++) {
    for (let r = 1; r < current.length; r++) current[r] = reorder(current[r], up, current[r - 1]);
    for (let r = current.length - 2; r >= 0; r--) current[r] = reorder(current[r], down, current[r + 1]);
    const count = countCrossings(current, segments);
    if (count < bestCount) {
      bestCount = count;
      best = current.map((l) => [...l]);
    }
  }
  return best;
}

const overlaps = (a, b, pad = 0) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;

// Where a label of size { w, h } sits beside a route: beside the longest segment first, then the
// next — right of a vertical one, then left; above a horizontal one, then below — the first place
// that overlaps no rectangle in `avoid`. With none free, centred on the longest segment.
export function placeLabel(route, size, avoid = [], { gap = LAYOUT.labelGap } = {}) {
  if (!Array.isArray(route) || route.length < 2) return null;
  const segments = [];
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1];
    const b = route[i];
    segments.push({ a, b, len: Math.hypot(b.x - a.x, b.y - a.y), i });
  }
  segments.sort((p, q) => q.len - p.len || p.i - q.i);
  const { w, h } = size;
  for (const { a, b, len } of segments) {
    if (len < EPSILON) continue;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const vertical = Math.abs(a.x - b.x) < EPSILON;
    const candidates = vertical
      ? [{ x: mx + gap, y: my - h / 2 }, { x: mx - gap - w, y: my - h / 2 }]
      : [{ x: mx - w / 2, y: my - gap - h }, { x: mx - w / 2, y: my + gap }];
    for (const c of candidates) {
      const rect = { x: c.x, y: c.y, w, h };
      if (!avoid.some((r) => overlaps(rect, r))) return rect;
    }
  }
  const { a, b } = segments[0];
  return { x: (a.x + b.x) / 2 - w / 2, y: (a.y + b.y) / 2 - h / 2, w, h };
}

const labelSize = (label) => {
  const m = METRICS.label;
  return { w: textWidth(label, m.size) + 2 * m.padX, h: m.line };
};

// The graph laid out: the diagram diagram.js draws, plus `ranks` (each rank's node ids, top to
// bottom) and `reversed` (the ids of the edges turned round to break a cycle).
export function layoutGraph(graph, options = {}) {
  const o = { ...LAYOUT, ...options };
  const { nodes, edges, root } = normalize(graph);
  if (nodes.length === 0) return { boxes: [], connectors: [], tags: layoutTags(graph?.tags, o.margin, o.margin, EMPTY_TAG_ROW, o), ranks: [], reversed: [] };

  const reversed = backEdges(nodes, edges, root);
  const dag = edges
    .filter((e) => e.from !== e.to)
    .map((e) => (reversed.has(e.id) ? { edge: e, from: e.to, to: e.from } : { edge: e, from: e.from, to: e.to }));
  const rank = assignRanks(nodes, dag);

  // Each node and each slot a long edge passes through, with its width.
  const items = new Map(nodes.map((n) => [n.id, { id: n.id, node: n, w: boxWidth(n, o), h: boxHeight(n), rank: rank.get(n.id) }]));
  // A box with a self-loop keeps room on its right for the loop and the widest of its labels.
  const loops = new Map();
  for (const e of edges.filter((x) => x.from === x.to)) {
    const label = e.label ? labelSize(e.label).w + o.labelGap : 0;
    loops.set(e.from, Math.max(loops.get(e.from) ?? 0, o.loop + o.labelGap + label));
  }
  const rankCount = Math.max(...[...rank.values()]) + 1;
  const layers = Array.from({ length: rankCount }, () => []);
  for (const n of nodes) layers[rank.get(n.id)].push(n.id);

  const segments = [];
  const chains = dag.map((d) => {
    const ids = [d.from];
    for (let r = rank.get(d.from) + 1; r < rank.get(d.to); r++) {
      const id = `\u0000${d.edge.id}:${r}`;
      items.set(id, { id, dummy: true, w: 0, h: 0, rank: r });
      layers[r].push(id);
      ids.push(id);
    }
    ids.push(d.to);
    for (let i = 1; i < ids.length; i++) segments.push({ from: ids[i - 1], to: ids[i], chain: d });
    return { ...d, ids };
  });

  const order = orderRanks(layers, segments, o);

  // Vertical: ranks top to bottom, each as tall as its tallest box, the gap below it tall enough
  // for one track per segment that has to jog sideways (counted after x is known).
  const spaceFor = (id) => items.get(id).w + (loops.get(id) ?? 0);
  const x = new Map();
  for (const layer of order) {
    let cx = 0;
    for (const id of layer) {
      x.set(id, cx);
      cx += spaceFor(id) + o.nodeGap;
    }
  }
  const centre = (id) => x.get(id) + items.get(id).w / 2;
  const ups = new Map();
  const downs = new Map();
  for (const s of segments) {
    if (!downs.has(s.from)) downs.set(s.from, []);
    if (!ups.has(s.to)) ups.set(s.to, []);
    downs.get(s.from).push(s.to);
    ups.get(s.to).push(s.from);
  }
  const place = (layer, neighbours) => {
    const want = layer.map((id) => {
      const ns = neighbours.get(id) ?? [];
      const c = ns.length ? ns.reduce((sum, n) => sum + centre(n), 0) / ns.length : centre(id);
      return c - items.get(id).w / 2;
    });
    let prevRight = -Infinity;
    const placed = layer.map((id, i) => {
      const v = Math.max(want[i], prevRight);
      prevRight = v + spaceFor(id) + o.nodeGap;
      return v;
    });
    // Pushing right only drifts the rank; shift it back by the mean overshoot.
    const drift = placed.reduce((sum, v, i) => sum + (v - want[i]), 0) / layer.length;
    layer.forEach((id, i) => x.set(id, placed[i] - Math.max(0, drift)));
  };
  for (let pass = 0; pass < 4; pass++) {
    for (let r = 1; r < order.length; r++) place(order[r], ups);
    for (let r = order.length - 2; r >= 0; r--) place(order[r], downs);
  }
  const minX = Math.min(...[...x.entries()].map(([, v]) => v));
  for (const [id, v] of x) x.set(id, v - minX + o.margin);

  // Ports: a node's bottom side spreads its downward segments in the order of their lower ends,
  // its top its upward ones in the order of their upper ends; a slot is one point.
  const portX = new Map(); // `${from}>${to}` → [x at from, x at to]
  const spread = (id, list, otherX) => {
    const it = items.get(id);
    const sorted = [...list].sort((a, b) => otherX(a) - otherX(b));
    return new Map(sorted.map((s, i) => [s, it.dummy ? x.get(id) : x.get(id) + (it.w * (i + 1)) / (sorted.length + 1)]));
  };
  const bottomPorts = new Map();
  const topPorts = new Map();
  for (const id of items.keys()) {
    const outs = segments.filter((s) => s.from === id);
    const ins = segments.filter((s) => s.to === id);
    bottomPorts.set(id, spread(id, outs, (s) => centre(s.to)));
    topPorts.set(id, spread(id, ins, (s) => centre(s.from)));
  }
  for (const s of segments) portX.set(s, [bottomPorts.get(s.from).get(s), topPorts.get(s.to).get(s)]);

  // Tracks: each segment whose two ends are not in line gets its own, so no two horizontal runs
  // share a line. Those jogging left come first, the leftmost on top; then those jogging right,
  // the rightmost on top — so a fan out of one box does not cross itself.
  const tracks = order.map(() => []);
  for (const s of segments) {
    const [a, b] = portX.get(s);
    if (Math.abs(a - b) > EPSILON) tracks[items.get(s.from).rank].push(s);
  }
  const trackKey = (seg) => {
    const [a, b] = portX.get(seg);
    return b < a ? [0, a, b] : [1, -a, -b];
  };
  tracks.forEach((list) => list.sort((p, q) => {
    const [kp, kq] = [trackKey(p), trackKey(q)];
    return kp[0] - kq[0] || kp[1] - kq[1] || kp[2] - kq[2];
  }));
  const labelled = order.map((_, r) => segments.some((s) => items.get(s.from).rank === r && s.chain.edge.label));
  const gapBelow = order.map((_, r) => Math.max(o.rankGap, (tracks[r].length + 1) * o.trackGap + (labelled[r] ? 2 * METRICS.label.line : 0)));
  const rankTop = [];
  const rankHeight = order.map((layer) => Math.max(0, ...layer.map((id) => items.get(id).h)));
  let y = o.margin;
  for (let r = 0; r < order.length; r++) {
    rankTop.push(y);
    y += rankHeight[r] + gapBelow[r];
  }
  const trackY = new Map();
  tracks.forEach((list, r) => {
    const bottom = rankTop[r] + rankHeight[r];
    list.forEach((s, k) => trackY.set(s, bottom + (gapBelow[r] * (k + 1)) / (list.length + 1)));
  });

  const boxes = nodes.map((n) => {
    const it = items.get(n.id);
    const { w: _w, ...rest } = n;
    return { ...rest, x: x.get(n.id), y: rankTop[it.rank], w: it.w };
  });
  const rects = boxes.map((b) => ({ x: b.x, y: b.y, w: b.w, h: boxHeight(b) }));
  const rectOf = new Map(boxes.map((b, i) => [b.id, rects[i]]));

  // A chain's route, top to bottom: out of the upper box's bottom, down to its track, across,
  // down through each slot, and into the lower box's top.
  const routeOfChain = (chain) => {
    const pts = [];
    for (let i = 1; i < chain.ids.length; i++) {
      const s = segments.find((g) => g.chain.edge === chain.edge && g.from === chain.ids[i - 1] && g.to === chain.ids[i]);
      const [ax, bx] = portX.get(s);
      const fromIt = items.get(s.from);
      const toIt = items.get(s.to);
      const ay = fromIt.dummy ? rankTop[fromIt.rank] : rankTop[fromIt.rank] + fromIt.h;
      const by = rankTop[toIt.rank];
      // Out of the upper box; through a slot, from the rank's top to below its boxes.
      pts.push({ x: ax, y: ay });
      if (fromIt.dummy) pts.push({ x: ax, y: rankTop[fromIt.rank] + rankHeight[fromIt.rank] });
      if (trackY.has(s)) {
        pts.push({ x: ax, y: trackY.get(s) });
        pts.push({ x: bx, y: trackY.get(s) });
      }
      pts.push({ x: bx, y: by });
    }
    return dedupe(pts);
  };

  const placedLabels = [];
  const connectors = [];
  const routeById = new Map(chains.map((c) => [c.edge.id, c.edge.from === c.from ? routeOfChain(c) : routeOfChain(c).reverse()]));
  for (const e of edges) {
    let route;
    if (e.from === e.to) {
      const r = rectOf.get(e.from);
      const x0 = r.x + r.w;
      route = [{ x: x0, y: r.y + r.h / 3 }, { x: x0 + o.loop, y: r.y + r.h / 3 }, { x: x0 + o.loop, y: r.y + (2 * r.h) / 3 }, { x: x0, y: r.y + (2 * r.h) / 3 }];
    } else {
      route = routeById.get(e.id);
    }
    const connector = {
      id: e.id,
      from: [route[0].x, route[0].y],
      to: [route.at(-1).x, route.at(-1).y],
      via: route.slice(1, -1).map((p) => [p.x, p.y]),
      start: route.length > 1 && Math.abs(route[0].x - route[1].x) < EPSILON ? "v" : "h",
    };
    if (e.arrow === false) connector.arrow = false;
    if (e.both) connector.both = true;
    if (e.dashed) connector.dashed = true;
    if (e.label) {
      connector.label = e.label;
      const at = placeLabel(route, labelSize(e.label), [...rects, ...placedLabels], o);
      placedLabels.push(at);
      connector.labelAt = [at.x, at.y];
    }
    connectors.push(connector);
  }

  // A label placed left of or above the leftmost or topmost route moves everything clear of 0.
  const dx = Math.max(0, ...placedLabels.map((r) => -r.x));
  const dy = Math.max(0, ...placedLabels.map((r) => -r.y));
  if (dx > 0 || dy > 0) {
    const move = ([px, py]) => [px + dx, py + dy];
    for (const b of boxes) Object.assign(b, { x: b.x + dx, y: b.y + dy });
    for (const r of [...rects, ...placedLabels]) Object.assign(r, { x: r.x + dx, y: r.y + dy });
    for (const c of connectors) {
      Object.assign(c, { from: move(c.from), to: move(c.to), via: c.via.map(move) });
      if (c.labelAt) c.labelAt = move(c.labelAt);
    }
  }
  const right = Math.max(...rects.map((r) => r.x + r.w), ...placedLabels.map((r) => r.x + r.w));
  const bottom = Math.max(...rects.map((r) => r.y + r.h), ...placedLabels.map((r) => r.y + r.h));
  const tags = layoutTags(graph?.tags, o.margin, bottom + o.rankGap / 2, right - o.margin, o);
  return { boxes, connectors, tags, ranks: order.map((l) => l.filter((id) => !items.get(id).dummy)), reversed: [...reversed] };
}

// Drops a point equal to the one before it, and a middle point on a straight run.
function dedupe(pts) {
  const out = [];
  for (const p of pts) {
    const last = out.at(-1);
    if (last && Math.abs(last.x - p.x) < EPSILON && Math.abs(last.y - p.y) < EPSILON) continue;
    if (out.length >= 2) {
      const a = out.at(-2);
      if ((Math.abs(a.x - last.x) < EPSILON && Math.abs(last.x - p.x) < EPSILON) || (Math.abs(a.y - last.y) < EPSILON && Math.abs(last.y - p.y) < EPSILON)) out.pop();
    }
    out.push(p);
  }
  return out;
}

// Tags in rows from (x, y), wrapping before one would pass `width` (at least one per row).
export function layoutTags(texts, x, y, width, { tagGap = LAYOUT.tagGap } = {}) {
  const list = (Array.isArray(texts) ? texts : []).map((t) => String(t ?? "")).filter(Boolean);
  const out = [];
  let cx = x;
  let cy = y;
  for (const [i, text] of list.entries()) {
    const r = tagRect({ x: 0, y: 0, text });
    if (cx > x && cx + r.w > x + Math.max(width, r.w)) {
      cx = x;
      cy += r.h + tagGap;
    }
    out.push({ id: `tag-${i}`, x: cx, y: cy, text });
    cx += r.w + tagGap;
  }
  return out;
}
