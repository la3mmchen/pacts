import { addMonths, monthsBetween } from './dates.ts';
import type { ContractInput, Loan, Saving } from './types.ts';

const PER_MONTH = { weekly: 52 / 12, 'bi-weekly': 26 / 12, monthly: 1, quarterly: 1 / 3, yearly: 1 / 12, 'one-time': 0 };

export const cents = (value: number) => Math.round(value * 100) / 100;
export const monthlyCost = (c: Pick<ContractInput, 'amount' | 'frequency'>) => cents(c.amount * PER_MONTH[c.frequency]);

/** Whether two prices are the same, also if one is paid by the month and the other by the year. */
export const samePrice = (a: Pick<ContractInput, 'amount' | 'frequency'>, b: Pick<ContractInput, 'amount' | 'frequency'>) =>
  a.frequency === b.frequency ? cents(a.amount) === cents(b.amount) : a.frequency !== 'one-time' && b.frequency !== 'one-time' && monthlyCost(a) === monthlyCost(b);

/** What is left of an annuity loan after a number of monthly payments. */
export function balanceAfter(loan: Loan, payment: number, months: number): number {
  const r = loan.rate / 1200;
  if (r === 0) return Math.max(0, cents(loan.principal - payment * months));
  const growth = Math.pow(1 + r, months);
  return Math.max(0, cents(loan.principal * growth - (payment * (growth - 1)) / r));
}

/** The month the loan is paid off if the rate stays the same, or null if it never is. */
export function payoffDate(loan: Loan, payment: number): string | null {
  const r = loan.rate / 1200;
  if (payment <= loan.principal * r || payment <= 0) return null;
  const months = r === 0 ? loan.principal / payment : -Math.log(1 - (loan.principal * r) / payment) / Math.log(1 + r);
  return months <= 1200 ? addMonths(loan.start, Math.ceil(months)) : null; // a tiny rate gives NaN, which is null too
}

export interface Series {
  points: { date: string; value: number }[];
  now: number;
}

/** One point per year around today, plus the last one, for the chart. */
function series(from: string, to: string, today: string, value: (date: string) => number): Series {
  const points: Series['points'] = [];
  for (let date = from; date < to && points.length < 101; date = addMonths(date, 12)) points.push({ date, value: value(date) });
  points.push({ date: to, value: value(to) });
  if (today > from && today < to) points.push({ date: today, value: value(today) });
  points.sort((a, b) => a.date.localeCompare(b.date));
  return { points: points.filter((p, i) => p.date !== points[i - 1]?.date), now: value(today) };
}

export function loanSeries(loan: Loan, payment: number, today: string): Series | null {
  const end = payoffDate(loan, payment);
  return end && end > loan.start ? series(loan.start, end, today, (d) => balanceAfter(loan, payment, monthsBetween(loan.start, d))) : null;
}

export function savingSeries(saving: Saving, payment: number, today: string): Series | null {
  const { payoutDate, paidIn, paidInDate } = saving;
  if (paidIn === undefined || !paidInDate || !payoutDate || payoutDate <= paidInDate) return null;
  const last = (d: string) => (d > payoutDate ? payoutDate : d);
  return series(paidInDate, payoutDate, today, (d) => cents(paidIn + payment * monthsBetween(paidInDate, last(d))));
}
