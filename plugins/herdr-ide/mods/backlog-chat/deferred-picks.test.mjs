// node --test plugins/backlog-herdr/mods/backlog-chat/deferred-picks.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import * as picks from "./deferred-picks.js";

test("a pick made while Claude works is queued for that agent and kind", () => {
  const store = picks.queuePick({}, "t1", "model", "Sonnet 5.5", "Opus 5.5");
  assert.deepEqual(store, { t1: { model: "Sonnet 5.5" } });
});

test("a later pick of the same kind replaces the earlier one, leaving other kinds and agents alone", () => {
  let store = picks.queuePick({}, "t1", "model", "Sonnet 5.5", "Opus 5.5");
  store = picks.queuePick(store, "t1", "effort", "low", "high");
  store = picks.queuePick(store, "t2", "mode", "plan", "default");
  store = picks.queuePick(store, "t1", "model", "Haiku 5", "Opus 5.5");
  assert.deepEqual(store, { t1: { model: "Haiku 5", effort: "low" }, t2: { mode: "plan" } });
});

test("picking the live value clears that kind's queued pick", () => {
  let store = picks.queuePick({}, "t1", "model", "Sonnet 5.5", "Opus 5.5");
  store = picks.queuePick(store, "t1", "effort", "low", "high");
  store = picks.queuePick(store, "t1", "model", "Opus 5.5", "Opus 5.5");
  assert.deepEqual(store, { t1: { effort: "low" } });
  assert.deepEqual(picks.queuePick(store, "t1", "effort", "high", "high"), {});
});

test("queuing leaves the store it was given unchanged", () => {
  const store = { t1: { model: "Sonnet 5.5" } };
  picks.queuePick(store, "t1", "effort", "low", "high");
  assert.deepEqual(store, { t1: { model: "Sonnet 5.5" } });
});

test("cancelling a kind removes only that kind's queued pick", () => {
  const store = { t1: { model: "Sonnet 5.5", effort: "low" } };
  assert.deepEqual(picks.cancelPick(store, "t1", "model"), { t1: { effort: "low" } });
});

test("cancelling an agent's last queued pick drops the agent from the store", () => {
  assert.deepEqual(picks.cancelPick({ t1: { mode: "plan" }, t2: { effort: "low" } }, "t1", "mode"), { t2: { effort: "low" } });
});

test("cancelling for an agent with nothing queued changes nothing", () => {
  assert.deepEqual(picks.cancelPick({ t2: { effort: "low" } }, "t1", "model"), { t2: { effort: "low" } });
});

test("the controls see what is queued for the shown agent, and nothing for an agent without picks", () => {
  const store = { t1: { model: "Sonnet 5.5", mode: "plan" } };
  assert.deepEqual(picks.queuedFor(store, "t1"), { model: "Sonnet 5.5", mode: "plan" });
  assert.deepEqual(picks.queuedFor(store, "t2"), {});
  assert.deepEqual(picks.queuedFor(store, null), {});
});

test("the idle clock starts on the first tick Claude is not working or asking, and keeps that time", () => {
  assert.equal(picks.idleSince(null, "idle", 1000), 1000);
  assert.equal(picks.idleSince(1000, "idle", 2000), 1000);
  assert.equal(picks.idleSince(null, "done", 3000), 3000);
});

test("the idle clock stops while Claude works or asks", () => {
  assert.equal(picks.idleSince(1000, "working", 2000), null);
  assert.equal(picks.idleSince(1000, "blocked", 2000), null);
});

const settled = { status: "idle", screen: null, pending: null, listing: false, idleSince: 1000, now: 1000 + picks.STABLE_MS };

test("queued picks apply once Claude has stopped for two ticks with no box open and no keys in flight", () => {
  assert.equal(picks.canApply(settled), true);
  assert.equal(picks.canApply({ ...settled, status: "done" }), true);
});

test("queued picks wait while Claude works or asks", () => {
  assert.equal(picks.canApply({ ...settled, status: "working" }), false);
  assert.equal(picks.canApply({ ...settled, status: "blocked" }), false);
});

test("queued picks wait while a box of Claude's is open", () => {
  assert.equal(picks.canApply({ ...settled, screen: "Teach auto mode?\n❯ 1. Yes" }), false);
});

test("queued picks wait while another pick or a read of the model list is in flight", () => {
  assert.equal(picks.canApply({ ...settled, pending: { kind: "model" } }), false);
  assert.equal(picks.canApply({ ...settled, listing: true }), false);
});

test("a single idle tick is not enough: the tick that sees the turn end starts the clock, picks wait for the next (2 s on)", () => {
  assert.equal(picks.canApply({ ...settled, now: 1000 }), false);
  assert.equal(picks.canApply({ ...settled, now: 2000 }), false);
  assert.equal(picks.canApply({ ...settled, now: 3000 }), true);
  assert.equal(picks.canApply({ ...settled, idleSince: null }), false);
});

const live = { model: "Opus 5.5", effort: "high", mode: "default" };

test("queued picks apply model first, then effort, then mode, one at a time", () => {
  let store = { t1: { mode: "plan", effort: "low", model: "Sonnet 5.5" } };
  let next = picks.nextPick(store, "t1", live);
  assert.deepEqual(next.pick, { kind: "model", value: "Sonnet 5.5" });
  next = picks.nextPick(next.store, "t1", { ...live, model: "Sonnet 5.5" });
  assert.deepEqual(next.pick, { kind: "effort", value: "low" });
  next = picks.nextPick(next.store, "t1", { ...live, model: "Sonnet 5.5", effort: "low" });
  assert.deepEqual(next.pick, { kind: "mode", value: "plan" });
  assert.deepEqual(picks.nextPick(next.store, "t1", live), { pick: null, store: {} });
});

test("a pick taken to apply is no longer queued, so a failed apply leaves nothing behind", () => {
  const next = picks.nextPick({ t1: { model: "Sonnet 5.5", effort: "low" } }, "t1", live);
  assert.deepEqual(next.store, { t1: { effort: "low" } });
});

test("a queued pick already equal to the live value is dropped without applying", () => {
  const next = picks.nextPick({ t1: { model: "Opus 5.5", effort: "low" } }, "t1", live);
  assert.deepEqual(next, { pick: { kind: "effort", value: "low" }, store: {} });
  assert.deepEqual(picks.nextPick({ t1: { mode: "default" } }, "t1", live), { pick: null, store: {} });
});

test("only the given agent's picks are taken", () => {
  const next = picks.nextPick({ t1: { model: "Sonnet 5.5" }, t2: { mode: "plan" } }, "t2", live);
  assert.deepEqual(next, { pick: { kind: "mode", value: "plan" }, store: { t1: { model: "Sonnet 5.5" } } });
  assert.deepEqual(picks.nextPick({ t1: { model: "Sonnet 5.5" } }, "t3", live).pick, null);
});

test("picks queued for an agent that is gone are dropped", () => {
  const store = { t1: { model: "Sonnet 5.5" }, t2: { mode: "plan" } };
  assert.deepEqual(picks.prune(store, ["t2", "t3"]), { t2: { mode: "plan" } });
  assert.deepEqual(picks.prune(store, new Set(["t1", "t2"])), store);
});

test("a queued value reads as applying after this turn, and the footer and tooltip say when", () => {
  assert.equal(picks.queuedLabel("Sonnet 5.5"), "Sonnet 5.5 · after this turn");
  assert.equal(picks.QUEUED_FOOTER, "A pick now applies when Claude stops.");
  assert.equal(picks.QUEUED_TOOLTIP, "Queued: applies when Claude stops");
});

test("herdr's working counts as stopped once Claude's screen shows its turn over (a Monitor keeps herdr at working)", () => {
  assert.equal(picks.statusOf("working", true), "done");
  assert.equal(picks.statusOf("working", false), "working");
  assert.equal(picks.statusOf("blocked", true), "blocked");
  assert.equal(picks.statusOf("idle", false), "idle");
});
