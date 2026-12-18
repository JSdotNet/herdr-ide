// node --test statusline.test.mjs
// statusline.mjs keeps Claude Code's statusline reading where collect.mjs and limits.js read it,
// writes nothing for a document without one, and hands the document on to the next command.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { nextCache } from './statusline.mjs';
import { claudeLimitsAt } from './collect.mjs';
import { fromCache } from './limits.js';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'statusline.mjs');
const RESETS = Date.parse('2026-11-27T09:00:00Z');
const FIVE = Date.parse('2026-11-24T15:00:00Z');
const PAYLOAD = {
  session_id: 's', model: { id: 'claude-opus-5-5' },
  rate_limits: { five_hour: { used_percentage: 20, resets_at: FIVE / 1000 }, seven_day: { used_percentage: 41.5, resets_at: RESETS / 1000 } },
};

const run = (configDir, input, extra = []) => spawnSync(process.execPath, [SCRIPT, ...extra], {
  input, encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: configDir },
});
const cachePath = (dir) => path.join(dir, 'statusline', '.usage-cache.json');

test('statusline: the written file reads back through collect.mjs and limits.js', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-sl-'));
  const r = run(dir, JSON.stringify(PAYLOAD));
  assert.equal(r.status, 0, r.stderr);
  const l = claudeLimitsAt(cachePath(dir));
  assert.equal(l.week.pct, 41.5);
  assert.equal(l.week.resets, RESETS);
  assert.deepEqual(l.fiveHour, { pct: 20, resets: FIVE });
  const c = fromCache(fs.readFileSync(cachePath(dir), 'utf8'));
  assert.equal(c.pct, 41.5);
  assert.equal(c.resets, RESETS);
  assert.equal(r.stdout.trim(), '5h 20% · week 42%');
  assert.deepEqual(fs.readdirSync(path.dirname(cachePath(dir))), ['.usage-cache.json']);
});

test('statusline: a document without rate_limits writes nothing and keeps what was there', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-sl-'));
  assert.equal(run(dir, JSON.stringify({ session_id: 's' })).status, 0);
  assert.equal(fs.existsSync(cachePath(dir)), false);
  run(dir, JSON.stringify(PAYLOAD));
  const before = fs.readFileSync(cachePath(dir), 'utf8');
  run(dir, JSON.stringify({ session_id: 's', rate_limits: {} }));
  run(dir, 'not json');
  assert.equal(fs.readFileSync(cachePath(dir), 'utf8'), before);
});

test('nextCache: a missing window keeps the one before, other fields are kept', () => {
  const prev = { fiveHour: 10, fiveHourResets: 1, sevenDay: 30, sevenDayResets: 2, week: { peak: 30 } };
  assert.deepEqual(nextCache(prev, { rate_limits: { five_hour: { used_percentage: 15, resets_at: 3 } } }),
    { fiveHour: 15, fiveHourResets: 3000, sevenDay: 30, sevenDayResets: 2, week: { peak: 30 } });
  assert.equal(nextCache(prev, { rate_limits: { seven_day: { resets_at: 3 } } }), null);
  assert.equal(nextCache(prev, {}), null);
});

test('statusline: after --, the next command gets stdin and its output is printed', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-sl-'));
  const echo = path.join(dir, 'echo.mjs');
  fs.writeFileSync(echo, "let s='';process.stdin.on('data',(d)=>s+=d).on('end',()=>process.stdout.write('next:'+JSON.parse(s).session_id));");
  const r = run(dir, JSON.stringify(PAYLOAD), ['--', process.execPath, echo]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, 'next:s');
  assert.equal(fs.existsSync(cachePath(dir)), true);
});

test('statusline: the next command gets its words as they were, cmd metacharacters and all, and its stderr', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'usage sl-'));
  const echo = path.join(dir, 'argv.mjs');
  fs.writeFileSync(echo, "process.stderr.write('warn');process.stdout.write(JSON.stringify(process.argv.slice(2)));");
  const words = ['a&b', 'x|y', '"quoted"', 'per%cent%', 'c:\\dir\\', 'two words', '^caret'];
  const r = run(dir, JSON.stringify(PAYLOAD), ['--', process.execPath, echo, ...words]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), words);
  assert.match(r.stderr, /warn/);
});

test('statusline: a write that fails leaves no temporary file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-sl-'));
  // The cache's path is a folder: the rename over it fails.
  fs.mkdirSync(cachePath(dir), { recursive: true });
  assert.equal(run(dir, JSON.stringify(PAYLOAD)).status, 0);
  assert.deepEqual(fs.readdirSync(path.dirname(cachePath(dir))), ['.usage-cache.json']);
});
