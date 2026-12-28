// node --test plugins/herdr-ide/mods/backlog-queue/queue.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { backlogWith } from "../../tests/fixtures/backlog-machine.mjs";
import { QueueReader, nothing, partsOf } from "./queue.js";

const ENTRY = { id: "r1", kind: "entry", entryId: "12345678-aaaa", state: "requested", repository: "o/r" };
const PLAN = { id: "r2", kind: "plan", planTag: "demo", state: "claimed", repository: "o/r" };
const DELIVERY = { id: "d1", sessionId: "abcdef01-bbbb" };
const ANSWERS = {
  list_session_requests: { requests: [ENTRY, PLAN, { ...ENTRY, id: "r3", state: "finished" }], paused: true },
  list_deliveries: { deliveries: [DELIVERY] },
  read_item: { title: "Fix it" },
  get_plan_items: { entries: [{ status: "done" }, { status: "ready" }] },
  list_sessions: { sessions: [{ id: DELIVERY.sessionId, title: "The session" }] },
};

// The reader over a machine with the kinds in `off` turned off.
function reading(off, over = {}) {
  const b = backlogWith(off, { ...ANSWERS, ...over });
  const reported = [];
  return { ...b, reported, reader: new QueueReader(b.client, (operation) => reported.push(operation)) };
}

test("with every kind on, the queue is read and its cards are named", async () => {
  const { reader } = reading([]);
  const got = await reader.read();
  assert.deepEqual(got.requests.map((r) => r.id), ["r1", "r2"], "only the ones still on their way");
  assert.equal(got.paused, true);
  assert.equal(reader.title(ENTRY), "Fix it");
  assert.equal(reader.progress(PLAN).total, 2);
  assert.equal(reader.recipient(DELIVERY), "The session");
});

test("queue off: nothing is asked, whatever else is on", async () => {
  const { reader, sent, reported } = reading(["queue"]);
  assert.equal(await reader.read(), null);
  assert.deepEqual([sent, reported], [[], []]);
});

test("entries off: a request goes by its short id or its tag, with no progress and no entry read", async () => {
  const { reader, sent, reported } = reading(["entries"]);
  assert.equal((await reader.read()).requests.length, 2);
  assert.equal(reader.title(ENTRY), "Entry 12345678");
  assert.equal(reader.title(PLAN), "Plan +demo");
  assert.equal(reader.progress(PLAN), null);
  assert.deepEqual(sent.sort(), ["list_deliveries", "list_session_requests", "list_sessions"]);
  assert.deepEqual(reported, []);
});

test("sessions off: a delivery goes by its session id, and no session is read", async () => {
  const { reader, sent } = reading(["sessions"]);
  await reader.read();
  assert.equal(reader.recipient(DELIVERY), "session abcdef01");
  assert.equal(sent.includes("list_sessions"), false);
});

test("a kind turned off drops the names it gave, and turned on again gives them back", async () => {
  const { reader, turn } = reading([]);
  const names = () => [reader.title(ENTRY), reader.progress(PLAN)?.total ?? null, reader.recipient(DELIVERY)];
  await reader.read();
  turn("entries", "off");
  turn("sessions", "off");
  await reader.read();
  assert.deepEqual(names(), ["Entry 12345678", null, "session abcdef01"]);
  turn("entries", "backlog");
  turn("sessions", "backlog");
  await reader.read();
  assert.deepEqual(names(), ["Fix it", 2, "The session"]);
});

test("a kind turned off loses its names at the next tick, without a read, and says so once", async () => {
  const { reader, turn, sent } = reading([]);
  assert.deepEqual(await reader.follow(false), { on: true, redraw: true }, "the first tick");
  await reader.read();
  const asked = sent.length;
  assert.deepEqual(await reader.follow(true), { on: true, redraw: false }, "every kind is on");
  turn("entries", "off");
  assert.deepEqual(await reader.follow(true), { on: true, redraw: true });
  assert.deepEqual([reader.title(ENTRY), reader.progress(PLAN), reader.recipient(DELIVERY)], ["Entry 12345678", null, "The session"]);
  turn("sessions", "off");
  assert.deepEqual(await reader.follow(true), { on: true, redraw: true });
  assert.equal(reader.recipient(DELIVERY), "session abcdef01");
  assert.deepEqual(await reader.follow(true), { on: true, redraw: false });
  turn("queue", "off");
  assert.deepEqual(await reader.follow(true), { on: false, redraw: true });
  assert.equal(sent.length, asked, "Backlog is not asked");
});

test("a queue that goes off while its names are read is dropped", async () => {
  const r = reading([], { list_sessions: () => { r.turn("queue", "off"); return ANSWERS.list_sessions; } });
  assert.equal(await r.reader.read(), null);
});

test("entries that go off while sessions are read leave no name", async () => {
  const r = reading([], { list_sessions: () => { r.turn("entries", "off"); return ANSWERS.list_sessions; } });
  assert.equal((await r.reader.read()).requests.length, 2);
  assert.equal(r.reader.title(ENTRY), "Entry 12345678");
  assert.equal(r.reader.progress(PLAN), null);
});

test("a name that cannot be read is reported and read again", async () => {
  let fails = true;
  const { reader, reported } = reading([], { read_item: () => { if (fails) throw new Error("closed"); return { title: "Fix it" }; } });
  await reader.read();
  assert.deepEqual([reader.title(ENTRY), reported], ["Entry 12345678", ["read entry titles"]]);
  fails = false;
  await reader.read();
  assert.equal(reader.title(ENTRY), "Fix it");
});

test("the pane draws its parts while the queue is on, and nothing while it is off", () => {
  assert.deepEqual(partsOf(true, nothing()), ["requests", "deliveries", "footer"]);
  const all = { killSwitch: true, pausedRepositories: [{}], paused: true };
  assert.deepEqual(partsOf(true, all), ["kill-switch", "failed", "requests", "deliveries", "paused", "footer"]);
  assert.deepEqual(partsOf(false, all), []);
});
