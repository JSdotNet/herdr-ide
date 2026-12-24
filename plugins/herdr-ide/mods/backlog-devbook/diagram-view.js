// The diagram surface the Devbook tab's diagram views draw on (design artboards Model and C4), in
// gpui-kit: no browser and no image. A #18181B panel with a 1 px #353539 edge holds the boxes, the
// orthogonal connectors with their heads and labels and the dashed tags ./diagram.js lays out, and
// at its foot the controls: − 100% +, Fit, and Open full size.
//
//   const surface = new DiagramSurface("model-task");   // held by the view, one per diagram shown
//   surface.render(t, diagram, { height, onSelect })     // an element, each render
//
// The surface opens fitted, never past 100% (Fit too), and keeps fitting as it is resized until
// the reader zooms or pans; a different diagram handed to it is fitted afresh while it is. Dragging pans; Ctrl (⌘ on macOS) with the wheel, or a pinch, zooms about the
// pointer; the wheel alone scrolls the pane. A press that does not drag is hit-tested and handed
// to onSelect({ kind, id, item }). Open full size asks backlog-area to show the Tool panes full
// screen, as the area strip's own button does, and reads Exit full size while it is.
//
// Panning moves one layer: the connectors' paths are built once per diagram, by its content, and zoom.

import { div, PathBuilder } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { run, settings, shared } from "herdr";
import { colors, fontWeight, fonts } from "./backlog-theme.js";
import { FULL, METRICS, SURFACE, TOOLS_FULL, boundsOf, diagramKey, fitView, hitTest, initialView, nextView, scene, toDiagram, zoomAt, zoomLabel, zoomStep } from "./diagram.js";

const TOOLS = "tools";

// A press that moves less than this, px, is a click rather than a drag.
const DRAG = 3;
// How fast Ctrl with the wheel zooms: e^(px × WHEEL), so a trackpad's many small steps add up to
// what one notch does (a 120 px notch, about 10%).
const WHEEL = 0.0008;
// The controls' strip at the foot, which a fit keeps the diagram clear of.
const FOOT = 34;
// How many diagrams keep their connector paths: the ones on screen and a few just left.
const PATH_DIAGRAMS = 8;
// A dashed connector's dash and gap, px.
const DASH = [4, 3];

// Sizes and positions come in the window's pixels; the layout is drawn at herdr's zoom.
const appZoom = () => Number(settings()?.zoom) || 1;
// A pointer's position in the layer's frame: inside the surface's 1 px edge.
const local = (e) => {
  const z = appZoom();
  const p = e?.local_position ?? (e?.bounds && e?.position ? { x: e.position.x - e.bounds.x, y: e.position.y - e.bounds.y } : null);
  return p ? { x: p.x / z - 1, y: p.y / z - 1 } : null;
};
// A press on a control is the control's: it neither starts a pan nor selects what lies beneath.
const own = (el) => el.on_mouse_down("left", (_e, cx) => cx.stop_propagation());

export class DiagramSurface {
  constructor(id) {
    this.id = id;
    this.view = null; // { zoom, x, y }, null until the surface knows its size
    this.shown = null; // the diagram the view was worked out for
    this.fitted = true; // still the fit: resizing fits again
    this.size = null; // { w, h } px at herdr's zoom 1
    this.height = 470; // the height the surface was last drawn at, for a fit before it has a size
    this.drag = null; // { at, view, moved, down }
    // diagram → diagramKey(diagram), worked out once per object: every view hands the surface a
    // memoised diagram, so the key is stringified once per new diagram, not once per frame.
    this.keys = new WeakMap();
    this.paths = new Map(); // diagramKey → Map(zoom → { lines, dashes, heads }), the latest PATH_DIAGRAMS kept
  }

  // The view the surface shows now, worked out against its size (or a guess before it has one).
  viewport() {
    return this.size ?? { w: 520, h: this.height };
  }

  // A different diagram is fitted afresh while the surface is still fitted; after a zoom or pan
  // it keeps the view when it lies where the last one did, else the zoom with it centred.
  current(diagram) {
    if (diagram !== this.shown || !this.view) {
      const before = this.shown ? boundsOf(this.shown) : null;
      this.view = nextView(this.view, this.fitted, before, boundsOf(diagram), this.viewport(), { foot: FOOT });
      this.shown = diagram;
    }
    return this.view;
  }

  fit(diagram, cx) {
    this.view = fitView(boundsOf(diagram), this.viewport(), { foot: FOOT });
    this.shown = diagram;
    this.fitted = true;
    cx?.notify();
  }

  zoomTo(zoom, at, cx) {
    if (!this.view) return;
    const centre = at ?? { x: (this.size?.w ?? 0) / 2, y: (this.size?.h ?? 0) / 2 };
    this.view = zoomAt(this.view, zoom, centre);
    this.fitted = false;
    cx?.notify();
  }

  // The diagram's scene at a zoom, kept while neither changes: a chapter with several diagrams draws
  // them all in one render, which herdr stops when it runs long.
  sceneOf(diagram, zoom) {
    if (this.drawn?.diagram !== diagram || this.drawn.zoom !== zoom) this.drawn = { diagram, zoom, scene: scene(diagram, zoom) };
    return this.drawn.scene;
  }

  // The connectors' solid lines in one stroked path, the dashed in another and their heads in one
  // filled path, at a zoom; null for a path nothing is in.
  shapes(diagram, s) {
    let id = this.keys.get(diagram);
    if (id === undefined) this.keys.set(diagram, (id = diagramKey(diagram)));
    let byZoom = this.paths.get(id);
    if (byZoom) this.paths.delete(id);
    else byZoom = new Map();
    this.paths.set(id, byZoom); // the most recently drawn last
    if (this.paths.size > PATH_DIAGRAMS) this.paths.delete(this.paths.keys().next().value);
    const key = s.zoom.toFixed(4);
    if (!byZoom.has(key)) {
      if (byZoom.size > 8) byZoom.clear();
      const stroke = (dashed) => {
        const drawn = s.connectors.filter((c) => c.route.length > 1 && Boolean(c.connector.dashed) === dashed);
        if (!drawn.length) return null;
        const b = PathBuilder.stroke(1);
        if (dashed) b.dash_array(DASH);
        for (const c of drawn) {
          // Half a pixel in, so a 1 px line falls on one row of pixels rather than two.
          b.move_to(c.route[0].x + 0.5, c.route[0].y + 0.5);
          for (const p of c.route.slice(1)) b.line_to(p.x + 0.5, p.y + 0.5);
        }
        return b.build();
      };
      let heads = null;
      const tips = s.connectors.flatMap((c) => [c.head, c.tail]).filter(Boolean);
      if (tips.length) {
        const b = PathBuilder.fill();
        for (const tip of tips) b.add_polygon(tip.map((p) => [p.x + 0.5, p.y + 0.5]), true);
        heads = b.build();
      }
      byZoom.set(key, { lines: stroke(false), dashes: stroke(true), heads });
    }
    return byZoom.get(key);
  }

  // One box: its stereotype and title (its badge at the title's end), a divider, its body lines,
  // and its state's word.
  box(b, z) {
    const m = METRICS;
    const { rect, style, box } = b;
    const lines = Array.isArray(box.lines) ? box.lines : [];
    const el = v_flex().id(`${this.id}-${b.id}`).absolute().left(rect.x).top(rect.y).w(rect.w).h(rect.h)
      .overflow_hidden().rounded(m.radius * z).border(1).border_color(style.line)
      .when(Boolean(style.bg), (e) => e.bg(style.bg))
      .when(style.dashed, (e) => e.border_dashed())
      .child(v_flex().px(m.padX * z).py(m.padY * z)
        .when(Boolean(box.stereotype), (e) => e.child(div().h(m.stereotype.line * z).text_size(m.stereotype.size * z).text_color(style.ink).truncate().child(String(box.stereotype))))
        .child(h_flex().h(m.title.line * z).gap(m.badge.gap * z).items_center()
          .child(div().flex_1().min_w(0).text_size(m.title.size * z).font_weight(fontWeight.semibold).text_color(SURFACE.title).truncate().child(String(box.title ?? "")))
          .when(box.badge !== undefined && box.badge !== null && box.badge !== "", (e) => e.child(div().flex_none().px(m.badge.padX * z).rounded(3 * z).border(1)
            .border_color(SURFACE.divider).bg(SURFACE.bg).text_size(m.badge.size * z).text_color(SURFACE.label).child(String(box.badge))))));
    if (lines.length) {
      el.child(div().h(1).flex_none().bg(SURFACE.divider));
      el.child(v_flex().px(m.padX * z).py(m.padY * z).font_family(fonts.mono)
        .children(lines.map((l) => div().h(m.body.line * z).text_size(m.body.size * z).truncate()
          .text_color(typeof l === "object" && l?.muted ? SURFACE.muted : SURFACE.body)
          .child(typeof l === "string" ? l : String(l?.text ?? "")))));
    }
    if (style.word && box.state) {
      el.child(div().px(m.padX * z).mt(m.state.gap * z).h(m.state.line * z).flex_none()
        .text_size(m.state.size * z).text_color(style.ink).truncate().child(box.stateNote ? `${style.word} · ${box.stateNote}` : style.word));
    }
    return el;
  }

  // A connector's label, on the surface's ground so the line does not run through the words.
  label(c, z) {
    const m = METRICS.label;
    return div().absolute().left(c.label.x).top(c.label.y).w(c.label.w).h(c.label.h).flex().items_center().justify_center()
      .bg(SURFACE.bg).text_size(m.size * z).text_color(SURFACE.label).whitespace_nowrap()
      .child(String(c.connector.label));
  }

  tag(tg, z) {
    const m = METRICS.tag;
    return div().absolute().left(tg.rect.x).top(tg.rect.y).w(tg.rect.w).h(tg.rect.h).flex().items_center().justify_center()
      .rounded(4 * z).border(1).border_dashed().border_color(SURFACE.tag)
      .text_size(m.size * z).text_color(SURFACE.label).whitespace_nowrap()
      .child(String(tg.tag.text ?? ""));
  }

  control(id, label, tooltip, onClick) {
    return own(div().id(`${this.id}-${id}`)).px(8).py(3).rounded(4).border(1).border_color(colors.border).bg(colors.background)
      .text_size(11).text_color(colors.textSecondary).whitespace_nowrap()
      .cursor_pointer().hover((s) => s.bg(colors.backgroundRaised)).on_click((_e, cx) => onClick(cx))
      .tooltip(tooltip)
      .child(label);
  }

  // The foot's controls: − 100% + (the percentage back to 100%), Fit, and Open full size.
  controls(diagram, view) {
    const full = shared(FULL)?.area === TOOLS;
    const zoomGroup = own(h_flex().id(`${this.id}-zoom`)).items_center().rounded(4).border(1).border_color(colors.border).bg(colors.background)
      .text_size(11).text_color(colors.textSecondary)
      .child(div().id(`${this.id}-zoom-out`).px(8).py(3).cursor_pointer().hover((s) => s.bg(colors.backgroundRaised))
        .tooltip("Zoom out").on_click((_e, cx) => this.zoomTo(zoomStep(view.zoom, -1), null, cx)).child("−"))
      .child(div().id(`${this.id}-zoom-reset`).px(4).py(3).cursor_pointer().hover((s) => s.bg(colors.backgroundRaised))
        .tooltip("Back to 100%").on_click((_e, cx) => this.zoomTo(1, null, cx)).child(zoomLabel(view.zoom)))
      .child(div().id(`${this.id}-zoom-in`).px(8).py(3).cursor_pointer().hover((s) => s.bg(colors.backgroundRaised))
        .tooltip("Zoom in").on_click((_e, cx) => this.zoomTo(zoomStep(view.zoom, 1), null, cx)).child("+"));
    return h_flex().absolute().right(10).bottom(10).gap(4).items_center()
      .child(zoomGroup)
      .child(this.control("fit", "Fit", "Show the whole diagram", (cx) => this.fit(diagram, cx)))
      .child(this.control("full", full ? "Exit full size" : "Open full size",
        full ? "Give the other areas back" : "Show the Tool panes full screen", () => run(TOOLS_FULL)));
  }

  render(_t, diagram, { height = 470, onSelect = null } = {}) {
    this.height = height;
    const view = this.current(diagram);
    const s = this.sceneOf(diagram, view.zoom);
    const z = s.zoom;
    const { lines, dashes, heads } = this.shapes(diagram, s);
    // The layer reaches the diagram's far corner, so no path is cut at its edge.
    const bounds = boundsOf(diagram);
    const layer = div().absolute().left(view.x).top(view.y)
      .w(Math.max(1, ((bounds?.x ?? 0) + (bounds?.w ?? 0)) * z + 2))
      .h(Math.max(1, ((bounds?.y ?? 0) + (bounds?.h ?? 0)) * z + 2));
    if (lines) layer.child(window.paint_path(lines, SURFACE.line).absolute().top(0).left(0).size_full());
    if (dashes) layer.child(window.paint_path(dashes, SURFACE.line).absolute().top(0).left(0).size_full());
    if (heads) layer.child(window.paint_path(heads, SURFACE.line).absolute().top(0).left(0).size_full());
    for (const c of s.connectors) if (c.label) layer.child(this.label(c, z));
    for (const tg of s.tags) layer.child(this.tag(tg, z));
    for (const b of s.boxes) layer.child(this.box(b, z));

    return div().id(this.id).relative().w_full().h(height).flex_none().overflow_hidden()
      .rounded(8).border(1).border_color(SURFACE.border).bg(SURFACE.bg).font_family(fonts.base)
      .on_size_change((size, cx) => {
        const zoom = appZoom();
        const next = { w: size.width / zoom, h: size.height / zoom };
        const was = this.size;
        if (was && Math.abs(was.w - next.w) < 0.5 && Math.abs(was.h - next.h) < 0.5) return;
        this.size = next;
        if (this.fitted) this.view = initialView(boundsOf(diagram), next, { foot: FOOT });
        cx.notify();
      })
      .on_mouse_down("left", (e, _cx) => {
        this.drag = { at: e.position, down: local(e), view: this.view, moved: false };
      })
      .on_window_mouse_move((e, cx) => {
        const d = this.drag;
        if (!d) return;
        // A move with the left button no longer held ends a drag whose release was missed.
        if (e.pressed_button !== "left") { this.drag = null; return; }
        const zoom = appZoom();
        const dx = (e.position.x - d.at.x) / zoom;
        const dy = (e.position.y - d.at.y) / zoom;
        if (!d.moved && Math.hypot(dx, dy) < DRAG) return;
        d.moved = true;
        this.view = { ...d.view, x: d.view.x + dx, y: d.view.y + dy };
        this.fitted = false;
        cx.notify();
      })
      .on_window_mouse_up("left", (_e, cx) => {
        const d = this.drag;
        this.drag = null;
        if (!d || d.moved || !d.down || !onSelect) return;
        const hit = hitTest(diagram, toDiagram(this.view, d.down), { tolerance: 4 / this.view.zoom });
        if (hit) onSelect(hit, cx);
      })
      .on_scroll_wheel((e, cx) => {
        if (!(e.modifiers?.control || e.modifiers?.platform)) return;
        const at = local(e);
        const dy = e.delta?.y ?? 0;
        if (!at || dy === 0) return;
        cx.stop_propagation();
        this.zoomTo(this.view.zoom * Math.exp(dy * WHEEL), at, cx);
      })
      .on_pinch((e, cx) => {
        const at = local(e);
        if (!at) return;
        cx.stop_propagation();
        this.zoomTo(this.view.zoom * (1 + (e.delta ?? 0)), at, cx);
      })
      .child(layer)
      .child(this.controls(diagram, view));
  }
}
