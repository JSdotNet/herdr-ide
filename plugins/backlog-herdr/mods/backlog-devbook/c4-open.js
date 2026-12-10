// The one hook every "Open view" in the Devbook tab calls with a C4 view's key. The C4 reading
// view (plan step 13) replaces this body; until it lands, the view opens as Markdown: the chapter
// under arc42/c4/ that documents it when the devbook has one, else the chapter showing the card,
// switched to its Markdown, where the image line names the view.

import { c4ChapterOf } from "./arc42-view.js";

// The tree's chapter models; the app's fallback tree has paths alone, which still match by name.
const modelsOf = (tab) => tab.local ?? (tab.chapters?.contexts ?? []).flatMap((f) => (f.chapters ?? []).map((c) => ({ path: c.path, meta: null })));

export function openC4View(tab, view, cx) {
  const path = c4ChapterOf(view, modelsOf(tab));
  if (path && path !== tab.open?.path) {
    tab.openChapter(path, cx);
    return;
  }
  if (tab.arc42View) tab.arc42View.asText = true;
  tab.selection = null;
  tab.said = { ok: true, text: `The C4 view ${view} reads as Markdown here until the tab draws C4 views.` };
  cx.notify();
}
