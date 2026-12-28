// node --test plugins/herdr-ide/mods/backlog-chat/give-back.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { giveBack, sendTo, showGivenBack, unsent } from "./give-back.js";

function chat(address, held = "") {
  let value = held;
  return {
    address, box: { value: () => value, set_value: (v) => { value = v; } }, queues: new Map(), attached: new Map(),
    queueFor(a) { if (!this.queues.has(a)) this.queues.set(a, []); return this.queues.get(a); },
    attachedTo(a) { return this.attached.get(a) ?? []; },
  };
}

test("a text goes after --, so a list is not read as an option", async () => {
  const calls = [];
  const hc = async (args) => { calls.push(args); return { code: 0, stdout: "", stderr: "" }; };
  assert.equal(await sendTo(hc, "t1", "- one\n- two"), null);
  await sendTo(hc, "t1", "yes", { force: true });
  assert.deepEqual(calls, [["send", "t1", "--", "- one\n- two"], ["send", "--force", "t1", "--", "yes"]]);
});

test("a refused send says hc's own reason", async () => {
  const hc = async () => ({ code: 4, stdout: "", stderr: '{"error":{"kind":"blocked","message":"t1 is blocked"}}' });
  assert.equal(await sendTo(hc, "t1", "hello"), "Not sent: t1 is blocked.");
});

test("a send hc never answered is not called unsent", async () => {
  const why = await sendTo(async () => { throw new Error("timed out"); }, "t1", "hello");
  assert.match(why, /no answer \(timed out\).*before you send it again/);
});

test("text given back goes under what the box holds", () => {
  const view = chat("t1", "a new thought\n");
  assert.equal(giveBack(view, "t1", "the lost one"), "in the box");
  assert.equal(view.box.value(), "a new thought\n\nthe lost one");
  assert.equal(view.typed, view.box.value());
});

test("text of a session no longer shown waits for it, and is given once", () => {
  const view = chat("t2", "for t2");
  assert.equal(giveBack(view, "t1", "one"), "kept for that session's box");
  giveBack(view, "t1", "two");
  assert.equal(view.box.value(), "for t2");
  showGivenBack(view);
  assert.equal(view.box.value(), "for t2");
  view.box.set_value("");
  view.address = "t1";
  showGivenBack(view);
  showGivenBack(view);
  assert.equal(view.box.value(), "one\n\ntwo");
});

test("an unsent message takes its queue row back and leaves the others", () => {
  const view = chat("t1");
  const queued = { text: "mine" }, other = { text: "mine" };
  view.queueFor("t1").push(other, queued);
  assert.equal(unsent(view, "t1", { text: "mine", images: 2, queued }, "Not sent: x.", true), "Not sent: x. The message is in the box.");
  assert.equal(view.queueFor("t1").length, 1);
  assert.equal(view.queueFor("t1")[0], other);
  assert.equal(view.box.value(), "mine");
  assert.equal(view.images, 2);
});
