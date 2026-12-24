// The herdr IDE's pickup quotas (mods/backlog-area/quotas.js): the file local ADR 0094 §18 defines.
//   node --test plugins/herdr-ide/tests/quotas.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FIELDS, NONE, QUOTAS_FILE, parseQuota, quotaShown, quotasFrom, quotasPath, quotasText, withQuota } from "../mods/backlog-area/quotas.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
// The example local ADR 0094 §18 gives.
const EXAMPLE = { version: 1, dailyTokens: 2000000, itemCapTokens: 400000, sessions: 6, plans: 1, stopAll: false };

test("the module imports nothing from herdr, gpui or Node", () => {
  const text = fs.readFileSync(path.join(ROOT, "mods", "backlog-area", "quotas.js"), "utf8");
  assert.doesNotMatch(text, /\bimport\b/);
  assert.doesNotMatch(text, /\brequire\s*\(/);
});

test("the file sits in herdr's app home, under backlog/", () => {
  assert.equal(QUOTAS_FILE, "backlog/quotas.json");
  assert.equal(quotasPath("C:\\Users\\me\\.config\\herdr-app\\"), "C:/Users/me/.config/herdr-app/backlog/quotas.json");
});

test("the ADR's example reads whole and writes back the same", () => {
  const read = quotasFrom(JSON.stringify(EXAMPLE));
  assert.equal(read.state, "ok");
  assert.deepEqual(read.problems, []);
  const { version, ...quotas } = EXAMPLE;
  assert.deepEqual(read.quotas, quotas);
  assert.deepEqual(JSON.parse(quotasText(read.quotas)), EXAMPLE);
  assert.deepEqual(Object.keys(JSON.parse(quotasText(read.quotas))), ["version", ...FIELDS], "the fields in a stable order");
});

test("a missing file limits nothing", () => {
  assert.deepEqual(quotasFrom(null), { state: "missing", quotas: { ...NONE }, problems: [], newer: false });
});

test("a file that is not JSON, not an object, or of another version is unreadable and limits nothing", () => {
  for (const text of ["{", "[]", "3", JSON.stringify({ ...EXAMPLE, version: undefined }), JSON.stringify({ ...EXAMPLE, version: 0 })]) {
    const read = quotasFrom(text);
    assert.equal(read.state, "unreadable", text);
    assert.deepEqual(read.quotas, { ...NONE });
    assert.equal(read.newer, false);
    assert.equal(read.problems.length, 1);
  }
});

test("a higher version is a newer IDE's file: unreadable, and never written over", () => {
  const read = quotasFrom(JSON.stringify({ ...EXAMPLE, version: 2 }));
  assert.equal(read.state, "unreadable");
  assert.equal(read.newer, true);
  assert.deepEqual(read.quotas, { ...NONE });
});

test("a file that sets some fields limits by those alone", () => {
  const read = quotasFrom(JSON.stringify({ version: 1, dailyTokens: 500000 }));
  assert.equal(read.state, "ok");
  assert.deepEqual(read.quotas, { ...NONE, dailyTokens: 500000 });
  assert.deepEqual(read.problems, []);
  assert.deepEqual(quotasFrom(JSON.stringify({ version: 1, sessions: null, stopAll: null })).quotas, { ...NONE });
});

test("a field of the wrong type is read as absent and named", () => {
  const read = quotasFrom(JSON.stringify({ version: 1, dailyTokens: "2M", itemCapTokens: 1.5, sessions: 0, plans: -1, stopAll: "yes" }));
  assert.equal(read.state, "ok");
  assert.deepEqual(read.quotas, { ...NONE });
  assert.deepEqual(read.problems.map((p) => p.split(" ")[0]), ["dailyTokens", "itemCapTokens", "sessions", "plans", "stopAll"]);
  assert.equal(quotasFrom(JSON.stringify({ version: 1, plans: 0 })).quotas.plans, 0, "no plan session at once is a quota");
});

test("a quota is set, cleared, or refused with the reason", () => {
  let q = withQuota(NONE, "dailyTokens", 2_000_000);
  assert.equal(q.dailyTokens, 2_000_000);
  q = withQuota(q, "stopAll", true);
  assert.deepEqual(q, { ...NONE, dailyTokens: 2_000_000, stopAll: true });
  assert.equal(withQuota(q, "dailyTokens", null).dailyTokens, null);
  assert.throws(() => withQuota(q, "sessions", 0), /Sessions at once is a whole number of at least 1/);
  assert.throws(() => withQuota(q, "plans", 1.5), /Plans at once/);
  assert.throws(() => withQuota(q, "stopAll", null), /on or off/);
  assert.throws(() => withQuota(q, "paused", 1), /not a quota/);
});

test("what the person types reads as the number kept", () => {
  assert.equal(parseQuota("dailyTokens", ""), null);
  assert.equal(parseQuota("dailyTokens", "  "), null);
  assert.equal(parseQuota("dailyTokens", "2 000 000"), 2_000_000);
  assert.equal(parseQuota("dailyTokens", "2,000,000"), 2_000_000);
  assert.equal(parseQuota("dailyTokens", "2M"), 2_000_000);
  assert.equal(parseQuota("itemCapTokens", "400k"), 400_000);
  assert.equal(parseQuota("itemCapTokens", "1.5m"), 1_500_000);
  assert.equal(parseQuota("sessions", "6"), 6);
  assert.throws(() => parseQuota("sessions", "6k"), /Sessions at once: 6k is not a whole number/);
  assert.throws(() => parseQuota("dailyTokens", "lots"), /Daily token budget: lots is not a token count/);
});

test("a box shows a quota with thousands spaces, and nothing for none", () => {
  assert.equal(quotaShown(2_000_000), "2 000 000");
  assert.equal(quotaShown(6), "6");
  assert.equal(quotaShown(null), "");
  assert.equal(parseQuota("dailyTokens", quotaShown(2_000_000)), 2_000_000);
});
