// node --test plugins/backlog-herdr/mods/backlog-topbar/topbar.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { claudeWeek, level, until, weekTip, bellLabel } from "./topbar.js";

const NOW = Date.UTC(2026, 11, 4, 12);
const HOUR = 3_600_000;
const step = (pct, at, resets = NOW + 50 * HOUR) => JSON.stringify({ v: 3, at, limits: { claude: { at, week: { pct, resets } } } });

test("the limits step's week is the reading", () => {
  assert.deepEqual(claudeWeek(step(61.6, NOW - 1000), null, NOW), { pct: 62, resets: NOW + 50 * HOUR, at: NOW - 1000 });
});

test("no Claude reading anywhere is null", () => {
  assert.equal(claudeWeek(JSON.stringify({ v: 3, limits: { claude: null } }), null, NOW), null);
  assert.equal(claudeWeek("", undefined, NOW), null);
  assert.equal(claudeWeek("not json", { claude: null }, NOW), null);
});

test("the newer of the step and the dialog's published reading wins", () => {
  const published = { at: NOW, claude: { at: NOW - 10, pct: 70, resets: NOW + HOUR } };
  assert.equal(claudeWeek(step(40, NOW - 100), published, NOW).pct, 70);
  assert.equal(claudeWeek(step(40, NOW - 1), published, NOW).pct, 40);
  assert.equal(claudeWeek("", published, NOW).pct, 70);
});

test("a week whose reset has passed reads 0 with no reset", () => {
  assert.deepEqual(claudeWeek(step(88, NOW - HOUR, NOW - 1), null, NOW), { pct: 0, resets: null, at: NOW - HOUR });
});

test("the percentage is clamped to 0..100", () => {
  assert.equal(claudeWeek(step(130, NOW), null, NOW).pct, 100);
  assert.equal(claudeWeek(step(-3, NOW), null, NOW).pct, 0);
});

test("the meter tightens at 75 and is over at 90", () => {
  assert.equal(level(74), "ok");
  assert.equal(level(75), "tight");
  assert.equal(level(89), "tight");
  assert.equal(level(90), "over");
});

test("until reads days, hours or minutes", () => {
  assert.equal(until(NOW + 52 * HOUR, NOW), "2 d 4 h");
  assert.equal(until(NOW + 3 * HOUR + 10 * 60_000, NOW), "3 h 10 min");
  assert.equal(until(NOW + 12 * 60_000, NOW), "12 min");
  assert.equal(until(NOW - HOUR, NOW), "0 min");
});

test("the meter's tooltip says the reading, its reset and where it leads", () => {
  assert.equal(weekTip({ pct: 62, resets: NOW + 52 * HOUR }, NOW), "Claude's weekly limit: 62% used, resets in 2 d 4 h — open Agent Usage");
  assert.equal(weekTip({ pct: 0, resets: null }, NOW), "Claude's weekly limit: 0% used — open Agent Usage");
  assert.equal(weekTip(null, NOW), "No reading of Claude's weekly limit yet — open Agent Usage");
});

test("the bell's label counts what waits, or says Backlog cannot be read", () => {
  assert.equal(bellLabel({ count: 2 }, null), "Notifications, 2 waiting on you");
  assert.equal(bellLabel({ count: 0 }, null), "Notifications, nothing waiting on you");
  assert.equal(bellLabel(undefined, null), "Notifications, nothing waiting on you");
  assert.equal(bellLabel({ count: 2 }, "refused"), "Backlog unreachable: refused");
});
