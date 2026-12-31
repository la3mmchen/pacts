import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mailLink, webLink } from '../src/copy.ts';
import { emptyDraft, parseNumber, toDraft, toInput } from '../src/draft.ts';
import type { Contract, Terms } from '../src/types.ts';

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
