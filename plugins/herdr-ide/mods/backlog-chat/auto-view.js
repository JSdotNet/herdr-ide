// Which of the chat and the Terminal shows in the layout stack they share. auto-view.test.mjs holds it.

// Whether the Terminal side is the chat's own doing. Shared, and herdr keeps it across restarts:
// backlog-area's menu-modes.js reads it as a window starts, and other mods flip the stack ahead of
// a tab switch.
export const FLIPPED = "chat.flipped";

// The stack's active child in herdr's layout() tree, its first when it names none; undefined
// without the stack.
export function activeView(tree, stack) {
  const find = (node) => (node?.id === stack ? node : (node?.children ?? []).map(find).find(Boolean));
  const node = find(tree);
  return node?.active ?? node?.children?.[0]?.id;
}

const terminalPanes = (panes, tab) => panes.filter((p) => tab != null && p.tab === tab && p.terminal);

// A tab running Claude before herdr sees an agent there (its first seconds): `panes` knows the
// program at once, `terminals` does not list a new terminal yet.
export const starting = (panes, tab) => terminalPanes(panes, tab).some((p) => /^claude/.test(p.program?.key ?? ""));

// Whether herdr has yet to list its terminals, as a window starts: the tab's pane names one and
// none is listed, so no agent says nothing about the tab.
export const unlisted = (panes, terminals, tab) => terminals.length === 0 && terminalPanes(panes, tab).length > 0;

// Shows the Terminal in a tab with no Claude, where the chat has nothing to show, and the chat again
// as soon as a Claude runs there or a tab with one is shown: the stack is one for every tab. Only a
// flip made here goes back, so a Terminal the person picked stays. Another view than the two is
// left alone. `herdr` holds the functions of that name; `agent` is the tab's Claude, or null.
export function autoView(herdr, { stack, self, other }, tab, agent) {
  if (tab == null) return;
  const active = activeView(herdr.layout(), stack);
  if (active && active !== self && active !== other) return;
  const panes = herdr.panes();
  if (agent || starting(panes, tab)) {
    if (!herdr.shared(FLIPPED)) return;
    herdr.setShared(FLIPPED, false);
    // Also while the chat still shows: layout() lags a select, so the flip away may be under way.
    herdr.run("layout.select", { stack, child: self });
  } else if (active === self && !unlisted(panes, herdr.terminals(), tab)) {
    herdr.setShared(FLIPPED, true);
    herdr.run("layout.select", { stack, child: other });
  }
}
