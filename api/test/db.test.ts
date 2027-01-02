import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { MIGRATIONS, openDb } from '../src/db.ts';
import { createStore } from '../src/store.ts';

function folder(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'pacts-test-'));
  t.after(() => rmSync(dir, { recursive: true }));
  return dir;
}

test('a database from the first version keeps its data when it is upgraded', (t) => {
  const dir = folder(t);
  const old = new DatabaseSync(join(dir, 'pacts.db'));
  old.exec(MIGRATIONS[0]);
  old.exec(`
    PRAGMA user_version = 1;
    INSERT INTO members VALUES (1, 'Lena', 'person'), (2, 'Flat', 'thing');
    INSERT INTO users VALUES (1, 1, 'lena', 'salt:hash');
    INSERT INTO contracts (id, kind, name, company, reference, category, amount, frequency, direction, notes, terms, loan)
      VALUES (7, 'loan', 'Mortgage', 'Kontor Bank', 'KB-1', 'Home', 1180.5, 'monthly', 'expense', 'Ask Tom', '{"noticeTo":"any-time"}', '{"principal":300000,"rate":1.9,"start":"2017-11-01"}');
    INSERT INTO contract_members VALUES (7, 1), (7, 2);
    INSERT INTO decisions (contract_id, user_id, choice, deadline) VALUES (7, 1, 'keep', '2027-03-14');
  `);
  old.close();

  const db = openDb(dir);
  t.after(() => db.close());
  const store = createStore(db);
  assert.deepEqual(store.contracts().map(({ updatedAt: _u, ...c }) => c), [{
    id: 7, kind: 'loan', name: 'Mortgage', company: 'Kontor Bank', reference: 'KB-1', category: 'Home', amount: 1180.5, frequency: 'monthly', direction: 'expense',
    notes: 'Ask Tom', remind: false, terms: { noticeTo: 'any-time' }, loan: { principal: 300000, rate: 1.9, start: '2017-11-01' }, saving: null, contact: {}, since: null, keep: false, revisit: false,
    status: 'active', endsOn: null, memberIds: [1, 2], prices: [], statements: [], insurance: null, blocks: [], home: null, guessed: false, seen: false,
  }]);
  assert.deepEqual(store.members().map((m) => [m.name, m.access]), [['Lena', 'login'], ['Flat', 'none']]);
  assert.equal(store.decisions()[0].choice, 'keep');
  assert.equal((db.prepare('PRAGMA user_version').get() as any).user_version, MIGRATIONS.length);
});

test('an upgrade guesses what kind older contracts are, and says so', (t) => {
  const dir = folder(t);
  const old = new DatabaseSync(join(dir, 'pacts.db'));
  const before = MIGRATIONS.findIndex((m) => m.includes('kind_guessed'));
  for (const m of MIGRATIONS.slice(0, before)) old.exec(m);
  old.exec(`PRAGMA user_version = ${before}`);
  const rows = [['running', 'Haftpflicht', 'Insurance'], ['running', 'Kfz-Versicherung', 'Mobility'], ['running', 'Strom', 'Home'], ['running', 'Handy', 'Phone & Internet'], ['running', 'Verein', 'Other'], ['loan', 'Haus', 'Home'], ['saving', 'Rentenversicherung', 'Retirement']];
  for (const row of rows) old.prepare("INSERT INTO contracts (kind, name, company, reference, category, amount, frequency, direction, notes, terms) VALUES (?, ?, '', '', ?, 1, 'monthly', 'expense', '', '{}')").run(...row);
  old.close();
  const db = openDb(dir);
  t.after(() => db.close());
  assert.deepEqual(createStore(db).contracts().map((c) => [c.name, c.kind, c.guessed]), [
    ['Haftpflicht', 'insurance', true], ['Kfz-Versicherung', 'insurance', true], ['Strom', 'home', true], ['Handy', 'subscription', true], ['Verein', 'subscription', true], ['Haus', 'loan', false], ['Rentenversicherung', 'saving', false],
  ]);
});

test('an upgrade makes income a type of its own', (t) => {
  const dir = folder(t);
  const old = new DatabaseSync(join(dir, 'pacts.db'));
  const before = MIGRATIONS.findIndex((m) => m.includes("kind = 'income'"));
  for (const m of MIGRATIONS.slice(0, before)) old.exec(m);
  old.exec(`PRAGMA user_version = ${before}`);
  const rows = [['subscription', 'Salary', 'income'], ['home', 'Tenants', 'income'], ['saving', 'Pension', 'income'], ['subscription', 'Phone', 'expense']];
  for (const row of rows) old.prepare("INSERT INTO contracts (kind, name, direction, kind_guessed, company, reference, category, amount, frequency, notes, terms) VALUES (?, ?, ?, 1, '', '', 'Other', 1, 'monthly', '', '{}')").run(...row);
  old.close();
  const db = openDb(dir);
  t.after(() => db.close());
  const store = createStore(db);
  const read = () => store.contracts().map((c) => [c.name, c.kind, c.direction, c.guessed]);
  const upgraded = [['Salary', 'income', 'income', false], ['Tenants', 'income', 'income', false], ['Pension', 'saving', 'income', true], ['Phone', 'subscription', 'expense', true]];
  assert.deepEqual(read(), upgraded);
  for (const { id, status: _s, endsOn: _e, prices: _p, statements: _t, guessed: _g, ...c } of store.contracts()) store.updateContract(id, { ...c, notes: 'x' }, '2027-01-01');
  assert.deepEqual(read(), upgraded); // other changes leave the direction alone
});

test('an upgrade starts the list of changes with what is known', (t) => {
  const dir = folder(t);
  const old = new DatabaseSync(join(dir, 'pacts.db'));
  const before = MIGRATIONS.findIndex((m) => m.includes('CREATE TABLE changes'));
  for (const m of MIGRATIONS.slice(0, before)) old.exec(m);
  old.exec(`
    PRAGMA user_version = ${before};
    INSERT INTO members VALUES (1, 'Lena', 'person');
    INSERT INTO users VALUES (1, 1, 'lena', 'salt:hash');
  `);
  for (const [id, kind, name] of [[1, 'subscription', 'Gym'], [2, 'loan', 'House'], [3, 'subscription', 'Phone']] as const)
    old.prepare("INSERT INTO contracts (id, kind, name, company, reference, category, amount, frequency, direction, notes, terms, created_at, updated_at) VALUES (?, ?, ?, '', '', 'Other', 1, 'monthly', 'expense', '', '{}', '2026-05-01 10:00:00', '2026-07-02 12:00:00')").run(id, kind, name);
  old.exec(`
    INSERT INTO decisions (id, contract_id, user_id, choice, created_at) VALUES
      (1, 1, 1, 'keep', '2026-06-01 10:00:00'), (2, 1, 1, 'cancel', '2026-07-01 10:00:00'), (3, 1, 1, 'sent', '2026-07-02 10:00:00'),
      (4, 2, 1, 'keep', '2026-07-03 10:00:00'), (5, 3, NULL, 'sent', '2026-05-01 10:00:00');
    INSERT INTO prices (contract_id, amount, frequency, until) VALUES (3, 9, 'monthly', '2026-08-01'), (3, 8, 'monthly', '2024-01-01');
  `);
  old.close();
  const db = openDb(dir);
  t.after(() => db.close());
  const store = createStore(db);
  const lines = () => store.changes().map((c) => [c.at.slice(0, 10), c.by, c.action, ...c.parts, c.name].join(' '));
  // No "got it" for a loan, nothing an import only repeated, and no price from before it was added
  assert.deepEqual(lines(), ['2026-08-01  changed price Phone', '2026-07-02 Lena cancelled Gym', '2026-06-01 Lena kept Gym', '2026-05-01  added Phone', '2026-05-01  added House', '2026-05-01  added Gym']);
  // The last update of each: saving the form, a decision and a new price
  assert.deepEqual(store.contracts().map((c) => c.updatedAt), ['2026-07-02T12:00:00Z', '2026-07-03T10:00:00Z', '2026-08-01T12:00:00Z']);
  store.undo(1);
  assert.ok(!lines().some((line) => line.includes('cancelled'))); // also for what happened before the upgrade
});

test('opening twice changes nothing, and a newer database is refused', (t) => {
  const dir = folder(t);
  openDb(dir).close();
  const db = openDb(dir);
  db.exec(`PRAGMA user_version = ${MIGRATIONS.length + 1}`);
  db.close();
  assert.throws(() => openDb(dir), /newer version/);
});
