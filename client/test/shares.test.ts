import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DIMENSIONS, sharesOf } from '../src/shares.ts';
import type { Contract, Member } from '../src/types.ts';

const members = [{ id: 1, name: 'Lena', kind: 'person' }, { id: 2, name: 'Tom', kind: 'person' }, { id: 3, name: 'Car', kind: 'thing' }, { id: 4, name: 'Flat', kind: 'thing' }] as Member[];
let id = 0;
const contract = (more: Partial<Contract>) => ({ id: ++id, name: `C${id}`, kind: 'subscription', category: 'Other', company: '', monthly: 10, amount: 10, direction: 'expense', status: 'active', memberIds: [], ...more }) as Contract;
const contracts = [
  contract({ category: 'Home', kind: 'home', company: 'Nordlicht GmbH', monthly: 60, memberIds: [4] }),
  contract({ category: 'Home', kind: 'loan', company: 'Bank', monthly: 100, memberIds: [1, 2, 4] }),
  contract({ category: 'Insurance', kind: 'insurance', company: 'nordlicht', monthly: 30, memberIds: [1, 3] }),
  contract({ monthly: 10, memberIds: [2] }),
  contract({ monthly: 0, memberIds: [3, 4] }),
  contract({ monthly: 0 }),
  contract({ monthly: 500, status: 'cancelled' }), contract({ monthly: 700, direction: 'income' }),
];
const show = (by: (typeof DIMENSIONS)[number], measure: 'cost' | 'number' = 'cost') => sharesOf(contracts, members, by, measure).map((s) => [s.name, s.value]);

test('every contract counts once, biggest part first', () => {
  assert.deepEqual(show('category'), [['Home', 160], ['Insurance', 30], ['Other', 10]]);
  assert.deepEqual(show('category', 'number'), [['Other', 3], ['Home', 2], ['Insurance', 1]]);
  assert.deepEqual(show('kind'), [['Loan', 100], ['Home & energy', 60], ['Insurance', 30], ['Subscription or service', 10]]);
  assert.deepEqual(show('company'), [['Bank', 100], ['Nordlicht GmbH', 90], ['No company given', 10]]);
  assert.deepEqual(show('who'), [['Several people', 100], ['Flat', 60], ['Lena', 30], ['Tom', 10], ['Not assigned', 0], ['Several things', 0]]);
  for (const by of DIMENSIONS) {
    const shares = sharesOf(contracts, members, by, 'cost');
    assert.equal(shares.flatMap((s) => s.contracts).length, 6);
    assert.ok(Math.abs(shares.reduce((sum, s) => sum + s.part, 0) - 1) < 1e-9);
  }
  assert.deepEqual(sharesOf(contracts, members, 'category', 'cost')[0].contracts.map((c) => c.monthly), [100, 60]);
});

test('small parts share the last bar, and nothing is fine too', () => {
  const many = Array.from({ length: 14 }, (_, i) => contract({ company: `Firm ${i}`, monthly: 100 - i }));
  const shares = sharesOf(many, members, 'company', 'cost');
  assert.deepEqual([shares.length, shares.at(-1)!.name, shares.at(-1)!.contracts.length], [10, '5 more', 5]);
  assert.equal(sharesOf(many.slice(0, 10), members, 'company', 'cost').at(-1)!.name, 'Firm 9');
  assert.deepEqual(sharesOf([], members, 'who', 'number'), []);
  assert.equal(sharesOf([contract({ monthly: 0 })], members, 'who', 'cost')[0].part, 0);
});
