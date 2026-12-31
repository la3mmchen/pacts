// The stops on the timeline: years at first, then the months of one year, then the dates of one month.
import { eventLine, shortDate } from './copy.ts';
import type { Contract, Event, Task } from './types.ts';
import { t } from './i18n/index.ts';

export interface Item {
  event: Event;
  text: string;
  task?: Task; // set if it needs an answer now
}
export interface Stop {
  key: string; // "2044", "2027-03" or "payoff12"
  title: string; // "March 2027"
  short: string; // "Mar"
  items: Item[];
}

export function itemsOf(events: Event[], tasks: Task[], contracts: Contract[], today: string): Item[] {
  const contract = (id: number) => contracts.find((c) => c.id === id)!;
  const open = tasks.map((task): Item => {
    const event: Event = { contractId: task.contractId, type: task.type === 'rate' ? 'rate' : 'deadline', date: task.by && task.by > today ? task.by : today };
    const c = contract(task.contractId);
    return { event, task, text: task.type === 'send' ? t.events.send(c.name) : eventLine(event, c) };
  });
  const ahead = events.map((event): Item => ({ event, text: eventLine(event, contract(event.contractId)) }));
  return [...open, ...ahead].sort((a, b) => a.event.date.localeCompare(b.event.date));
}

export const yearsOf = (items: Item[]): Stop[] =>
  [...new Set(items.map((i) => i.event.date.slice(0, 4)))].map((key) => ({ key, title: key, short: key, items: items.filter((i) => i.event.date.startsWith(key)) }));

/** All months of a year, or only those left of this year. Quiet months are there too, without items. */
export function monthsOf(items: Item[], year: string, today: string): Stop[] {
  return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`)
    .filter((key) => key >= today.slice(0, 7))
    .map((key) => {
      const name = (month: 'long' | 'short') => new Date(`${key}-01T00:00:00Z`).toLocaleDateString(t.locale, { month, timeZone: 'UTC' });
      return { key, title: `${name('long')} ${year}`, short: name('short'), items: items.filter((item) => item.event.date.startsWith(key)) };
    });
}

const ROOM = 12; // stops with a readable label

/** One stop per date. Two on the same day stay two stops, unless the line gets too full. */
export function datesOf(items: Item[], month: string): Stop[] {
  const inside = items.filter((item) => item.event.date.startsWith(month));
  if (inside.length > ROOM) {
    return [...new Set(inside.map((item) => item.event.date))].map((day) => {
      const date = shortDate(day, day);
      return { key: day, title: date, short: date, items: inside.filter((item) => item.event.date === day) };
    });
  }
  return inside.map((item) => {
    const date = shortDate(item.event.date, item.event.date);
    return { key: `${item.event.type}${item.event.contractId}`, title: date, short: date, items: [item] };
  });
}

/** Where someone has zoomed to. Empty means all years. */
export interface Place {
  year?: string;
  month?: string;
  date?: string; // key of one stop in the month
}
/** A month with a single entry shows it right away, so there is nothing to zoom into. */
export const isZoomedMonth = (items: Item[], { month }: Place) => Boolean(month) && items.filter((item) => item.event.date.startsWith(month!)).length > 1;

export const summary = (stop: Stop) => (stop.items.length === 1 ? stop.items[0].text : t.timeline.dates(stop.items.length));
