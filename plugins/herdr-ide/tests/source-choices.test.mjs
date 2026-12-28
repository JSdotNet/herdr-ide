// The Sources tab's choices (mods/backlog-area/source-choices.js): what is kept, what the mods are
// told, and Backlog found later.
//   node --test plugins/herdr-ide/tests/source-choices.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { CHECK_MS, NOT_FOUND, SourceChoices, pickupHint } from "../mods/backlog-area/source-choices.js";
import { RETRY_MS } from "../mods/backlog-area/sources-settings.js";

const KINDS = ["questions", "entries", "queue", "sessions"];
const saved = (sources) => JSON.stringify({ sources });

// A window over one file. `log` is what it wrote, shared and applied, in order; `looks` counts the looks
// for Backlog. `locked` is how many of the next reads fail.
async function windowOf({ file = null, backlog = true, locked = 0 } = {}) {
  const w = { file, backlog, locked, looks: 0, clock: 1_000, log: [], applyFails: false };
  w.sources = new SourceChoices({
    read: async () => {
      if (w.locked === 0) return w.file;
      w.locked -= 1;
      throw new Error("locked");
    },
    write: async (text, previous) => {
      if (w.file !== previous) throw new Error("the file changed");
      w.file = text;
      w.log.push("write");
    },
    backlogSetUp: async () => { w.looks += 1; return w.backlog; },
    share: (key, value) => w.log.push(value === null ? `clear ${key}` : key),
    apply: async () => { if (w.applyFails) throw new Error("no window"); w.log.push("apply"); },
    now: () => w.clock,
  });
  w.kept = () => JSON.parse(w.file).sources;
  w.values = () => Object.fromEntries(w.sources.rows().map((r) => [r.id, r.value]));
  await w.sources.start();
  return w;
}
const every = (value) => Object.fromEntries(KINDS.map((k) => [k, value]));

test("the first read, asked for by every copy, looks once and applies nothing", async () => {
  const w = await windowOf();
  await w.sources.start();
  assert.equal(w.looks, 1);
  assert.deepEqual(w.log, []);
  assert.deepEqual(w.values(), every("backlog"));
});

test("a kind shows nothing until the first read, so one set to Off is never drawn and then hidden", async () => {
  for (const [file, shown] of [[saved({ questions: "off" }), false], [null, true]]) {
    const sources = new SourceChoices({ read: async () => file, write: async () => {}, backlogSetUp: async () => true, share: () => {}, apply: async () => {} });
    assert.equal(sources.shows("questions"), false, "not read yet");
    await sources.start();
    assert.equal(sources.shows("questions"), shown);
  }
});

test("each kind goes off and on again, kept alone, told to the mods, then applied", async () => {
  const cleared = { questions: ["clear backlog.needsYou"], queue: ["clear backlog.queue"] };
  for (const kind of KINDS) {
    const w = await windowOf();
    assert.equal(await w.sources.choose(kind, "off"), null);
    assert.deepEqual(w.kept(), { [kind]: "off" });
    assert.deepEqual(w.log, ["write", "backlog.sources", ...(cleared[kind] ?? []), "apply"], kind);
    assert.equal(w.sources.on(kind), false);
    w.log.length = 0;
    assert.equal(await w.sources.choose(kind, "backlog"), null);
    assert.deepEqual(w.kept(), { [kind]: "backlog" });
    assert.deepEqual(w.log, ["write", "backlog.sources", "apply"], kind);
    assert.deepEqual(w.values(), every("backlog"));
  }
});

test("choosing what is chosen already writes nothing", async () => {
  const w = await windowOf({ file: saved({ queue: "off" }) });
  assert.equal(await w.sources.choose("queue", "off"), null);
  assert.deepEqual(w.log, []);
});

test("a file changed elsewhere refuses the choice with the reason, and is read again and applied", async () => {
  const w = await windowOf();
  w.file = saved({ queue: "off" });
  assert.equal(await w.sources.choose("questions", "off"), "Not kept: the file changed. The settings were read again; try once more.");
  assert.deepEqual(w.kept(), { queue: "off" }, "the other change stands");
  assert.deepEqual(w.values(), { ...every("backlog"), queue: "off" });
  assert.deepEqual(w.log, ["backlog.sources", "clear backlog.queue", "apply"]);
  assert.equal(await w.sources.choose("questions", "off"), null, "the next try is kept");
  assert.deepEqual(w.kept(), { questions: "off", queue: "off" });
});

test("a choice kept whose layout cannot be applied says so", async () => {
  const w = await windowOf();
  w.applyFails = true;
  assert.equal(await w.sources.choose("queue", "off"), "Kept, but not applied: no window. It applies on the next start.");
  assert.deepEqual(w.kept(), { queue: "off" });
});

test("a file that cannot be read just now leaves what was read", async () => {
  const w = await windowOf({ file: saved({ queue: "off" }) });
  w.sources.read = async () => { throw new Error("locked"); };
  await w.sources.load();
  assert.equal(w.sources.on("queue"), false);
  assert.deepEqual(w.log, []);
});

test("a first read that fails counts nothing as chosen, and the retry applies what the file hides", async () => {
  const w = await windowOf({ file: saved({ queue: "off" }), locked: 2 });
  const nothingRead = () => assert.deepEqual([w.sources.unread, w.sources.all, w.sources.skills, w.sources.shows("sessions"), w.log], [true, null, null, false, []]);
  nothingRead();
  await w.sources.check();
  assert.equal(w.locked, 1, "not at once");
  w.clock += RETRY_MS;
  await Promise.all([w.sources.check(), w.sources.check()]);
  assert.equal(w.locked, 0, "one retry, however many copies tick");
  nothingRead();
  w.clock += RETRY_MS;
  await w.sources.check();
  assert.equal(w.sources.unread, false);
  assert.deepEqual(w.values(), { ...every("backlog"), queue: "off" });
  assert.deepEqual(w.log, ["apply"]);
});

test("a later read that fails is tried again, and what changed is applied then", async () => {
  const w = await windowOf({ file: saved({ queue: "off" }) });
  w.file = saved({ queue: "off", questions: "off" });
  w.locked = 1;
  await w.sources.load();
  assert.deepEqual(w.values(), { ...every("backlog"), queue: "off" });
  w.clock += RETRY_MS;
  await w.sources.check();
  assert.deepEqual(w.values(), { ...every("backlog"), queue: "off", questions: "off" });
  assert.deepEqual(w.log, ["backlog.sources", "clear backlog.needsYou", "apply"]);
  w.locked = 1;
  w.clock += RETRY_MS;
  await w.sources.check();
  assert.equal(w.locked, 1, "no retry once it is read");
});

test("a missing file is no failed read: it chooses nothing, with no retry", async () => {
  const w = await windowOf({ file: saved({ queue: "off" }) });
  w.file = null;
  await w.sources.load();
  assert.deepEqual(w.values(), every("backlog"));
  assert.equal(w.sources.failedAt, null);
});

test("a choice kept while a retry reads the file is not undone by it", async () => {
  const w = await windowOf({ file: saved({ queue: "off" }), locked: 0 });
  let answer;
  const { read } = w.sources;
  w.sources.read = () => new Promise((resolve) => { answer = resolve; });
  const old = w.file;
  const retry = w.sources.load();
  w.sources.read = read;
  assert.equal(await w.sources.choose("questions", "off"), null);
  answer(old);
  await retry;
  assert.equal(w.sources.on("questions"), false);
});

test("without Backlog every kind stands on Off as not chosen, and one choice is saved alone", async () => {
  const w = await windowOf({ backlog: false });
  assert.equal(NOT_FOUND, "Backlog was not found on this computer. What you have not chosen is off, and turns on once Backlog is set up.");
  assert.equal(w.sources.setUp, false);
  assert.ok(w.sources.rows().every((r) => r.value === "off" && r.unchosen && r.label && r.note));
  await w.sources.choose("entries", "off");
  assert.deepEqual(w.kept(), { entries: "off" });
  assert.equal(w.sources.rows().find((r) => r.id === "entries").unchosen, false, "Off is now a choice");
  await w.sources.choose("queue", "backlog");
  assert.deepEqual(w.kept(), { entries: "off", queue: "backlog" });
  assert.deepEqual(w.values(), { ...every("off"), queue: "backlog" });
});

test("Backlog found a minute later turns on what was never chosen, and is looked for no more", async () => {
  const w = await windowOf({ file: saved({ queue: "off" }), backlog: false });
  w.clock += CHECK_MS;
  await w.sources.check();
  assert.equal(w.looks, 2);
  assert.deepEqual(w.log, [], "still not found");
  w.backlog = true;
  await w.sources.check();
  assert.equal(w.looks, 2, "another copy's timer in the same minute looks no second time");
  w.clock += CHECK_MS;
  await w.sources.check();
  assert.deepEqual(w.log, ["backlog.sources", "apply"]);
  assert.deepEqual(w.values(), { ...every("backlog"), queue: "off" });
  assert.deepEqual(w.kept(), { queue: "off" }, "the file is not written");
  w.backlog = false;
  w.clock += 10 * CHECK_MS;
  await w.sources.check();
  await w.sources.load();
  assert.equal(w.looks, 3, "no look once it is found");
  assert.deepEqual(w.values(), { ...every("backlog"), queue: "off" }, "nothing turns off by itself");
});

test("opening the tab looks for Backlog at once, with every kind chosen too", async () => {
  const w = await windowOf({ backlog: false });
  w.backlog = true;
  await w.sources.load();
  assert.deepEqual(w.log, ["backlog.sources", "apply"]);
  assert.deepEqual(w.values(), every("backlog"));
  const chosen = await windowOf({ file: saved(every("off")), backlog: false });
  chosen.backlog = true;
  await chosen.sources.load();
  assert.deepEqual(chosen.log, ["backlog.sources", "apply"]);
  assert.deepEqual(chosen.values(), every("off"));
});

test("a read with nothing new tells the mods nothing", async () => {
  const w = await windowOf({ file: saved({ queue: "off" }) });
  await w.sources.load();
  assert.deepEqual(w.log, []);
});

test("Backlog set up right after a look is found within a minute, though the next timer tick is left out", async () => {
  const w = await windowOf({ backlog: false });
  const tick = () => { w.clock += CHECK_MS; return w.sources.check(); };
  w.clock += CHECK_MS - 5_000;
  await w.sources.load(); // the Sources tab opens and looks
  w.backlog = true;
  const since = w.clock;
  w.clock += 5_000;
  await w.sources.check();
  assert.equal(w.sources.setUp, false, "too close to the look");
  await tick();
  assert.equal(w.sources.setUp, true);
  assert.ok(w.clock - since <= 60_000, `${w.clock - since} ms`);
});

test("the pickup quotas name Backlog's queue unless Backlog was not found", () => {
  assert.match(pickupHint(null), /Backlog's queue/);
  assert.match(pickupHint(true), /Backlog's queue/);
  assert.doesNotMatch(pickupHint(false), /Backlog/);
});
