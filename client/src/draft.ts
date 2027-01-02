// The contract form works on plain text. This turns contracts into text and back.
import { type Contact, type Contract, type ContractInput, type Frequency, type Kind, runs, type Terms } from './types.ts';
import { language, t } from './i18n/index.ts';
import { joinNotes, splitNotes } from './notes.ts';

/** One of several insurances, as text. */
export type BlockDraft = Record<'name' | 'reference' | 'covered' | 'deductible' | 'amount' | 'note', string>;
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
  covered: string;
  deductible: string;
  blocks: BlockDraft[];
  meter: string;
  usage: string;
  unitPrice: string;
  basePrice: string;
  deposit: string;
}

/** As they are stored. The words shown are in i18n/. */
export const KINDS: Kind[] = ['subscription', 'insurance', 'home', 'loan', 'saving', 'income'];
export const CATEGORIES = ['Home', 'Insurance', 'Phone & Internet', 'Mobility', 'Leisure', 'Money', 'Retirement', 'Other'];
const CATEGORY_FOR: Record<Kind, string> = { subscription: 'Other', insurance: 'Insurance', home: 'Home', loan: 'Money', saving: 'Retirement', income: 'Money' };

export const emptyDraft = (kind: Kind): Draft => ({
  kind, name: '', company: '', reference: '', category: CATEGORY_FOR[kind], amount: '', frequency: 'monthly', notes: '', contact: {}, since: '', memberIds: [],
  cancel: 'unknown', termEnd: '', noticeValue: '1', noticeUnit: 'months', renewalMonths: '0', remind: false, keep: false,
  principal: '', rate: '', start: '', fixedUntil: '', payoutDate: '', payoutType: 'monthly', expected: '', guaranteed: '', paidIn: '',
  covered: '', deductible: '', blocks: [], meter: '', usage: '', unitPrice: '', basePrice: '', deposit: '',
});

// Three decimals get a zero added, or parseNumber would read them as thousands.
const show = (value: number | undefined | null) => String(value ?? '').replace(/\.\d{3}$/, '$&0').replace('.', language === 'de' ? ',' : '.');
const cancelMode = (terms: Terms): Draft['cancel'] =>
  terms.noticeTo !== 'any-time' && (terms.termEnd || terms.noticeTo === 'year-end') ? 'term' : terms.noticeTo && terms.noticeTo !== 'term-end' ? 'any-time' : 'unknown';

export function toDraft(c: Contract): Draft {
  const { shown, known } = splitNotes(c);
  return {
    ...emptyDraft(c.kind),
    name: c.name, company: c.company, reference: c.reference, category: c.category, amount: show(c.amount), frequency: c.frequency, notes: shown, contact: known.contact, since: showDate(known.since), memberIds: c.memberIds,
    cancel: cancelMode(c.terms), termEnd: showDate(c.terms.termEnd), noticeValue: show(c.terms.noticeValue), noticeUnit: c.terms.noticeUnit ?? 'months', renewalMonths: show(c.terms.renewalMonths), remind: c.remind, keep: c.keep,
    principal: show(c.loan?.principal), rate: show(c.loan?.rate), start: showDate(c.loan?.start), fixedUntil: showDate(c.loan?.fixedUntil),
    payoutDate: showDate(c.saving?.payoutDate), payoutType: c.saving?.payoutType ?? 'monthly', expected: show(c.saving?.expected), guaranteed: show(c.saving?.guaranteed), paidIn: show(c.saving?.paidIn),
    covered: show(c.insurance?.covered), deductible: show(c.insurance?.deductible),
    blocks: c.blocks.map((b) => ({ name: b.name, reference: b.reference ?? '', covered: show(b.covered), deductible: show(b.deductible), amount: show(b.amount), note: b.note ?? '' })),
    meter: c.home?.meter ?? '', usage: show(c.home?.usage), unitPrice: show(c.home?.unitPrice), basePrice: show(c.home?.basePrice), deposit: show(c.home?.deposit),
  };
}

const EMPTY_BLOCK: BlockDraft = { name: '', reference: '', covered: '', deductible: '', amount: '', note: '' };
/** With a second insurance, what was filled in so far becomes the first one. */
export const addBlock = (d: Draft): Partial<Draft> =>
  d.blocks.length ? { blocks: [...d.blocks, EMPTY_BLOCK] } : { blocks: [{ ...EMPTY_BLOCK, covered: d.covered, deductible: d.deductible }, EMPTY_BLOCK], covered: '', deductible: '' };
/** And back: if the only one left has nothing but the two figures, the contract is a single insurance again. */
export function removeBlock(d: Draft, index: number): Partial<Draft> {
  const blocks = d.blocks.filter((_, i) => i !== index);
  const [{ covered, deductible, ...more } = EMPTY_BLOCK] = blocks;
  return blocks.length > 1 || Object.values(more).some(Boolean) ? { blocks } : { blocks: [], covered, deductible };
}

/** Reads 12.50, 12,50, 1.200,50 and 1,200.50. Empty is undefined. Three digits after one mark are thousands, except in rates. */
export function parseNumber(value: string, label: string, isRate = false): number | undefined {
  let text = value.replace(/[€%\s]/g, '');
  if (!text) return undefined;
  if (!isRate && /^[1-9]\d{0,2}([.,])\d{3}(\1\d{3})*$/.test(text)) text = text.replace(/[.,]/g, '');
  else if (text.lastIndexOf(',') > text.lastIndexOf('.')) text = text.replaceAll('.', '').replace(',', '.');
  else text = text.replaceAll(',', '');
  const number = Number(text);
  if (!Number.isFinite(number) || number < 0) throw new Error(t.problems.notANumber(label, value));
  return number;
}

/** Day first and with dots in every language, so nobody has to guess which number is the month. */
export const showDate = (iso: string | null | undefined) => (iso ?? '').split('-').reverse().join('.');
/** Reads 1.9.2026, 01/09/26 and 2026-09-01. Null if it is not a date. */
export function readDate(value: string): string | null {
  const parts = value.split(/[.,/\-\s]+/).filter(Boolean);
  const [day, month, year] = parts[0]?.length === 4 ? parts.toReversed() : parts;
  if (parts.length !== 3 || !/^\d{1,2}-\d{1,2}-(\d\d|[1-9]\d{3})$/.test(`${day}-${month}-${year}`)) return null;
  const iso = [year.length === 4 ? year : `${Number(year) < 70 ? 20 : 19}${year}`, month.padStart(2, '0'), day.padStart(2, '0')].join('-');
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null; // not 31 February
}
export function parseDate(value: string, label: string): string | undefined {
  if (!value.trim()) return undefined;
  const date = readDate(value);
  if (!date) throw new Error(t.problems.notADate(label, value));
  return date;
}
/** Sets the dots while someone types, as the number pad of a phone may have none. */
export function withDots(value: string, before: string): string {
  if (!value.startsWith(before)) return value; // corrected in the middle, where the cursor has to stay
  const text = value.replace(/[.,/\-\s]+/g, '.');
  if (/^\d{4}\./.test(text)) return text;
  return text.replace(/^(\d\d)(?=\d)/, '$1.').replace(/^(\d{1,2}\.\d\d)(?=\d)/, '$1.').replace(/^(\d\d|\d{1,2}\.\d\d)$/, '$1.');
}

/** Null if nothing is filled in. */
const orNull = <T extends object>(details: T): T | null => (Object.values(details).some((value) => value !== undefined) ? details : null);

type Details = 'terms' | 'loan' | 'saving' | 'insurance' | 'blocks' | 'home';
/** What does not belong to the kind is left out, so it stays stored in case someone only picked the wrong one. */
export function toInput(d: Draft, today: string, original?: Contract): Omit<ContractInput, Details> & Partial<Pick<ContractInput, Details>> {
  const number = parseNumber;
  const date = parseDate;
  const { labels } = t.problems;
  let terms: Terms | undefined;
  if (runs(d)) {
    // Imported contracts may know more than the form shows, such as "to the end of a quarter".
    const before: Terms = original && cancelMode(original.terms) === d.cancel ? original.terms : {};
    terms = d.cancel === 'unknown' ? before : d.cancel === 'any-time'
      ? { noticeTo: 'any-time', ...before }
      : { ...before, termEnd: date(d.termEnd, t.fields.termEnd), noticeValue: number(d.noticeValue, labels.notice) ?? (before === original?.terms && before.noticeValue === undefined && (!d.remind || original?.remind) ? undefined : 0), noticeUnit: d.noticeUnit, renewalMonths: number(d.renewalMonths, labels.renewal) };
    if (d.cancel === 'term' && !terms.termEnd && terms.noticeTo !== 'year-end') throw new Error(t.problems.needTerm);
  }
  // After a change of kind the form does not know what is stored, so empty fields say nothing.
  const empty = original && original.kind !== d.kind ? undefined : null;
  let loan: ContractInput['loan'] | undefined = d.kind === 'loan' ? empty : undefined;
  if (d.kind === 'loan' && (d.principal || d.rate || d.start || d.fixedUntil)) {
    const principal = number(d.principal, labels.borrowed);
    const rate = number(d.rate, labels.rate, true);
    const start = date(d.start, t.fields.started);
    if (principal === undefined || rate === undefined || !start) throw new Error(t.problems.needLoan);
    loan = { principal, rate, start, fixedUntil: date(d.fixedUntil, t.fields.fixedUntil) };
  }
  let saving: ContractInput['saving'] | undefined;
  if (d.kind === 'saving' && (empty === null || d.payoutDate || d.expected || d.guaranteed || d.paidIn)) {
    const paidIn = number(d.paidIn, labels.paidIn);
    const unchanged = original?.saving && paidIn === original.saving.paidIn;
    saving = {
      payoutDate: date(d.payoutDate, t.fields.paysFrom), payoutType: d.payoutType, expected: number(d.expected, labels.expected), guaranteed: number(d.guaranteed, labels.guaranteed),
      paidIn, paidInDate: paidIn === undefined ? undefined : unchanged ? original.saving!.paidInDate : today,
    };
  }
  let insurance: ContractInput['insurance'] | undefined;
  let blocks: ContractInput['blocks'] | undefined;
  if (d.kind === 'insurance') {
    const filled = d.blocks.filter((b) => Object.values(b).some((value) => value.trim())).map((b) => {
      const name = b.name.trim();
      if (!name) throw new Error(t.problems.needBlockName);
      const figure = (key: 'covered' | 'deductible' | 'amount') => number(b[key], `${name}, ${key === 'amount' ? labels.share : labels[key]}`);
      return { name, reference: b.reference.trim() || undefined, covered: figure('covered'), deductible: figure('deductible'), amount: figure('amount'), note: b.note.trim() || undefined };
    });
    const single = orNull({ covered: number(d.covered, labels.covered), deductible: number(d.deductible, labels.deductible) });
    // One or the other, so what is stored of the one goes once the other is filled in
    insurance = filled.length ? null : single ?? empty;
    blocks = filled.length || single || empty === null ? filled : undefined;
  }
  const home = d.kind !== 'home' ? undefined : orNull({
    meter: d.meter.trim() || undefined, usage: number(d.usage, labels.usage), unitPrice: number(d.unitPrice, labels.unitPrice, true), basePrice: number(d.basePrice, labels.basePrice), deposit: number(d.deposit, labels.deposit),
  }) ?? empty;
  const since = d.kind === 'loan' ? readDate(d.since) : date(d.since, t.fields.since); // not shown for a loan, so nobody could correct it
  if (!d.name.trim()) throw new Error(t.problems.needName);
  return {
    kind: d.kind, name: d.name, company: d.company, reference: d.reference, category: d.category, amount: number(d.amount, d.kind === 'income' ? labels.amount : labels.cost) ?? 0,
    frequency: d.frequency, notes: original ? joinNotes(d.notes, original) : d.notes, contact: Object.fromEntries(Object.entries(d.contact).filter(([, value]) => value?.trim())), since: since ?? null, memberIds: d.memberIds,
    remind: runs(d) && d.cancel !== 'any-time' && d.remind, // without a date yet, it asks once there is one
    keep: d.keep && !d.remind, // being asked and being left alone exclude each other
    terms, loan, saving, insurance, blocks, home,
  };
}
