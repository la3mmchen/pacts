import assert from 'node:assert/strict';
import { test } from 'node:test';
import { byCompany, companyKey } from '../src/companies.ts';
import { costOf, costSoFar, facts, mailLink, webLink } from '../src/copy.ts';
import { emptyDraft, parseNumber, toDraft, toInput } from '../src/draft.ts';
import { splitNotes } from '../src/notes.ts';
import type { Contract, Member, Terms } from '../src/types.ts';

test('numbers as people type them', () => {
  for (const [text, value] of [['12.50', 12.5], ['12,50', 12.5], ['1.200,50', 1200.5], ['1,200.50', 1200.5], ['300.000', 300000], ['1,200', 1200], ['1.200.000', 1200000], ['1.9 %', 1.9], ['0.125', 0.125], ['€ 54', 54], ['', undefined]] as const)
    assert.equal(parseNumber(text, 'Cost'), value, text);
  assert.equal(parseNumber('1,875', 'Rate', true), 1.875);
  assert.throws(() => parseNumber('abc', 'Cost'));
  assert.throws(() => parseNumber('-5', 'Cost'));
});

test('a form becomes a contract', () => {
  const d = { ...emptyDraft('running'), name: 'Magazine', cancel: 'term' as const, termEnd: '2027-06-30' };
  assert.deepEqual(toInput(d, '2027-03-02').terms, { termEnd: '2027-06-30', noticeValue: 1, noticeUnit: 'months', renewalMonths: 0 });
  assert.equal(toInput({ ...d, noticeValue: '' }, '2027-03-02').terms.noticeValue, 0);
  assert.throws(() => toInput({ ...d, termEnd: '' }, '2027-03-02'), /term ends/);
  assert.throws(() => toInput({ ...emptyDraft('loan'), name: 'Car', principal: '9000' }, '2027-03-02'), /A loan needs/);
  assert.equal(toInput({ ...emptyDraft('saving'), name: 'Pension', paidIn: '500' }, '2027-03-02').saving?.paidInDate, '2027-03-02');
});

test('saving without changes keeps every value', () => {
  const marked = { ...toInput({ ...emptyDraft('running'), name: 'Old' }, '2027-03-02'), remind: true, terms: { termEnd: '2027-06-30' }, since: '2020-01-01', contact: { email: 'a@example.com' } } as Contract;
  const again = toInput(toDraft(marked), '2027-03-02', marked);
  assert.deepEqual([again.remind, again.terms.noticeValue, again.since, again.contact], [true, undefined, '2020-01-01', { email: 'a@example.com' }]); // no made-up notice
  const all: Terms[] = [{}, { renewalMonths: 12 }, { termEnd: '2027-06-30' }, { noticeTo: 'any-time', termEnd: '2027-06-30' }, { noticeTo: 'quarter-end', noticeValue: 6, noticeUnit: 'weeks' }];
  for (const terms of all) {
    const c = { ...toInput({ ...emptyDraft('running'), name: 'Old' }, '2027-03-02'), amount: 83.333, terms } as Contract;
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
  assert.equal(said(1), 'Two contracts just for Leni, €10.00 a month. Two shared contracts.');
  assert.equal(said(2), 'One contract just for Alex, €60.00 a month. Two shared contracts.');
  assert.equal(said(3), 'Two contracts, €140.00 a month.'); // never only a part
  assert.equal(said(1, [contract(40, [1, 2])]), 'One shared contract.');
  assert.equal(said(1, []), 'No contracts yet');
});

test('notes from the import are tidied up for showing', () => {
  const notes = 'Excess 250\n\nFrom the contracts app:\nCat surgery cover\nSince: 2024-01-01\nemail: a@example.com\nphone: 123\naddress: Street 1\n10115 Berlin\npolicy number: 4711\nPaperless documents: 12, 13';
  const c = { notes, since: '2024-01-01', contact: { email: 'a@example.com', phone: '999', address: 'Street 1\n10115 Berlin' } };
  assert.deepEqual(splitNotes(c, true), { own: 'Excess 250', text: 'Cat surgery cover', rows: [['Phone', '123'], ['Policy number', '4711']] }); // another phone number stays visible
  assert.equal(splitNotes(c, false).rows.at(-1)![0], 'Paperless documents');
  assert.deepEqual(splitNotes({ notes: 'Call: Monday\nSee https://example.com', since: null, contact: {} }, true), { own: 'Call: Monday\nSee https://example.com', text: '', rows: [] });
  assert.deepEqual(splitNotes({ notes: 'From the contracts app:\nTags: a', since: null, contact: {} }, true), { own: '', text: '', rows: [['Tags', 'a']] });
});

test('what a contract has cost so far', () => {
  const c = { kind: 'running', direction: 'expense', monthly: 3, since: '2023-07-31', endsOn: null } as Contract;
  assert.equal(costSoFar(c, '2026-12-31'), 123);
  assert.equal(costSoFar({ ...c, endsOn: '2024-07-31' }, '2026-12-31'), 36); // not after it ended
  for (const none of [{ since: null }, { since: '2027-05-01' }, { direction: 'income' as const }, { kind: 'loan' as const }]) assert.equal(costSoFar({ ...c, ...none }, '2026-12-31'), 0);
  assert.equal(facts({ company: '', amount: 0, memberIds: [] } as unknown as Contract, []), '');
});

test('contracts by company', () => {
  for (const same of ['Alba', ' ALBA ', 'Alba AG', 'Alba GmbH & Co. KG', 'alba  e.V.']) assert.equal(companyKey(same), 'alba', same);
  assert.equal(companyKey('AG'), 'ag');
  assert.equal(companyKey('Alba Bank'), 'alba bank');
  const contract = (company: string, monthly: number, more = {}) => ({ company, monthly, status: 'active', direction: 'expense', ...more }) as Contract;
  const found = byCompany([contract('Zeta', 5), contract('Alba AG', 10), contract('', 1), contract('Alba', 20), contract('alba', 99, { status: 'cancelled' }), contract('Alba', 7, { direction: 'income' })]);
  assert.deepEqual(found.map((x) => [x.name, x.contracts.length, x.monthly]), [['Alba', 4, 30], ['Zeta', 1, 5]]);
});
