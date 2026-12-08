// layouts/backlog.json against the layout shape herdr-app 0.1.20 accepts.
//   node --test plugins/backlog-herdr/tests/layout.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { followedSessionName } from "../mods/backlog-area/scope.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const layout = JSON.parse(fs.readFileSync(path.join(ROOT, "layouts", "backlog.json"), "utf8"));

// herdr-app 0.1.20 reads a node's or a pane's `header` into `struct Header` with these five fields and
// refuses the whole layout ("expected struct Header") on anything else, the string "tabs" included,
// although its AGENTS.md mentions that shorthand for a stack.
const HEADER_FIELDS = new Set(["content", "reveal", "height", "position", "program_background"]);

function* headers(node, where = "root") {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const [i, item] of node.entries()) yield* headers(item, `${where}[${i}]`);
    return;
  }
  for (const [key, value] of Object.entries(node)) {
    const at = node.id ? `${node.id}.${key}` : `${where}.${key}`;
    if (key === "header") yield [at, value];
    yield* headers(value, at);
  }
}

function find(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const hit = find(child, id);
    if (hit) return hit;
  }
  return null;
}

test("every header is an object herdr-app 0.1.20 accepts", () => {
  const all = [...headers(layout)];
  assert.ok(all.length > 0, "the layout has at least the session pane's header");
  for (const [at, value] of all) {
    assert.equal(typeof value, "object", `${at} must be an object, not ${JSON.stringify(value)}`);
    assert.ok(value !== null && !Array.isArray(value), `${at} must be an object`);
    for (const key of Object.keys(value)) assert.ok(HEADER_FIELDS.has(key), `${at} has unknown field ${key}`);
  }
});

test("the session's two headers are scoped to it, and no other header is", () => {
  const scopeOf = (id) => find(layout, id)?.content?.props?.scope;
  assert.equal(scopeOf("session-head"), "session");
  assert.equal(scopeOf("session-sidebar-head"), "session");
  assert.equal(find(layout, "session-sidebar-head").content.props.full, false, "Activity has no full screen");
  assert.equal(find(layout, "queue-head").content.props.full, false, "the Queue has no full screen");
  for (const id of ["sidebar-head", "tools-head", "queue-head"]) assert.equal(scopeOf(id), undefined, `${id} has no scope`);
});

test("the session details column reads Activity, its ids and mod unchanged", () => {
  for (const id of ["session-sidebar-head", "session-sidebar-rail"]) {
    assert.equal(find(layout, id).content.props.label, "Activity", `${id} reads Activity`);
    assert.equal(find(layout, id).content.props.area, "session-sidebar", `${id} still toggles the session-sidebar area`);
  }
  for (const id of ["session-sidebar", "session-details"]) assert.ok(find(layout, id), `${id} keeps its id`);
  assert.equal(find(layout, "session-details").content.mod, "backlog-session");
});

test("a session-scoped header names the menu's live pick, else the focused agent's tab", () => {
  const list = [
    { address: "a", tab_name: "PLAN herdr-ide", pane_name: null, title: "claude" },
    { address: "b", tab_name: "", pane_name: "fix", title: "claude" },
  ];
  assert.equal(followedSessionName({ terminal: "a" }, "b", list), "PLAN herdr-ide");
  assert.equal(followedSessionName({ terminal: "gone" }, "b", list), "fix");
  assert.equal(followedSessionName(null, null, list), null);
  assert.equal(followedSessionName(null, "a", []), null);
  assert.equal(followedSessionName(null, null, list, "Claude Code"), "Claude Code", "no agent: the focused tab");
  assert.equal(followedSessionName({ terminal: "a" }, null, list, "other"), "PLAN herdr-ide", "an agent wins over the tab");
});

test("the Menu's footer is backlog-area's one row, not workspace-chrome's two", () => {
  const footer = find(layout, "sidebar-footer");
  assert.equal(footer?.content?.mod, "backlog-area");
  assert.equal(footer.content.props?.footer, true);
  assert.ok(footer.size.px < 69, "one row is shorter than the two it replaces");
});

test("the tool panes header switches the tool-tabs stack", () => {
  const stack = find(layout, "tool-tabs");
  assert.equal(stack?.type, "stack");
  assert.ok(stack.children.every((c) => typeof c.title === "string" && c.title.length > 0), "every tool tab has a title");
  assert.ok(stack.children.some((c) => c.id === stack.active), "the active tab is one of the children");
  const head = find(layout, "tools-head");
  assert.equal(head?.content?.mod, "backlog-area");
  assert.equal(head.content.props?.stack, "tool-tabs");
});

test("the top bar is the window's title bar: no system bar, dragged by the bar", () => {
  assert.equal(layout.titlebar, "none");
  assert.ok(Array.isArray(layout.traffic_lights) && layout.traffic_lights.length === 2, "traffic_lights is [x, y]");
  for (const n of layout.traffic_lights) assert.equal(typeof n, "number");
  const topbar = find(layout, "topbar");
  assert.equal(topbar.window_drag, true);
  assert.equal(topbar.content?.mod, "backlog-topbar");
  assert.equal(layout.children[0], topbar, "the top bar is the window's first row");
  assert.ok(topbar.size.px >= 44, "tall enough for 44 px window buttons");
  assert.ok(layout.traffic_lights[1] <= topbar.size.px, "the traffic lights sit in the top bar");
});
