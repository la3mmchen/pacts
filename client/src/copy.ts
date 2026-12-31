// Everything the app says about a contract, in one place.
import type { Contract, Event, Member, Task } from './types.ts';

const day = (value: string) => new Date(`${value}T00:00:00Z`);
const format = (value: string, options: Intl.DateTimeFormatOptions) => day(value).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });

export const year = (value: string) => value.slice(0, 4);
export const monthYear = (value: string) => format(value, { month: 'long', year: 'numeric' });
export const longDay = (value: string) => format(value, { weekday: 'long', day: 'numeric', month: 'long' });
/** "14 March", with the year only when it is not this one. */
export const shortDate = (value: string, today: string) =>
  format(value, { day: 'numeric', month: 'long', ...(year(value) === year(today) ? {} : { year: 'numeric' }) });

export const euro = (value: number) => value.toLocaleString('en-GB', { style: 'currency', currency: 'EUR' });
export const roundEuro = (value: number) =>
  (value >= 10000 ? Math.round(value / 1000) * 1000 : Math.round(value)).toLocaleString('en-GB', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
export const count = (n: number, one: string, many = `${one}s`) => `${WORDS[n] ?? n} ${n === 1 ? one : many}`;
export const list = (names: string[]) => new Intl.ListFormat('en-GB').format(names);

const FREQUENCY = { weekly: 'a week', 'bi-weekly': 'every two weeks', monthly: 'a month', quarterly: 'a quarter', yearly: 'a year', 'one-time': 'once' };
export const cost = (c: Pick<Contract, 'amount' | 'frequency'>) => `${euro(c.amount)} ${FREQUENCY[c.frequency]}`;

export const membersOf = (c: Contract, members: Member[]) => members.filter((m) => c.memberIds.includes(m.id));
/** What someone or something costs. Shared contracts are only counted, because nobody really pays an even part of them. */
export function costOf(member: Member, contracts: Contract[], members: Member[]): string {
  const all = contracts.filter((c) => c.status === 'active' && c.memberIds.includes(member.id));
  if (!all.length) return 'No contracts yet';
  // For a thing, everything counts. A person shares a contract only with other people, not with the car it is for.
  const own = member.kind === 'thing' ? all : all.filter((c) => membersOf(c, members).filter((m) => m.kind === 'person').length === 1);
  const shared = all.length - own.length;
  const sum = own.filter((c) => c.direction === 'expense').reduce((total, c) => total + c.monthly, 0);
  const first = own.length && `${count(own.length, 'contract')}${member.kind === 'person' ? ` just for ${member.name}` : ''}${sum ? `, ${euro(sum)} a month` : ''}.`;
  const amount = count(shared, 'shared contract');
  return [first, shared && `${amount[0].toUpperCase()}${amount.slice(1)}.`].filter(Boolean).join(' ').replace(/^./, (letter) => letter.toUpperCase());
}
export function facts(c: Contract, members: Member[]) {
  const names = membersOf(c, members).map((m) => m.name);
  return [c.company, c.amount ? cost(c) : ''].filter(Boolean).join(', ') + '.' + (names.length ? ` For ${list(names)}.` : '');
}

function otherwise(c: Contract) {
  const months = c.terms.renewalMonths;
  return months ? `, or it runs for another ${months === 1 ? 'month' : `${months} months`}` : months === 0 ? ', or it runs on' : '';
}

export interface Message {
  title: string;
  text: string;
}
export function taskMessage(task: Task, c: Contract, today: string): Message {
  if (task.type === 'send') {
    const late = task.by && task.by < today;
    return {
      title: 'Send your letter.',
      text: late
        ? `The deadline for ${c.name} was ${shortDate(task.by!, today)}. Send it anyway, so it ends as soon as possible.`
        : `${c.name} is only cancelled once ${c.company || 'the company'} has your letter${task.by ? `, by ${shortDate(task.by, today)}` : ''}.`,
    };
  }
  if (task.type === 'rate') return eventMessage({ type: 'rate', date: task.by!, contractId: c.id }, c, today);
  return { title: `${c.name}. Keep it?`, text: `Decide by ${shortDate(task.by!, today)}${otherwise(c)}.` };
}

/** One line for lists. */
export function eventLine(event: Event, c: Contract): string {
  switch (event.type) {
    case 'deadline': return `${c.name}: keep or cancel`;
    case 'ends': return c.status === 'cancelled' ? `${c.name} ends` : `${c.name}: term ends`;
    case 'rate': return `${c.name} needs a new rate`;
    case 'payoff': return `${c.name} paid off`;
    case 'payout': return c.saving?.payoutType === 'once' ? `${c.name} pays out` : `${c.name} starts`;
  }
}
export function eventMessage(event: Event, c: Contract, today: string): Message {
  const when = year(event.date);
  switch (event.type) {
    case 'deadline': return { title: `${c.name}. Keep it?`, text: `Decide by ${shortDate(event.date, today)}${otherwise(c)}. We’ll ask you a month before.` };
    case 'ends': return c.status === 'cancelled'
      ? { title: `${c.name} ends.`, text: `It’s cancelled and runs until ${shortDate(event.date, today)}.` }
      : { title: `${c.name}. Term ends.`, text: `It runs until ${shortDate(event.date, today)}.${c.keep ? '' : ' Add the notice period, and Pacts can ask you in time.'}` };
    case 'rate': return {
      title: `New rate in ${when}.`,
      text: `The fixed rate of your ${c.name} ends in ${monthYear(event.date)}, with about ${roundEuro(c.leftAtFixedUntil ?? 0)} left. We’ll remind you a year before.`,
    };
    case 'payoff': return { title: `Paid off in ${when}.`, text: `${c.name}, if the rate stays the same. That’s ${euro(c.monthly)} a month less to pay.` };
    case 'payout': return savingMessage(c);
  }
}
export function savingMessage(c: Contract): Message {
  const s = c.saving;
  if (!s?.payoutDate) return { title: c.name, text: 'Add the payout date to see what’s ahead.' };
  const guaranteed = s.guaranteed ? ` ${roundEuro(s.guaranteed)} is guaranteed.` : '';
  if (!s.expected) return { title: `${c.name} from ${year(s.payoutDate)}.`, text: `Add the expected payout to see what you’ll get.${guaranteed}` };
  return s.payoutType === 'monthly'
    ? { title: `About ${roundEuro(s.expected)} a month from ${year(s.payoutDate)}.`, text: `${c.name}. This is an estimate.${guaranteed}` }
    : { title: `About ${roundEuro(s.expected)} in ${year(s.payoutDate)}.`, text: `${c.name}. This is an estimate.${guaranteed}` };
}

/** The one fact worth showing next to a name. */
export function when(c: Contract, today: string): string {
  if (c.status === 'cancelled') return c.endsOn ? `ends ${shortDate(c.endsOn, today)}` : 'cancelled';
  if (c.kind === 'loan') return c.payoff ? `until ${year(c.payoff)}` : '';
  if (c.kind === 'saving') return c.saving?.payoutDate ? `${c.saving.payoutType === 'once' ? 'in' : 'from'} ${year(c.saving.payoutDate)}` : '';
  if (!c.deadline) return c.terms.termEnd && c.terms.termEnd >= today ? `until ${shortDate(c.terms.termEnd, today)}` : '';
  if (c.deadline.overdue) return c.keep ? '' : 'check end date';
  return c.deadline.anyTime ? 'any time' : `by ${shortDate(c.deadline.cancelBy!, today)}`;
}

/** Only real web addresses become links. */
export function webLink(website: string): string | null {
  try {
    const url = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`);
    return url.hostname.includes('.') ? url.href : null;
  } catch {
    return null;
  }
}
export const mailLink = (email: string, subject = '', body = ''): string | null =>
  !/^[^\s@?&]+@[^\s@?&]+$/.test(email) ? null : `mailto:${email}${subject && `?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replaceAll('\n', '\r\n'))}`}`;
