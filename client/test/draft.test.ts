import assert from 'node:assert/strict';
import { test } from 'node:test';
import { byCompany, companyKey } from '../src/companies.ts';
import { badgeOf, cost, costOf, costSoFar, detailsOf, eventMessage, growthOf, isKept, mailLink, moneyOf, paymentGap, pricesOf, progressOf, timeLeft, webLink, when } from '../src/copy.ts';
import { addBlock, emptyDraft, parseDate, parseNumber, readDate, removeBlock, showDate, toDraft, toInput, withDots } from '../src/draft.ts';
import { joinNotes, splitNotes } from '../src/notes.ts';
import type { Contract, Member, Terms } from '../src/types.ts';

const none: Contract['blocks'] = []; // as the API sends it

test('numbers as people type them', () => {
  for (const [text, value] of [['12.50', 12.5], ['12,50', 12.5], ['1.200,50', 1200.5], ['1,200.50', 1200.5], ['300.000', 300000], ['1,200', 1200], ['1.200.000', 1200000], ['1.9 %', 1.9], ['0.125', 0.125], ['€ 54', 54], ['', undefined]] as const)
    assert.equal(parseNumber(text, 'Cost'), value, text);
  assert.equal(parseNumber('1,875', 'Rate', true), 1.875);
  assert.throws(() => parseNumber('abc', 'Cost'));
  assert.throws(() => parseNumber('-5', 'Cost'));
});

test('dates start with the day, in every language', () => {
  for (const [text, iso] of [
    ['01.09.2026', '2026-09-01'], ['1.9.2026', '2026-09-01'], ['01/09/2026', '2026-09-01'], [' 1. 9. 26 ', '2026-09-01'], ['2026-09-01', '2026-09-01'], ['1.9.98', '1998-09-01'], ['01.09.2026.', '2026-09-01'], ['29.02.2028', '2028-02-29'], ['31.12.9999', '9999-12-31'],
    ['', null], ['09.13.2026', null], ['31.02.2026', null], ['29.02.2027', null], ['0.1.2026', null], ['1.9.', null], ['1.9.202', null], ['01.09.0026', null], ['1 Sep 2026', null], ['1.9.2026.1', null], ['soon', null],
  ] as const) assert.equal(readDate(text), iso, text);
  assert.deepEqual([showDate('2026-09-01'), showDate(''), showDate(undefined), showDate(null)], ['01.09.2026', '', '', '']);
  assert.equal(parseDate(' ', 'Since'), undefined);
  assert.throws(() => parseDate('31.02.2026', 'Since'), /^Error: Since: “31.02.2026” is not a date/);
});

test('the dots appear while typing', () => {
  const typed = (keys: string) => [...keys].reduce((text, key) => (key === '<' ? withDots(text.slice(0, -1), text) : withDots(text + key, text)), '');
  for (const [keys, text] of [
    ['01092026', '01.09.2026'], ['01.09.2026', '01.09.2026'], ['1.9.2026', '1.9.2026'], ['1.12.2026', '1.12.2026'], ['01/09/2026', '01.09.2026'], ['01-09-2026', '01.09.2026'],
    ['01<', '01'], ['01<<2', '02.'], ['01<092026', '01.09.2026'], ['0109<<<<<<', ''], ['01092026<<<<7', '01.09.7'],
  ]) assert.equal(typed(keys), text, keys);
  // Corrected in the middle: nothing may move, or the cursor jumps to the end
  for (const [value, before] of [['01.0.2026', '01.09.2026'], ['01..2026', '01.0.2026'], ['01.1.2026', '01..2026'], ['101.09.2026', '01.09.2026'], ['01.092026', '01.09.2026']]) assert.equal(withDots(value, before), value);
  assert.deepEqual(['01092026', '01.09.2026', '2026-09-01'].map((pasted) => readDate(withDots(pasted, ''))), ['2026-09-01', '2026-09-01', '2026-09-01']);
});

test('a form becomes a contract', () => {
  const d = { ...emptyDraft('subscription'), name: 'Magazine', cancel: 'term' as const, termEnd: '30.06.2027' };
  assert.deepEqual(toInput(d, '2027-03-02').terms, { termEnd: '2027-06-30', noticeValue: 1, noticeUnit: 'months', renewalMonths: 0 });
  assert.equal(toInput({ ...d, noticeValue: '' }, '2027-03-02').terms?.noticeValue, 0);
  assert.throws(() => toInput({ ...d, termEnd: '' }, '2027-03-02'), /term ends/);
  assert.throws(() => toInput({ ...d, termEnd: '06/30/2027' }, '2027-03-02'), /Current term ends on: .* is not a date/);
  const car = { ...emptyDraft('loan'), name: 'Car', principal: '9000', rate: '2', start: '01.09.2026', fixedUntil: '1.9.36' };
  assert.deepEqual(toInput(car, '2027-03-02').loan, { principal: 9000, rate: 2, start: '2026-09-01', fixedUntil: '2036-09-01' });
  assert.equal(toInput({ ...car, since: 'typed before it became a loan' }, '2027-03-02').since, null);
  assert.throws(() => toInput({ ...emptyDraft('loan'), name: 'Car', principal: '9000' }, '2027-03-02'), /A loan needs/);
  assert.equal(toInput({ ...emptyDraft('saving'), name: 'Pension', paidIn: '500' }, '2027-03-02').saving?.paidInDate, '2027-03-02');
});

test('saving without changes keeps every value', () => {
  const marked = { ...toInput({ ...emptyDraft('subscription'), name: 'Old' }, '2027-03-02'), blocks: none, remind: true, terms: { termEnd: '2027-06-30' }, since: '2020-01-01', contact: { email: 'a@example.com' } } as Contract;
  const again = toInput(toDraft(marked), '2027-03-02', marked);
  assert.deepEqual([again.remind, again.terms!.noticeValue, again.since, again.contact], [true, undefined, '2020-01-01', { email: 'a@example.com' }]); // no made-up notice
  const loan = { ...toInput({ ...emptyDraft('loan'), name: 'Car' }, '2027-03-02'), blocks: none, terms: {}, loan: { principal: 9000, rate: 2, start: '2026-09-01', fixedUntil: '2036-09-01' } } as Contract;
  const pension = { ...toInput({ ...emptyDraft('saving'), name: 'Pension' }, '2027-03-02'), blocks: none, terms: {}, saving: { payoutType: 'once', payoutDate: '2050-01-31' } } as Contract;
  assert.deepEqual([toDraft(loan).start, toInput(toDraft(loan), '2027-03-02', loan).loan, toInput(toDraft(pension), '2027-03-02', pension).saving?.payoutDate], ['01.09.2026', loan.loan, '2050-01-31']);
  const all: Terms[] = [{}, { renewalMonths: 12 }, { termEnd: '2027-06-30' }, { noticeTo: 'any-time', termEnd: '2027-06-30' }, { noticeTo: 'quarter-end', noticeValue: 6, noticeUnit: 'weeks' }];
  for (const terms of all) {
    const c = { ...toInput({ ...emptyDraft('subscription'), name: 'Old' }, '2027-03-02'), blocks: none, amount: 83.333, terms } as Contract;
    const saved = JSON.parse(JSON.stringify(toInput(toDraft(c), '2027-03-02', c)));
    assert.deepEqual([saved.amount, { noticeUnit: 'months', ...saved.terms }], [83.333, { noticeUnit: 'months', ...terms }]); // a unit without a number means nothing
  }
});

test('only real addresses become links', () => {
  assert.equal(webLink('example.com/help'), 'https://example.com/help');
  for (const bad of ['javascript:alert(1)', 'not a site', 'data:text/html,x']) assert.equal(webLink(bad), null, bad);
  assert.equal(mailLink('a@example.com', 'Kündigung: X & Y', 'a\nb'), 'mailto:a@example.com?subject=K%C3%BCndigung%3A%20X%20%26%20Y&body=a%0D%0Ab');
  assert.equal(mailLink('a@example.com?bcc=x@example.com'), null);
});

test('what someone or something costs', () => {
  const members = [[1, 'Leni', 'person'], [2, 'Alex', 'person'], [3, 'Car', 'thing']].map(([id, name, kind]) => ({ id, name, kind, access: 'none' }) as Member);
  const contract = (monthly: number, memberIds: number[], more = {}) => ({ monthly, memberIds, status: 'active', direction: 'expense', ...more }) as Contract;
  const contracts = [contract(10, [1]), contract(40, [1, 2]), contract(60, [2, 3]), contract(80, [1, 2, 3]), contract(5, [1], { status: 'cancelled' }), contract(7, [1], { direction: 'income' })];
  const said = (id: number, list = contracts) => costOf(members[id - 1], list, members);
  assert.equal(said(1), 'Two contracts just for Leni, €10.00 and +€7.00 a month. Two shared contracts.');
  assert.equal(said(2), 'One contract just for Alex, €60.00 a month. Two shared contracts.');
  assert.equal(said(3), 'Two contracts, €140.00 a month.'); // never only a part
  assert.equal(said(1, [contract(40, [1, 2])]), 'One shared contract.');
  assert.equal(said(1, []), 'No contracts yet');
});

test('notes from the import read like normal notes', () => {
  const notes = 'Excess 250\n\nFrom the contracts app:\nCat surgery cover\nSince: 2024-01-01\nemail: a@example.com\nphone: 123\naddress: Street 1\n10115 Berlin\npolicy number: 4711\nTags: cat, vet\nPaperless documents: 12, 13';
  const c = { notes, since: null, contact: { phone: '999' } };
  const { shown, known } = splitNotes(c);
  assert.equal(shown, 'Excess 250\n\nCat surgery cover\nPhone: 123\nPolicy number: 4711'); // another phone number stays visible
  assert.deepEqual(known, { since: '2024-01-01', contact: { phone: '999', email: 'a@example.com', address: 'Street 1\n10115 Berlin' } });

  assert.equal(joinNotes(shown, c), notes); // nothing changed
  const saved = { ...c, notes: joinNotes('Excess 300', c) };
  assert.equal(saved.notes, 'Excess 300\n\nFrom the contracts app:\nSince: 2024-01-01\nemail: a@example.com\naddress: Street 1\n10115 Berlin\nTags: cat, vet\nPaperless documents: 12, 13');
  assert.deepEqual([splitNotes(saved).shown, splitNotes(saved).known], ['Excess 300', known]);
  assert.equal(splitNotes({ ...c, notes: joinNotes('', c) }).shown, '');

  assert.equal(splitNotes({ notes: 'Call: Monday\nSee https://example.com', since: null, contact: {} }).shown, 'Call: Monday\nSee https://example.com');
  assert.deepEqual(splitNotes({ notes: 'From the contracts app:\nTags: a\nSince: soon', since: null, contact: {} }), { shown: 'Since: soon', hidden: ['Tags: a'], known: { since: null, contact: {} } });

  const contract = { ...toInput({ ...emptyDraft('subscription'), name: 'Cat' }, '2027-03-02'), blocks: none, ...c } as Contract;
  const draft = toDraft(contract);
  assert.equal(toInput(draft, '2027-03-02', contract).notes, notes);
  assert.equal(toInput({ ...draft, notes: 'Excess 300' }, '2027-03-02', contract).notes, saved.notes);
});

test('what a contract has cost so far', () => {
  const c = { kind: 'subscription', direction: 'expense', monthly: 3, since: '2023-07-31', endsOn: null, prices: [] as Contract['prices'] } as Contract;
  assert.equal(costSoFar(c, '2026-12-31'), 123);
  assert.equal(costSoFar({ ...c, endsOn: '2024-07-31' }, '2026-12-31'), 36); // not after it ended
  const price = (monthly: number, until: string, frequency = 'monthly') => ({ id: 1, amount: frequency === 'yearly' ? monthly * 12 : monthly, frequency, monthly, until }) as Contract['prices'][number];
  const prices = [price(2, '2026-06-15'), price(1, '2024-07-01')];
  assert.equal(costSoFar({ ...c, prices }, '2026-12-31'), 12 * 1 + 23 * 2 + 6 * 3);
  assert.equal(costSoFar({ ...c, prices, endsOn: '2025-07-31' }, '2026-12-31'), 12 * 1 + 12 * 2); // the later price never applied
  assert.equal(costSoFar({ ...c, prices, since: '2026-08-01' }, '2026-12-31'), 4 * 3);
  const now = { ...c, amount: 3, frequency: 'monthly', prices } as Contract;
  assert.equal(pricesOf(now), '€3.00 now, €2.00 until June 2026, €1.00 until July 2024.');
  assert.equal(pricesOf({ ...now, prices: [price(2, '2026-06-15', 'yearly')] }), '€3.00 a month now, €24.00 a year until June 2026.');
  assert.equal(pricesOf({ ...now, amount: 36, frequency: 'yearly', prices: [price(2, '2026-06-15', 'yearly')] }), '€36.00 a year now, €24.00 a year until June 2026.');
  assert.equal(pricesOf({ ...now, prices: [price(3, '2026-09-01'), ...prices] }), '€3.00 now, €2.00 until June 2026, €1.00 until July 2024.');
  assert.equal(pricesOf({ ...now, prices: [price(3, '2026-09-01')] }), '');
  assert.equal(pricesOf({ ...now, amount: 0 }) + pricesOf({ ...now, prices: [] }), '');
  for (const none of [{ since: null }, { since: '2027-05-01' }, { direction: 'income' as const }, { kind: 'loan' as const }]) assert.equal(costSoFar({ ...c, ...none }, '2026-12-31'), 0);
});

test('a renewal that can no longer be stopped', () => {
  const c = { name: 'Gym', keep: false, remind: false, terms: { renewalMonths: 12 }, deadline: { cancelBy: '2028-02-20', endsOn: '2028-03-20', anyTime: false, overdue: false } } as Contract;
  const text = (date: string, type: 'renews' | 'ends' = 'renews') => eventMessage({ type, date, contractId: 1 }, c, '2027-03-02').text;
  assert.equal(text('2027-03-20'), 'It’s too late to cancel this time. The next chance is by 20 February 2028.');
  assert.equal(text('2027-03-20', 'ends'), text('2027-03-20'));
  assert.equal(text('2028-03-20'), 'Cancel by 20 February 2028, or it runs for another 12 months.');
});

test('how a contract stands, and how long is left', () => {
  const today = '2027-03-02';
  const badge = (more: object) => Object.values(badgeOf({ kind: 'subscription', status: 'active', keep: false, remind: false, terms: {}, deadline: null, ...more } as unknown as Contract, today)).join('|');
  const deadline = { cancelBy: '2027-08-02', endsOn: '2027-09-02', anyTime: false, overdue: false };
  assert.equal(badge({ deadline }), 'Active until 2 Sept 2027|');
  assert.equal(badge({}), 'Active|');
  assert.equal(badge({ terms: { termEnd: '2027-03-20' } }), 'Active until 20 Mar 2027|');
  assert.equal(badge({ deadline: { ...deadline, overdue: true } }), 'Check the end date|check');
  assert.equal(badge({ deadline: { ...deadline, overdue: true }, keep: true }), 'Active|'); // nobody wants to hear about it
  assert.equal(badge({ kind: 'loan', deadline: null }), 'Active|');
  assert.deepEqual([badge({ status: 'cancelled', endsOn: '2027-04-13' }), badge({ status: 'cancelled', endsOn: '2027-01-13' }), badge({ status: 'cancelled', endsOn: null })], ['Ends 13 Apr 2027|quiet', 'Ended 13 Jan 2027|quiet', 'Cancelled|quiet']);
  assert.deepEqual(['2027-10-02', '2027-05-01', '2027-04-02', '2027-03-03', today].map((by) => timeLeft(by, today)), ['7 months left', '60 days left', '31 days left', '1 day left', 'Today is the last day']);
});

test('contracts by company', () => {
  for (const same of ['Alba', ' ALBA ', 'Alba AG', 'Alba GmbH & Co. KG', 'alba  e.V.']) assert.equal(companyKey(same), 'alba', same);
  assert.equal(companyKey('AG'), 'ag');
  assert.equal(companyKey('Alba Bank'), 'alba bank');
  const contract = (company: string, monthly: number, more = {}) => ({ company, monthly, status: 'active', direction: 'expense', ...more }) as Contract;
  const found = byCompany([contract('Zeta', 5), contract('Alba AG', 10), contract('', 1), contract('Alba', 20), contract('alba', 99, { status: 'cancelled' }), contract('Alba', 7, { direction: 'income' })]);
  assert.deepEqual(found.map((x) => [x.name, x.contracts.length, moneyOf(x.contracts)]), [['Alba', 4, '€30.00 and +€7.00'], ['Zeta', 1, '€5.00']]);
  assert.deepEqual([moneyOf([contract('Alba', 7, { direction: 'income' })]), moneyOf([contract('Alba', 0)])], ['+€7.00', '']);
});

test('details of insurances and power', () => {
  const insurance = toInput({ ...emptyDraft('insurance'), name: 'Liability', covered: '10.000.000', deductible: '150' }, '2027-03-02');
  assert.deepEqual([insurance.category, insurance.insurance, insurance.home], ['Insurance', { covered: 10000000, deductible: 150 }, undefined]);
  assert.equal(toInput({ ...emptyDraft('insurance'), name: 'Liability' }, '2027-03-02').insurance, null);
  const power = toInput({ ...emptyDraft('home'), name: 'Power', usage: '2.900', unitPrice: '32,125', meter: ' 1EMH ' }, '2027-03-02');
  assert.deepEqual(power.home, { meter: '1EMH', usage: 2900, unitPrice: 32.125, basePrice: undefined, deposit: undefined });
  assert.equal(toInput({ ...emptyDraft('subscription'), name: 'Power', usage: '2900' }, '2027-03-02').home, undefined);
  assert.throws(() => toInput({ ...emptyDraft('home'), name: 'Power', usage: 'a lot' }, '2027-03-02'), /Usage/);

  const c = { amount: 84, status: 'active', home: { usage: 2900, unitPrice: 32.5 }, insurance: null } as Contract;
  const gap = (need: number, short: number, more = {}) => paymentGap({ ...c, energy: { need, short }, ...more });
  assert.deepEqual([gap(90.54, 78.48), gap(70, -168), gap(85, 12), gap(90.54, 78.48, { amount: 0 }), gap(90.54, 78.48, { status: 'cancelled' })], ['low', 'high', null, null, null]);
  assert.equal(detailsOf({ ...c, energy: { need: 90.54, short: 78.48 } }), ''); // a payment that does not fit has more to say
  assert.equal(detailsOf({ ...c, energy: { need: 85, short: 12 } }), 'Your 2,900 kWh a year cost about €85 a month, so your payments fit.');
  assert.equal(detailsOf({ ...c, energy: null }) + detailsOf({ ...c, amount: 0, energy: { need: 85, short: 1020 } }), '');
  assert.equal(detailsOf({ ...c, energy: null, insurance: { covered: 65000 } }), 'Covers up to €65,000.');
  assert.match(detailsOf({ ...c, energy: null, insurance: { covered: 12500, deductible: 99.5 } }), /€12,500\b.*€99\.50/); // as entered, not rounded
});

test('several insurances in one contract', () => {
  const plain = (value: unknown) => JSON.parse(JSON.stringify(value));
  const single = { ...emptyDraft('insurance'), name: 'All-round', covered: '65.000', deductible: '150' };
  const two = { ...single, ...addBlock(single) };
  // What was there becomes the first one
  assert.deepEqual([two.covered, two.deductible, two.blocks.map((b) => b.covered)], ['', '', ['65.000', '']]);
  assert.deepEqual({ ...two, ...removeBlock(two, 1) }, single); // and back, if it was a slip
  assert.throws(() => toInput(two, '2027-03-02'), /give each insurance a name/);
  const named = { ...two, blocks: [{ ...two.blocks[0], name: ' Contents ', amount: '12,50' }, two.blocks[1]] };
  assert.equal({ ...named, ...removeBlock(named, 1) }.blocks.length, 1); // it has a name by now, which must not get lost
  assert.deepEqual([removeBlock({ ...named, blocks: [named.blocks[0]] }, 0)], [{ blocks: [], covered: '', deductible: '' }]);
  const input = toInput(named, '2027-03-02');
  assert.deepEqual([plain(input.blocks), input.insurance], [[{ name: 'Contents', covered: 65000, deductible: 150, amount: 12.5 }], null]); // the empty one is left out
  assert.throws(() => toInput({ ...named, blocks: [{ ...named.blocks[0], covered: 'a lot' }] }, '2027-03-02'), /Contents, Covers up to: “a lot”/);

  const stored = { ...plain(input), terms: {}, blocks: [{ name: 'Contents', reference: 'A-1', covered: 65000, deductible: 99.5, amount: 1200, note: 'Not the bike' }, { name: 'Glass' }] } as Contract;
  const sent = (from: Contract, more: object) => plain(toInput({ ...toDraft(from), ...more }, '2027-03-02', from));
  assert.deepEqual(sent(stored, {}).blocks, stored.blocks); // saving without changes
  assert.deepEqual(sent(stored, { blocks: [] }).blocks, []);
  // As with the other details: another kind leaves them stored, and coming back says nothing about them
  assert.equal('blocks' in sent(stored, { kind: 'subscription' }), false);
  const wrong = { ...stored, kind: 'subscription', blocks: [] } as Contract;
  const back = sent(wrong, { kind: 'insurance' });
  assert.deepEqual(['blocks' in back, 'insurance' in back], [false, false]);
  assert.deepEqual(sent(wrong, { kind: 'insurance', covered: '5' }).blocks, []); // never both
});

test('picking the wrong type by mistake loses nothing', () => {
  const terms: Terms = { termEnd: '2027-12-31', noticeValue: 1, noticeUnit: 'months', renewalMonths: 12 };
  const c = { ...toInput({ ...emptyDraft('home'), name: 'Power', meter: '1EMH' }, '2027-03-02'), blocks: none, terms } as Contract;
  /** What a change from the form really sends. */
  const sent = (from: Contract, more: object) => JSON.parse(JSON.stringify(toInput({ ...toDraft(from), ...more }, '2027-03-02', from)));
  const has = (body: object) => ['terms', 'loan', 'saving', 'insurance', 'home'].filter((key) => key in body);
  assert.deepEqual(has(sent(c, { kind: 'subscription' })), ['terms']);
  assert.deepEqual(has(sent(c, { kind: 'loan' })), []); // the terms stay as well
  // And back: the form cannot show what is stored, so empty fields do not mean "delete it"
  const wrong = { ...c, kind: 'subscription', home: null } as Contract;
  assert.deepEqual(has(sent(wrong, { kind: 'home' })), ['terms']);
  assert.deepEqual(has(sent(wrong, { kind: 'saving' })), []);
  assert.deepEqual(sent(wrong, { kind: 'home', meter: '2EMH' }).home, { meter: '2EMH' });
  // Emptied on purpose
  assert.equal(sent(c, { meter: '' }).home, null);
  assert.deepEqual(sent({ ...c, kind: 'saving', saving: { payoutType: 'once', expected: 5 } } as Contract, { expected: '' }).saving, { payoutType: 'once' });
});

test('what brings in money has a plus and asks nothing', () => {
  const job = { ...toInput({ ...emptyDraft('income'), name: 'Job', amount: '2.450' }, '2027-03-02'), status: 'active', direction: 'income', monthly: 2450, prices: [{ id: 1, amount: 2300, monthly: 2300, frequency: 'monthly', until: '2026-03-01' }] } as unknown as Contract;
  assert.deepEqual([cost(job), isKept(job), isKept({ ...job, remind: true })], ['+€2,450.00 a month', true, false]);
  assert.equal(pricesOf(job), '€2,450.00 now, €2,300.00 until March 2026.');
  // For a limited time
  const until = (termEnd: string, more = {}) => ({ ...job, terms: { termEnd, renewalMonths: 0 }, deadline: { cancelBy: null, endsOn: null, anyTime: true, overdue: false }, ...more }) as Contract;
  assert.deepEqual([when(until('2027-06-30'), '2027-06-15'), when(until('2027-06-30', { kind: 'subscription' }), '2027-06-15')], ['until 30 June', 'any time']);
  const over = until('2027-06-30', { deadline: { cancelBy: null, endsOn: '2027-06-30', anyTime: false, overdue: true } });
  assert.deepEqual([isKept(over), when(over, '2027-07-15'), isKept({ ...over, keep: true })], [false, 'check end date', true]);
  assert.throws(() => toInput({ ...emptyDraft('income'), name: 'Job', amount: 'much' }, '2027-03-02'), /^Error: Amount/);
});

test('how far a loan is, and how savings do', () => {
  assert.equal(progressOf({ left: 196000, paid: 104000, share: 0.3467 }), '34% paid back, €196,000 to go.');
  assert.equal(progressOf({ left: 40, paid: 9960, share: 0.996 }), '99% paid back, €40 to go.');
  assert.equal(progressOf({ left: 0, paid: 10000, share: 1 }), 'All paid back.');
  const growth = { worth: 21040, on: '2027-01-02', paidIn: 18120, since: '2014-06-02', rate: 2.1, lately: 2.6 };
  const say = (more: object) => growthOf({ growth: { ...growth, ...more } } as Contract);
  assert.equal(say({}), 'Worth €21,040 in January 2027, €2,920 more than you paid in. That’s 2.1% interest a year since June 2014. Since the statement before: 2.6% a year.');
  assert.equal(say({ worth: 18000, rate: -0.1, lately: null }), 'Worth €18,000 in January 2027, €120 less than you paid in. That’s -0.1% interest a year since June 2014.');
  assert.equal(say({ paidIn: null, rate: null, lately: null }), 'Worth €21,040 in January 2027.');
  assert.equal(growthOf({ growth: null } as Contract), '');
});
