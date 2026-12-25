// The person's Backlog layout settings: which parts of layouts/backlog.json are on. Free of herdr
// and Node, so tests/layout-settings.test.mjs runs it against the real layout.
//
// Stored in <herdr app home>/backlog/layout-settings.json, which the Layout tab of the Backlog settings
// dialog writes: { parts: { <part id>: true | false } }. A part missing or not a boolean is on.
//
// The rules the dialog and the start both keep:
// - Off hides the part's node and, for an area, the rail it collapses to.
// - On (a toggle) shows the node and hides its rail. On start only the parts that are off are
//   applied, so an area the person collapsed stays collapsed.
// - The last shown tool tab and the last Work list cannot be turned off; turning their
//   column off covers "none". A child keeps its own setting while its column is off.
// - When the active tool tab is hidden, the first shown one is selected.
// - The session area is never a part.

export const PARTS = Object.freeze([
  // The top bar's bell polls Backlog for what waits on the person, raises the toasts and feeds the
  // menu's needs-you badges and the menu's bell mode (needs-you.js), so its switch says so. The
  // palette's Answer what Backlog is waiting on is backlog-area's, and opens the page either way.
  { id: "topbar", label: "Top bar", group: "Window", note: "Turning the Top bar off also stops notifications, the menu's needs-you badges and the Reviews poll." },
  { id: "sidebar", label: "Menu", group: "Menu", rail: "sidebar-rail" },
  { id: "backlog-shaping", label: "Shaping", group: "Menu", parent: "sidebar" },
  { id: "backlog-agents", label: "Agents", group: "Menu", parent: "sidebar" },
  { id: "backlog-projects", label: "Projects", group: "Menu", parent: "sidebar" },
  { id: "tools", label: "Tool panes", group: "Tool panes", rail: "tools-rail" },
  { id: "changes", label: "Changes", group: "Tool panes", parent: "tools", stack: "tool-tabs" },
  { id: "devbook", label: "Devbook", group: "Tool panes", parent: "tools", stack: "tool-tabs" },
  { id: "artifacts", label: "Artifacts", group: "Tool panes", parent: "tools", stack: "tool-tabs" },
  { id: "plan", label: "Plan", group: "Tool panes", parent: "tools", stack: "tool-tabs" },
  { id: "delivery", label: "Delivery", group: "Tool panes", parent: "tools", stack: "tool-tabs" },
  { id: "evidence", label: "Evidence", group: "Tool panes", parent: "tools", stack: "tool-tabs" },
  { id: "factory", label: "Factory", group: "Tool panes", parent: "tools", stack: "tool-tabs" },
  { id: "queue", label: "Queue", group: "Queue", rail: "queue-rail" },
].map((p) => Object.freeze(p)));

const BY_ID = new Map(PARTS.map((p) => [p.id, p]));
const STACKS = [...new Set(PARTS.map((p) => p.stack).filter(Boolean))];

// Under herdr's app home (`appHome()` in a mod).
export const SETTINGS_FILE = "backlog/layout-settings.json";

const slashed = (folder) => String(folder ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
export const settingsPath = (appHome) => `${slashed(appHome)}/${SETTINGS_FILE}`;

export const isOn = (settings, id) => settings?.parts?.[id] !== false;

// The parts that share a parent with `part`, itself included: a menu mod's or a tool tab's group.
const siblings = (part) => PARTS.filter((p) => p.parent === part.parent);

// The stored settings, read from their text (or an object). Unknown keys are dropped, anything
// but `false` is on, and a group left with nothing on gets its first part back.
export function settingsFrom(value) {
  let given = value;
  if (typeof value === "string") {
    try {
      given = JSON.parse(value);
    } catch {
      given = null;
    }
  }
  const stored = given && typeof given === "object" && given.parts && typeof given.parts === "object" && !Array.isArray(given.parts)
    ? given.parts
    : {};
  const parts = {};
  for (const p of PARTS) parts[p.id] = stored[p.id] !== false;
  for (const p of PARTS) {
    if (!p.parent) continue;
    const group = siblings(p);
    if (group[0] === p && group.every((s) => !parts[s.id])) parts[p.id] = true;
  }
  return { parts };
}

// Every part, in PARTS order, so the text is stable.
export const settingsText = (settings) =>
  `${JSON.stringify({ parts: Object.fromEntries(PARTS.map((p) => [p.id, isOn(settings, p.id)])) }, null, 2)}\n`;

// Whether the dialog may turn the part off: not the session or an unknown id, and not the last
// shown part of its group.
export function canTurnOff(settings, id) {
  const part = BY_ID.get(id);
  if (!part) return false;
  if (!part.parent || !isOn(settings, id)) return true;
  return siblings(part).some((s) => s.id !== id && isOn(settings, s.id));
}

// The settings with one part turned on or off. Throws on an unknown part and on the guard.
export function withPart(settings, id, on) {
  const part = BY_ID.get(id);
  if (!part) throw new Error(`${id} is not a part of the Backlog layout that can be turned off.`);
  if (!on && !canTurnOff(settings, id)) {
    throw new Error(`${part.label} is the last ${part.group === "Menu" ? "Work list" : "tool tab"} shown; turn ${BY_ID.get(part.parent).label} off instead.`);
  }
  return { parts: { ...settingsFrom(settings).parts, [id]: on === true } };
}

export function find(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const hit = find(child, id);
    if (hit) return hit;
  }
  return null;
}

// The herdr commands that bring `tree` (herdr's `layout()`) in line with the settings, as
// [{ command, args }]. With `changed` null (the start) every part that is off; with a part id (a
// toggle) that part only, on or off. Nothing when the tree already agrees, so a second run is [].
export function layoutCommands(settings, tree, { changed = null } = {}) {
  const hidden = new Map();
  const isHidden = (id) => (hidden.has(id) ? hidden.get(id) : find(tree, id)?.hidden === true);
  const out = [];
  const set = (id, hide) => {
    if (!id || !find(tree, id) || isHidden(id) === hide) return;
    out.push({ command: hide ? "layout.hide" : "layout.show", args: { id } });
    hidden.set(id, hide);
  };

  const targets = changed === null ? PARTS : [BY_ID.get(changed)].filter(Boolean);
  for (const part of targets) {
    if (!isOn(settings, part.id)) {
      set(part.id, true);
      set(part.rail, true);
    } else if (changed !== null) {
      set(part.id, false);
      set(part.rail, true);
    }
  }

  for (const id of STACKS) {
    const stack = find(tree, id);
    if (!stack) continue;
    const children = (stack.children ?? []).filter((c) => c.id);
    if (!children.some((c) => c.id === stack.active && isHidden(c.id))) continue;
    const first = children.find((c) => !isHidden(c.id));
    if (first) out.push({ command: "layout.select", args: { stack: id, child: first.id } });
  }
  return out;
}

// A copy of `tree` with the commands applied as herdr applies them: for the tests, and for the
// dialog to read the layout as leaving full screen leaves it.
export function applyTo(tree, commands) {
  const copy = JSON.parse(JSON.stringify(tree));
  for (const { command, args } of commands) {
    if (command === "layout.hide" || command === "layout.show") {
      const node = find(copy, args.id);
      if (!node) continue;
      if (command === "layout.hide") node.hidden = true;
      else delete node.hidden;
    } else if (command === "layout.select") {
      const stack = find(copy, args.stack);
      if (stack) stack.active = args.child;
    }
  }
  return copy;
}
