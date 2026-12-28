// The kinds of Backlog data (mods/backlog-area/sources-settings.js) and the client that keeps to them
// (sources.js), run on the stand-in machine of fixtures/backlog-machine.mjs.
//   node --test plugins/herdr-ide/tests/sources.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { KINDS, KIND_OF, RETRY_MS, SOURCES_CHANGED, choicesFrom, sourcesFrom, sourcesText, startingValue } from "../mods/backlog-area/sources-settings.js";
import { BacklogClient, DEBUG, FILE, GRANTED, INSTALLED, SourceOff, backlogSetUp, backlogWith, client, lockSettings, machine, saved } from "./fixtures/backlog-machine.mjs";

const ALL = KINDS.map((k) => k.id);

const states = (c) => Object.fromEntries(ALL.map((kind) => [kind, c.on(kind) ? "backlog" : "off"]));
const every = (value) => Object.fromEntries(ALL.map((kind) => [kind, value]));

test("each tool belongs to one of the four kinds, each with a label and a one-line note", () => {
  assert.deepEqual(ALL, ["questions", "entries", "queue", "sessions"]);
  for (const k of KINDS) assert.ok(k.label && k.note && !k.note.includes("\n"), k.id);
  assert.deepEqual([...new Set(Object.values(KIND_OF))], ALL);
});

test("a kind not chosen starts on where Backlog is set up and off where it is not", () => {
  assert.equal(startingValue(true), "backlog");
  assert.equal(startingValue(false), "off");
  assert.deepEqual(sourcesFrom({ queue: "off" }, true).queue, { value: "off", chosen: true });
  assert.deepEqual(sourcesFrom({ queue: "off" }, true).entries, { value: "backlog", chosen: false });
  assert.deepEqual(sourcesFrom({}, false).entries, { value: "off", chosen: false });
});

test("only a known kind set to backlog or off is a choice", () => {
  assert.deepEqual(choicesFrom(saved({ questions: "off", entries: "github", queue: true, notes: "off" })), { questions: "off" });
  for (const text of [null, "", "{", "null", "[]", "7", '{"sources":null}', '{"sources":["off"]}', '{"sources":"off"}']) assert.deepEqual(choicesFrom(text), {}, String(text));
});

test("the file holds the choices alone and reads back as them", () => {
  const text = sourcesText({ sessions: "backlog", questions: "off", entries: undefined, queue: "?", notes: "off" });
  assert.deepEqual(JSON.parse(text), { sources: { questions: "off", sessions: "backlog" } });
  assert.deepEqual(choicesFrom(text), { questions: "off", sessions: "backlog" });
});

test("a kind that is off rejects every tool of it with no token read and no request", async () => {
  for (const kind of ALL) {
    const w = machine({ [FILE]: saved({ [kind]: "off" }), [INSTALLED]: GRANTED });
    const c = client();
    for (const tool of Object.keys(KIND_OF).filter((t) => KIND_OF[t] === kind)) {
      await assert.rejects(c.call(tool), (e) => e instanceof SourceOff && e.name === "SourceOff" && e.kind === kind && e.message.endsWith(": not read from Backlog, because this source is off."));
    }
    assert.deepEqual([w.tokens, w.sent], [[], []], kind);
    const other = Object.keys(KIND_OF).find((t) => KIND_OF[t] !== kind);
    assert.deepEqual(await c.call(other), { ok: true });
    assert.deepEqual(w.sent, [other]);
  }
});

test("a tool with no kind is never sent", async () => {
  const w = machine({ [INSTALLED]: GRANTED });
  await assert.rejects(client().call("start_session"), /start_session has no kind/);
  assert.deepEqual([w.tokens, w.sent], [[], []]);
});

test("with no file and no Backlog every kind is off: no token read, no request", async () => {
  const w = machine();
  const c = client();
  for (const tool of Object.keys(KIND_OF)) await assert.rejects(c.call(tool), SourceOff);
  assert.deepEqual(states(c), every("off"));
  assert.deepEqual([w.tokens, w.sent], [[], []]);
});

for (const [build, file] of [["installed", INSTALLED], ["debug", DEBUG]]) {
  test(`with no file and the ${build} build alone every kind is on, whichever build the client is set to`, async () => {
    for (const set of [null, "release", "debug"]) {
      machine({ [file]: GRANTED });
      const c = new BacklogClient(set, () => new Promise(() => {}));
      await c.ready;
      assert.deepEqual(states(c), every("backlog"));
    }
    machine({ [file]: GRANTED });
    assert.deepEqual(await client().call("list_sessions"), { ok: true });
  });
}

test("a closed app counts as set up and keeps its message", async () => {
  machine({ [INSTALLED]: GRANTED }, { fetch: async () => { throw new TypeError("connection refused"); } });
  const c = client();
  await assert.rejects(c.call("list_sessions"), /^TypeError: connection refused$/);
  assert.deepEqual(states(c), every("backlog"));
});

test("a missing headers helper counts as set up and keeps its message", async () => {
  machine({ [INSTALLED]: GRANTED }, { exec: async () => ({ code: 1, stdout: "", stderr: "Cannot find module\nat x" }) });
  const c = client();
  await assert.rejects(c.call("list_sessions"), /^Error: The token helper failed: Cannot find module$/);
  assert.deepEqual(states(c), every("backlog"));
});

for (const [what, text] of [["without the Herdr mods grant", '{"mcpServer":{}}'], ["that does not parse", '{"mcpServer":']]) {
  test(`a settings.json ${what} counts as set up and keeps its message`, async () => {
    machine({ [INSTALLED]: text });
    const c = client();
    await assert.rejects(c.call("list_sessions"), /^Error: No Herdr mods grant: start the Backlog app once/);
    assert.deepEqual(states(c), every("backlog"));
  });
}

test("a check that fails counts as set up, whether it throws or rejects", async () => {
  for (const exists of [() => { throw new TypeError("outside every granted root"); }, async () => { throw new Error("denied"); }]) {
    machine({}, { exists });
    assert.equal(await backlogSetUp(), true);
    const c = client();
    await c.ready;
    assert.deepEqual(states(c), every("backlog"));
  }
  machine({}, { exists: async (path) => { if (path === DEBUG) throw new Error("denied"); return false; } });
  assert.equal(await backlogSetUp(), true);
});

test("a saved choice wins over whether Backlog is set up, and the check is skipped", async () => {
  for (const [value, files] of [["backlog", {}], ["off", { [INSTALLED]: GRANTED }]]) {
    const w = machine({ ...files, [FILE]: saved(every(value)) });
    const c = client();
    await c.ready;
    assert.deepEqual(states(c), every(value));
    assert.deepEqual(w.asked, []);
  }
});

test("what the file does not choose takes the starting value", async () => {
  for (const [files, start] of [[{}, "off"], [{ [INSTALLED]: GRANTED }, "backlog"]]) {
    for (const choice of ["off", "backlog"]) {
      machine({ ...files, [FILE]: saved({ entries: choice }) });
      const c = client();
      await c.ready;
      assert.deepEqual(states(c), { ...every(start), entries: choice });
    }
    machine({ ...files, [FILE]: "{ half" });
    const c = client();
    await c.ready;
    assert.deepEqual(states(c), every(start));
  }
});

test("the file is read again on a new stamp, and only then", async () => {
  const w = machine({ [INSTALLED]: GRANTED }, { shared: { [SOURCES_CHANGED]: { at: 1 } } });
  const c = client();
  await c.call("list_sessions");
  w.files[FILE] = saved({ sessions: "off" });
  await c.call("list_sessions");
  w.shared[SOURCES_CHANGED] = { at: 2 };
  await assert.rejects(c.call("list_sessions"), SourceOff);
  assert.deepEqual(w.sent, ["list_sessions", "list_sessions"]);
  w.files[FILE] = saved({ sessions: "backlog" });
  w.shared[SOURCES_CHANGED] = { at: 3 };
  assert.equal(c.on("sessions"), false, "answered from the settings last read");
  await c.ready;
  assert.equal(c.on("sessions"), true);
});

test("a stamp that comes while a call waits for the first read holds that call too", async () => {
  let release;
  const first = new Promise((resolve) => { release = resolve; });
  const w = machine({ [INSTALLED]: GRANTED });
  const read = w.read;
  w.read = (path) => (path === FILE ? first.then(() => null) : read(path));
  const c = client();
  const call = c.call("list_sessions");
  w.read = (path) => (path === FILE ? saved({ sessions: "off" }) : read(path));
  w.shared[SOURCES_CHANGED] = { at: 1 };
  release();
  await assert.rejects(call, SourceOff);
  assert.deepEqual(w.tokens, []);
});

test("a settings file that cannot be read again keeps what was last read", async () => {
  const w = machine({ [INSTALLED]: GRANTED, [FILE]: saved({ queue: "off" }) });
  const c = client();
  await c.ready;
  w.read = () => { throw new Error("locked"); };
  w.shared[SOURCES_CHANGED] = { at: 1 };
  c.on("queue");
  await c.ready;
  assert.deepEqual(states(c), { ...every("backlog"), queue: "off" });
});

test("a first read that fails sends nothing for any kind, and is tried again until it succeeds", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000 });
  const w = machine({ [INSTALLED]: GRANTED, [FILE]: saved({ questions: "off" }) });
  lockSettings(w, 2);
  const c = client();
  for (let failed = 1; failed <= 2; failed += 1) {
    for (const tool of Object.keys(KIND_OF)) await assert.rejects(c.call(tool), (e) => e.name === "SourcesUnread" && /could not be read just now/.test(e.message), tool);
    assert.equal(await c.read("list_sessions"), null);
    assert.deepEqual(states(c), every("off"));
    assert.equal(c.unread, true, "not known, rather than off");
    assert.deepEqual([w.tokens, w.sent], [[], []]);
    t.mock.timers.tick(RETRY_MS);
  }
  await assert.rejects(c.call("list_needs_you"), SourceOff);
  assert.equal(c.unread, false);
  assert.deepEqual(await c.read("list_sessions"), { ok: true });
  assert.deepEqual(states(c), { ...every("backlog"), questions: "off" });
  assert.deepEqual(w.sent, ["list_sessions"]);
});

test("a read that fails after a new stamp keeps the last choices until the retry", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000 });
  const w = machine({ [INSTALLED]: GRANTED, [FILE]: saved({ queue: "off" }) });
  const c = client();
  await c.ready;
  w.files[FILE] = saved({ queue: "off", questions: "off" });
  w.shared[SOURCES_CHANGED] = { at: 1 };
  lockSettings(w);
  assert.equal(await c.follows("questions"), true);
  assert.equal(await c.follows("queue"), false);
  t.mock.timers.tick(RETRY_MS);
  await assert.rejects(c.call("list_needs_you"), SourceOff);
  assert.deepEqual(states(c), { ...every("backlog"), queue: "off", questions: "off" });
  assert.deepEqual(w.sent, []);
});

test("a file that is not there chooses nothing at once, also after a kind was saved as off", async () => {
  const w = machine({ [INSTALLED]: GRANTED });
  const c = client();
  assert.deepEqual(await c.call("list_needs_you"), { ok: true });
  w.files[FILE] = saved({ questions: "off" });
  w.shared[SOURCES_CHANGED] = { at: 1 };
  assert.equal(await c.follows("questions"), false);
  delete w.files[FILE];
  w.shared[SOURCES_CHANGED] = { at: 2 };
  assert.equal(await c.follows("questions"), true);
  assert.equal(c.unread, false);
});

test("Backlog found on a new stamp turns on what was not chosen and leaves what was saved", async () => {
  const w = machine({ [FILE]: saved({ questions: "off" }) });
  const c = client();
  await c.ready;
  assert.deepEqual(states(c), every("off"));
  w.files[INSTALLED] = GRANTED;
  w.shared[SOURCES_CHANGED] = { at: 1 };
  c.on("queue");
  await c.ready;
  assert.deepEqual(states(c), { ...every("backlog"), questions: "off" });
});

test("a read answers null once its kind is off, whether it was off already or went off under way", async () => {
  const b = backlogWith(["queue"], {
    list_needs_you: () => { b.turn("questions", "off"); return { questions: [1] }; },
    list_sessions: () => { b.turn("sessions", "off"); throw new Error("closed"); },
  });
  assert.equal(await b.client.read("list_deliveries"), null);
  assert.deepEqual(b.sent, []);
  assert.equal(await b.client.read("list_needs_you"), null, "an answer");
  assert.equal(await b.client.read("list_sessions"), null, "a failure");
  assert.deepEqual(b.sent, ["list_needs_you", "list_sessions"]);
});

test("a read of a kind that is on answers as a call does, and fails as one", async () => {
  const b = backlogWith([], { list_sessions: { sessions: [1] }, list_deliveries: () => { throw new Error("closed"); } });
  assert.deepEqual(await b.client.read("list_sessions"), { sessions: [1] });
  await assert.rejects(b.client.read("list_deliveries"), /closed/);
});

test("follows answers by the settings a new stamp brought", async () => {
  const b = backlogWith([]);
  assert.equal(await b.client.follows("queue"), true);
  b.turn("queue", "off");
  assert.equal(await b.client.follows("queue"), false);
});

test("locate answers whatever the settings say", async () => {
  machine({ [INSTALLED]: GRANTED, [FILE]: saved(every("off")) });
  assert.deepEqual(await client().locate(), [{ folder: "C:/local/Backlog", debug: false, grant: "g1", port: 5999 }]);
});
