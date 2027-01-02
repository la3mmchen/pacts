// What the app says about a contract. The wording itself is in i18n/.
import { t } from './i18n/index.ts';
import { type Change, type Contract, type Event, type Insurance, type Member, runs, type Task } from './types.ts';

const day = (value: string) => new Date(`${value}T00:00:00Z`);
const format = (value: string, options: Intl.DateTimeFormatOptions) => day(value).toLocaleDateString(t.locale, { ...options, timeZone: 'UTC' });

export const year = (value: string) => value.slice(0, 4);
export const monthYear = (value: string) => format(value, { month: 'long', year: 'numeric' });
export const longDay = (value: string) => format(value, { weekday: 'long', day: 'numeric', month: 'long' });
export const longDate = (value: string) => format(value, { day: 'numeric', month: 'long', year: 'numeric' });
/** "14 March", with the year only when it is not this one. */
export const shortDate = (value: string, today: string) =>
  format(value, { day: 'numeric', month: 'long', ...(year(value) === year(today) ? {} : { year: 'numeric' }) });
/** "2 Sept 2027", where there is little room */
export const mediumDate = (value: string) => format(value, { day: 'numeric', month: 'short', year: 'numeric' });
/** "14 March 2027" for a moment, in the time of this device. */
export const dateOf = (at: string) => new Date(at).toLocaleDateString(t.locale, { day: 'numeric', month: 'long', year: 'numeric' });

export const euro = (value: number) => value.toLocaleString(t.locale, { style: 'currency', currency: 'EUR' });
export const wholeEuro = (value: number) => Math.round(value).toLocaleString(t.locale, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
/** For estimates: large amounts only in thousands. */
export const roundEuro = (value: number) => wholeEuro(value >= 10000 ? Math.round(value / 1000) * 1000 : value);

/** As it was entered: "€96" or "€96.50" */
export const exactEuro = (value: number) => (Number.isInteger(value) ? wholeEuro(value) : euro(value));

export const duration = (value: number, unit: 'days' | 'weeks' | 'months') => new Intl.NumberFormat(t.locale, { style: 'unit', unit: unit.slice(0, -1), unitDisplay: 'long' }).format(value);
/** "7 months left", and in days once it gets close. */
export function timeLeft(by: string, today: string): string {
  const days = Math.round((day(by).getTime() - day(today).getTime()) / 86_400_000);
  const months = (Number(year(by)) - Number(year(today))) * 12 + Number(by.slice(5, 7)) - Number(today.slice(5, 7)) - Number(by.slice(8) < today.slice(8));
  return days < 1 ? t.contract.lastDay : t.contract.left(months > 1 ? duration(months, 'months') : duration(days, 'days'));
}

/** "10 minutes ago", "yesterday", and the date after a week. In the time of this device. */
export function ago(at: string, now = new Date()): string {
  const then = new Date(at);
  const minutes = Math.floor((now.getTime() - then.getTime()) / 60_000);
  if (minutes < 1) return t.changes.justNow;
  const words = new Intl.RelativeTimeFormat(t.locale, { numeric: 'auto' });
  if (minutes < 60) return words.format(-minutes, 'minute');
  if (minutes < 24 * 60) return words.format(-Math.floor(minutes / 60), 'hour');
  const midnight = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const days = (midnight(now) - midnight(then)) / 86_400_000;
  const date = (d: Date) => new Date(midnight(d)).toISOString().slice(0, 10);
  return days < 7 ? words.format(-days, 'day') : shortDate(date(then), date(now));
}

export const list = (names: string[]) => new Intl.ListFormat(t.locale).format(names);

type Amount = Pick<Contract, 'amount' | 'frequency'>;
/** "€15.00 a month", and with a plus if it comes in. */
export const cost = (c: Amount & { direction?: Contract['direction'] }) => `${c.direction === 'income' ? '+' : ''}${euro(c.amount)} ${t.frequency[c.frequency]}`;

export const membersOf = (c: Contract, members: Member[]) => members.filter((m) => c.memberIds.includes(m.id));
/** What running contracts cost and bring in each month: "€15.00 and +€2,000.00" */
export function moneyOf(contracts: Contract[]): string {
  const sum = (direction: Contract['direction']) => contracts.filter((c) => c.status === 'active' && c.direction === direction).reduce((total, c) => total + c.monthly, 0);
  const [out, income] = [sum('expense'), sum('income')];
  return list([out ? euro(out) : '', income ? `+${euro(income)}` : ''].filter(Boolean));
}
/** What someone or something costs. Shared contracts are only counted, because nobody really pays an even part of them. */
export function costOf(member: Member, contracts: Contract[], members: Member[]): string {
  const all = contracts.filter((c) => c.status === 'active' && c.memberIds.includes(member.id));
  if (!all.length) return t.household.noContracts;
  // For a thing, everything counts. A person shares a contract only with other people, not with the car it is for.
  const own = member.kind === 'thing' ? all : all.filter((c) => membersOf(c, members).filter((m) => m.kind === 'person').length === 1);
  const shared = all.length - own.length;
  return [own.length && t.household.own(own.length, member.kind === 'person' ? member.name : '', moneyOf(own)), shared && t.household.shared(shared)].filter(Boolean).join(' ');
}
/** Someone decided to keep it, or it brings in money, so nothing about cancelling comes up. */
export const isKept = (c: Contract) => (c.keep || (c.kind === 'income' && !c.deadline?.overdue)) && !c.remind;
/** When it is over, if it does not just run on: no notice is known, or it is a job for two years. */
export function fixedEnd({ deadline, kind, remind, terms }: Contract, today: string): string | null {
  const fixed = !deadline || (kind === 'income' && !terms.renewalMonths && (!remind || deadline.anyTime));
  return fixed && terms.termEnd && terms.termEnd >= today ? terms.termEnd : null;
}
export const keptText = (c: Contract) => (c.kind === 'income' ? t.contract.justRuns : t.contract.keeping);
/** Pacts will ask before it renews. Keeping it for good would silently switch that off. */
export const willAsk = (c: Contract) => c.remind && Boolean(c.deadline?.cancelBy) && !c.deadline?.overdue;

/** "€54.00 now, €49.00 until March 2026." The latest three; the others are on the page for changing details. */
export function pricesOf(c: Contract): string {
  const earlier = c.prices.filter((p, i) => p.monthly !== (c.prices[i - 1] ?? c).monthly).slice(0, 3); // a removed typo can leave the same price twice
  if (!c.amount || !earlier.length) return '';
  const show = [c, ...earlier].every((p) => p.frequency === 'monthly') ? (p: Amount) => euro(p.amount) : ({ amount, frequency }: Amount) => cost({ amount, frequency });
  return t.contract.prices(show(c), earlier.map((p) => [show(p), monthYear(p.until)]));
}
/** Roughly what a contract has cost so far. Months before the first known price count with that one. */
export function costSoFar(c: Contract, today: string): number {
  if (!c.since || !runs(c) || c.direction !== 'expense') return 0;
  const end = c.endsOn && c.endsOn < today ? c.endsOn : today;
  const months = (a: string, b: string) => Math.max(0, (Number(year(b)) - Number(year(a))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7)));
  let from = c.since;
  let sum = 0;
  for (const { until, monthly } of [...c.prices].reverse()) {
    if (until <= from) continue;
    const to = until < end ? until : end;
    sum += months(from, to) * monthly;
    from = to;
  }
  return sum + months(from, end) * c.monthly;
}
/** "Covers up to €65,000. You pay the first €150 yourself." As entered, not rounded. */
export function coversOf({ covered, deductible }: Insurance): string {
  const exact = (value?: number) => (value ? exactEuro(value) : '');
  return t.contract.covers(exact(covered), exact(deductible));
}
/** Whether the monthly payment for power or gas is clearly too low or too high for the usage. */
export function paymentGap({ energy, amount, status }: Contract): 'low' | 'high' | null {
  if (!energy || !amount || status !== 'active' || Math.abs(energy.short) < energy.need * 12 * 0.05) return null;
  return energy.short > 0 ? 'low' : 'high';
}
/** What matters about an insurance or about power, in a sentence or two. A payment that does not fit has more to say. */
export function detailsOf(c: Contract): string {
  const w = t.contract;
  if (c.insurance) return coversOf(c.insurance);
  if (!c.energy || !c.amount) return '';
  return paymentGap(c) ? '' : w.energyFits(c.home!.usage!.toLocaleString(t.locale), roundEuro(c.energy.need));
}
/** "Worth €21,040 in January 2027, €2,920 more than you paid in. That's 2.4% interest a year since June 2014." */
export function growthOf({ growth: g }: Contract): string {
  if (!g) return '';
  const w = t.contract;
  const more = g.paidIn === null ? 0 : Math.round(g.worth - g.paidIn);
  return [
    w.worth(wholeEuro(g.worth), monthYear(g.on), more ? wholeEuro(Math.abs(more)) : '', more > 0),
    g.rate !== null && w.actualRate(t.percent(g.rate), monthYear(g.since)),
    g.lately !== null && w.lately(t.percent(g.lately)),
  ].filter(Boolean).join(' ');
}
/** Only what is really paid back completely says 100%. */
export const progressOf = ({ left, share }: NonNullable<Contract['progress']>) =>
  left > 0 ? t.contract.progress(t.percent(Math.min(99, Math.floor(share * 100))), roundEuro(left)) : t.contract.paidBack;

export interface Message {
  title: string;
  text: string;
}
export function taskMessage(task: Task, c: Contract, today: string): Message {
  if (task.type === 'send') {
    const by = task.by ? shortDate(task.by, today) : '';
    return { title: t.task.send, text: task.by && task.by < today ? t.task.late(c.name, by) : t.task.onlyOnce(c.name, c.company, by) };
  }
  if (task.type === 'rate') return eventMessage({ type: 'rate', date: task.by!, contractId: c.id }, c, today);
  return { title: t.messages.keepIt(c.name), text: t.messages.decide(shortDate(task.by!, today), c.terms.renewalMonths) };
}

const yearsUntil = (event: Event, c: Contract) => Number(year(event.date)) - Number(year(c.since!));

/** One line for lists. */
export function eventLine(event: Event, c: Contract): string {
  switch (event.type) {
    case 'deadline': return t.events.deadline(c.name);
    case 'renews': return t.events.renews(c.name);
    case 'payment': return t.events.payment(c.name, euro(c.amount));
    case 'anniversary': return t.events.anniversary(c.name, yearsUntil(event, c));
    case 'ends': return c.status === 'cancelled' ? t.events.ends(c.name) : t.events.termEnds(c.name);
    case 'rate': return t.events.rate(c.name);
    case 'payoff': return t.events.payoff(c.name);
    case 'payout': return c.saving?.payoutType === 'once' ? t.events.paysOut(c.name) : t.events.starts(c.name);
  }
}
/** Once it is too late to cancel, the next chance belongs to a later term than the one that ends now. */
function chanceToCancel(c: Contract, termEnd: string, today: string): string {
  const { cancelBy, endsOn } = c.deadline!;
  const by = shortDate(cancelBy!, today);
  return endsOn && termEnd < endsOn ? t.messages.tooLate(by) : t.contract.by(by, c.terms.renewalMonths);
}
export function eventMessage(event: Event, c: Contract, today: string): Message {
  const m = t.messages;
  const date = shortDate(event.date, today);
  switch (event.type) {
    case 'deadline': return { title: m.keepIt(c.name), text: `${m.decide(date, c.terms.renewalMonths)} ${m.askBefore}` };
    case 'renews': return { title: m.renews(c.name), text: isKept(c) ? keptText(c) : chanceToCancel(c, event.date, today) };
    case 'payment': return { title: m.payment(euro(c.amount), c.name), text: m.due(date) };
    case 'anniversary': {
      const soFar = costSoFar(c, today);
      return { title: m.anniversary(yearsUntil(event, c), c.name), text: soFar ? t.contract.soFar(roundEuro(soFar), monthYear(c.since!)) : t.contract.since(monthYear(c.since!)) };
    }
    case 'ends':
      if (c.status === 'cancelled') return { title: m.ends(c.name), text: m.cancelledUntil(date) };
      return { title: m.termEnds(c.name), text: c.deadline?.cancelBy && !isKept(c) ? chanceToCancel(c, event.date, today) : m.runsUntil(date, isKept(c) || Boolean(c.deadline)) };
    case 'rate': return { title: m.newRate(year(event.date)), text: m.rateEnds(c.name, monthYear(event.date), roundEuro(c.leftAtFixedUntil ?? 0)) };
    case 'payoff': return { title: m.paidOff(year(event.date)), text: `${m.sameRate(c.name)} ${m.lessToPay(euro(c.monthly))}` };
    case 'payout': return savingMessage(c);
  }
}
export function savingMessage(c: Contract): Message {
  const s = c.saving;
  const m = t.messages;
  if (!s?.payoutDate) return { title: c.name, text: m.addPayout };
  const from = year(s.payoutDate);
  const guaranteed = s.guaranteed ? roundEuro(s.guaranteed) : '';
  if (!s.expected) return { title: m.savingFrom(c.name, from), text: m.addExpected(guaranteed) };
  return { title: (s.payoutType === 'monthly' ? m.monthlyFrom : m.onceIn)(roundEuro(s.expected), from), text: m.estimate(c.name, guaranteed) };
}

/** The one fact worth showing next to a name. */
export function when(c: Contract, today: string): string {
  const w = t.when;
  if (c.status === 'cancelled') return c.endsOn ? w.ends(shortDate(c.endsOn, today)) : w.cancelled;
  if (c.kind === 'loan') return c.payoff ? w.until(year(c.payoff)) : '';
  if (c.kind === 'saving') return c.saving?.payoutDate ? (c.saving.payoutType === 'once' ? w.in : w.from)(year(c.saving.payoutDate)) : '';
  const end = fixedEnd(c, today);
  if (end) return w.until(shortDate(end, today));
  if (!c.deadline || isKept(c)) return '';
  if (c.deadline.overdue) return w.check;
  return c.deadline.anyTime ? w.anyTime : w.by(shortDate(c.deadline.cancelBy!, today));
}

/** Beside the name on the contract's page. */
export function badgeOf(c: Contract, today: string): { text: string; tone: '' | 'quiet' | 'check' } {
  const w = t.contract.badge;
  if (c.status === 'cancelled') return { text: !c.endsOn ? t.contract.cancelled : (c.endsOn < today ? w.ended : w.ends)(mediumDate(c.endsOn)), tone: 'quiet' };
  if (c.deadline?.overdue && !isKept(c)) return { text: w.check, tone: 'check' };
  const end = runs(c) && (fixedEnd(c, today) ?? (c.deadline?.overdue ? null : c.deadline?.endsOn));
  return { text: end ? w.until(mediumDate(end)) : w.active, tone: '' };
}

/** "Tom changed the price of Streaming" */
export function changeText({ action, parts, by, mine, contracts }: Change): string {
  const w = t.changes;
  const who = mine ? w.you : (by ?? '');
  const many = contracts.length > 1 ? contracts.length : 0;
  const what = many ? w.contracts(many) : contracts[0].name;
  // More than two things are easier to look up than to read
  if (action === 'changed') return w.changed(who, parts.length < 3 ? list(parts.map((part) => w.parts[part])) : '', what, many);
  return w[action](who, what);
}

/** "Price changed · Tom", below the name of the contract */
export function shortChange({ action, parts, by, mine }: Change): string {
  const w = t.changes;
  const what = action === 'changed' ? w.short.changed(parts.length < 3 ? list(parts.map((part) => w.parts[part])) : '') : w.short[action];
  return [what, mine ? w.you : by].filter(Boolean).join(' · ');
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
/** Only opened when someone taps it. */
export const mapLink = (address: string) => `https://www.openstreetmap.org/search?query=${encodeURIComponent(address.replace(/\s*\n\s*/g, ', '))}`;
export const mailLink = (email: string, subject = '', body = ''): string | null =>
  !/^[^\s@?&]+@[^\s@?&]+$/.test(email) ? null : `mailto:${email}${subject && `?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replaceAll('\n', '\r\n'))}`}`;
