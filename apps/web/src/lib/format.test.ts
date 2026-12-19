import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatCompactNumber,
  formatCount,
  formatDecimal,
  formatDuration,
  formatPercentage,
} from './format';

test('formatCount formats integer counts and preserves missing values safely', () => {
  assert.equal(formatCount(0), '0');
  assert.equal(formatCount(1743), '1,743');
  assert.equal(formatCount(13346), '13,346');
  assert.equal(formatCount(null), '—');
  assert.equal(formatCount(undefined), '—');
  assert.equal(formatCount(Number.NaN), '—');
});

test('formatDecimal and formatPercentage format decimals consistently', () => {
  assert.equal(formatDecimal(93.64, 1), '93.6');
  assert.equal(formatDecimal(1000.25, 2), '1,000.25');
  assert.equal(formatPercentage(93.6, 1), '93.6%');
  assert.equal(formatPercentage(null), '—');
});

test('formatDuration converts minutes to readable hours and minutes', () => {
  assert.equal(formatDuration(0), '0m');
  assert.equal(formatDuration(45), '45m');
  assert.equal(formatDuration(120), '2h');
  assert.equal(formatDuration(145), '2h 25m');
  assert.equal(formatDuration(-5), '—');
  assert.equal(formatDuration(undefined), '—');
});

test('formatCompactNumber formats large counts compactly', () => {
  assert.equal(formatCompactNumber(950), '950');
  assert.equal(formatCompactNumber(13346), '13.3K');
  assert.equal(formatCompactNumber(null), '—');
});
