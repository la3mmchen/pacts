import assert from 'node:assert/strict';
import { test } from 'node:test';
import { datesOf, isZoomedMonth, type Item, monthsOf, yearsOf } from '../src/periods.ts';

const item = (date: string): Item => ({ event: { contractId: 1, date, type: 'deadline' }, text: date });
const items = ['2026-12-31', '2027-03-05', '2027-03-20', '2027-10-01', '2044-10-31'].map(item);

test('years first, months after zooming in', () => {
  assert.deepEqual(yearsOf(items).map((s) => [s.key, s.items.length]), [['2026', 1], ['2027', 3], ['2044', 1]]);
  const months = monthsOf(items, '2027', '2026-12-31');
  assert.equal(months.length, 12);
  assert.deepEqual(months.filter((s) => s.items.length).map((s) => [s.title, s.items.length]), [['March 2027', 2], ['October 2027', 1]]);
});

test('this year starts with this month', () => {
  assert.deepEqual(monthsOf(items, '2026', '2026-12-31').map((s) => s.short), ['Dec']);
});

test('only a month with several dates can be zoomed into', () => {
  assert.deepEqual(datesOf(items, '2027-03').map((s) => s.short), ['5 March', '20 March']);
  assert.equal(isZoomedMonth(items, { year: '2027', month: '2027-03' }), true);
  assert.equal(isZoomedMonth(items, { year: '2027', month: '2027-10' }), false);
  assert.equal(isZoomedMonth(items, { year: '2027' }), false);
});

test('a very full month has one stop per day', () => {
  const full = Array.from({ length: 13 }, (_, i) => item(i < 11 ? '2027-01-01' : `2027-01-1${i - 10}`));
  assert.deepEqual(datesOf(full, '2027-01').map((s) => [s.key, s.items.length]), [['2027-01-01', 11], ['2027-01-11', 1], ['2027-01-12', 1]]);
  assert.equal(isZoomedMonth(Array(13).fill(item('2027-01-01')), { year: '2027', month: '2027-01' }), true);
});
