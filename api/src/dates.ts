// All dates are plain YYYY-MM-DD strings, so they compare and sort as text.

const parse = (value: string) => new Date(`${value}T00:00:00Z`);
const iso = (date: Date) => date.toISOString().slice(0, 10);

/** Today in the time zone of the server (TZ). */
export const today = () => new Date().toLocaleDateString('sv-SE');

export const addDays = (value: string, days: number) => iso(new Date(parse(value).getTime() + days * 864e5));

/** Add months. A month end stays a month end: 30 June + 6 months is 31 December. */
export function addMonths(value: string, months: number): string {
  const date = parse(value);
  const isMonthEnd = new Date(date.getTime() + 864e5).getUTCDate() === 1;
  const result = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months + 1, 0));
  if (!isMonthEnd) result.setUTCDate(Math.min(date.getUTCDate(), result.getUTCDate()));
  return iso(result);
}

/** Full months from one date to another, never negative. */
export function monthsBetween(from: string, to: string): number {
  const a = parse(from);
  const b = parse(to);
  const months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
  return Math.max(0, b.getUTCDate() < a.getUTCDate() ? months - 1 : months);
}
