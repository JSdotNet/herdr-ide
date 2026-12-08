// backlog-sessions: a person's own Claude sessions, started and handled from the menu column.
// Two overlays, switched on props as backlog-changes switches its dialogs:
// - props.menu ({ address, tab, title, from }): the session menu, a popup Projects and Shaping
//   open on a right-click (./menu.js);
// - otherwise the New session dialog (./dialog.js), the overlay mod.json describes, opened by
//   `mod.open` from the Menu header's New session and the palette.
// The model both read is ./sessions.js, held by sessions.test.mjs.

import { View, div } from "gpui-kit";
import { props, theme } from "herdr";
import { palette } from "./backlog-theme.js";
import NewSession from "./dialog.js";
import SessionMenu from "./menu.js";

export default class Sessions extends View {
  init(_props, cx) {
    const p = props() ?? {};
    this.part = p.menu ? new SessionMenu() : new NewSession();
    this.part.init(p, cx);
  }

  render(cx) {
    return this.part?.render(cx) ?? div().id("backlog-sessions").bg(palette(theme()).popover);
  }
}
