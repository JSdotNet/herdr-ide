// The ways into the C4 reading view (./c4-artboard.js): "Open view" on an arc42 chapter's C4 card
// with the view's key, a C4 link chip with an element, and the C4 row of the Architecture list. A
// structural view opens at its level and scope; a dynamic or deployment view, or a key the
// workspace does not define, still reads as Markdown — the chapter under arc42/c4/ that documents
// it when the devbook has one, else the chapter showing the card, switched to its Markdown, where
// the image line names the view.

import { c4ChapterOf } from "./arc42-view.js";
import { openC4 } from "./c4-artboard.js";

// The tree's chapter models; before they are read the tree has paths alone, which still match by name.
const modelsOf = (tab) => tab.everything ?? tab.local ?? (tab.chapters?.contexts ?? []).flatMap((f) => (f.chapters ?? []).map((c) => ({ path: c.path, meta: null })));

export function openC4View(tab, view, cx) {
  openC4(tab, { view }, cx, (later) => openAsMarkdown(tab, view, later));
}

export function openC4Element(tab, element, cx) {
  openC4(tab, { element }, cx);
}

export function openC4Area(tab, cx) {
  openC4(tab, { area: true }, cx);
}

function openAsMarkdown(tab, view, cx) {
  tab.c4 = null;
  const path = c4ChapterOf(view, modelsOf(tab));
  if (path && path !== tab.open?.path) {
    tab.openChapter(path, cx);
    return;
  }
  if (tab.arc42View) tab.arc42View.asText = true;
  tab.selection = null;
  tab.said = { ok: true, text: `The C4 view ${view} reads as Markdown here: it draws no Context, Containers, Components or Code level, or the workspace could not be read.` };
  cx.notify();
}
