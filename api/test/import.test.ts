import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openDb } from '../src/db.ts';
import { importContracts } from '../src/import-contracts.ts';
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
  for (const part of ['Mine', 'KFZ-1', 'a@example.com', 'B-XY 1', 'Belongs with: Card', 'Paperless documents: 12']) assert.ok(car.notes.includes(part), part);

  assert.equal(get('Card').amount, 0); // never passes off dollars as euros
  assert.match(get('Card').notes, /20 USD/);
  assert.deepEqual(people('Card'), ['Lena', 'Tom', 'Mia']); // "Familie" is everyone, but not the flat
  assert.deepEqual([get('Old gym').status, get('Old gym').endsOn], ['cancelled', '2025-06-30']);
  assert.deepEqual([get('Rente').kind, get('Rente').category], ['saving', 'Retirement']);
  assert.equal(get('Solar').direction, 'income');
  assert.match(report.check.find((c) => c.name === 'Autokredit')!.what.join(), /no cost.*draft.*loan/);
});

test('importing again skips what is there and keeps changes made in Pacts', () => {
  const { db, store } = setUp();
  importContracts(db, backup(), true);
  const { id, status: _s, endsOn: _e, ...card } = store.contracts().find((c) => c.name === 'Card')!;
  store.updateContract(id, { ...card, amount: 18 });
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
