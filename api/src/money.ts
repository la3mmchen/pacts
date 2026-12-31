import { addMonths, monthsBetween } from './dates.ts';
import type { ContractInput, Home, Loan, Price, Saving, Statement } from './types.ts';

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
  points: { date: string; value: number; worth?: number }[]; // worth: only on days with a statement
  now: number;
}

/** One point per year around today, plus the last one and the days of statements, for the chart. */
function series(from: string, to: string, today: string, value: (date: string) => number, statements: Statement[], withWorth = false): Series {
  const dates = new Set([to, ...statements.map((s) => s.date).filter((d) => d > from && d < to)]);
  for (let date = from; date < to && dates.size < 150; date = addMonths(date, 12)) dates.add(date);
  if (today > from && today < to) dates.add(today);
  const worth = new Map(withWorth ? statements.map((s) => [s.date, s.value]) : []);
  return { points: [...dates].sort().map((date) => ({ date, value: value(date), ...(worth.has(date) && { worth: worth.get(date) }) })), now: value(today) };
}

// ---------- Loans

/** What is known about a loan: how it started, and what each statement said was left. In between, Pacts works it out. */
const knownDebts = (loan: Loan, statements: Statement[]) => [{ date: loan.start, value: loan.principal }, ...statements.filter((s) => s.date > loan.start)];

export function leftOn(loan: Loan, payment: number, statements: Statement[], date: string): number {
  const debts = knownDebts(loan, statements);
  const last = debts.findLast((d) => d.date <= date) ?? debts[0];
  return balanceAfter({ ...loan, principal: last.value }, payment, monthsBetween(last.date, date));
}
/** Counted from the last statement, so extra payments and a new rate are in it. */
export function loanEnd(loan: Loan, payment: number, statements: Statement[]): string | null {
  const last = knownDebts(loan, statements).at(-1)!;
  return payoffDate({ ...loan, principal: last.value, start: last.date }, payment);
}
export function loanSeries(loan: Loan, payment: number, statements: Statement[], today: string): Series | null {
  const end = loanEnd(loan, payment, statements);
  return end && end > loan.start ? series(loan.start, end, today, (d) => (d === end ? 0 : leftOn(loan, payment, statements, d)), statements) : null;
}
export function loanProgress(loan: Loan, payment: number, statements: Statement[], today: string) {
  const left = Math.min(loan.principal, leftOn(loan, payment, statements, today));
  return loan.principal ? { left, paid: cents(loan.principal - left), share: (loan.principal - left) / loan.principal } : null;
}

// ---------- Savings

export interface SavingFacts {
  saving: Saving | null;
  since: string | null;
  amount: number;
  frequency: ContractInput['frequency'];
  prices: Pick<Price, 'amount' | 'frequency' | 'until'>[]; // newest first
  statements: Statement[]; // oldest first
}
const calendarMonths = (from: string, to: string) => Math.max(0, (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7)));

/** What was paid from one day to another, at the prices of that time. */
export function paidBetween(c: Pick<SavingFacts, 'amount' | 'frequency' | 'prices'>, from: string, to: string): number {
  let sum = 0;
  let start = from;
  for (const price of [...c.prices].reverse()) {
    if (price.until <= start) continue;
    const end = price.until < to ? price.until : to;
    sum += calendarMonths(start, end) * monthlyCost(price);
    start = end;
  }
  return cents(sum + calendarMonths(start, to) * monthlyCost(c));
}

/** The start of a contract, if known, and what it costs too. Something paid once is all there from the first day. */
function startOf(c: SavingFacts) {
  const once = c.frequency === 'one-time' ? c.amount : 0;
  return c.since && (c.amount || c.prices.length) ? [{ date: c.since, value: once, paidIn: once }] : [];
}

/** All that was paid in up to a day: known figures, with the payments in between and after. Null if nothing is known. */
export function paidInOn(c: SavingFacts, date: string): number | null {
  const { paidIn, paidInDate, payoutDate } = c.saving ?? {};
  const known = [
    ...startOf(c), ...c.statements.flatMap((s) => (s.paidIn === null ? [] : [{ date: s.date, paidIn: s.paidIn }])),
    ...(paidIn !== undefined && paidInDate ? [{ date: paidInDate, paidIn }] : []),
  ].sort((a, b) => a.date.localeCompare(b.date));
  const before = known.findLast((k) => k.date <= date);
  const after = known.find((k) => k.date > date);
  if (!before) return after ? Math.max(0, cents(after.paidIn - paidBetween(c, date, after.date))) : null;
  if (!after) return cents(before.paidIn + paidBetween(c, before.date, payoutDate && date > payoutDate ? payoutDate : date));
  return cents(before.paidIn + ((after.paidIn - before.paidIn) * calendarMonths(before.date, date)) / (calendarMonths(before.date, after.date) || 1));
}

interface Step {
  months: number;
  paid: number;
}
/** The payments from one day to another, split where the price changed: when money was paid in matters for the interest. */
function stepsBetween(c: SavingFacts, from: string, to: string): Step[] {
  const cuts = [from, ...c.prices.map((p) => p.until).filter((d) => d > from && d < to).sort(), to];
  const steps = cuts.slice(1).map((end, i) => ({ months: calendarMonths(cuts[i], end), paid: paidBetween(c, cuts[i], end) }));
  const [a, b] = [paidInOn(c, from), paidInOn(c, to)];
  if (a === null || b === null) return steps;
  // Known totals beat the payments Pacts knows of.
  const counted = steps.reduce((sum, s) => sum + s.paid, 0);
  const months = steps.reduce((sum, s) => sum + s.months, 0) || 1;
  return steps.map((s) => ({ ...s, paid: (b - a) * (counted ? s.paid / counted : s.months / months) }));
}
/** The yearly interest in percent that turns a first value and monthly payments into the last value. */
function yearlyRate(first: number, steps: Step[], last: number): number | null {
  if (steps.reduce((sum, s) => sum + s.months, 0) < 6 || steps.some((s) => s.paid < 0)) return null; // too short to say anything
  const grown = (rate: number) => steps.reduce((value, { months, paid }) => {
    if (!months) return value + paid;
    const growth = Math.pow(1 + rate, months);
    return value * growth + (paid / months) * (Math.abs(rate) < 1e-9 ? months : (growth - 1) / rate);
  }, first);
  let [low, high] = [-0.05, 0.05]; // a month
  if (grown(low) > last || grown(high) < last) return null;
  for (let i = 0; i < 60; i++) {
    const middle = (low + high) / 2;
    if (grown(middle) < last) low = middle;
    else high = middle;
  }
  return Math.round((Math.pow(1 + low, 12) - 1) * 1000) / 10 || 0;
}

export interface Growth {
  worth: number;
  on: string;
  paidIn: number | null;
  since: string;
  rate: number | null; // a year, from the start or the first statement
  lately: number | null; // a year, since the statement before
}
/** How savings really do, from what the statements say they are worth. */
export function growthOf(c: SavingFacts): Growth | null {
  const last = c.statements.at(-1);
  if (!last) return null;
  const known = [...startOf(c).filter((s) => s.date < c.statements[0].date), ...c.statements];
  const parts = known.slice(1).map((to, i) => stepsBetween(c, known[i].date, to.date));
  return {
    worth: last.value, on: last.date, paidIn: paidInOn(c, last.date), since: known[0].date,
    rate: yearlyRate(known[0].value, parts.flat(), last.value),
    lately: parts.length > 1 ? yearlyRate(known.at(-2)!.value, parts.at(-1)!, last.value) : null,
  };
}

/** What is paid in over the years, and what it was worth on the days of statements. */
export function savingSeries(c: SavingFacts, today: string): Series | null {
  const { paidInDate, paidIn, payoutDate } = c.saving ?? {};
  const [from] = [c.since, paidIn !== undefined && paidInDate, c.statements[0]?.date].filter((d) => typeof d === 'string').sort();
  if (!from) return null;
  const to = payoutDate && payoutDate > from ? payoutDate : c.statements.length && today > from ? today : null;
  if (!to || paidInOn(c, to) === null) return null;
  const result = series(from, to, today, (d) => paidInOn(c, d) ?? 0, c.statements, true);
  return result.points.some((p) => p.value || p.worth) ? result : null;
}

// ---------- Power and gas

/** What the usage costs a month, and what is missing (or too much) at the end of a year. */
export function energyOf(home: Home, monthly: number) {
  if (!home.usage || home.unitPrice === undefined) return null;
  const need = cents((home.usage * home.unitPrice) / 1200 + (home.basePrice ?? 0));
  return { need, short: cents((need - monthly) * 12) };
}
