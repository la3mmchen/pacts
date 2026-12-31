import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addMonths, monthsBetween } from '../src/dates.ts';
import { nextDeadline } from '../src/deadlines.ts';
import { balanceAfter, loanSeries, payoffDate, savingSeries } from '../src/money.ts';

test('month ends', () => {
  assert.equal(addMonths('2027-06-30', 6), '2027-12-31');
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(monthsBetween('2027-01-15', '2027-03-14'), 1);
  assert.equal(monthsBetween('2027-01-31', '2027-02-28'), 1);
  assert.equal(monthsBetween('2023-02-28', '2028-02-28'), 60);
});

test('deadlines roll over with the contract', () => {
  const terms = { termEnd: '2027-04-14', noticeValue: 1, noticeUnit: 'months', renewalMonths: 12 } as const;
  assert.equal(nextDeadline(terms, '2027-03-14')?.cancelBy, '2027-03-14');
  assert.equal(nextDeadline(terms, '2027-03-15')?.cancelBy, '2028-03-14');
  assert.equal(nextDeadline({ ...terms, renewalMonths: 0 }, '2027-05-01')?.anyTime, true);
  assert.equal(nextDeadline({ ...terms, renewalMonths: 0 }, '2027-04-01')?.anyTime, true); // past the last day, before the term ends
  for (const typo of ['0206-06-30', '0027-06-30']) assert.equal(nextDeadline({ ...terms, termEnd: typo, renewalMonths: 1 }, '2027-03-15')?.cancelBy, '2027-03-31');
  assert.equal(nextDeadline({}, '2027-05-01'), null);
});

test('loans', () => {
  const loan = { principal: 300000, rate: 1.9, start: '2017-11-01' };
  assert.equal(payoffDate(loan, 1180), '2045-01-01');
  assert.equal(balanceAfter(loan, 1180, 326), 0);
  assert.ok(Math.abs(balanceAfter(loan, 1180, 240) - 94360) < 100);
  assert.equal(payoffDate(loan, 400), null); // does not even cover the interest
  assert.equal(payoffDate({ principal: 1200, rate: 0, start: '2027-01-01' }, 100), '2028-01-01');
  assert.equal(payoffDate({ ...loan, rate: 1e-20 }, 1180), null);
  const s = loanSeries(loan, 1180, '2027-03-02')!;
  assert.equal(s.points.at(-1)!.value, 0);
  assert.ok(s.points.some((p) => p.date === '2027-03-02'));
  assert.equal(loanSeries({ principal: 5000, rate: 3, start: '2027-01-31' }, 60, '2027-05-01')!.points.at(-1)!.value, 0); // paid off on a month end
});

test('savings grow from the last known amount', () => {
  const s = savingSeries({ payoutType: 'monthly', payoutDate: '2058-07-01', paidIn: 18360, paidInDate: '2027-03-01' }, 120, '2027-06-01')!;
  assert.equal(s.now, 18720);
  assert.equal(s.points.at(-1)!.value, 18360 + 376 * 120);
});
