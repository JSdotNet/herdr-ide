// node --test accounts.test.mjs
// What the dialog says of each Claude account's week (limits.js accountWords, accountsHeadline):
// its reading, else a weekly refusal whose reset is ahead, else why there is nothing — never a
// percentage no reading gave.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accountWords, accountsHeadline, pastWhen } from './limits.js';

const H = 3_600_000, DAY = 86_400_000;
const now = new Date(2026, 10, 25, 11, 0).getTime(); // Wednesday 25 Nov 11:00
const ahead = new Date(2026, 10, 27, 9, 0).getTime(); // Friday 09:00
const SRC = 'D:/.herdr/gmail/statusline/.usage-cache.json';

const WORDS = [
  {
    name: 'a reading: the percentage and the reset',
    a: { name: 'Work', at: now - H, week: { pct: 41.6, resets: ahead }, refusal: null, source: SRC },
    want: { state: 'reading', level: 'ok', pct: 41.6, text: '42% used, resets Fri 09:00' },
  },
  {
    name: 'a reading wins over a refusal',
    a: { name: 'Work', week: { pct: 85, resets: ahead }, refusal: { kind: 'week', at: now - DAY, resets: ahead }, source: SRC },
    want: { state: 'reading', level: 'tight', pct: 85, text: '85% used, resets Fri 09:00' },
  },
  {
    name: 'a weekly refusal whose reset is ahead: hit and resets, no percentage',
    a: { name: 'Work', week: null, refusal: { kind: 'week', at: now - 2 * H, resets: ahead }, source: SRC },
    want: { state: 'hit', level: 'over', text: 'Weekly limit hit today 09:00, resets Fri 09:00' },
  },
  {
    name: 'Fable\'s week is named as such',
    a: { name: 'Work', week: null, refusal: { kind: 'fable-week', at: now - DAY, resets: ahead }, source: SRC },
    want: { state: 'hit', level: 'over', text: 'Fable weekly limit hit yesterday 11:00, resets Fri 09:00' },
  },
  {
    name: 'nothing: the file looked for',
    a: { name: 'Work', at: null, week: null, refusal: null, source: SRC },
    want: { state: 'none', level: 'none', text: `No reading: no statusline file at ${SRC}` },
  },
  {
    name: 'a file with no weekly figure',
    a: { name: 'Work', at: now - H, week: null, refusal: null, source: SRC },
    want: { state: 'none', level: 'none', text: `No reading: no weekly figure in ${SRC}` },
  },
  {
    name: 'a refusal whose reset passed is told after the reason',
    a: { name: 'Work', week: null, refusal: { kind: 'week', at: now - 10 * DAY, resets: now - 4 * DAY }, source: SRC },
    want: { state: 'none', level: 'none', text: `No reading: no statusline file at ${SRC}; last hit 15 Nov, reset Sat 11:00` },
  },
  {
    name: 'a reading from before its reset is no reading',
    a: { name: 'Work', at: now - 3 * DAY, week: { pct: 70, resets: now - DAY }, refusal: null, source: SRC },
    want: { state: 'none', level: 'none', text: 'No reading since the reset yesterday 11:00' },
  },
];
for (const c of WORDS) test(`accountWords: ${c.name}`, () => assert.deepEqual(accountWords(c.a, now), c.want));

test('pastWhen: today, yesterday, a weekday this week, else the date', () => {
  assert.equal(pastWhen(now - 2 * H, now), 'today 09:00');
  assert.equal(pastWhen(now - DAY, now), 'yesterday 11:00');
  assert.equal(pastWhen(now - 3 * DAY, now), 'Sun 11:00');
  assert.equal(pastWhen(now - 10 * DAY, now), '15 Nov');
});

const none = (name) => ({ name, at: null, week: null, refusal: null, source: SRC });
const HEADLINES = [
  {
    name: 'no account has anything: every one named, the reason pointed to',
    list: [none('Default'), none('outlook'), none('gmail')],
    want: { level: 'none', one: 'No weekly reading for Default, outlook or gmail', two: 'Claude Code\'s statusline has written none here; each account below says why.' },
  },
  {
    name: 'one account at its limit',
    list: [none('Default'), { ...none('outlook'), refusal: { kind: 'week', at: now - H, resets: ahead } }],
    want: { level: 'over', one: 'outlook is at its weekly limit', two: 'It resets Fri 09:00. No reading for Default.' },
  },
  {
    name: 'two at their limits',
    list: [{ ...none('Default'), refusal: { kind: 'week', at: now - H, resets: ahead } }, { ...none('outlook'), refusal: { kind: 'fable-week', at: now - H, resets: ahead } }],
    want: { level: 'over', one: 'Default and outlook are at their weekly limits', two: 'Each account below says when it resets.' },
  },
  {
    name: 'another account\'s reading, Default without one',
    list: [none('Default'), { ...none('outlook'), week: { pct: 30, resets: ahead } }],
    want: { level: 'ok', one: 'outlook 30% of the week used', two: 'No reading for Default.' },
  },
];
for (const c of HEADLINES) test(`accountsHeadline: ${c.name}`, () => assert.deepEqual(accountsHeadline(c.list, now), c.want));
