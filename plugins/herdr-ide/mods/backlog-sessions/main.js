// backlog-sessions: a person's own Claude sessions, started and handled from the menu column.
// Two parts, switched on props as backlog-changes switches its overlays:
// - props.menu ({ address, tab, title, plan, from }): the session menu, a popup Projects and
//   Shaping open on a right-click (./menu.js);
// - otherwise (props.view "new") the New session view (./view.js), the Session area's `new` view
//   in layouts/backlog.json, which the Menu header's + and the palette's New session (backlog-area) show.
// The model both read is ./sessions.js, held by sessions.test.mjs.

import { View, div } from "gpui-kit";
import { props, theme } from "herdr";
import { palette } from "./backlog-theme.js";
import NewSessionView from "./view.js";
import SessionMenu from "./menu.js";

export default class Sessions extends View {
  init(_props, cx) {
    const p = props() ?? {};
    this.part = p.menu ? new SessionMenu() : new NewSessionView();
    this.part.init(p, cx);
  }

  render(cx) {
    return this.part?.render(cx) ?? div().id("backlog-sessions").bg(palette(theme()).background);
  }
}
