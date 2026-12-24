// The vertical line beside what the session's worktree added (green) or changed (amber):
// change-lines.js says which. It is laid over its parent, so it moves no word; its tooltip says the
// kind, which so never rests on colour alone.

import { div } from "gpui-kit";
import { CHANGES } from "./change-lines.js";

const WIDTH = 3;
// How far left of a chapter's words the line stands: inside the reading pane's own padding.
const GUTTER = -10;

// `el` with the line of `change` at its left edge, or as it was without one. `el` is any gpui
// element; `id` names the line.
export function withLine(el, id, change, left = 0) {
  const kind = CHANGES[change];
  if (!kind) return el;
  return el.relative().child(div().id(`change-${id}`).absolute().left(left).top(0).bottom(0).w(WIDTH).rounded(1).bg(kind.colour).tooltip(kind.label));
}

// The same for a part of the chapter itself: the line stands in the pane's gutter.
export const withGutterLine = (el, id, change) => withLine(el, id, change, GUTTER);
