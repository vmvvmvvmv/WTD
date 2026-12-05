import assert from 'node:assert/strict';
import test from 'node:test';

import { addOutfitFeedback, comfortOffsetFromFeedback, parseOutfitFeedback } from './outfitFeedback.ts';

const entry = (date, value) => ({ date, value });

test('cold answers lower the offset and clamp at -3', () => {
  const entries = ['01', '02', '03', '04'].map((day) => entry(`2026-12-${day}`, 'cold'));
  assert.equal(comfortOffsetFromFeedback(entries), -3);
  assert.equal(comfortOffsetFromFeedback([entry('2026-12-01', 'hot'), entry('2026-12-02', 'ok')]), 1);
  assert.equal(comfortOffsetFromFeedback([]), 0);
});

test('answering again on the same day replaces that day and keeps only the last 5', () => {
  let entries = [];
  for (const day of ['01', '02', '03', '04', '05', '06']) entries = addOutfitFeedback(entries, entry(`2026-12-${day}`, 'cold'));
  entries = addOutfitFeedback(entries, entry('2026-12-06', 'hot'));
  assert.deepEqual(entries.map((item) => item.date), ['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
  assert.equal(comfortOffsetFromFeedback(entries), -3);
});

test('stored data with bad entries is filtered', () => {
  assert.deepEqual(parseOutfitFeedback([entry('2026-12-01', 'ok'), { date: 1, value: 'ok' }, entry('2026-12-02', 'warm'), null]), [entry('2026-12-01', 'ok')]);
  assert.deepEqual(parseOutfitFeedback('x'), []);
});
