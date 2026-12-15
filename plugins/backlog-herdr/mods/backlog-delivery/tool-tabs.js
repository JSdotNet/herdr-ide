// Which Tool panes tabs the header draws, without herdr. A tab shows when Layout settings has it on
// and its pane has content for what the panes follow. Each pane reports that under CONTENT as
// { [tab]: { key, has, at } }; the header draws the rest by not drawing them, never by layout.hide,
// so it never fights Layout settings' hide and show. tool-tabs.test.mjs holds this.

// What the tool panes report: { [tab]: { key, has, at } }, `key` the terminal address they
// follow, or q:<question id> for a question with no live terminal.
export const CONTENT = "backlog.toolContent";

// The key the tool panes' content is reported under: the picked terminal; q:<id> for a question
// picked in Notifications with no live terminal (the panes follow nothing then); else the focused
// agent's address, which the panes follow when nothing is picked.
export function toolKey(selected, focusedAddress) {
  if (selected?.terminal) return selected.terminal;
  if (selected?.from === "notifications" && selected.question != null) return `q:${selected.question}`;
  return focusedAddress ?? null;
}

const isQuestionKey = (key) => typeof key === "string" && key.startsWith("q:");

// The tabs to draw, in `on`'s order, and the tab to select when the active one is not drawn.
// - `on`: the tabs Layout settings has on, in the stack's order.
// - `content`: what CONTENT holds. A tab whose report is missing or for another key counts as
//   shown, so a pane that has not loaded yet is never hidden for good.
// - `evidence`: the tabs a picked question's own evidence supports (backlog-notify's evidenceOf).
//   For a question with no live terminal they are the only tabs.
// `select` is the first tab drawn when the active one is not, else null.
export function shownTabs(on, content, key, active, evidence = []) {
  const supported = new Set(evidence ?? []);
  const shows = (tab) => {
    if (isQuestionKey(key)) return supported.has(tab);
    if (key == null) return true;
    const report = content?.[tab];
    if (!report || report.key !== key) return true;
    return Boolean(report.has) || supported.has(tab);
  };
  const tabs = (on ?? []).filter(shows);
  const select = tabs.length && !tabs.includes(active) ? tabs[0] : null;
  return { tabs, select };
}

// What CONTENT holds once a pane reports whether it has content (`has`) for the terminal it follows
// (`key`), or null when there is nothing to write: the same answer already stands, the pane follows
// nothing, or it does not know yet (`has` null). A report lost to another pane's write is written
// again on the pane's next tick, as it no longer stands.
export function reported(content, tab, key, has, now = Date.now()) {
  if (key == null || has == null) return null;
  const mine = content?.[tab];
  if (mine && mine.key === key && mine.has === Boolean(has)) return null;
  return { ...(content ?? {}), [tab]: { key, has: Boolean(has), at: now } };
}

// What the Tool panes header says when it draws no tab.
export function emptyLabel(selected) {
  return selected?.from === "notifications" && selected.question != null
    ? "Nothing to show for this question"
    : "Nothing to show for this session";
}

// Decision N1: the Tool panes collapse to their rail when no tab has content, and reopen when one
// gains content, but only over the rule's own collapse. `hasContent` holds, per tab that is on,
// whether it is drawn (shownTabs: a tab not yet reported counts); `collapsedBy` is what the last
// call answered; `collapsed` whether the area is on its rail now. collapsedBy:
// - "auto": the rule collapsed it;
// - "person": collapsed, not by the rule — by hand, or before this window started;
// - "held": the person opened it with nothing to show, so the rule leaves it open until content
//   comes (and, once it goes again, collapses it then);
// - null: open, nothing held.
export function autoCollapse(hasContent, collapsedBy, collapsed) {
  const any = (hasContent ?? []).some(Boolean);
  if (collapsed) {
    if (collapsedBy === "auto") return any ? { action: "expand", collapsedBy: null } : { action: "none", collapsedBy: "auto" };
    return { action: "none", collapsedBy: "person" };
  }
  if (any) return { action: "none", collapsedBy: null };
  if (collapsedBy == null) return { action: "collapse", collapsedBy: "auto" };
  return { action: "none", collapsedBy: "held" };
}
