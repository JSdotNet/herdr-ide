// A delivery run's sub-agent card: it opens the Delivery tab of the tool panes instead of the
// sub-agent's conversation. Free of herdr, so delivery-card.test.mjs runs it.
//
// The ids are layouts/backlog.json's. A mod imports only from its own folder, so `find` is
// backlog-area/layout-settings.js' own, carried here.

export const DELIVERY_RUN = "delivery:flow-runner";

const TOOLS = "tools";
const RAIL = "tools-rail";
const STACK = "tool-tabs";
const TAB = "delivery";

export const isDeliveryRun = (type) => type === DELIVERY_RUN;

function find(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const hit = find(child, id);
    if (hit) return hit;
  }
  return null;
}

// The herdr commands that show the Delivery tab in `tree` (herdr's `layout()`), as
// [{ command, args }]: a collapsed tools column expanded first, then the tab selected; nothing when
// it already shows. Null when it cannot be shown without overriding the person's layout — the tools
// column or the tab turned off (Layout settings), no such tab, or another area full screen
// (`full`, backlog-area's backlog.full) — and the card then drills in as any other.
export function deliveryCommands(tree, { full = false } = {}) {
  if (full) return null;
  const tools = find(tree, TOOLS);
  const stack = find(tools, STACK);
  const tab = find(stack, TAB);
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
  if (active !== TAB) out.push({ command: "layout.select", args: { stack: STACK, child: TAB } });
  return out;
}
