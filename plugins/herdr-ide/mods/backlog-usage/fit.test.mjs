// node --test fit.test.mjs
// The range toolbar's line fits its width (fit.js toolbarFit): the range tabs, the account tabs,
// the tokens and the dollars always show; what doesn't fit gives way in a fixed order — the
// machines away, the split, the change, then the hovered name truncates, then goes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toolbarFit, TOOLBAR_GAP, LABEL_MIN } from './fit.js';

// Widths like the dialog's: the range tabs, the account tabs of three accounts, a hovered name.
const BASE = { tabs: 300, accounts: 0, label: 0, figure: 150, change: 80, split: 360, cost: 160, away: 0 };
const need = (w, show) => {
  const parts = [w.tabs, w.accounts, show.labelW, w.figure, show.split ? w.split : 0, w.cost, show.away ? w.away : 0].filter((x) => x > 0);
  return parts.reduce((a, x) => a + x, 0) + parts.length * TOOLBAR_GAP + (show.change ? w.change : 0);
};

const CASES = [
  { name: 'everything fits a wide line', width: 1400, w: BASE, want: { away: false, split: true, change: true, labelW: 0 } },
  { name: 'the account tabs push the split out first', width: 1232, w: { ...BASE, accounts: 330 }, want: { away: false, split: false, change: true, labelW: 0 } },
  { name: 'then the change', width: 1010, w: { ...BASE, accounts: 330 }, want: { away: false, split: false, change: false, labelW: 0 } },
  { name: 'a hovered name fits beside the rest when there is room', width: 1300, w: { ...BASE, accounts: 330, label: 200 }, want: { away: false, split: false, change: true, labelW: 200 } },
  { name: 'the change goes before a hovered name is cut', width: 1232, w: { ...BASE, accounts: 330, label: 200 }, want: { away: false, split: false, change: false, labelW: 200 } },
  { name: 'a hovered name truncates once the split and the change are gone', width: 1232, w: { ...BASE, accounts: 330, label: 400 }, want: { away: false, split: false, change: false, labelW: 400 - (need({ ...BASE, accounts: 330, label: 400 }, { split: false, change: false, labelW: 400 }) - 1232) } },
  { name: 'a hovered name with no room left is hidden', width: 1060, w: { ...BASE, accounts: 330, label: 400 }, want: { away: false, split: false, change: false, labelW: 0 } },
  { name: 'the machines away go before the split', width: 1232, w: { ...BASE, away: 140 }, want: { away: false, split: true, change: true, labelW: 0 } },
  { name: 'the machines away stay when they fit', width: 1400, w: { ...BASE, away: 100 }, want: { away: true, split: true, change: true, labelW: 0 } },
];

for (const c of CASES) {
  test(`toolbarFit: ${c.name}`, () => {
    const got = toolbarFit(c.width, c.w);
    assert.deepEqual(got, c.want);
  });
}

test('toolbarFit: what it shows never needs more than the width, while the fixed parts fit', () => {
  for (let width = 900; width <= 1600; width += 7) {
    for (const accounts of [0, 330]) for (const label of [0, 120, 400]) {
      const w = { ...BASE, accounts, label };
      const show = toolbarFit(width, w);
      if (need(w, { split: false, change: false, away: false, labelW: 0 }) > width) continue;
      assert.ok(need(w, show) <= width, `${width} ${accounts} ${label}`);
      assert.ok(show.labelW === 0 || show.labelW >= LABEL_MIN || show.labelW === label, `${width} ${label}`);
    }
  }
});
