// node --test plugins/backlog-herdr/mods/backlog-topbar/topbar.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { accountsLine, claudeWeek, level, until, weekTip, bellLabel, tokens, budgetDay, budgetTip, stopButton, windowButtons, brandInset } from "./topbar.js";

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

test("token counts read as M, k or the number", () => {
  assert.equal(tokens(5_000_000), "5.0 M");
  assert.equal(tokens(12_400_000), "12 M");
  assert.equal(tokens(350_400), "350 k");
  assert.equal(tokens(900), "900");
});

const limits = (budget, killSwitch = false) => ({ killSwitch, budget, pausedRepositories: [], entriesAtCap: [] });

test("the budget meter is today's spend over the daily budget, clamped", () => {
  assert.deepEqual(budgetDay(limits({ dailyTokens: 1_000, spentTodayTokens: 250, reached: false })), { pct: 25, reached: false });
  assert.deepEqual(budgetDay(limits({ dailyTokens: 1_000, spentTodayTokens: 1_400, reached: true })), { pct: 100, reached: true });
  assert.deepEqual(budgetDay(limits({ dailyTokens: 1_000, spentTodayTokens: null, reached: false })), { pct: 0, reached: false });
});

test("no budget set, or no reading, draws no percentage", () => {
  assert.deepEqual(budgetDay(limits({ dailyTokens: null, spentTodayTokens: 500 })), { pct: null, reached: false });
  assert.deepEqual(budgetDay(null), { pct: null, reached: false });
});

test("the budget meter's tooltip says the spend, what is left, or that it is reached", () => {
  assert.equal(budgetTip(limits({ dailyTokens: 5_000_000, spentTodayTokens: 1_250_000, leftTodayTokens: 3_750_000, reached: false })),
    "Today's token budget: 1.3 M of 5.0 M spent, 3.8 M left");
  assert.equal(budgetTip(limits({ dailyTokens: 1_000, spentTodayTokens: 1_000, leftTodayTokens: 0, reached: true })),
    "Today's token budget: 1 k of 1 k spent — reached: no session starts until tomorrow (UTC)");
  assert.equal(budgetTip(limits({ dailyTokens: null, spentTodayTokens: 900 })),
    "Today (UTC): 900 tokens spent, no daily budget — set one in Backlog's Settings, Agent limits");
  assert.equal(budgetTip(null), "No reading of today's token budget yet");
  assert.equal(budgetTip(null, "refused"), "Backlog unreachable: refused");
});

test("Stop all agents sets the kill switch; once on, the button releases it", () => {
  assert.equal(stopButton(limits(null)).label, "Stop all agents");
  assert.equal(stopButton(limits(null)).on, true);
  assert.equal(stopButton(null).on, true);
  const on = stopButton(limits(null, true));
  assert.equal(on.label, "Release agents");
  assert.equal(on.on, false);
});

test("no window buttons without a window or where the system draws them", () => {
  assert.deepEqual(windowButtons(null), []);
  assert.deepEqual(windowButtons({ platform: "macos", buttons: false, maximized: false }), []);
});

test("where the system draws none, minimise, maximise and close, in that order", () => {
  const shown = windowButtons({ platform: "windows", buttons: true, maximized: false });
  assert.deepEqual(shown.map((b) => b.command), ["window.minimize", "window.maximize", "window.close"]);
  assert.deepEqual(shown.map((b) => b.icon), ["win-min", "win-max", "win-close"]);
  assert.deepEqual(shown.map((b) => b.label), ["Minimize", "Maximize", "Close"]);
  assert.deepEqual(shown.map((b) => Boolean(b.danger)), [false, false, true]);
  assert.equal(new Set(shown.map((b) => b.id)).size, 3, "each button has its own id");
});

test("a maximised window offers restore on the same command", () => {
  const max = windowButtons({ platform: "windows", buttons: true, maximized: true })[1];
  assert.equal(max.icon, "win-restore");
  assert.equal(max.label, "Restore");
  assert.equal(max.command, "window.maximize");
});

test("the brand leaves the traffic lights room on macOS only", () => {
  assert.ok(brandInset({ platform: "macos", buttons: false }) >= 60);
  assert.equal(brandInset({ platform: "windows", buttons: true }), 0);
  assert.equal(brandInset({ platform: "linux", buttons: true }), 0);
  assert.equal(brandInset(null), 0);
});

test("each other account's week reads as one short line beside the Default account's meter", () => {
  const stdout = JSON.stringify({ limits: { claude: { at: 1, week: { pct: 40, resets: null } }, accounts: { work: { name: "Work", at: 1, week: { pct: 70.4, resets: null } }, spare: { name: "Spare", at: 1, week: null } } } });
  assert.equal(claudeWeek(stdout, null).pct, 40);
  assert.equal(accountsLine(stdout), "Work 70%");
  assert.equal(accountsLine(JSON.stringify({ limits: { claude: { week: { pct: 1 } } } })), null);
  assert.equal(accountsLine("not json"), null);
  assert.match(weekTip({ pct: 40, resets: null }, 0, "Work 70%"), /Default's weekly limit: 40% used.*\nOther accounts: Work 70%/s);
});
