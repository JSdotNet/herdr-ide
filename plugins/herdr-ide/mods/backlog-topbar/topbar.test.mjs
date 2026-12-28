// node --test plugins/herdr-ide/mods/backlog-topbar/topbar.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { accountsLine, claudeWeek, level, until, weekTip, tokens, budgetDay, budgetTip, entriesAtCap, sessionArgs, sessionsOf, spentToday, stopButton, windowButtons, brandInset } from "./topbar.js";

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

test("token counts read as M, k or the number", () => {
  assert.equal(tokens(5_000_000), "5.0 M");
  assert.equal(tokens(12_400_000), "12 M");
  assert.equal(tokens(350_400), "350 k");
  assert.equal(tokens(900), "900");
});

// The IDE's quotas as quotasFrom reads them, and quota-spend.mjs's document.
const read = (quotas, extra = {}) => ({ state: "ok", problems: [], newer: false, quotas: { dailyTokens: null, itemCapTokens: null, sessions: null, plans: null, stopAll: false, ...quotas }, ...extra });
const spend = (spentTodayTokens, byEntry = {}, day = "2026-12-04") => ({ version: 1, day, spentTodayTokens, byEntry });

test("the budget meter is today's spend over the IDE's daily budget, clamped", () => {
  assert.deepEqual(budgetDay(read({ dailyTokens: 1_000 }), spend(250), NOW), { pct: 25, reached: false });
  assert.deepEqual(budgetDay(read({ dailyTokens: 1_000 }), spend(1_400), NOW), { pct: 100, reached: true });
  assert.deepEqual(budgetDay(read({ dailyTokens: 1_000 }), spend(1_000), NOW), { pct: 100, reached: true });
});

test("a spend counted on an earlier UTC day reads as nothing spent today", () => {
  assert.equal(spentToday(spend(900, {}, "2026-12-03"), NOW), 0);
  assert.deepEqual(budgetDay(read({ dailyTokens: 1_000 }), spend(900, {}, "2026-12-03"), NOW), { pct: 0, reached: false });
  // 23:30 on the 4th in UTC is the 4th, whatever the local day.
  assert.equal(spentToday(spend(900), Date.UTC(2026, 11, 4, 23, 30)), 900);
  assert.equal(spentToday(spend(900), Date.UTC(2026, 11, 5, 0, 10)), 0);
});

test("no budget set, or no reading, draws no percentage", () => {
  assert.deepEqual(budgetDay(read({}), spend(500), NOW), { pct: null, reached: false });
  assert.deepEqual(budgetDay(read({ dailyTokens: 1_000 }), null, NOW), { pct: null, reached: false });
  assert.deepEqual(budgetDay(null, null, NOW), { pct: null, reached: false });
});

test("the budget meter's tooltip says the UTC day and points to the Agents tab", () => {
  assert.equal(budgetTip(read({ dailyTokens: 5_000_000 }), spend(1_250_000), null, NOW),
    "herdr's token budget, today (UTC): 1.3 M of 5.0 M spent, 3.8 M left — click to change it in the Agents tab of the Backlog settings");
  assert.equal(budgetTip(read({ dailyTokens: 1_000 }), spend(1_000), null, NOW),
    "herdr's token budget, today (UTC): 1 k of 1 k spent — reached: herdr picks up no session until tomorrow (UTC) — click to change it in the Agents tab of the Backlog settings");
  assert.equal(budgetTip(read({}), spend(900), null, NOW),
    "Today (UTC): 900 tokens spent by the sessions herdr started, no daily budget — click to set one in the Agents tab of the Backlog settings");
  assert.equal(budgetTip(read({}), null, null, NOW), "Counting today's spend…");
  assert.equal(budgetTip(read({}), null, "no node", NOW), "Today's spend could not be counted: no node");
  assert.doesNotMatch(budgetTip(read({}), spend(1), null, NOW), /Backlog's Settings|Agent limits/);
});

test("the tooltip counts the entries at the IDE's per-entry cap", () => {
  const s = spend(10, { e1: 500, e2: 120, e3: 400 });
  assert.deepEqual(entriesAtCap(read({ itemCapTokens: 400 }), s), ["e1", "e3"]);
  assert.deepEqual(entriesAtCap(read({}), s), []);
  assert.match(budgetTip(read({ itemCapTokens: 400 }), s, null, NOW), /\n2 entries are at the per-entry cap$/);
});

test("an unreadable quotas.json says so and sets no budget", () => {
  const bad = { state: "unreadable", problems: ["quotas.json is not JSON"], newer: false, quotas: { dailyTokens: null, itemCapTokens: null, sessions: null, plans: null, stopAll: false } };
  assert.match(budgetTip(bad, spend(1), null, NOW), /^quotas\.json cannot be read \(quotas\.json is not JSON\)/);
  assert.deepEqual(budgetDay(bad, spend(1), NOW), { pct: null, reached: false });
});

test("Stop all agents sets the IDE's Stop all; once on, the button releases it", () => {
  assert.equal(stopButton(read({})).label, "Stop all agents");
  assert.equal(stopButton(read({})).on, true);
  assert.equal(stopButton(null).on, true);
  assert.match(stopButton(read({}), true).tip, /Backlog's own kill switch/);
  assert.doesNotMatch(stopButton(read({}), false).tip, /Backlog/, "with nothing read from Backlog");
  const on = stopButton(read({ stopAll: true }));
  assert.equal(on.label, "Release agents");
  assert.equal(on.on, false);
  assert.equal(on.refused, false);
});

test("Stop all never writes over a newer IDE's quotas.json", () => {
  const newer = { state: "unreadable", problems: ["quotas.json has version 2, not 1"], newer: true, quotas: { stopAll: false } };
  assert.equal(stopButton(newer).refused, true);
});

test("the sessions herdr started are the terminals with a transcript id beside an entry, agent or request label", () => {
  const terminals = [
    { address: "t1", labels: { "claude.session": "AAA-1", "backlog.entry": "e1" } },
    { address: "t2", labels: { "claude.session": "bbb-2", "backlog.agent": "project-manager" } },
    { address: "t3", labels: { "claude.session": "ccc-3", "backlog.request": "r9" } },
    { address: "t4", labels: { "claude.session": "ddd-4" } },
    { address: "t5", labels: { "backlog.entry": "e5" } },
    { address: "t6", labels: { "claude.session": "../x", "backlog.entry": "e6" } },
    { address: "t7" },
  ];
  assert.deepEqual(sessionsOf(terminals), [
    { id: "aaa-1", entry: "e1", agent: null },
    { id: "bbb-2", entry: null, agent: "project-manager" },
    { id: "ccc-3", entry: null, agent: null },
  ]);
  assert.deepEqual(sessionArgs(sessionsOf(terminals)), ["--session", "aaa-1,e1,", "--session", "bbb-2,,project-manager", "--session", "ccc-3,,"]);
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
