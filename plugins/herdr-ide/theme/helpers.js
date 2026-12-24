// The hand-written half of backlog-theme.js: generate.mjs appends everything below the import to
// the generated tokens, so a mod imports one file. Edit this file, then run generate.mjs.
//
// Each helper styles a gpui-kit element a mod built and returns it, so the mod keeps its own ids,
// children and click handlers:
//
//   import { row, badge, sectionHeader, button } from "./backlog-theme.js";
//   row(h_flex().id("agent-x"), { selected }).child(...)
//
// Sizes tokens.json has no token for — a 30px row, 11px labels, 13px body text, a 6px row
// corner — are the design's (the Backlog layout in herdr artboards) and live in `design`.
import { colors, fonts, fontWeight, herdr, radius, spacing, state } from "./backlog-theme.js";

// The design's measures that are not tokens in tokens.json.
export const design = Object.freeze({ rowHeight: 30, rowRadius: 6, labelSize: 11, bodySize: 13, badgeSize: 18, buttonHeight: 28, buttonSize: 12, titleSize: 14, headingSize: 15, cardRadius: 8 });

// The colours a mod draws with, by herdr's theme names, always Backlog's: pass herdr's `theme()`
// and every name the layout sets comes back as Backlog's value, whatever theme the person picked,
// while the names Backlog has no token for (the terminal's `ansi`, `selection`) stay herdr's. The
// design's tints that herdr has no name for are added under their own: `strong` (the stronger
// border of an input or an outlined button), `light` (the hovered brand), `warning` (the needs-you
// card), `error` and `errorText`, `success` and `successText`, `info` (the working tag).
export function palette(base = {}) {
  return Object.freeze({
    ...base,
    ...herdr.colors,
    strong: colors.borderStrong,
    light: colors.primaryLight,
    warning: colors.warning,
    error: colors.error,
    errorText: colors.errorText,
    success: colors.success,
    successText: colors.successText,
    info: colors.info,
  });
}

// The state colour for a herdr agent state: working, blocked (needs you), done, idle; anything
// else is idle.
export function stateColor(name) {
  if (name === "blocked" || name === "needsYou" || name === "needs-you") return state.needsYou;
  return state[name] ?? state.idle;
}

// A list row: the menu's and the queue's 30px line, selected on the raised surface.
export function row(el, { selected = false, hover = true } = {}) {
  return el
    .h(design.rowHeight)
    .px(spacing.sm)
    .gap(spacing.sm)
    .items_center()
    .rounded(design.rowRadius)
    .text_size(design.bodySize)
    .text_color(colors.textPrimary)
    .when(selected, (s) => s.bg(colors.backgroundRaised))
    .when(hover, (s) => s.hover((h) => h.bg(colors.backgroundRaised)));
}

// A count or needs-you badge: a pill in a state colour with inverse ink.
export function badge(el, { tone = "needsYou" } = {}) {
  return el
    .flex()
    .min_w(design.badgeSize)
    .h(design.badgeSize)
    .px(5)
    .rounded(radius.full)
    .items_center()
    .justify_center()
    .bg(stateColor(tone))
    .text_color(colors.textInverse)
    .text_size(design.labelSize)
    .font_weight(fontWeight.bold);
}

// A section header: the caps label over a list ("2 · AGENTS"). Pass the words; it upper-cases them.
export function sectionHeader(el, title) {
  return el
    .px(spacing.sm)
    .py(spacing.xs)
    .gap(spacing.sm)
    .items_center()
    .font_family(fonts.base)
    .text_size(design.labelSize)
    .font_weight(fontWeight.semibold)
    .text_color(colors.textSecondary)
    .when(title !== undefined, (s) => s.child(String(title).toUpperCase()));
}

// A button: outlined on the surface, or the brand fill when it is the one primary action.
export function button(el, { primary = false } = {}) {
  return el
    .flex()
    .h(design.buttonHeight)
    .px(spacing.sm)
    .items_center()
    .justify_center()
    .rounded(design.rowRadius)
    .border(1)
    .border_color(primary ? colors.primary : colors.border)
    .bg(primary ? colors.primary : "#00000000")
    .text_color(primary ? colors.textInverse : colors.textPrimary)
    .text_size(design.buttonSize)
    .font_weight(fontWeight.medium)
    .hover((s) => s.bg(primary ? colors.primaryLight : colors.backgroundRaised));
}

// The look of an inline message by tone: its surface, the ink of its edge and marker, and the
// marker's glyph, so the tone never rests on colour alone. Warning and info take the herdr state
// inks the needs-you and working cards already edge with: the design keeps the warning and info
// tints as surfaces, never as ink. Any other tone is an error.
const MESSAGE_TONES = Object.freeze({
  error: Object.freeze({ surface: colors.error, ink: colors.errorText, glyph: "✕" }),
  warning: Object.freeze({ surface: colors.warning, ink: state.needsYou, glyph: "!" }),
  info: Object.freeze({ surface: colors.info, ink: state.working, glyph: "i" }),
});

export function messageTone(tone) {
  return MESSAGE_TONES[tone] ?? MESSAGE_TONES.error;
}

// An inline error, warning or info message: a bordered strip on its tone's surface, led by a
// round marker with the tone's glyph. The helpers build no element, so the mod passes its own
// `div()` as `marker`; the text and any action follow as the mod's own children:
//
//   message(h_flex(), { tone: "warning", marker: div() }).child(div().flex_1().child(text))
export function message(el, { tone = "error", marker } = {}) {
  const { surface, ink, glyph } = messageTone(tone);
  return el
    .flex()
    .items_center()
    .gap(spacing.sm)
    .px(spacing.sm)
    .py(6)
    .rounded(design.rowRadius)
    .border(1)
    .border_color(ink)
    .bg(surface)
    .text_size(12)
    .text_color(colors.textPrimary)
    .when(marker !== undefined, (s) => s.child(
      marker
        .flex()
        .flex_none()
        .w(16)
        .h(16)
        .rounded(radius.full)
        .items_center()
        .justify_center()
        .border(1)
        .border_color(ink)
        .text_color(ink)
        .text_size(design.labelSize)
        .font_weight(fontWeight.bold)
        .child(glyph),
    ));
}

// The Devbook tab's delivery scale: Built, Building, Planned and Drift, each a state hue the
// tokens already carry, plus the bar's empty `track` and the `off` dot of a hidden state.
export const delivery = Object.freeze({
  built: state.done,
  building: state.working,
  planned: state.idle,
  drift: state.needsYou,
  track: colors.backgroundRaised,
  off: colors.border,
});

// A devbook chapter's status pill per DevbookStatus badge modifier: its surface (`bg`, none for
// an outlined one), its ink and, for archived, its edge. "" is a word the folder does not know.
export const statusTones = Object.freeze({
  draft: Object.freeze({ bg: colors.backgroundRaised, ink: colors.textSecondary }),
  ready: Object.freeze({ bg: colors.info, ink: colors.textPrimary }),
  active: Object.freeze({ bg: colors.primary, ink: colors.textInverse }),
  done: Object.freeze({ bg: colors.success, ink: colors.textPrimary }),
  blocked: Object.freeze({ bg: colors.error, ink: colors.textPrimary }),
  archived: Object.freeze({ bg: null, ink: colors.textDisabled, line: colors.border }),
  "": Object.freeze({ bg: colors.backgroundRaised, ink: colors.textPrimary }),
});

// A devbook chapter's sync verdict badge: its ink on its surface, each a pair the tokens
// already carries — aligned the success pair, code-ahead needs-you on warning, spec-ahead working
// on info, conflict the error pair.
export const verdictTones = Object.freeze({
  aligned: Object.freeze({ ink: colors.successText, bg: colors.success }),
  "code-ahead": Object.freeze({ ink: state.needsYou, bg: colors.warning }),
  "spec-ahead": Object.freeze({ ink: state.working, bg: colors.info }),
  conflict: Object.freeze({ ink: colors.errorText, bg: colors.error }),
});

// A filter chip: a 26px pill, outlined in the border with secondary ink, or — the selected one —
// filled in the brand with inverse ink.
export function chip(el, { selected = false } = {}) {
  return el
    .flex()
    .items_center()
    .gap(5)
    .h(26)
    .px(9)
    .rounded(13)
    .border(1)
    .border_color(selected ? colors.primary : colors.border)
    .when(selected, (s) => s.bg(colors.primary).font_weight(fontWeight.semibold))
    .text_color(selected ? colors.textInverse : colors.textSecondary)
    .text_size(12);
}

// The item the pointer is on after it enters or leaves `key`. Leaving clears only the item left:
// the next one's entry can arrive first.
export function nextHovered(hovered, key, over) {
  if (over) return key;
  return hovered === key ? null : hovered;
}

// Buttons that show on hover (README, "Buttons on hover"): `el`, an item with an id, sets
// `view.hovered` to `key` while the pointer is on it. `restMs` waits until the pointer has stayed
// that long, for a view that is costly to redraw and scrolls under the pointer.
export function hoverItem(el, view, key, { restMs = 0 } = {}) {
  return el.on_hover((over, cx) => {
    const next = nextHovered(view.pointedAt ?? null, key, over);
    if (next === (view.pointedAt ?? null)) return;
    view.pointedAt = next;
    const show = (cx) => {
      if (view.pointedAt !== next || (view.hovered ?? null) === next) return;
      view.hovered = next;
      cx.notify();
    };
    if (restMs > 0) cx.timer.after(restMs, show);
    else show(cx);
  });
}

// A button of such an item. Not `shown`, it is only transparent: the item keeps its layout and a
// screen reader still finds the button.
export function hoverButton(el, shown) {
  return el.opacity(shown ? 1 : 0);
}
