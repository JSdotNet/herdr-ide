// layouts/backlog.json against the layout shape herdr-app 0.1.20 accepts.
//   node --test plugins/backlog-herdr/tests/layout.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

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

test("the tool panes header switches the tool-tabs stack", () => {
  const stack = find(layout, "tool-tabs");
  assert.equal(stack?.type, "stack");
  assert.ok(stack.children.every((c) => typeof c.title === "string" && c.title.length > 0), "every tool tab has a title");
  assert.ok(stack.children.some((c) => c.id === stack.active), "the active tab is one of the children");
  const head = find(layout, "tools-head");
  assert.equal(head?.content?.mod, "backlog-area");
  assert.equal(head.content.props?.stack, "tool-tabs");
});
