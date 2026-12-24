// node --test plugins/herdr-ide/mods/backlog-topbar/quota-spend.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { FORGET_DAYS, LEDGER_FILE, SPEND_FILE, ledgerWith, main, parseArgs, readOn, spendOf, uncachedOf, utcDay } from "./quota-spend.mjs";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "quota-spend.mjs");
const NOW = Date.UTC(2026, 11, 22, 12);
const DAY = 86_400_000;

const reply = (id, at, usage, extra = {}) => JSON.stringify({ type: "assistant", timestamp: new Date(at).toISOString(), message: { id, model: "claude-opus-5-5", usage }, ...extra });
const usage = (input, cw, output, cr = 0) => ({ input_tokens: input, cache_creation_input_tokens: cw, output_tokens: output, cache_read_input_tokens: cr });

test("a reply's uncached tokens are input, cache writes and output, cache reads left out", () => {
  assert.equal(uncachedOf(usage(10, 200, 30, 9_000)), 240);
  assert.equal(uncachedOf({}), 0);
  assert.equal(uncachedOf(null), 0);
});

test("the day is the UTC day, not the local one", () => {
  assert.equal(utcDay(Date.UTC(2026, 11, 22, 23, 59)), "2026-12-22");
  assert.equal(utcDay(Date.UTC(2026, 11, 23, 0, 1)), "2026-12-23");
});

test("a file's spend counts each message once, on its UTC day, the last of its lines winning", () => {
  const text = [
    reply("m1", NOW - DAY, usage(1, 0, 9)),
    reply("m2", NOW, usage(10, 100, 5)),
    reply("m2", NOW, usage(10, 100, 50)),
    JSON.stringify({ type: "user", timestamp: new Date(NOW).toISOString() }),
    reply("m3", NOW, usage(1, 1, 1), { message: { id: "m3", model: "<synthetic>", usage: usage(1, 1, 1) } }),
    "not json",
    "",
  ].join("\n");
  const st = readOn(null, text, text.length, "2026-12-22");
  assert.equal(st.total, 10 + 160);
  assert.deepEqual(st.byDay, { "2026-12-22": 160 }, "only today's count is kept by day");
  assert.equal(st.offset, Buffer.byteLength(text));
});

test("only whole lines are read: a reply being written is read on the next run", () => {
  const first = `${reply("m1", NOW, usage(1, 0, 1))}\n${reply("m2", NOW, usage(5, 0, 5)).slice(0, 20)}`;
  const st = readOn(null, first, first.length, "2026-12-22");
  assert.equal(st.total, 2);
  const rest = `${reply("m2", NOW, usage(5, 0, 5))}\n`;
  const next = readOn(st, rest, st.offset + rest.length, "2026-12-22");
  assert.equal(next.total, 12);
});

test("the spend sums today's tokens over every session and each entry's over all time", () => {
  const ledger = { sessions: { a: { entry: "e1" }, b: { entry: "e1" }, c: { agent: "orchestrator", entry: null }, gone: { entry: "e2" } } };
  const states = {
    a: [{ total: 1_000, byDay: { "2026-12-22": 100 } }, { total: 50, byDay: { "2026-12-22": 50 } }],
    b: [{ total: 300, byDay: {} }],
    c: [{ total: 2_000, byDay: { "2026-12-22": 2_000 } }],
  };
  const spend = spendOf(ledger, (id) => states[id] ?? null, NOW);
  assert.deepEqual(spend, { version: 1, at: NOW, day: "2026-12-22", spentTodayTokens: 2_150, byEntry: { e1: 1_350 }, sessions: 4, found: 3 });
});

test("the ledger keeps the sessions it saw and forgets one unseen for FORGET_DAYS", () => {
  const old = { sessions: { kept: { entry: "e1", agent: null, seen: NOW - DAY }, stale: { entry: null, agent: "x", seen: NOW - FORGET_DAYS * DAY }, "../bad": { seen: NOW } }, files: { f: { total: 1 } } };
  const next = ledgerWith(old, [{ id: "new", entry: null, agent: "orchestrator" }, { id: "kept", entry: null, agent: null }], NOW);
  assert.deepEqual(Object.keys(next.sessions).sort(), ["kept", "new"]);
  assert.equal(next.sessions.kept.entry, "e1", "a terminal that lost its entry label keeps the entry");
  assert.equal(next.sessions.kept.seen, NOW);
  assert.deepEqual(next.files, { f: { total: 1 } });
  assert.deepEqual(ledgerWith(null, [], NOW), { version: 1, sessions: {}, files: {} });
});

test("the arguments: an app home, and sessions as id,entry,agent", () => {
  const o = parseArgs(["--app-home", "H", "--now", "5", "--session", "AB-1,e1,", "--session", "cd,,orchestrator"]);
  assert.equal(o.appHome, "H");
  assert.equal(o.now, 5);
  assert.deepEqual(o.sessions, [{ id: "ab-1", entry: "e1", agent: null }, { id: "cd", entry: null, agent: "orchestrator" }]);
  assert.throws(() => parseArgs([]), /--app-home/);
  assert.throws(() => parseArgs(["--app-home", "H", "--session", "../x,,"]), /no transcript id/);
  assert.throws(() => parseArgs(["--app-home", "H", "--what"]), /unknown/);
});

test("end to end: transcripts under ~/.claude and an account's folder, read on incrementally", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "quota-spend-"));
  try {
    const home = path.join(root, "home");
    const appHome = path.join(root, "app");
    const account = path.join(root, "work-claude");
    fs.mkdirSync(path.join(appHome, "backlog"), { recursive: true });
    fs.writeFileSync(path.join(appHome, "backlog", "agent-settings.json"), JSON.stringify({ accounts: [{ id: "work", name: "Work", configDir: account }] }));
    const project = path.join(home, ".claude", "projects", "D--w-e1");
    fs.mkdirSync(path.join(project, "s-entry", "subagents"), { recursive: true });
    fs.writeFileSync(path.join(project, "s-entry.jsonl"), `${reply("m1", NOW, usage(100, 0, 0))}\n${reply("m0", NOW - 2 * DAY, usage(7, 0, 0))}\n`);
    fs.writeFileSync(path.join(project, "s-entry", "subagents", "agent-1.jsonl"), `${reply("m2", NOW, usage(0, 20, 0))}\n`);
    const other = path.join(account, "projects", "D--w-pm");
    fs.mkdirSync(other, { recursive: true });
    fs.writeFileSync(path.join(other, "s-pm.jsonl"), `${reply("m3", NOW, usage(0, 0, 3))}\n`);
    // Someone else's session in the same folder is not counted.
    fs.writeFileSync(path.join(project, "s-mine.jsonl"), `${reply("m9", NOW, usage(9_999, 0, 0))}\n`);

    const run = (...extra) => main(["--app-home", appHome, "--home", home, "--now", String(NOW), ...extra]);
    const first = run("--session", "s-entry,e1,", "--session", "s-pm,,project-manager", "--session", "s-none,e2,");
    assert.deepEqual({ ...first, at: 0 }, { version: 1, at: 0, day: "2026-12-22", spentTodayTokens: 123, byEntry: { e1: 127 }, sessions: 3, found: 2 });
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(appHome, SPEND_FILE), "utf8")), first);

    // The terminals are gone; the ledger keeps counting them, and reads only what was added.
    fs.appendFileSync(path.join(project, "s-entry.jsonl"), `${reply("m4", NOW, usage(1, 0, 0))}\n`);
    const second = run();
    assert.equal(second.spentTodayTokens, 124);
    assert.deepEqual(second.byEntry, { e1: 128 });
    const ledger = JSON.parse(fs.readFileSync(path.join(appHome, LEDGER_FILE), "utf8"));
    assert.deepEqual(Object.keys(ledger.sessions).sort(), ["s-entry", "s-none", "s-pm"]);

    // The next UTC day counts from nothing.
    const tomorrow = main(["--app-home", appHome, "--home", home, "--now", String(NOW + DAY)]);
    assert.equal(tomorrow.spentTodayTokens, 0);
    assert.deepEqual(tomorrow.byEntry, { e1: 128 });

    // As a script: one JSON line on stdout.
    fs.appendFileSync(path.join(project, "s-entry.jsonl"), `${reply("m5", NOW + DAY, usage(0, 0, 6))}\n`);
    const r = spawnSync(process.execPath, [SCRIPT, "--app-home", appHome, "--home", home, "--now", String(NOW + DAY)], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual([JSON.parse(r.stdout).spentTodayTokens, JSON.parse(r.stdout).byEntry], [6, { e1: 134 }]);
    const bad = spawnSync(process.execPath, [SCRIPT], { encoding: "utf8" });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /--app-home is required/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
