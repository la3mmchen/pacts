import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addMonths, monthsBetween } from '../src/dates.ts';
import { nextDeadline } from '../src/deadlines.ts';
import { balanceAfter, energyOf, growthOf, leftOn, loanEnd, loanProgress, loanSeries, paidBetween, payoffDate, type SavingFacts, savingSeries } from '../src/money.ts';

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
  const s = loanSeries(loan, 1180, [], '2027-03-02')!;
  assert.equal(s.points.at(-1)!.value, 0);
  assert.ok(s.points.some((p) => p.date === '2027-03-02'));
  assert.equal(loanSeries({ principal: 5000, rate: 3, start: '2027-01-31' }, 60, [], '2027-05-01')!.points.at(-1)!.value, 0); // paid off on a month end
});

const statement = (date: string, value: number, paidIn: number | null = null) => ({ id: 1, date, value, paidIn });

test('a statement corrects what is left of a loan', () => {
  const loan = { principal: 12000, rate: 0, start: '2026-01-01' };
  assert.deepEqual(loanProgress(loan, 100, [], '2027-01-01'), { left: 10800, paid: 1200, share: 0.1 });
  const extra = [statement('2026-07-01', 6000)]; // 5400 paid back early
  assert.equal(leftOn(loan, 100, extra, '2026-06-30'), 11500);
  assert.equal(leftOn(loan, 100, extra, '2027-01-01'), 5400);
  assert.equal(loanEnd(loan, 100, []), '2036-01-01');
  assert.equal(loanEnd(loan, 100, extra), '2031-07-01');
  const s = loanSeries(loan, 100, extra, '2027-01-01')!;
  assert.deepEqual([s.now, s.points.at(-1), s.points.find((p) => p.date === '2026-07-01')], [5400, { date: '2031-07-01', value: 0 }, { date: '2026-07-01', value: 6000 }]);
  assert.equal(loanProgress(loan, 100, [statement('2026-07-01', 0)], '2027-01-01')!.share, 1);
  assert.equal(loanProgress(loan, 100, [statement('2026-07-01', 13000)], '2026-07-01')!.share, 0); // more than borrowed, with fees
});

const pension = (more: Partial<SavingFacts>): SavingFacts => ({ saving: null, since: null, amount: 120, frequency: 'monthly', prices: [], statements: [], ...more });
/** What someone has after paying in every month, one month at a time. */
const savedUp = (first: number, payment: number, months: number, yearly: number) => {
  let value = first;
  for (let i = 0; i < months; i++) value = value * Math.pow(1 + yearly / 100, 1 / 12) + payment;
  return Math.round(value * 100) / 100;
};

test('the actual interest of savings', () => {
  for (const yearly of [-3, 0, 0.9, 2.5, 7]) {
    const g = growthOf(pension({ since: '2017-03-01', statements: [statement('2027-03-01', savedUp(0, 120, 120, yearly))] }))!;
    assert.deepEqual([g.rate, g.paidIn, g.since, g.lately], [yearly, 14400, '2017-03-01', null]);
  }
  // First 2 %, then 5 % in the last year
  const before = savedUp(0, 120, 60, 2);
  const g = growthOf(pension({ since: '2021-01-01', statements: [statement('2026-01-01', before), statement('2027-01-01', savedUp(before, 120, 12, 5))] }))!;
  assert.equal(g.lately, 5);
  assert.ok(g.rate! > 2.4 && g.rate! < 3.2, String(g.rate));
  // Paid once, and nothing after that
  assert.equal(growthOf(pension({ amount: 10000, frequency: 'one-time', since: '2022-01-01', statements: [statement('2027-01-01', savedUp(10000, 0, 60, 3))] }))!.rate, 3);
  // Known figures beat the payments: only 100 a month went in
  assert.equal(growthOf(pension({ since: '2022-01-01', statements: [statement('2027-01-01', savedUp(0, 100, 60, 4), 6000)] }))!.rate, 4);
  // An earlier, lower payment
  const prices = [{ amount: 50, frequency: 'monthly' as const, until: '2025-01-01' }];
  assert.equal(paidBetween({ amount: 120, frequency: 'monthly', prices }, '2024-01-01', '2026-01-01'), 12 * 50 + 12 * 120);
  assert.equal(growthOf(pension({ since: '2024-01-01', prices, statements: [statement('2026-01-01', savedUp(savedUp(0, 50, 12, 2), 120, 12, 2))] }))!.rate, 2);
});

test('no interest rate without enough to go by', () => {
  assert.equal(growthOf(pension({ since: '2020-01-01' })), null);
  const one = growthOf(pension({ statements: [statement('2027-01-01', 5000)] }))!; // since when?
  assert.deepEqual([one.rate, one.paidIn, one.worth], [null, null, 5000]);
  assert.equal(growthOf(pension({ since: '2026-11-01', statements: [statement('2027-01-01', 250)] }))!.rate, null); // two months
  assert.equal(growthOf(pension({ since: '2020-01-01', statements: [statement('2027-01-01', 0)] }))!.rate, null);
  assert.equal(growthOf(pension({ amount: 0, since: '2020-01-01', statements: [statement('2027-01-01', 9000)] }))!.paidIn, null); // payments unknown, not zero
  assert.equal(growthOf(pension({ since: '2020-01-01', statements: [statement('2026-01-01', 9000, 8000), statement('2027-01-01', 9500, 7000)] }))!.lately, null); // paid in less than before?
});

test('the chart of savings knows what they were worth', () => {
  const facts = pension({ since: '2025-01-01', saving: { payoutType: 'once', payoutDate: '2030-01-01' }, statements: [statement('2026-06-15', 2200)] });
  const s = savingSeries(facts, '2027-01-01')!;
  assert.deepEqual(s.points[0], { date: '2025-01-01', value: 0 });
  assert.deepEqual(s.points.find((p) => p.worth), { date: '2026-06-15', value: 17 * 120, worth: 2200 });
  assert.equal(s.points.at(-1)!.value, 60 * 120);
  assert.equal(savingSeries({ ...facts, saving: null }, '2027-01-01')!.points.at(-1)!.date, '2027-01-01'); // no payout date: up to today
  assert.equal(savingSeries(pension({ statements: [statement('2026-06-15', 2200)] }), '2027-01-01'), null); // unknown what was paid in
  assert.equal(savingSeries(pension({}), '2027-01-01'), null);
});

test('power: whether the payments are enough', () => {
  assert.deepEqual(energyOf({ usage: 2900, unitPrice: 32.5, basePrice: 12 }, 84), { need: 90.54, short: 78.48 });
  assert.equal(energyOf({ usage: 1200, unitPrice: 30 }, 40)!.short, -120);
  assert.equal(energyOf({ usage: 2900 }, 84), null);
});

test('savings grow from the last known amount', () => {
  const s = savingSeries(pension({ saving: { payoutType: 'monthly', payoutDate: '2058-07-01', paidIn: 18360, paidInDate: '2027-03-01' } }), '2027-06-01')!;
  assert.equal(s.now, 18720);
  assert.equal(s.points.at(-1)!.value, 18360 + 376 * 120);
});
