// layouts/backlog.json against the layout shape herdr-app 0.1.20 accepts.
//   node --test plugins/backlog-herdr/tests/layout.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { followedSessionName } from "../mods/backlog-area/scope.js";
import { headerButtons } from "../mods/backlog-area/buttons.js";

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
  assert.equal(find(layout, "session-sidebar-head").content.props.label, "Session details");
  assert.equal(find(layout, "session-sidebar-head").content.props.full, false, "Session details has no full screen");
  assert.equal(scopeOf("queue-head"), "all");
  for (const id of ["sidebar-head", "tools-head"]) assert.equal(scopeOf(id), undefined, `${id} has no scope`);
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

test("the Menu header has no full screen and starts a new session; Session details has no full screen; the other areas keep it", () => {
  const propsOf = (id) => find(layout, id)?.content?.props ?? {};
  const sidebar = propsOf("sidebar-head");
  assert.equal(sidebar.full, false, "sidebar-head turns full screen off");
  assert.equal(sidebar.newSession, true, "sidebar-head draws New session");
  assert.deepEqual(headerButtons(sidebar), ["new", "collapse"]);
  // Session details is a card sized to its content: no full screen either, and no New session.
  const details = propsOf("session-sidebar-head");
  assert.equal(details.full, false, "session-sidebar-head turns full screen off");
  assert.equal(details.newSession, undefined, "session-sidebar-head starts no session");
  assert.deepEqual(headerButtons(details), ["collapse"]);
  for (const id of ["session-head", "tools-head", "queue-head"]) {
    const p = propsOf(id);
    assert.equal(p.full, undefined, `${id} keeps full screen`);
    assert.equal(p.newSession, undefined, `${id} starts no session`);
    assert.deepEqual(headerButtons(p), ["full", "collapse"], id);
  }
});

test("header buttons: full screen unless turned off, collapse unless full, New session first when asked", () => {
  assert.deepEqual(headerButtons({ area: "queue" }), ["full", "collapse"]);
  assert.deepEqual(headerButtons({ area: "queue", isFull: true }), ["full"], "full screen shows its way out alone");
  assert.deepEqual(headerButtons({ area: "sidebar", full: false }), ["collapse"]);
  assert.deepEqual(headerButtons({ area: "sidebar", full: false, newSession: true }), ["new", "collapse"]);
  assert.deepEqual(headerButtons({ area: "tools", newSession: true }), ["new", "full", "collapse"]);
  assert.deepEqual(headerButtons({ area: "tools", newSession: true, isFull: true }), ["full"]);
  assert.deepEqual(headerButtons(undefined), ["full", "collapse"]);
});
