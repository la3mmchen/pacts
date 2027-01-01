import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changesOf } from '../src/changes.ts';
import { openDb } from '../src/db.ts';
import { fillIn, importContracts } from '../src/import-contracts.ts';
import { eventsOf, viewOf } from '../src/overview.ts';
import { createStore } from '../src/store.ts';

const base = { contactInfo: {}, startDate: '2024-01-01', endDate: null, currency: 'EUR', frequency: 'monthly', status: 'active', category: 'other', tags: [], notes: '' };
const backup = () => ({
  metadata: { exportType: 'json-backup' },
  contracts: [
    { ...base, id: 'a', contractId: 'KFZ-1', reference: 'V-99', name: 'Kfz', company: 'Alba', amount: 738, frequency: 'yearly', category: 'insurance', familyMember: 'lena', coveredPersons: ['Tom'],
      terms: { termEnd: '2027-12-31', noticeValue: 1, noticeUnit: 'months', renewalMonths: 12 }, notes: 'Mine', contactInfo: { email: 'a@example.com' }, customFields: { Plate: 'B-XY 1' }, connections: ['CARD-1'], documents: [{ documentId: 12 }] },
    { ...base, id: 'b', contractId: 'CARD-1', name: 'Card', company: 'Bank', amount: 20, currency: 'USD', familyMember: 'Familie' },
    { ...base, id: 'c', contractId: 'OLD-1', name: 'Old gym', company: 'Gym', amount: 30, status: 'cancelled', endDate: '2025-06-30' },
    { ...base, id: 'd', contractId: 'RENTE', name: 'Rente', company: 'Alba', amount: 100, needs: ['retirement'], familyMember: 'Mia' },
    { ...base, id: 'e', contractId: 'SOLAR', name: 'Solar', company: 'Grid', amount: 50, direction: 'income', category: 'utilities' },
    { ...base, id: 'f', contractId: 'LOAN', name: 'Autokredit', company: 'Bank', draft: true },
  ],
});
function setUp() {
  const db = openDb(null);
  const store = createStore(db);
  store.addMember('Lena', 'person');
  store.addMember('Flat', 'thing');
  return { db, store };
}

test('a trial run changes nothing', () => {
  const { db, store } = setUp();
  const report = importContracts(db, backup(), false);
  assert.deepEqual([report.added, report.ended, report.skipped, report.newPeople], [6, 1, 0, ['Tom', 'Mia']]);
  assert.equal(store.contracts().length, 0);
  assert.equal(store.members().length, 2);
});

test('contracts arrive with everything Pacts can hold', () => {
  const { db, store } = setUp();
  const source = backup();
  const report = importContracts(db, source, true);
  assert.deepEqual(source, backup()); // the source stays as it was
  const get = (name: string) => store.contracts().find((c) => c.name === name)!;
  const people = (name: string) => store.members().filter((m) => get(name).memberIds.includes(m.id)).map((m) => m.name);

  const car = get('Kfz');
  assert.deepEqual([car.amount, car.frequency, car.category, car.reference, car.remind], [738, 'yearly', 'Insurance', 'V-99', false]);
  assert.deepEqual(car.terms, { termEnd: '2027-12-31', noticeValue: 1, noticeUnit: 'months', renewalMonths: 12 });
  assert.deepEqual(people('Kfz'), ['Lena', 'Tom']);
  for (const part of ['Mine', 'KFZ-1', 'B-XY 1', 'Belongs with: Card']) assert.ok(car.notes.includes(part), part);

  assert.deepEqual(store.documentIds(car.id), [12]);
  assert.deepEqual([car.contact, car.since], [{ email: 'a@example.com' }, '2024-01-01']);
  assert.doesNotMatch(car.notes, /a@example\.com|Since/); // not twice

  assert.equal(get('Card').amount, 0); // never passes off dollars as euros
  assert.match(get('Card').notes, /20 USD/);
  assert.deepEqual(people('Card'), ['Lena', 'Tom', 'Mia']); // "Familie" is everyone, but not the flat
  assert.deepEqual([get('Old gym').status, get('Old gym').endsOn], ['cancelled', '2025-06-30']);
  assert.deepEqual([get('Rente').kind, get('Rente').category], ['saving', 'Retirement']);
  assert.deepEqual([get('Solar').kind, get('Solar').direction, get('Solar').guessed, get('Rente').guessed], ['income', 'income', false, true]); // the old app said so
  assert.match(report.check.find((c) => c.name === 'Autokredit')!.what.join(), /no cost.*draft.*loan/);
});

test('a negative amount is income', () => {
  const { db, store } = setUp();
  const contracts = [{ ...base, id: 'a', contractId: 'JOB', name: 'Mini job', amount: -520 }, { ...base, id: 'b', contractId: 'RENT', name: 'Rent', amount: -900, direction: 'income' }, { ...base, id: 'c', contractId: 'GYM', name: 'Gym', amount: 30 }];
  importContracts(db, { metadata: { exportType: 'json-backup' }, contracts }, true);
  assert.deepEqual(store.contracts().map((c) => [c.name, c.kind, c.direction, c.amount]), [['Mini job', 'income', 'income', 520], ['Rent', 'income', 'income', 900], ['Gym', 'subscription', 'expense', 30]]);
});

test('an import is one line in the list of changes, and filling in later another', () => {
  const { db, store } = setUp();
  const lines = () => changesOf(store.changes(), 1).map((c) => [c.by, c.action, ...c.parts, c.contracts.length].join(' '));
  importContracts(db, backup(), true);
  assert.deepEqual(lines(), [' added 6']); // not that one was cancelled, which was long ago
  db.exec("UPDATE contracts SET contact = '{}', since = NULL; UPDATE changes SET at = datetime(at, '-1 day')");
  fillIn(db, backup(), true);
  assert.deepEqual(lines(), [' changed 6', ' added 6']);
});

test('importing again skips what is there and keeps changes made in Pacts', () => {
  const { db, store } = setUp();
  importContracts(db, backup(), true);
  const { id, status: _s, endsOn: _e, ...card } = store.contracts().find((c) => c.name === 'Card')!;
  store.updateContract(id, { ...card, amount: 18 }, '2027-03-02');
  const more: { contracts: object[] } = backup();
  more.contracts.push({ ...base, id: 'g', contractId: 'NEW', name: 'New one', company: '', amount: 1 });
  const report = importContracts(db, more, true);
  assert.deepEqual([report.added, report.skipped], [1, 6]);
  assert.equal(store.contracts().length, 7);
  assert.equal(store.contract(id).amount, 18);
});

test('one unreadable contract stops the whole import', () => {
  const { db, store } = setUp();
  const broken = backup() as any;
  broken.contracts[5].amount = 'a lot';
  assert.throws(() => importContracts(db, broken, true), /Contract 6 cannot be read \(amount\)/);
  assert.throws(() => importContracts(db, { hello: 1 }, true));
  assert.equal(store.contracts().length, 0);
});

test('an ended contract can be brought back', () => {
  const { db, store } = setUp();
  importContracts(db, backup(), true);
  const { id } = store.contracts().find((c) => c.name === 'Old gym')!;
  store.undo(id);
  assert.equal(store.contract(id).status, 'active');
});

test('filling in only adds what is empty', () => {
  const { db, store } = setUp();
  importContracts(db, backup(), true);
  // Like an import by the first version, which had no place for these
  db.exec("UPDATE contracts SET contact = '{}', since = NULL");
  const get = (name: string) => store.contracts().find((c) => c.name === name)!;
  store.updateContract(get('Kfz').id, { ...get('Kfz'), contact: { email: 'mine@example.com' }, terms: { termEnd: '2028-06-30', noticeValue: 2, noticeUnit: 'months' } }, '2027-03-02');
  store.updateContract(get('Solar').id, { ...get('Solar'), terms: { termEnd: '2029-01-31' } }, '2027-03-02');

  const now: any = backup(); // meanwhile, more was confirmed in the old app
  now.contracts[0].contactInfo = { email: 'a@example.com', phone: '123' };
  Object.assign(now.contracts[1], { terms: { termEnd: '2027-09-30', noticeValue: 3, noticeUnit: 'months', renewalMonths: 12 }, optimizable: true });
  now.contracts[4].terms = { termEnd: '2027-05-31', noticeValue: 1, noticeUnit: 'months' };
  now.contracts.push({ ...base, id: 'new', contractId: 'NEW', name: 'New one' });

  const before = store.contracts();
  const trial = fillIn(db, now, false);
  assert.deepEqual(store.contracts(), before);
  assert.deepEqual(fillIn(db, now, true), trial);
  assert.equal(trial.notHere, 1);
  assert.equal(store.contracts().length, before.length);

  assert.deepEqual(get('Kfz').contact, { email: 'mine@example.com', phone: '123' });
  assert.deepEqual(get('Kfz').terms, { termEnd: '2028-06-30', noticeValue: 2, noticeUnit: 'months' });
  assert.equal(get('Kfz').since, '2024-01-01');
  assert.deepEqual([get('Card').terms.termEnd, get('Card').terms.noticeValue, get('Card').remind], ['2027-09-30', 3, true]);
  assert.deepEqual(get('Solar').terms, { termEnd: '2029-01-31', noticeValue: 1, noticeUnit: 'months' }); // the date entered here stays
  assert.equal(get('Old gym').status, 'cancelled');
  assert.deepEqual(get('Kfz').memberIds, before.find((c) => c.name === 'Kfz')!.memberIds);
  assert.equal(fillIn(db, now, true).filled.length, 0);
});

test('a confirmed term replaces the end date of the first import, and a plain end date is on the timeline', () => {
  const { db, store } = setUp();
  const old: any = { contracts: [{ ...base, id: 'x', contractId: 'X', name: 'Lease', company: '', amount: 5, endDate: '2028-01-31' }] };
  importContracts(db, old, true);
  const events = () => { const views = store.contracts().map((c) => viewOf(c, '2027-03-02')); return eventsOf(views, [], [], '2027-03-02'); };
  assert.deepEqual(events(), [{ date: '2028-01-31', contractId: 1, type: 'ends' }]);
  old.contracts[0].terms = { termEnd: '2028-03-31', noticeValue: 1, noticeUnit: 'months' };
  fillIn(db, old, true);
  assert.equal(store.contract(1).terms.termEnd, '2028-03-31');
  assert.deepEqual(events(), [{ date: '2028-03-31', contractId: 1, type: 'ends' }]);
});
