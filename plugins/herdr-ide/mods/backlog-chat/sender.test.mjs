//   node --test plugins/herdr-ide/mods/backlog-chat/sender.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { arrival, deliveries, findSend, messagesIn, senderBadge } from "./sender.js";

test("a delivery is its words and who sent it", () => {
  assert.deepEqual(deliveries('<hc from="t4h">merged</hc>'), [{ text: "merged", from: { address: "t4h", name: null } }]);
  assert.deepEqual(deliveries('<hc from="t3 lead" reach="hc send t3 when done or stuck">Review\nx.rs</hc>\n'), [{ text: "Review\nx.rs", from: { address: "t3", name: "lead" } }]);
  assert.deepEqual(deliveries("<hc>t45 exited (exit 1). Read: hc read t45</hc>"), [{ text: "t45 exited (exit 1). Read: hc read t45", from: null }]);
});

test("several deliveries taken as one prompt are told apart", () => {
  assert.deepEqual(deliveries('<hc from="t1">a</hc>\n<hc from="t2">b</hc>').map((d) => [d.from.address, d.text]), [["t1", "a"], ["t2", "b"]]);
});

test("what the person typed is no delivery, a pasted one in it included", () => {
  for (const text of ["", "fix it", 'look: <hc from="t1">a</hc>', '<hc from="t1">a</hc> what is this?', '<hc from="t1">a', "<hcx>a</hcx>"]) assert.equal(deliveries(text), null, text);
});

const agent = (address, tab_name) => ({ address, tab_name, title: "Claude" });
const badge = (labels, { tab = "A tab", more = [], from = { address: "t1", name: null } } = {}) =>
  senderBadge(from, [{ address: "t1", labels }, ...more], [agent("t1", tab)]);

test("an agent's badge is its label, one not known yet too", () => {
  assert.deepEqual(badge({ "backlog.agent": "orchestrator" }, { tab: "Orchestrator" }), { label: "Orchestrator", about: "Orchestrator (t1)", address: "t1" });
  assert.equal(badge({ "backlog.agent": "project-manager" }).label, "Project manager");
  assert.equal(badge({ "backlog.agent": "release-captain" }).label, "Release captain");
});

test("a plan's session, its entries, a review and any other session", () => {
  assert.equal(badge({ "backlog.request": "x" }, { tab: "+dev-pcs-app:execute-plan" }).label, "Plan orchestrator");
  assert.equal(badge({ "backlog.request": "x" }, { more: [{ address: "t2", parent: "t1", labels: { "backlog.entry": "e" } }] }).label, "Plan orchestrator");
  assert.equal(badge({ "backlog.entry": "e" }).label, "Plan entry");
  assert.equal(badge({ "backlog.review": "o/r#1" }).label, "Review");
  assert.equal(badge(undefined).label, "Session");
});

test("a sender that is gone or on another computer has a badge and no session to open", () => {
  assert.deepEqual(senderBadge({ address: "box/t7", name: "lead" }, [], []), { label: "Session", about: "lead (box/t7)", address: null });
});

const send = (command, at) => ({ kind: "tool", name: "Bash", input: { command }, at });
const goal = { to: "t4s", text: "From the plan's orchestrator: #2964 (entry 19) merged", sent: 1_000_000 };

test("the send is found through the shell's quoting, though logged after the delivery", () => {
  const items = [{ kind: "claude", text: goal.text }, send("hc send t4r 'other words'", 1), send("hc send t4s 'From the plan'\\''s orchestrator: #2964 (entry 19) merged'", 1_000_424)];
  assert.equal(findSend(items, goal), 2);
});

test("the same words sent to another session are not taken, and of two sends the nearest is", () => {
  const command = (to) => `hc send ${to} 'continue'`;
  const items = [send(command("t4s"), 10), send(command("t4s"), 999_000), send(command("t4r"), 1_000_000)];
  assert.equal(findSend(items, { ...goal, text: "continue" }), 1);
});

test("a send whose words came from a file is taken only loosely, by receiver and time", () => {
  const items = [send('hc send t4s "$(cat a.md)"', 1), send('hc send t4s "$(cat b.md)"', 999_000), send('hc send t4 "$(cat c.md)"', 1_000_000)];
  assert.equal(findSend(items, goal), -1);
  assert.equal(findSend(items, goal, { loose: true }), 1);
  assert.equal(findSend(items.slice(0, 1), goal, { loose: true }), -1);
});

test("the person's own message has no sender", () => {
  assert.deepEqual(messagesIn(" fix it "), [{ text: "fix it" }]);
  assert.deepEqual(messagesIn('<hc from="t1">a</hc>'), [{ text: "a", from: { address: "t1", name: null } }]);
});

test("a clicked badge is followed in the sender's chat alone, by words first, and not for ever", () => {
  const clicked = { ...goal, terminal: "t4h", at: 5_000_000 };
  const file = [send('hc send t4s "$(cat b.md)"', 999_000)];
  assert.equal(arrival(null, "t4h", file), null);
  assert.equal(arrival(clicked, "t4r", file, 5_000_100), null);
  assert.equal(arrival(clicked, "t4h", [send(`hc send t4s "${goal.text}"`, 1)], 5_000_100), 0);
  assert.equal(arrival(clicked, "t4h", file, 5_000_100), -1);
  assert.equal(arrival(clicked, "t4h", file, 5_005_000), 0);
  assert.equal(arrival(clicked, "t4h", file, 5_016_000), null);
});
