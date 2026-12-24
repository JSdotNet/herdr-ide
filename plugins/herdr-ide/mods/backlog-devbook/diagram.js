// The diagram surface's geometry (design artboards Model and C4): what a diagram holds, how big
// each part of it is, the orthogonal route of a connector and its arrow head, the bounds, the fit,
// the zoom steps and what lies under the pointer. Pure functions, no herdr import, so node --test
// reads it; ./diagram-view.js draws what scene() lays out.
//
// A diagram is placed by coordinates, in px at 100%:
//
//   { boxes:      [{ id, x, y, w, h?, title, stereotype?, lines?, border?, state?,
//                    stateNote?, badge? }],
//     connectors: [{ id?, from: [x, y], to: [x, y], via?: [[x, y]…], start?, label?, labelAt?,
//                    arrow?, both?, dashed? }],
//     tags:       [{ id?, x, y, text }] }
//
// A box's `lines` are its body, each a string or { text, muted }; `border` is solid (the default),
// accent, teal or dashed; `state` — built, building, planned or drift, the tab's delivery scale —
// outranks `border` and adds its word under the body, `stateNote` after it ("building · changed
// here"); `badge`, a short count, ends the title line. A connector runs from `from` through each
// `via` to `to` in horizontal and vertical segments only, `start` ("h" or "v") saying which way it
// leaves; `labelAt` ([x, y], the label's top-left) places its label, which otherwise centres on the
// longest segment; `arrow: false` drops its head, `both` adds one at `from`,
// and `dashed` draws its line dashed. ./diagram-layout.js places boxes and routes
// connectors from a graph instead. A tag is a dashed chip, an enum on a class diagram. No
// coordinate is negative: the layer the view draws in starts at (0, 0).

import { colors, delivery, state as stateTones } from "./backlog-theme.js";

// backlog-area's full-screen state ({ area, … } while one is full screen), and the command that
// toggles the Tool panes' full screen as that area strip's own button does: Open full size.
export const FULL = "backlog.full";
export const TOOLS_FULL = "backlog-area.tools-full";

// The surface and the ink of each part, the artboards' values.
export const SURFACE = Object.freeze({
  // The one colour the stylesheet has no token for: the artboards' diagram ground.
  bg: "#18181B",
  border: colors.backgroundRaised, // #353539
  box: colors.backgroundAlt, // #202023
  divider: colors.border, // #545459
  line: colors.borderStrong, // #737379
  label: colors.textSecondary,
  title: colors.textPrimary,
  body: colors.textSecondary,
  muted: colors.textDisabled,
  tag: colors.border,
});

// A box's edge per `border`: its colour, solid or dashed, its fill, and the stereotype's ink.
export const BORDERS = Object.freeze({
  solid: Object.freeze({ line: colors.border, dashed: false, bg: SURFACE.box, ink: colors.textSecondary }),
  accent: Object.freeze({ line: colors.primary, dashed: false, bg: SURFACE.box, ink: colors.primary }),
  teal: Object.freeze({ line: stateTones.working, dashed: false, bg: SURFACE.box, ink: stateTones.working }),
  dashed: Object.freeze({ line: colors.borderStrong, dashed: true, bg: null, ink: colors.textSecondary }),
});

// A box that carries a delivery state, drawn on the C4 artboard's scale: built a green edge,
// building teal on the info surface, planned a dashed slate edge with no fill, drift amber.
export const STATE_BOXES = Object.freeze({
  built: Object.freeze({ line: delivery.built, dashed: false, bg: SURFACE.box, ink: delivery.built, word: "built" }),
  building: Object.freeze({ line: delivery.building, dashed: false, bg: colors.info, ink: delivery.building, word: "building" }),
  planned: Object.freeze({ line: delivery.planned, dashed: true, bg: null, ink: delivery.planned, word: "planned" }),
  drift: Object.freeze({ line: delivery.drift, dashed: false, bg: SURFACE.box, ink: delivery.drift, word: "drift" }),
});

// The type and spacing a box, a label and a tag are drawn with, px at 100%.
export const METRICS = Object.freeze({
  padX: 10,
  padY: 6,
  stereotype: Object.freeze({ size: 10, line: 14 }),
  title: Object.freeze({ size: 12, line: 16 }),
  body: Object.freeze({ size: 11, line: 18 }),
  state: Object.freeze({ size: 10, line: 14, gap: 4 }),
  label: Object.freeze({ size: 10, line: 14, padX: 4 }),
  tag: Object.freeze({ size: 11, line: 15, padX: 7, padY: 2 }),
  badge: Object.freeze({ size: 10, padX: 4, gap: 4 }),
  arrow: Object.freeze({ length: 7, half: 4 }),
  radius: 6,
});

// The zoom steps − and + walk, and the range a fit and a pinch stay in. The steps under 25% are
// for a level as large as the desktop container's components, so Fit can show it whole.
export const ZOOMS = Object.freeze([0.1, 0.15, 0.25, 0.33, 0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3]);
export const MIN_ZOOM = ZOOMS[0];
export const MAX_ZOOM = ZOOMS.at(-1);
const EPSILON = 1e-6;

const num = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
const pointOf = (p) => ({ x: num(Array.isArray(p) ? p[0] : p?.x), y: num(Array.isArray(p) ? p[1] : p?.y) });
export const clampZoom = (z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, num(z, 1)));

// A text's width estimated from its length: herdr measures nothing before it draws, and a
// label's chip or a tag's border needs a width to sit behind it. `mono` for the body's font.
export function textWidth(text, size, { mono = false } = {}) {
  return String(text ?? "").length * size * (mono ? 0.6 : 0.56);
}

// A badge's width on the title line, its gap before it included; 0 for a box with none.
export function badgeWidth(badge) {
  if (badge === undefined || badge === null || badge === "") return 0;
  const m = METRICS.badge;
  return textWidth(String(badge), m.size) + 2 * m.padX + 2 + m.gap;
}

// The way a box is drawn: its delivery state's when it carries one, else its border's.
export function boxStyle(box) {
  const s = STATE_BOXES[box?.state];
  if (s) return s;
  return BORDERS[box?.border] ?? BORDERS.solid;
}

const lineText = (l) => (typeof l === "string" ? l : String(l?.text ?? ""));

// A box's height when the diagram gives none: its 1 px edge top and bottom, the stereotype, the
// title, a divider and the body, then the state's word.
export function boxHeight(box) {
  if (Number.isFinite(box?.h) && box.h > 0) return box.h;
  const m = METRICS;
  let h = 2 + m.padY * 2 + m.title.line;
  if (box?.stereotype) h += m.stereotype.line;
  const lines = Array.isArray(box?.lines) ? box.lines : [];
  if (lines.length) h += 1 + m.padY * 2 + lines.length * m.body.line;
  if (STATE_BOXES[box?.state]) h += m.state.gap + m.state.line + m.padY;
  return h;
}

export function boxRect(box) {
  return { x: num(box?.x), y: num(box?.y), w: Math.max(0, num(box?.w, 160)), h: boxHeight(box) };
}

export function tagRect(tag) {
  const m = METRICS.tag;
  return { x: num(tag?.x), y: num(tag?.y), w: textWidth(tag?.text, m.size) + 2 * m.padX + 2, h: m.line + 2 * m.padY + 2 };
}

// Drops a point equal to the one before it, and a middle point on a straight run.
function simplify(points) {
  const out = [];
  for (const p of points) {
    const last = out.at(-1);
    if (last && Math.abs(last.x - p.x) < EPSILON && Math.abs(last.y - p.y) < EPSILON) continue;
    out.push(p);
    while (out.length >= 3) {
      const [a, b, c] = out.slice(-3);
      const straight = (Math.abs(a.x - b.x) < EPSILON && Math.abs(b.x - c.x) < EPSILON) || (Math.abs(a.y - b.y) < EPSILON && Math.abs(b.y - c.y) < EPSILON);
      if (!straight) break;
      out.splice(out.length - 2, 1);
    }
  }
  return out;
}

const aligned = (a, b) => Math.abs(a.x - b.x) < EPSILON || Math.abs(a.y - b.y) < EPSILON;
const directionOf = (a, b) => (Math.abs(a.y - b.y) < EPSILON ? "h" : "v");

// A connector's route: horizontal and vertical segments from `from` through each `via` to `to`.
// With no via, two points out of line meet with a bend halfway — across, down, across when it
// leaves horizontally — and the way it leaves is `start`, else the longer of the two distances.
// Through via points, each pair out of line gets one bend, turning from the way the last segment
// ran.
export function routeOf(connector) {
  const from = pointOf(connector?.from);
  const to = pointOf(connector?.to);
  const via = (Array.isArray(connector?.via) ? connector.via : []).map(pointOf);
  const start = connector?.start === "h" || connector?.start === "v" ? connector.start : null;
  if (via.length === 0) {
    if (aligned(from, to)) return simplify([from, to]);
    const way = start ?? (Math.abs(to.x - from.x) >= Math.abs(to.y - from.y) ? "h" : "v");
    if (way === "h") {
      const mx = (from.x + to.x) / 2;
      return simplify([from, { x: mx, y: from.y }, { x: mx, y: to.y }, to]);
    }
    const my = (from.y + to.y) / 2;
    return simplify([from, { x: from.x, y: my }, { x: to.x, y: my }, to]);
  }
  const stops = [from, ...via, to];
  const out = [from];
  let way = start ?? "h";
  for (let i = 1; i < stops.length; i++) {
    const a = out.at(-1);
    const b = stops[i];
    if (!aligned(a, b)) {
      // Across then down ends running down, so the next bend leaves across again: `way` holds.
      out.push(way === "h" ? { x: b.x, y: a.y } : { x: a.x, y: b.y });
    } else {
      way = directionOf(a, b) === "h" ? "v" : "h";
    }
    out.push(b);
  }
  return simplify(out);
}

// The arrow head at a route's end: a triangle whose tip is the last point, pointing along the
// last segment. Null for a route of one point.
export function arrowHead(route, { length = METRICS.arrow.length, half = METRICS.arrow.half } = {}) {
  if (!Array.isArray(route) || route.length < 2) return null;
  const tip = route.at(-1);
  const from = route.at(-2);
  const dx = tip.x - from.x;
  const dy = tip.y - from.y;
  const d = Math.hypot(dx, dy);
  if (d < EPSILON) return null;
  const ux = dx / d;
  const uy = dy / d;
  const bx = tip.x - ux * length;
  const by = tip.y - uy * length;
  return [
    { x: tip.x, y: tip.y },
    { x: bx - uy * half, y: by + ux * half },
    { x: bx + uy * half, y: by - ux * half },
  ];
}

// Where a connector's label sits: its top-left at `at` when the diagram places it, else centred on
// the middle of its longest segment, the first of equals.
export function labelRect(route, label, at = null) {
  if (!label || !Array.isArray(route) || route.length < 2) return null;
  const m = METRICS.label;
  const w = textWidth(label, m.size) + 2 * m.padX;
  if (at) {
    const p = pointOf(at);
    return { x: p.x, y: p.y, w, h: m.line };
  }
  let best = null;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1];
    const b = route[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (!best || len > best.len + EPSILON) best = { len, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }
  return { x: best.x - w / 2, y: best.y - m.line / 2, w, h: m.line };
}

const union = (rects) => {
  const shown = rects.filter((r) => r && Number.isFinite(r.x) && Number.isFinite(r.y));
  if (shown.length === 0) return null;
  const x = Math.min(...shown.map((r) => r.x));
  const y = Math.min(...shown.map((r) => r.y));
  const right = Math.max(...shown.map((r) => r.x + (r.w ?? 0)));
  const bottom = Math.max(...shown.map((r) => r.y + (r.h ?? 0)));
  return { x, y, w: right - x, h: bottom - y };
};

const listOf = (diagram, key) => (Array.isArray(diagram?.[key]) ? diagram[key] : []);

// A diagram's content as a string: equal for two diagrams that draw the same, however often they
// were rebuilt, so a cache keyed by it survives a rebuild. A Map is written as its entries.
export const diagramKey = (diagram) =>
  JSON.stringify(diagram ?? null, (_, v) => (v instanceof Map ? [...v] : v instanceof Set ? [...v] : v));

// Every part of a diagram in diagram space, px at 100%: each box's rectangle and style, each
// connector's route, its heads (`tail` the one at `from`) and label, and each tag's rectangle.
export function layoutOf(diagram) {
  const boxes = listOf(diagram, "boxes").map((b, i) => ({ id: b.id ?? `box-${i}`, box: b, rect: boxRect(b), style: boxStyle(b) }));
  const connectors = listOf(diagram, "connectors").map((c, i) => {
    const route = routeOf(c);
    return { id: c.id ?? `connector-${i}`, connector: c, route, head: c.arrow === false ? null : arrowHead(route), tail: c.both ? arrowHead([...route].reverse()) : null, label: labelRect(route, c.label, c.labelAt) };
  });
  const tags = listOf(diagram, "tags").map((t, i) => ({ id: t.id ?? `tag-${i}`, tag: t, rect: tagRect(t) }));
  return { boxes, connectors, tags };
}

// The rectangle every part of a diagram lies in; null for an empty one.
export function boundsOf(diagram) {
  const l = layoutOf(diagram);
  return union([
    ...l.boxes.map((b) => b.rect),
    ...l.tags.map((t) => t.rect),
    ...l.connectors.flatMap((c) => [...[...c.route, ...(c.head ?? []), ...(c.tail ?? [])].map((p) => ({ x: p.x, y: p.y, w: 0, h: 0 })), c.label]),
  ]);
}

// A view is { zoom, x, y }: a diagram point p is drawn at p × zoom + (x, y) in the surface.
export const toScreen = (view, p) => ({ x: p.x * view.zoom + view.x, y: p.y * view.zoom + view.y });
export const toDiagram = (view, p) => ({ x: (p.x - view.x) / view.zoom, y: (p.y - view.y) / view.zoom });

// The view that shows the whole diagram centred in a viewport { w, h }, `padding` px clear of its
// edge and `foot` px more clear of its bottom (where the controls sit), at the largest zoom in
// [min, max] that fits, never past 100% unless `max` says so: a small diagram is drawn at its size,
// by Fit as when it opens. An empty diagram is shown at 100%.
export function fitView(bounds, viewport, { padding = 16, foot = 0, min = MIN_ZOOM, max = 1 } = {}) {
  const vw = Math.max(0, num(viewport?.w));
  const vh = Math.max(0, num(viewport?.h) - Math.max(0, num(foot)));
  if (!bounds) return { zoom: 1, x: padding, y: padding };
  const room = (v) => Math.max(1, v - 2 * padding);
  const zx = bounds.w > 0 ? room(vw) / bounds.w : Infinity;
  const zy = bounds.h > 0 ? room(vh) / bounds.h : Infinity;
  const fitted = Math.min(zx, zy);
  const zoom = Math.min(max, Math.max(min, Number.isFinite(fitted) ? fitted : 1));
  return {
    zoom,
    x: (vw - bounds.w * zoom) / 2 - bounds.x * zoom,
    y: (vh - bounds.h * zoom) / 2 - bounds.y * zoom,
  };
}

// The view a diagram opens at: the fit, so opening and Fit agree.
export const initialView = (bounds, viewport, options = {}) => fitView(bounds, viewport, { ...options, max: 1 });

// The view for a different diagram handed to a surface showing `view`: the fit while the surface
// is still fitted; else the same view when the bounds are the same (another focus on one level),
// else the same zoom with the new diagram centred, its top-left corner kept in sight when it is
// larger than the surface.
export function nextView(view, fitted, before, after, viewport, options = {}) {
  if (!view || fitted || !after) return initialView(after, viewport, options);
  const same = before && ["x", "y", "w", "h"].every((k) => Math.abs(before[k] - after[k]) < 0.5);
  if (same) return view;
  const pad = num(options.padding, 16);
  const vw = Math.max(0, num(viewport?.w));
  const vh = Math.max(0, num(viewport?.h) - Math.max(0, num(options.foot)));
  const z = view.zoom;
  return { zoom: z, x: Math.max(pad, (vw - after.w * z) / 2) - after.x * z, y: Math.max(pad, (vh - after.h * z) / 2) - after.y * z };
}

// The next step up (dir 1) or down (dir -1) from `zoom`, held at the ends of ZOOMS.
export function zoomStep(zoom, dir) {
  const z = num(zoom, 1);
  if (dir > 0) return ZOOMS.find((s) => s > z + EPSILON) ?? MAX_ZOOM;
  return [...ZOOMS].reverse().find((s) => s < z - EPSILON) ?? MIN_ZOOM;
}

// A view at another zoom that keeps the surface point `at` over the same diagram point.
export function zoomAt(view, zoom, at) {
  const z = clampZoom(zoom);
  const k = z / view.zoom;
  return { zoom: z, x: at.x - (at.x - view.x) * k, y: at.y - (at.y - view.y) * k };
}

export const zoomLabel = (zoom) => `${Math.round(num(zoom, 1) * 100)}%`;

const inside = (r, p, pad = 0) => p.x >= r.x - pad && p.x <= r.x + r.w + pad && p.y >= r.y - pad && p.y <= r.y + r.h + pad;

function segmentDistance(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 < EPSILON ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

// What lies under diagram point `p`: the topmost box (the last drawn), else a tag, else a
// connector's label, else a connector within `tolerance` diagram px of its route. Null over
// nothing. Answers { kind, id, item }.
export function hitTest(diagram, p, { tolerance = 4 } = {}) {
  const l = layoutOf(diagram);
  for (let i = l.boxes.length - 1; i >= 0; i--) {
    if (inside(l.boxes[i].rect, p)) return { kind: "box", id: l.boxes[i].id, item: l.boxes[i].box };
  }
  for (let i = l.tags.length - 1; i >= 0; i--) {
    if (inside(l.tags[i].rect, p)) return { kind: "tag", id: l.tags[i].id, item: l.tags[i].tag };
  }
  for (let i = l.connectors.length - 1; i >= 0; i--) {
    const c = l.connectors[i];
    if (c.label && inside(c.label, p)) return { kind: "connector", id: c.id, item: c.connector };
  }
  let best = null;
  for (const c of l.connectors) {
    for (let i = 1; i < c.route.length; i++) {
      const d = segmentDistance(p, c.route[i - 1], c.route[i]);
      if (d <= tolerance && (!best || d < best.d)) best = { d, c };
    }
  }
  return best ? { kind: "connector", id: best.c.id, item: best.c.connector } : null;
}

const scaled = (r, z) => (r ? { x: r.x * z, y: r.y * z, w: r.w * z, h: r.h * z } : null);
const scaledPoint = (p, z) => ({ x: p.x * z, y: p.y * z });

// layoutOf at a zoom: every rectangle, route and head multiplied by it, in the layer the view's
// (x, y) offsets. What the gpui file draws, so panning moves the layer and redraws no path.
export function scene(diagram, zoom) {
  const z = clampZoom(zoom);
  const l = layoutOf(diagram);
  return {
    zoom: z,
    boxes: l.boxes.map((b) => ({ ...b, rect: scaled(b.rect, z) })),
    connectors: l.connectors.map((c) => ({
      ...c,
      route: c.route.map((p) => scaledPoint(p, z)),
      head: c.head ? c.head.map((p) => scaledPoint(p, z)) : null,
      tail: c.tail ? c.tail.map((p) => scaledPoint(p, z)) : null,
      label: scaled(c.label, z),
    })),
    tags: l.tags.map((t) => ({ ...t, rect: scaled(t.rect, z) })),
  };
}
