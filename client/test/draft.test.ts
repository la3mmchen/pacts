import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyDraft, parseNumber, toInput } from '../src/draft.ts';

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
  assert.throws(() => toInput({ ...d, termEnd: '' }, '2027-03-02'), /term ends/);
  assert.throws(() => toInput({ ...emptyDraft('loan'), name: 'Car', principal: '9000' }, '2027-03-02'), /A loan needs/);
  assert.equal(toInput({ ...emptyDraft('saving'), name: 'Pension', paidIn: '500' }, '2027-03-02').saving?.paidInDate, '2027-03-02');
});
