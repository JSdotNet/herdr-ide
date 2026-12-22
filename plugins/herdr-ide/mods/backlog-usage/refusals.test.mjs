// node --test refusals.test.mjs
// Each Claude account's weekly limit as far as it is known: its statusline reading where it has
// one, and its latest weekly refusal from the transcripts (collect.mjs Collector.refusal,
// latestRefusal, accountLimits); and the top bar still reads limits.accounts as it did.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Collector, latestRefusal, accountLimits } from './collect.mjs';
import { accountsLine, weekTip } from '../backlog-topbar/topbar.js';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'collect.mjs');
const NOW = Date.parse('2026-11-24T12:00:00Z');
const DAY = 86_400_000;
const HOST = { agent: 'claude', where: 'host', roots: ['/x'] };

// A refusal line as Claude Code writes it: a synthetic reply with `error` and `quotaLimits`.
const refusalLine = (type, at, resetsAt) => ({
  type: 'assistant', timestamp: new Date(at).toISOString(), error: 'rate_limit', isApiErrorMessage: true,
  quotaLimits: { status: 'rejected', resetsAt: resetsAt / 1000, rateLimitType: type },
  message: { id: `r-${type}-${at}`, model: '<synthetic>', usage: { input_tokens: 0, output_tokens: 0 }, content: [] },
});

test('Collector: a seven_day refusal is the week\'s, five_hour none, per account', () => {
  const col = new Collector();
  col.claudeLine({ ...HOST }, '/x/p/a.jsonl', refusalLine('five_hour', NOW - DAY, NOW + DAY));
  col.claudeLine({ ...HOST, account: 'work' }, '/x/p/b.jsonl', refusalLine('seven_day', NOW - DAY, NOW + 2 * DAY));
  col.claudeLine({ ...HOST, account: 'work' }, '/x/p/b.jsonl', refusalLine('seven_day', NOW - 3 * DAY, NOW + DAY));
  col.claudeLine({ ...HOST, account: 'work' }, '/x/p/b.jsonl', refusalLine('seven_day_overage_included', NOW - 2 * DAY, NOW + DAY));
  assert.equal(col.refusals.has('default'), false);
  assert.deepEqual(col.refusals.get('work'), {
    week: { kind: 'week', at: NOW - DAY, resets: NOW + 2 * DAY },
    'fable-week': { kind: 'fable-week', at: NOW - 2 * DAY, resets: NOW + DAY },
  });
});

test('Collector: a dev container\'s refusal belongs to no account', () => {
  const col = new Collector();
  col.claudeLine({ agent: 'claude', where: 'container', roots: ['/x'] }, '/x/p/a.jsonl', refusalLine('seven_day', NOW - DAY, NOW + DAY));
  assert.equal(col.refusals.size, 0);
});

test('Collector: a refusal adds no reply to the counts', () => {
  const col = new Collector();
  col.claudeLine({ ...HOST }, '/x/p/a.jsonl', refusalLine('seven_day', NOW - DAY, NOW + DAY));
  assert.equal(col.claude.get('/x/p/a.jsonl').msgs.size, 0);
});

const LATEST = [
  { name: 'none', kinds: undefined, want: null },
  { name: 'one ahead', kinds: { week: { kind: 'week', at: NOW - DAY, resets: NOW + DAY } }, want: { kind: 'week', at: NOW - DAY, resets: NOW + DAY } },
  { name: 'older than 28 days is dropped', kinds: { week: { kind: 'week', at: NOW - 29 * DAY, resets: NOW - 22 * DAY } }, want: null },
  { name: 'a passed reset is still the latest', kinds: { week: { kind: 'week', at: NOW - 10 * DAY, resets: NOW - 5 * DAY } }, want: { kind: 'week', at: NOW - 10 * DAY, resets: NOW - 5 * DAY } },
  {
    name: 'one ahead wins over a later one that passed',
    kinds: { week: { kind: 'week', at: NOW - 3 * DAY, resets: NOW + DAY }, 'fable-week': { kind: 'fable-week', at: NOW - DAY, resets: NOW - 1000 } },
    want: { kind: 'week', at: NOW - 3 * DAY, resets: NOW + DAY },
  },
];
for (const c of LATEST) test(`latestRefusal: ${c.name}`, () => assert.deepEqual(latestRefusal(c.kinds, NOW), c.want));

test('accountLimits: every account, with or without a statusline file, its source named', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-acc-'));
  const work = path.join(root, 'work'), spare = path.join(root, 'spare');
  fs.mkdirSync(path.join(work, 'statusline'), { recursive: true });
  fs.mkdirSync(spare);
  fs.writeFileSync(path.join(work, 'statusline', '.usage-cache.json'), JSON.stringify({ sevenDay: 40, sevenDayResets: NOW + DAY }));
  const refusals = new Map([['spare', { week: { kind: 'week', at: NOW - DAY, resets: NOW + DAY } }]]);
  const out = accountLimits([{ id: 'work', name: 'Work', configDir: work }, { id: 'spare', name: 'Spare', configDir: spare }], refusals, NOW);
  assert.deepEqual(Object.keys(out), ['work', 'spare']);
  assert.equal(out.work.week.pct, 40);
  assert.equal(out.work.week.resets, NOW + DAY);
  assert.equal(out.work.refusal, null);
  assert.equal(out.spare.week, null);
  assert.deepEqual(out.spare.refusal, { kind: 'week', at: NOW - DAY, resets: NOW + DAY });
  assert.match(out.spare.source, /spare[\\/]statusline[\\/]\.usage-cache\.json$/);
});

test('accountLimits: the limits step\'s entries carry no refusal', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-acc-'));
  const out = accountLimits([{ id: 'work', name: 'Work', configDir: root }]);
  assert.equal('refusal' in out.work, false);
  assert.equal(out.work.week, null);
});

test('collect: two accounts, only one refused; Default\'s entry beside limits.claude', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-ref-'));
  const appHome = path.join(home, 'app');
  const work = path.join(home, 'work-claude'), spare = path.join(home, 'spare-claude');
  fs.mkdirSync(path.join(appHome, 'backlog'), { recursive: true });
  fs.writeFileSync(path.join(appHome, 'backlog', 'agent-settings.json'), JSON.stringify({ accounts: [
    { id: 'work', name: 'Work', configDir: work }, { id: 'spare', name: 'Spare', configDir: spare },
  ] }));
  const put = (dir, lines) => {
    const folder = path.join(dir, 'projects', 'p');
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 's.jsonl'), lines.map((l) => JSON.stringify({ cwd: '/code/app', sessionId: 's', ...l })).join('\n') + '\n');
  };
  put(work, [refusalLine('seven_day', NOW - DAY, NOW + 2 * DAY)]);
  put(spare, [refusalLine('five_hour', NOW - DAY, NOW + 3600_000)]);
  fs.mkdirSync(path.join(spare, 'statusline'), { recursive: true });
  fs.writeFileSync(path.join(spare, 'statusline', '.usage-cache.json'), JSON.stringify({ sevenDay: 12, sevenDayResets: NOW + DAY }));
  const r = spawnSync(process.execPath, [SCRIPT, '--home', home, '--app-home', appHome, '--no-state', '--no-rg', '--now', String(NOW)], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const l = JSON.parse(r.stdout).limits;
  assert.deepEqual(l.accounts.work.refusal, { kind: 'week', at: NOW - DAY, resets: NOW + 2 * DAY });
  assert.equal(l.accounts.work.week, null);
  assert.equal(l.accounts.spare.refusal, null);
  assert.equal(l.accounts.spare.week.pct, 12);
  assert.equal(l.claude, null);
  assert.equal(l.claudeAccount.name, 'Default');
  assert.equal(l.claudeAccount.week, null);
  assert.equal(l.claudeAccount.refusal, null);
  assert.match(l.claudeAccount.source, /\.claude[\\/]statusline[\\/]\.usage-cache\.json$/);
});

test('topbar: accounts with no reading are still left out of its line and tooltip', () => {
  const stdout = JSON.stringify({ limits: { accounts: {
    work: { name: 'Work', at: null, fiveHour: null, week: null, refusal: { kind: 'week', at: NOW - DAY, resets: NOW + DAY }, source: '/w' },
    spare: { name: 'Spare', at: NOW, fiveHour: null, week: { pct: 12.4, resets: NOW + DAY }, refusal: null, source: '/s' },
  } } });
  assert.equal(accountsLine(stdout), 'Spare 12%');
  assert.equal(accountsLine(JSON.stringify({ limits: { accounts: { work: { name: 'Work', week: null, refusal: null } } } })), null);
  assert.match(weekTip(null, NOW, accountsLine(stdout)), /Other accounts: Spare 12%$/);
});
