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

test("the session's two headers are scoped to it and the queue to every session", () => {
  const scopeOf = (id) => find(layout, id)?.content?.props?.scope;
  assert.equal(scopeOf("session-head"), "session");
  assert.equal(scopeOf("session-sidebar-head"), "session");
  assert.equal(find(layout, "session-sidebar-head").content.props.full, false, "Activity has no full screen");
  assert.equal(scopeOf("queue-head"), "all");
  for (const id of ["sidebar-head", "tools-head"]) assert.equal(scopeOf(id), undefined, `${id} has no scope`);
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

test("the tool panes header switches the tool-tabs stack", () => {
  const stack = find(layout, "tool-tabs");
  assert.equal(stack?.type, "stack");
  assert.ok(stack.children.every((c) => typeof c.title === "string" && c.title.length > 0), "every tool tab has a title");
  assert.ok(stack.children.some((c) => c.id === stack.active), "the active tab is one of the children");
  const head = find(layout, "tools-head");
  assert.equal(head?.content?.mod, "backlog-area");
  assert.equal(head.content.props?.stack, "tool-tabs");
});
