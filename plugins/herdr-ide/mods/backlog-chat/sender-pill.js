// The badge on a message another session sent (./sender.js senderBadge says what it reads).

import { div } from "gpui-kit";
import { design } from "./backlog-theme.js";
import { fade } from "./color.js";

// `size` is the text's in px. `sender` is senderBadge's answer, null for a notice of herdr's own; `open` opens the sender's session.
export function senderPill(t, id, size, sender, open) {
  const pill = div().id(id).flex().flex_none().h(design.badgeSize).px(7).rounded(design.badgeSize / 2).items_center()
    .text_size(size).whitespace_nowrap();
  if (!sender) return pill.bg(t.raised).text_color(t.dim).tooltip("A notice from herdr").child("herdr");
  return pill.bg(fade(t.accent, "26")).text_color(t.accent)
    .tooltip(sender.address ? `From ${sender.about}. Click to see it there` : `From ${sender.about}, which is not open here`)
    .when(Boolean(sender.address), (el) => el.cursor_pointer().hover((s) => s.bg(fade(t.accent, "40")))
      .accessibility_label(`Open the sender, ${sender.label}`)
      .on_click((_e, cx) => { cx.stop_propagation(); open(); }))
    .child(sender.label);
}
