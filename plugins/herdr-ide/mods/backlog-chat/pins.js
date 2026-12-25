// The session's first and latest prompt (./session.js pinnedPrompts), in a card of their own under the
// header while the messages scroll: a line each, or side by side on one line. main.js holds what is open.

import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { promptLine } from "./session.js";

// How tall an opened prompt may be before it scrolls: px, and a share of the chat's height,
// whichever is less,
// so an opened one leaves room for a question's card in a short window (main.js cardMax).
const PIN_MAX = 180, PIN_SHARE = 0.2;

// `scope` names the session, whose texts keep a scroll of their own. `open` is the label of the prompt whose whole text shows ("First", "Last" or null), `one` whether
// both go on one line, `height` the chat's, `padX` the header's side padding. `pill(id, item)` draws
// the sender's badge, or null; `toggle(label, cx)`, `flip(cx)` and `sized(height, cx)` are the card's events.
export function pinsCard(t, { first, last }, { scope, open, one, height, padX, pill, toggle, flip, sized }) {
  const head = (label, item) => {
    const badge = pill(`pin-from-${label}`, item);
    return h_flex().id(`pin-${label}`).flex_1().min_w(0).h(28).px(10).gap(8).items_center().cursor_pointer().hover((s) => s.bg(t.hover))
      .tooltip(open === label ? "Close the prompt" : "Show the whole prompt")
      .on_click((_e, cx) => toggle(label, cx))
      .child(div().w(8).flex_none().text_color(t.dim).child(open === label ? "▾" : "▸"))
      .child(div().flex_none().text_color(t.dim).child(label))
      .when(Boolean(badge), (el) => el.child(badge))
      .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(promptLine(item.text)));
  };
  const text = (label, item) => (open !== label ? null
    : div().id(`pin-text-${scope}${label}`).w_full().max_h(Math.min(PIN_MAX, Math.round(height * PIN_SHARE))).overflow_y_scrollbar()
      .px(10).pb(8).text_color(t.muted).child(item.text));
  const shown = [["First", first], ...(last ? [["Last", last]] : [])];
  const rows = one ? [h_flex().w_full().children(shown.map(([label, item]) => head(label, item))), ...shown.map(([label, item]) => text(label, item))]
    : shown.flatMap(([label, item]) => [h_flex().w_full().child(head(label, item)), text(label, item)]);
  return v_flex().id("pins").flex_none().w_full().px(padX).py(10).text_size(12)
    .on_size_change((s, cx) => sized(s.height, cx))
    .child(h_flex().w_full().items_start().rounded(8).border(1).border_color(t.border).bg(t.surface).overflow_hidden()
      .child(v_flex().flex_1().min_w(0).children(rows.filter(Boolean)))
      .when(Boolean(last), (el) => el.child(h_flex().id("pins-lines").flex_none().h(28).px(10).items_center().cursor_pointer()
        .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(one ? "Give each prompt its own line" : "Put both prompts on one line")
        .on_click((_e, cx) => flip(cx))
        .child(one ? "Two lines" : "One line"))));
}
