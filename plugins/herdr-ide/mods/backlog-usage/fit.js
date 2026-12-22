// fit.js: what the range toolbar's one line shows at its width (main.js toolbar()).
//
// The line holds, in order: the range tabs, the account tabs, a label (the hovered bar's title or
// project's name, or the filter's chip), the tokens with their change ("down 32%"), the split
// (input, output, cache), a spacer, the dollars, and the machines that did not answer. The tabs,
// the tokens and the dollars always show. What doesn't fit gives way in this order: the machines
// away, the split, the change; then the label is cut to what is left, and hidden below LABEL_MIN.
// Hovering never pushes anything out of the dialog: the label is the part that yields.

export const TOOLBAR_GAP = 16; // the line's gap between its parts
export const LABEL_MIN = 80;   // a label cut narrower than this is hidden

// `width`: the line's inner width; `w`: each part's width in px, 0 when it is not there.
// → { away, split, change: whether each shows, labelW: the label's width, 0 when hidden }
export function toolbarFit(width, w) {
  const n = (x) => (typeof x === "number" && x > 0 ? x : 0);
  const show = { away: n(w.away) > 0, split: n(w.split) > 0, change: n(w.change) > 0 };
  let labelW = n(w.label);
  // Every part and the spacer have a gap before the next one.
  const need = () => {
    const parts = [n(w.tabs), n(w.accounts), labelW, n(w.figure), show.split ? n(w.split) : 0, n(w.cost), show.away ? n(w.away) : 0].filter((x) => x > 0);
    return parts.reduce((a, x) => a + x, 0) + parts.length * TOOLBAR_GAP + (show.change ? n(w.change) : 0);
  };
  for (const k of ["away", "split", "change"]) if (show[k] && need() > width) show[k] = false;
  if (labelW > 0 && need() > width) {
    labelW = Math.floor(labelW - (need() - width));
    if (labelW < LABEL_MIN) labelW = 0;
  }
  return { ...show, labelW };
}
