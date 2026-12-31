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
  const result = new Date(date);
  result.setUTCMonth(date.getUTCMonth() + months + 1, 0); // not Date.UTC, which reads the year 27 as 1927
  if (!isMonthEnd) result.setUTCDate(Math.min(date.getUTCDate(), result.getUTCDate()));
  return iso(result);
}

/** Full months from one date to another, never negative. */
export function monthsBetween(from: string, to: string): number {
  const [a, b] = [from, to].map((value) => Number(value.slice(0, 4)) * 12 + Number(value.slice(5, 7)));
  return Math.max(0, to.slice(8) < from.slice(8) && addMonths(from, b - a) > to ? b - a - 1 : b - a);
}
