// The herdr commands that show one tab of the tool panes, free of herdr. The canonical copy lives in
// backlog-chat; backlog-session holds a byte for byte copy, held by tests/shared-copies.test.mjs.
// The ids are layouts/backlog.json's.

const TOOLS = "tools";
const RAIL = "tools-rail";
const STACK = "tool-tabs";

function find(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const hit = find(child, id);
    if (hit) return hit;
  }
  return null;
}

// The commands that show the tab `id` in `tree` (herdr's `layout()`), as [{ command, args }]: a
// collapsed tools column expanded first, then the tab selected; nothing when it already shows. Null
// when it cannot be shown without overriding the person's layout: the tools column or the tab turned
// off (Layout settings), no such tab, or an area full screen (`full`, backlog-area's backlog.full).
export function tabCommands(tree, id, { full = false } = {}) {
  if (full) return null;
  const tools = find(tree, TOOLS);
  const stack = find(tools, STACK);
  const tab = find(stack, id);
  if (!tools || !stack || stack.hidden === true || !tab || tab.hidden === true) return null;
  const rail = find(tree, RAIL);
  const out = [];
  if (tools.hidden === true) {
    // Collapsed is the column hidden with its rail shown; both hidden is turned off.
    if (!rail || rail.hidden === true) return null;
    out.push({ command: "layout.toggle", args: { id: TOOLS } });
    out.push({ command: "layout.toggle", args: { id: RAIL } });
  }
  const active = stack.active ?? stack.children?.[0]?.id;
  if (active !== id) out.push({ command: "layout.select", args: { stack: STACK, child: id } });
  return out;
}
