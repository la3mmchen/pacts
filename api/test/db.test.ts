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
  assert.deepEqual(store.contracts(), [{
    id: 7, kind: 'loan', name: 'Mortgage', company: 'Kontor Bank', reference: 'KB-1', category: 'Home', amount: 1180.5, frequency: 'monthly', direction: 'expense',
    notes: 'Ask Tom', remind: false, terms: { noticeTo: 'any-time' }, loan: { principal: 300000, rate: 1.9, start: '2017-11-01' }, saving: null, contact: {}, since: null, keep: false,
    status: 'active', endsOn: null, memberIds: [1, 2], prices: [], statements: [], insurance: null, home: null, guessed: false,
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

test('opening twice changes nothing, and a newer database is refused', (t) => {
  const dir = folder(t);
  openDb(dir).close();
  const db = openDb(dir);
  db.exec(`PRAGMA user_version = ${MIGRATIONS.length + 1}`);
  db.close();
  assert.throws(() => openDb(dir), /newer version/);
});
