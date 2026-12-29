// node --test plugins/herdr-ide/mods/backlog-chat/gate-bar.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { gateBar, gateKey, ownsGate } from "./gate-bar.js";
import { APPROVAL, approveGate } from "./gate.js";

const at = (status, extra = {}) => ({
  id: "run-1", status: "in_progress", inProgress: true, approval: null, validation: null,
  stages: [{ name: "Verify", status: "done" }, { name: "Personal Validation", status }], ...extra,
});
const ASKED = { question: "q-1", dismissed: false, heldUntil: null };

test("the bar shows only while the run waits at its gate", () => {
  assert.equal(gateBar({ run: null, status: "idle" }), null);
  assert.equal(gateBar({ run: at("pending"), status: "idle" }), null);
  assert.equal(gateBar({ run: at("done", { approval: { decision: "approved" } }), status: "idle" }), null);
  const bar = gateBar({ run: at("in_progress"), status: "idle" });
  assert.match(bar.text, /waits on you/);
  assert.match(bar.hint, /changes/);
  assert.equal(bar.approve, true);
});

test("the bar stays while Claude works on the changes asked for, with Approve off", () => {
  const bar = gateBar({ run: at("in_progress"), status: "working" });
  assert.equal(bar.approve, false);
  assert.match(bar.hint, /working/);
  assert.equal(gateBar({ run: at("in_progress", { approval: { decision: "rejected" } }), status: "idle" }).approve, true);
});

test("a session at work that waits on Backlog can be approved; one that asks cannot", () => {
  assert.equal(gateBar({ run: at("in_progress", { validation: ASKED }), status: "working" }).approve, true);
  assert.equal(gateBar({ run: at("in_progress"), status: "blocked" }).approve, false);
});

test("a question or a hold recorded at the gate redraws the bar, though its words stay the same", () => {
  const before = at("in_progress"), asked = at("in_progress", { validation: ASKED });
  assert.equal(gateBar({ run: before, status: "working" }).text, gateBar({ run: asked, status: "working" }).text);
  assert.notEqual(gateKey(before, null), gateKey(asked, null));
  assert.equal(gateKey(before, null), gateKey(at("in_progress"), null));
});

test("a draft the plan lands itself shows no bar", () => {
  assert.equal(gateBar({ run: at("in_progress"), pr: { state: "OPEN", draft: true, base: "plan/x" }, status: "idle" }), null);
});

test("a plan session, a project manager and a scout own no gate", () => {
  const task = { address: "t1", labels: {} };
  assert.equal(ownsGate([task], "t1", { title: "Fix it" }), true);
  assert.equal(ownsGate([task], "t1", { tab_name: "rules:execute-plan" }), false);
  assert.equal(ownsGate([task, { address: "t2", parent: "t1", labels: { "backlog.entry": "e" } }], "t1", null), false);
  for (const agent of ["project-manager", "scout"]) assert.equal(ownsGate([{ address: "t1", labels: { "backlog.agent": agent } }], "t1", null), false, agent);
});

test("Approve reads the run again, then types or answers; a refusal sends nothing", async () => {
  const sent = [];
  const go = (over) => approveGate({
    shown: at("in_progress"), status: () => "idle", again: async (r) => r, read: async () => "",
    backlog: { follows: async () => true, call: async (_tool, args) => { sent.push(args); }, forget() {} }, send: async (text) => { sent.push(text); }, ...over,
  });
  await go({});
  await go({ shown: at("in_progress", { validation: ASKED }), status: () => "working" });
  assert.deepEqual(sent, [APPROVAL, { notificationId: "q-1", choiceIds: ["approve"] }]);
  await assert.rejects(go({ again: async () => at("done") }), /no longer waits/);
  await assert.rejects(go({ again: async () => null }), /no longer waits/);
  await assert.rejects(go({ status: () => "working" }), /still working/);
  await assert.rejects(go({ read: async () => "Enter to select · Esc to cancel" }), (e) => e.box === true);
  assert.equal(sent.length, 2);
});
