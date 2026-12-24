// node --test plugins/herdr-ide/mods/backlog-chat/delivery-card.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { DELIVERY_RUN, deliveryCommands, isDeliveryRun } from "./delivery-card.js";
import { tabCommands } from "./tab-commands.js";

// The tools column of layouts/backlog.json, cut to what the helper reads.
const tree = ({ tools = false, rail = true, active = "changes", delivery = false, stack = true } = {}) => ({
  id: "root",
  type: "row",
  children: [
    { id: "session", type: "column", children: [] },
    {
      id: "tools",
      type: "column",
      hidden: tools,
      children: [
        { id: "tools-head", type: "block" },
        ...(stack
          ? [{
            id: "tool-tabs",
            type: "stack",
            ...(active === undefined ? {} : { active }),
            children: [
              { id: "changes", type: "block" },
              { id: "devbook", type: "block" },
              ...(delivery === null ? [] : [{ id: "delivery", type: "block", hidden: delivery }]),
            ],
          }]
          : []),
      ],
    },
    { id: "tools-rail", type: "block", hidden: rail },
  ],
});

const select = { command: "layout.select", args: { stack: "tool-tabs", child: "delivery" } };
const toggle = (id) => ({ command: "layout.toggle", args: { id } });

test("only the delivery engine's flow-runner is a delivery run card", () => {
  assert.equal(DELIVERY_RUN, "delivery:flow-runner");
  assert.equal(isDeliveryRun("delivery:flow-runner"), true);
  for (const type of ["flow-runner", "other:flow-runner", "Delivery:Flow-Runner", "general-purpose", "", null, undefined]) {
    assert.equal(isDeliveryRun(type), false, String(type));
  }
});

test("any tool tab opens by its id", () => {
  assert.deepEqual(tabCommands(tree(), "changes"), []);
  assert.deepEqual(tabCommands(tree({ active: "devbook" }), "changes"), [{ command: "layout.select", args: { stack: "tool-tabs", child: "changes" } }]);
  assert.equal(tabCommands(tree(), "nope"), null);
});

test("an expanded tools column only selects the Delivery tab", () => {
  assert.deepEqual(deliveryCommands(tree()), [select]);
});

test("a collapsed tools column is expanded first, the way backlog-area expands it", () => {
  assert.deepEqual(deliveryCommands(tree({ tools: true, rail: false })), [toggle("tools"), toggle("tools-rail"), select]);
});

test("a stack with no active child shows its first, so Delivery is still selected", () => {
  assert.deepEqual(deliveryCommands(tree({ active: undefined })), [select]);
});

test("the Delivery tab already showing needs nothing; collapsed, only the expand", () => {
  assert.deepEqual(deliveryCommands(tree({ active: "delivery" })), []);
  assert.deepEqual(deliveryCommands(tree({ tools: true, rail: false, active: "delivery" })), [toggle("tools"), toggle("tools-rail")]);
});

test("falls back when the tab cannot be shown without overriding the person's layout", () => {
  // The tools column turned off in Layout settings: the column and its rail both hidden.
  assert.equal(deliveryCommands(tree({ tools: true, rail: true })), null);
  // The Delivery tab turned off, or a layout without it or its stack.
  assert.equal(deliveryCommands(tree({ delivery: true })), null);
  assert.equal(deliveryCommands(tree({ delivery: null })), null);
  assert.equal(deliveryCommands(tree({ stack: false })), null);
  // Another area full screen (backlog-area's backlog.full).
  assert.equal(deliveryCommands(tree(), { full: true }), null);
  // No layout at all.
  assert.equal(deliveryCommands(null), null);
  assert.equal(deliveryCommands(undefined), null);
});
