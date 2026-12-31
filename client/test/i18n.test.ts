import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';
import { costOf, eventMessage, euro, monthYear, shortDate } from '../src/copy.ts';
import { emptyDraft, toDraft, toInput } from '../src/draft.ts';
import { de, errors } from '../src/i18n/de.ts';
import { en } from '../src/i18n/en.ts';
import { serverMessage, setLanguage } from '../src/i18n/index.ts';
import { joinNotes, splitNotes } from '../src/notes.ts';
import type { Contract, Member } from '../src/types.ts';

afterEach(() => setLanguage('en'));

test('every message of the API has a German text', () => {
  const api = new URL('../../api/src/', import.meta.url);
  const said = readdirSync(api).flatMap((file) => [...readFileSync(new URL(file, api), 'utf8').matchAll(/HttpError\(\d+, '([^']+)'\)|guarded\(req, res, '([^']+)'/g)].map((m) => m[1] ?? m[2]));
  assert.ok(said.length > 20);
  assert.deepEqual(said.filter((message) => !errors[message]), []);
  setLanguage('de');
  assert.equal(serverMessage('Too many attempts. Try again in 12 minutes.'), 'Zu viele Versuche. Bitte warte 12 Minuten.');
  assert.match(serverMessage('name: Too small'), /nicht geklappt/);
});

test('no English text was left in the German file', () => {
  const same: string[] = [];
  const walk = (a: any, b: any, path: string) => {
    if (typeof a === 'string') { if (a === b) same.push(path); } else if (typeof a === 'object') for (const key of Object.keys(a)) walk(a[key], b[key], `${path}.${key}`);
  };
  walk(en, de, '');
  assert.deepEqual(same, ['.task.done.cancel', '.fields.name', '.fields.contact.website', '.household.person']);
});

test('German dates, amounts and sentences', () => {
  setLanguage('de');
  assert.equal(shortDate('2028-03-14', '2027-03-02'), '14. März 2028');
  assert.equal(monthYear('2027-03-14'), 'März 2027');
  assert.equal(euro(1250).replace(/\s/g, ' '), '1.250,00 €');
  const c = { id: 1, name: 'Handy', status: 'active', direction: 'expense', monthly: 10, memberIds: [1], terms: { renewalMonths: 12 } } as unknown as Contract;
  assert.equal(eventMessage({ type: 'deadline', date: '2027-04-14', contractId: 1 }, c, '2027-03-02').text, 'Entscheide dich bis zum 14. April, sonst läuft der Vertrag weitere 12 Monate. Wir fragen dich einen Monat vorher.');
  const leni = { id: 1, name: 'Leni', kind: 'person' } as Member;
  assert.equal(costOf(leni, [c], [leni]).replace(/\s/g, ' '), 'Ein Vertrag nur für Leni, 10,00 € im Monat.');
});

test('German sentences for prices and kept contracts', () => {
  setLanguage('de');
  assert.equal(de.contract.prices('54 €', [['49 €', 'März 2026'], ['45 €', 'Januar 2025']]), 'Jetzt 54 €, bis März 2026 49 €, bis Januar 2025 45 €.');
  assert.deepEqual([1, 3, 12].map(de.tiredPage.kept), ['Nicht in der Liste: ein Vertrag, den du behältst.', 'Nicht in der Liste: drei Verträge, die du behältst.', 'Nicht in der Liste: 12 Verträge, die du behältst.']);
});

test('switching the language does not rewrite notes nobody touched', () => {
  const c = { notes: 'From the contracts app:\nContract ID: 123\nTags: a', since: null, contact: {} };
  setLanguage('de');
  const { shown } = splitNotes(c);
  assert.equal(shown, 'Vertrags-ID: 123');
  setLanguage('en');
  assert.equal(joinNotes(shown, c), c.notes);
  assert.equal(joinNotes('Contract ID: 123', c), c.notes);
  assert.equal(joinNotes('Vertrags-ID: 124', c), 'Vertrags-ID: 124\n\nFrom the contracts app:\nTags: a');
});

test('numbers survive the German form', () => {
  setLanguage('de');
  for (const amount of [12.5, 83.333, 0.125, 1200, 300000, 1234.56]) {
    const c = { ...toInput({ ...emptyDraft('subscription'), name: 'X' }, '2027-03-02'), amount } as Contract;
    assert.equal(toInput(toDraft(c), '2027-03-02', c).amount, amount);
  }
});
