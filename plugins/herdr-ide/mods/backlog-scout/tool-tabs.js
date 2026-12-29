// Which Tool panes tabs the header draws, without herdr. A tab shows when Layout settings has it on
// and its pane has content for what the panes follow. Each pane reports that under CONTENT as
// { [tab]: { key, has, at } }; the header draws the rest by not drawing them, never by layout.hide,
// so it never fights Layout settings' hide and show. A tab whose pane has not reported for what the
// panes follow is pending and not drawn: a herdr copy starts only the first time its block shows, so
// a pane never selected never reports, and drawn it would vanish on its first click. The header
// warms such a tab instead (warmTab), and waits for it before collapsing (holdsOpen).
// tool-tabs.test.mjs holds this.

// What the tool panes report: { [tab]: { key, has, at, mark? } }, `key` the terminal address they
// follow, q:<question id> for a question with no live terminal, or r:<owner/name>#<number> for a
// pull request's page. `mark`, when present, is what
// the tab's title carries beside its name (tabMark).
export const CONTENT = "backlog.toolContent";

// When this window started, in ms: backlog-area's first copy writes it once per app start. herdr
// persists shared state, so CONTENT may still hold what an earlier window's panes reported.
export const TOOLS_STARTED = "backlog.toolsStarted";

// What CONTENT holds from this window (`started`: TOOLS_STARTED as read): an earlier window's report
// is dropped, so its tab is pending again and its pane, once it runs, writes even the same answer
// again. Every read of CONTENT goes through here, the panes' own included. A pane that reported just
// before `started` was written reports again on its next tick. With no start written, all stand.
export function currentReports(content, started) {
  const reports = Object.entries(content ?? {});
  if (typeof started !== "number") return Object.fromEntries(reports);
  return Object.fromEntries(reports.filter(([, report]) => report?.at >= started));
}

// The key the tool panes' content is reported under: the picked terminal while it is one of
// `liveAddresses` (the addresses herdr's terminals() lists); q:<id> for a question
// picked in Notifications with no live terminal, r:<owner/name>#<number> for a pull request picked in
// Reviews (the panes follow nothing then, but Changes shows its diff); else the focused agent's
// address, which the panes follow when nothing is picked or the picked terminal is gone. It must
// answer as the panes' own followedAddress does: under another key their reports are never found.
export function toolKey(selected, focusedAddress, liveAddresses) {
  if (selected?.terminal) return liveAddresses.has(selected.terminal) ? selected.terminal : focusedAddress ?? null;
  if (selected?.from === "notifications" && selected.question != null) return `q:${selected.question}`;
  if (selected?.from === "review" && selected.review != null) return `r:${selected.review}`;
  return focusedAddress ?? null;
}

// A page's key: a question's or a pull request's, which follows no session. Only the tabs its own
// evidence supports are drawn for it.
const isQuestionKey = (key) => typeof key === "string" && (key.startsWith("q:") || key.startsWith("r:"));

// How long a tab may be pending before the header warms it: long enough for a pane that is already
// running to report for a newly followed session on its own tick.
export const WARM_MS = 3_000;
// How long pending tabs keep the area from collapsing after what the panes follow changed. Past it a
// pending tab counts as having no content: a pane whose answer stays unknown (Devbook when its list
// read fails, Changes before it finds its checkout) would otherwise hold the area open for good.
export const PENDING_MAX_MS = 10_000;

// Whether a tab waits on its pane's report: a session is followed and the report is missing or for
// another key. A question with no live terminal, or nothing followed, waits on nothing.
const waits = (content, tab, key) => key != null && !isQuestionKey(key) && content?.[tab]?.key !== key;

// The tabs that are on and still wait on their pane's report for `key`, in `on`'s order.
export function pendingTabs(on, content, key) {
  return (on ?? []).filter((tab) => waits(content, tab, key));
}

// The tabs to draw, in `on`'s order, and the tab to select when the active one is not drawn.
// - `on`: the tabs Layout settings has on, in the stack's order.
// - `content`: what CONTENT holds. A tab whose report is missing or for another key is pending and
//   not drawn; warmTab gets its pane to report.
// - `evidence`: the tabs a picked question's own evidence supports (backlog-notify's evidenceOf),
//   drawn whatever their pane said. For a question with no live terminal they are the only tabs.
// `select` is the first tab drawn when the active one is not, else null. A pending active tab keeps
// its place: on another session it reports within a tick or two, and the person's tab is not left
// for whichever pane answered first.
export function shownTabs(on, content, key, active, evidence = []) {
  const supported = new Set(evidence ?? []);
  const shows = (tab) => {
    if (isQuestionKey(key)) return supported.has(tab);
    if (key == null) return true;
    if (supported.has(tab)) return true;
    const report = content?.[tab];
    return Boolean(report && report.key === key && report.has);
  };
  const tabs = (on ?? []).filter(shows);
  const waiting = (on ?? []).includes(active) && waits(content, active, key);
  const select = tabs.length && !tabs.includes(active) && !waiting ? tabs[0] : null;
  return { tabs, select };
}

// The one tab the header shows for a moment so its pane starts and reports, or null. A tab is
// warmed when it is on, not active, still pending for `key`, and has waited WARM_MS since
// `pendingSince[tab]` — when the header began waiting on it. A tab missing from `pendingSince` is not
// waited on: the header drops one once warmed, so a pane that keeps not knowing is not shown over
// and over.
export function warmTab(on, content, key, active, pendingSince, now) {
  for (const tab of pendingTabs(on, content, key)) {
    if (tab === active) continue;
    const since = pendingSince?.[tab];
    if (typeof since === "number" && now - since >= WARM_MS) return tab;
  }
  return null;
}

// Whether pending tabs keep the area from collapsing: some tab is on and pending for `key`, and
// less than PENDING_MAX_MS has passed since the header began following `key` (`since`).
export function holdsOpen(on, content, key, since, now) {
  return pendingTabs(on, content, key).length > 0 && now - since < PENDING_MAX_MS;
}

// What CONTENT holds once a pane reports whether it has content (`has`) for the terminal it follows
// (`key`), or null when there is nothing to write: the same answer already stands, the pane follows
// nothing, or it does not know yet (`has` null). A report lost to another pane's write is written
// again on the pane's next tick, as it no longer stands. `mark` is the tab title's mark:
// { count: "4/9" } (a count chip), { live: true } (a working dot), or null for none.
export function reported(content, tab, key, has, now = Date.now(), mark = null) {
  if (key == null || has == null) return null;
  const mine = content?.[tab];
  const marked = markOf(mark);
  if (mine && mine.key === key && mine.has === Boolean(has) && JSON.stringify(mine.mark ?? null) === JSON.stringify(marked)) return null;
  const next = { key, has: Boolean(has), at: now };
  if (marked) next.mark = marked;
  return { ...(content ?? {}), [tab]: next };
}

// A mark as reported: a count chip's text and a live dot, the rest dropped; null when it has neither.
function markOf(mark) {
  const count = typeof mark?.count === "string" && mark.count !== "" ? mark.count : null;
  const live = mark?.live === true;
  if (!count && !live) return null;
  return { ...(count ? { count } : {}), ...(live ? { live: true } : {}) };
}

// The mark a tab's title carries for what the panes follow (`key`): its pane's reported mark while
// that report is for the same key, else null.
export function tabMark(content, tab, key) {
  const report = content?.[tab];
  if (!report || key == null || report.key !== key) return null;
  return markOf(report.mark);
}

// What the Tool panes header says when it draws no tab.
export function emptyLabel(selected) {
  if (selected?.from === "notifications" && selected.question != null) return "Nothing to show for this question";
  if (selected?.from === "review" && selected.review != null) return "Nothing to show for this pull request";
  return "Nothing to show for this session";
}

// Decision N1: the Tool panes collapse to their rail when no tab has content, and reopen when one
// gains content, but only over the rule's own collapse. `hasContent` holds, per tab that is on,
// whether it is drawn (shownTabs: a pending tab does not count); `collapsedBy` is what the last
// call answered; `collapsed` whether the area is on its rail now; `pending` whether pending tabs
// hold an open area (holdsOpen), so it does not collapse before their panes have said. collapsedBy:
// - "auto": the rule collapsed it;
// - "person": collapsed, not by the rule — by hand, or before this window started;
// - "held": the person opened it with nothing to show, so the rule leaves it open until content
//   comes (and, once it goes again, collapses it then);
// - null: open, nothing held.
export function autoCollapse(hasContent, collapsedBy, collapsed, pending = false) {
  const any = (hasContent ?? []).some(Boolean);
  if (collapsed) {
    if (collapsedBy === "auto") return any ? { action: "expand", collapsedBy: null } : { action: "none", collapsedBy: "auto" };
    return { action: "none", collapsedBy: "person" };
  }
  if (any) return { action: "none", collapsedBy: null };
  if (pending) return { action: "none", collapsedBy };
  if (collapsedBy == null) return { action: "collapse", collapsedBy: "auto" };
  return { action: "none", collapsedBy: "held" };
}
