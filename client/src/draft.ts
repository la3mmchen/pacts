// The contract form works on plain text. This turns contracts into text and back.
import type { Contact, Contract, ContractInput, Frequency, Kind, Terms } from './types.ts';

export interface Draft {
  kind: Kind;
  name: string;
  company: string;
  reference: string;
  category: string;
  amount: string;
  frequency: Frequency;
  notes: string;
  contact: Contact;
  since: string;
  memberIds: number[];
  cancel: 'unknown' | 'any-time' | 'term';
  termEnd: string;
  noticeValue: string;
  noticeUnit: NonNullable<Terms['noticeUnit']>;
  renewalMonths: string;
  remind: boolean;
  keep: boolean;
  principal: string;
  rate: string;
  start: string;
  fixedUntil: string;
  payoutDate: string;
  payoutType: 'monthly' | 'once';
  expected: string;
  guaranteed: string;
  paidIn: string;
}

export const CATEGORIES = ['Home', 'Insurance', 'Phone & Internet', 'Mobility', 'Leisure', 'Money', 'Retirement', 'Other'];
const CATEGORY_FOR: Record<Kind, string> = { running: 'Other', loan: 'Money', saving: 'Retirement' };

export const emptyDraft = (kind: Kind): Draft => ({
  kind, name: '', company: '', reference: '', category: CATEGORY_FOR[kind], amount: '', frequency: 'monthly', notes: '', contact: {}, since: '', memberIds: [],
  cancel: 'unknown', termEnd: '', noticeValue: '1', noticeUnit: 'months', renewalMonths: '0', remind: false, keep: false,
  principal: '', rate: '', start: '', fixedUntil: '', payoutDate: '', payoutType: 'monthly', expected: '', guaranteed: '', paidIn: '',
});

// Three decimals get a zero added, or parseNumber would read them as thousands.
const show = (value: number | undefined | null) => String(value ?? '').replace(/\.\d{3}$/, '$&0');
const cancelMode = (terms: Terms): Draft['cancel'] =>
  terms.noticeTo !== 'any-time' && (terms.termEnd || terms.noticeTo === 'year-end') ? 'term' : terms.noticeTo && terms.noticeTo !== 'term-end' ? 'any-time' : 'unknown';

export function toDraft(c: Contract): Draft {
  return {
    ...emptyDraft(c.kind),
    name: c.name, company: c.company, reference: c.reference, category: c.category, amount: show(c.amount), frequency: c.frequency, notes: c.notes, contact: c.contact, since: c.since ?? '', memberIds: c.memberIds,
    cancel: cancelMode(c.terms), termEnd: c.terms.termEnd ?? '', noticeValue: show(c.terms.noticeValue), noticeUnit: c.terms.noticeUnit ?? 'months', renewalMonths: show(c.terms.renewalMonths), remind: c.remind, keep: c.keep,
    principal: show(c.loan?.principal), rate: show(c.loan?.rate), start: c.loan?.start ?? '', fixedUntil: c.loan?.fixedUntil ?? '',
    payoutDate: c.saving?.payoutDate ?? '', payoutType: c.saving?.payoutType ?? 'monthly', expected: show(c.saving?.expected), guaranteed: show(c.saving?.guaranteed), paidIn: show(c.saving?.paidIn),
  };
}

/** Reads 12.50, 12,50, 1.200,50 and 1,200.50. Empty is undefined. Three digits after one mark are thousands, except in rates. */
export function parseNumber(value: string, label: string, isRate = false): number | undefined {
  let text = value.replace(/[€%\s]/g, '');
  if (!text) return undefined;
  if (!isRate && /^[1-9]\d{0,2}([.,])\d{3}(\1\d{3})*$/.test(text)) text = text.replace(/[.,]/g, '');
  else if (text.lastIndexOf(',') > text.lastIndexOf('.')) text = text.replaceAll('.', '').replace(',', '.');
  else text = text.replaceAll(',', '');
  const number = Number(text);
  if (!Number.isFinite(number) || number < 0) throw new Error(`${label}: “${value}” is not a number.`);
  return number;
}

export function toInput(d: Draft, today: string, original?: Contract): ContractInput {
  const number = parseNumber;
  let terms: Terms = {};
  if (d.kind === 'running') {
    // Imported contracts may know more than the form shows, such as "to the end of a quarter".
    const before: Terms = original && cancelMode(original.terms) === d.cancel ? original.terms : {};
    terms = d.cancel === 'unknown' ? before : d.cancel === 'any-time'
      ? { noticeTo: 'any-time', ...before }
      : { ...before, termEnd: d.termEnd || undefined, noticeValue: number(d.noticeValue, 'Notice') ?? (before === original?.terms && before.noticeValue === undefined && (!d.remind || original?.remind) ? undefined : 0), noticeUnit: d.noticeUnit, renewalMonths: number(d.renewalMonths, 'Renewal') };
    if (d.cancel === 'term' && !d.termEnd && terms.noticeTo !== 'year-end') throw new Error('Please add when the term ends, or choose “Not sure”.');
  }
  let loan: ContractInput['loan'] = null;
  if (d.kind === 'loan' && (d.principal || d.rate || d.start || d.fixedUntil)) {
    const principal = number(d.principal, 'Amount borrowed');
    const rate = number(d.rate, 'Interest rate', true);
    if (principal === undefined || rate === undefined || !d.start) throw new Error('A loan needs the amount borrowed, the interest rate and the start.');
    loan = { principal, rate, start: d.start, fixedUntil: d.fixedUntil || undefined };
  }
  let saving: ContractInput['saving'] = null;
  if (d.kind === 'saving') {
    const paidIn = number(d.paidIn, 'Paid in so far');
    const unchanged = original?.saving && paidIn === original.saving.paidIn;
    saving = {
      payoutDate: d.payoutDate || undefined, payoutType: d.payoutType, expected: number(d.expected, 'Expected payout'), guaranteed: number(d.guaranteed, 'Guaranteed'),
      paidIn, paidInDate: paidIn === undefined ? undefined : unchanged ? original.saving!.paidInDate : today,
    };
  }
  if (!d.name.trim()) throw new Error('Please add a name.');
  return {
    kind: d.kind, name: d.name, company: d.company, reference: d.reference, category: d.category, amount: number(d.amount, 'Cost') ?? 0,
    frequency: d.frequency, notes: d.notes, contact: Object.fromEntries(Object.entries(d.contact).filter(([, value]) => value?.trim())), since: d.since || null, memberIds: d.memberIds,
    remind: d.kind === 'running' && d.cancel !== 'any-time' && d.remind, // without a date yet, it asks once there is one
    keep: d.keep && !d.remind, // being asked and being left alone exclude each other
    terms, loan, saving,
  };
}
