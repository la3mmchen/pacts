import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setLanguage } from '../src/i18n/index.ts';
import { find, fold, typos } from '../src/search.ts';
import type { Contract, Event, Member } from '../src/types.ts';

const members = [{ id: 1, name: 'Lena', kind: 'person' }, { id: 2, name: 'Jörg', kind: 'person' }] as Member[];
let id = 0;
const contract = (name: string, more: object = {}) => ({
  id: ++id, name, company: '', reference: '', category: 'Other', kind: 'subscription', notes: '', contact: {}, blocks: [], home: null, saving: null, loan: null, since: null, terms: {}, deadline: null, payoff: null,
  amount: 10, monthly: 10, direction: 'expense', status: 'active', endsOn: null, memberIds: [], ...more,
}) as unknown as Contract;
const contracts = [
  contract('Red M', { company: 'Vodafone', category: 'Phone & Internet', monthly: 55, amount: 55, memberIds: [1], reference: 'FW-204418', since: '2019-05-01' }),
  contract('Disney Plus', { company: 'Disney', category: 'Leisure', monthly: 9, deadline: { anyTime: true, cancelBy: null, endsOn: null, overdue: false } }),
  contract('Grüne Energie', { company: 'Stadtwerke München', category: 'Home', kind: 'home', monthly: 84, home: { meter: '1EMH0042' }, notes: 'The meter is in the cellar, behind the old shelf on the left side', deadline: { cancelBy: '2027-05-31', endsOn: '2027-06-30', anyTime: false, overdue: false } }),
  contract('Kasko', { company: 'Alba', category: 'Insurance', kind: 'insurance', monthly: 50, memberIds: [2], since: '2024-01-01' }),
  contract('Old gym', { company: 'Kletterhalle', category: 'Leisure', status: 'cancelled', endsOn: '2026-12-31', monthly: 45 }),
  contract('Mystery', { amount: 0, monthly: 0, revisit: true }),
  contract('Mortgage', { company: 'Alba Bank', category: 'Money', kind: 'loan', monthly: 1180, payoff: '2045-01-01', loan: { start: '2017-11-01' } }),
];
const events = [{ contractId: 4, date: '2028-01-01', type: 'payment' }] as Event[];
const look = (query: string) => find(query, { contracts, members, events, today: '2026-12-31' });
const names = (query: string) => look(query).hits.map((h) => h.contract.name);

test('finds what is written there, best match first', () => {
  assert.deepEqual(names('disney'), ['Disney Plus']);
  assert.deepEqual(names('voda'), ['Red M']);
  assert.deepEqual(names('alba'), ['Mortgage', 'Kasko']);
  assert.deepEqual(names('alba kasko'), ['Kasko']); // every word has to fit
  assert.deepEqual(names('lena'), ['Red M']);
  assert.deepEqual(names('my contracts with Alba'), ['Mortgage', 'Kasko']);
  assert.deepEqual(names('fw204418'), ['Red M']);
  assert.deepEqual(names('204 418'), ['Red M']); // typed in groups, like on a letter
  assert.deepEqual(names('1emh'), ['Grüne Energie']);
  assert.deepEqual([names(''), names('  '), names('my contracts'), names('?!')], [[], [], [], []]);
});

test('says why, if the name does not tell', () => {
  assert.equal(look('lena').hits[0].why, 'for Lena');
  assert.equal(look('fw204418').hits[0].why, 'FW-204418');
  assert.equal(look('cellar').hits[0].why, '…is in the cellar, behind the old shelf…');
  assert.equal(look('disney').hits[0].why, '');
});

test('finds an insurance inside a contract', () => {
  const blocks = [{ name: 'Haftpflicht', reference: 'RS-7741-1' }, { name: 'Fahrrad', note: 'Only if it was locked. Keep the receipt.' }];
  const all = [contract('All-round cover', { kind: 'insurance', category: 'Insurance', notes: 'Ask Tom', blocks }), contract('Kasko', { kind: 'insurance', category: 'Insurance' })];
  const hits = (query: string) => find(query, { contracts: all, members, events, today: '2026-12-31' }).hits.map((h) => [h.contract.name, h.why]);
  assert.deepEqual(hits('haftpflicht'), [['All-round cover', 'Haftpflicht']]); // and not every insurance
  assert.deepEqual(hits('rs77411'), [['All-round cover', 'RS-7741-1']]);
  assert.deepEqual(hits('receipt'), [['All-round cover', '…locked. Keep the receipt.']]);
  assert.deepEqual(hits('ask tom'), [['All-round cover', 'Ask Tom · Only if…']]);
});

test('imported notes: only what the app shows', () => {
  const imported = [contract('Cat food', { notes: 'Every second week\n\nFrom the contracts app:\nTags: pets, monthly\nPaperless documents: 12\nphone: 0800 123456\nContract ID: K-77' })];
  const hits = (query: string) => find(query, { contracts: imported, members, events, today: '2026-12-31' }).hits.map((h) => h.why);
  for (const query of ['app', 'tags', 'pets', 'paperless']) assert.deepEqual(hits(query), [], query);
  assert.deepEqual(hits('second'), ['Every second week Contract ID: K-77']);
  assert.equal(hits('k-77').length, 1);
  assert.deepEqual(hits('0800'), ['0800 123456']); // a phone number like any other
});

test('umlauts and typos', () => {
  assert.equal(fold('Müll'), fold('Muell'));
  for (const query of ['munchen', 'muenchen', 'MÜNCHEN', 'gruene', 'joerg', 'Jorg']) assert.equal(names(query).length, 1, query);
  assert.deepEqual([typos('vodafone', 'vodafnoe', 2), typos('alba', 'alma', 1), typos('abc', 'xyz', 1) > 1, typos('a', 'abcdef', 2)], [1, 1, true, 3]);
  assert.deepEqual(names('vodafnoe'), ['Red M']);
  assert.deepEqual(names('disnay'), ['Disney Plus']);
  assert.deepEqual(look('disnay').understood, ['Nothing exactly like that, but this is close']);
  assert.deepEqual(names('xyzzy'), []);
});

test('what people call things, in both languages', () => {
  assert.deepEqual(names('handy'), ['Red M']);
  assert.deepEqual(names('strom'), ['Grüne Energie']);
  assert.deepEqual(names('stromvertrag'), ['Grüne Energie']);
  assert.deepEqual(names('versicherung'), ['Kasko']);
  assert.deepEqual(names('darlehen'), ['Mortgage']);
  assert.equal(look('handy').hits[0].why, 'Phone & Internet');
});

test('amounts', () => {
  assert.deepEqual(names('over 50'), ['Mortgage', 'Grüne Energie', 'Red M']);
  for (const query of ['over 50 €', '> 50', '>50€', 'more than 50 euros', 'über 50', 'mehr als 50 € im Monat', 'Verträge über 50 Euro', 'over 600 a year', 'über 600 € im Jahr']) assert.deepEqual(names(query), names('over 50'), query);
  assert.deepEqual(names('unter 10'), ['Disney Plus']); // without a cost is not cheap, just unknown
  assert.deepEqual(names('alba over 100'), ['Mortgage']);
  assert.deepEqual(names('over 10 under 60'), ['Red M', 'Kasko']);
  for (const query of ['come back', 'come back soon', 'vorgemerkt', 'Vorgemerkte', 'nochmal anschauen']) assert.deepEqual(names(query), ['Mystery'], query);
  assert.deepEqual(look('over 50').understood, ['More than €50 a month']);
  assert.deepEqual(look('over 600 a year').understood, ['More than €600 a year']);
  assert.deepEqual(names('over 1.000'), ['Mortgage']);
});

test('dates and states', () => {
  assert.deepEqual(names('ends 2027'), ['Grüne Energie']);
  assert.deepEqual(names('endet nächstes Jahr'), ['Grüne Energie']);
  assert.deepEqual(names('ends this year'), ['Old gym']);
  assert.deepEqual(names('until 2045'), ['Mortgage']);
  assert.deepEqual(names('since 2019'), ['Red M']);
  assert.deepEqual(names('seit 2017'), ['Mortgage']);
  assert.deepEqual(names('2028'), ['Kasko']); // the next payment
  assert.deepEqual(names('this month'), ['Old gym']);
  assert.deepEqual(look('this month').understood, ['Something in December 2026']);
  assert.deepEqual(names('cancelled'), ['Old gym']);
  assert.deepEqual(names('gekündigt'), ['Old gym']);
  assert.deepEqual(names('jederzeit kündbar'), ['Disney Plus']);
  assert.deepEqual(names('ohne Kosten'), ['Mystery']);
  assert.deepEqual(names('no date'), ['Red M', 'Kasko', 'Mystery']);
});

test('pages, too', () => {
  assert.deepEqual(look('house').pages, [{ to: '/household', name: 'Household' }]);
  assert.deepEqual(look('ho').pages, []);
  assert.deepEqual(look('all contracts').pages, [{ to: '/contracts', name: 'All contracts' }]);
  assert.deepEqual(names('in'), ['Red M', 'Kasko']); // on the way to "internet" or "insurance"
  setLanguage('de');
  assert.deepEqual(look('alle verträge').pages, [{ to: '/contracts', name: 'Alle Verträge' }]);
  assert.deepEqual(look('überblick').pages, [{ to: '/overview', name: 'Überblick' }]);
  assert.deepEqual(look('über 50').understood, ['Mehr als 50\u00a0€ im Monat']);
  assert.deepEqual(look('ends 2027').understood, ['Endet: 2027']);
  setLanguage('en');
});
