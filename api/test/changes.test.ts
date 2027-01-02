import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Server } from 'node:http';
import { createApp } from '../src/app.ts';
import { type ChangeRow, changesOf, partsOf } from '../src/changes.ts';
import { openDb } from '../src/db.ts';
import { clear, DEMO_PASSWORD, seed } from '../src/seed.ts';
import { createStore } from '../src/store.ts';
import { type ContractInput, newContractSchema } from '../src/types.ts';

const db = openDb(null);
let server: Server;
let base: string;
before(async () => {
  await seed(db, '2027-03-02');
  server = createApp(db, { today: () => '2027-03-02' }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
});
after(() => server.close());

/** Someone who is signed in. */
async function person(username: string) {
  const login = await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password: DEMO_PASSWORD }) });
  const cookie = login.headers.get('set-cookie')!.split(';')[0];
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
    assert.ok(res.ok, `${method} ${path}: ${res.status}`);
    return (await res.json()) as any;
  };
  /** The newest lines, as "who action parts: contracts". */
  const lately = async (n: number) => (await call('GET', '/state')).changes.slice(0, n).map((c: any) => `${c.mine ? 'I' : c.by} ${[c.action, ...c.parts].join(' ')}: ${c.contracts.map((x: any) => x.name)}`);
  return { call, lately };
}
/** Moves everything into the past, so what comes next is not part of it. */
const later = (hours = 2) => db.exec(`UPDATE changes SET at = datetime(at, '-${hours} hours')`);

const contract = (more: object = {}): ContractInput => newContractSchema.parse({ kind: 'subscription', name: 'Gym', amount: 20, ...more });

test('what is different after an edit', () => {
  const parts = (from: object, to: object) => partsOf(contract(from), contract({ ...from, ...to }));
  assert.deepEqual(parts({}, {}), []);
  assert.deepEqual(parts({}, { amount: 25 }), ['price']);
  assert.deepEqual(parts({}, { frequency: 'yearly', notes: 'x' }), ['price', 'notes']);
  assert.deepEqual(parts({ memberIds: [2, 1] }, { memberIds: [1, 2] }), []);
  assert.deepEqual(parts({}, { memberIds: [1] }), ['assignment']);
  assert.deepEqual(parts({ contact: { phone: '1' } }, { contact: {} }), ['contact']);
  assert.deepEqual(parts({}, { kind: 'home', home: { meter: '1' }, terms: { noticeTo: 'any-time' }, remind: true }), ['terms', 'reminder', 'type', 'details']);
  const blocks = [{ name: 'Liability', covered: 5000 }];
  assert.deepEqual([parts({ blocks }, { blocks: [{ ...blocks[0], note: undefined }] }), parts({ blocks }, { blocks: [] })], [[], ['details']]);
  // From the notes of an import into a field of its own
  const imported = { notes: 'From the contracts app:\nphone: 0800 1\nSince: 2020-01-01' };
  assert.deepEqual(parts(imported, { contact: { phone: '0800 1' }, since: '2020-01-01' }), []);
  assert.deepEqual(parts(imported, { contact: { phone: '0800 2' }, since: '2021-01-01' }), ['contact', 'details']);
});

test('as few lines as possible', () => {
  const at = (minutes: number) => new Date(Date.UTC(2027, 0, 1) - minutes * 60_000).toISOString();
  let id = 0;
  const row = (minutes: number, contractId: number | null, action: ChangeRow['action'], parts: ChangeRow['parts'] = [], userId: number | null = 1): ChangeRow =>
    ({ id: ++id, contractId, name: `C${contractId}`, userId, by: userId && `U${userId}`, action, parts, at: at(minutes) }) as ChangeRow;
  const lines = (...rows: ChangeRow[]) => changesOf(rows, 1).map((c) => [c.mine ? 'I' : c.by, c.action, ...c.parts, ...c.contracts.map((x) => x.name)].join(' '));

  // Edits of one contract within an hour of each other
  assert.deepEqual(lines(row(0, 1, 'changed', ['notes']), row(50, 1, 'changed', ['price']), row(100, 1, 'changed', ['notes'])), ['I changed price notes C1']);
  assert.deepEqual(lines(row(0, 1, 'changed', ['notes']), row(61, 1, 'changed', ['price'])), ['I changed notes C1', 'I changed price C1']);
  assert.deepEqual(lines(row(0, 1, 'changed', ['notes']), row(1, 2, 'changed', ['price']), row(2, 1, 'changed', ['price'])), ['I changed price notes C1', 'I changed price C2']);
  assert.deepEqual(lines(row(0, 1, 'changed', ['notes']), row(1, 1, 'changed', ['price'], 2)), ['I changed notes C1', 'U2 changed price C1']);
  assert.deepEqual(lines(row(0, 1, 'changed', ['notes']), row(1, 1, 'kept'), row(2, 1, 'changed', ['price'])), ['I changed notes C1', 'I kept C1', 'I changed price C1']);
  // Completing a new contract
  assert.deepEqual(lines(row(0, 1, 'changed', ['notes']), row(5, 1, 'added')), ['I added C1']);
  assert.deepEqual(lines(row(0, 1, 'changed', ['notes']), row(90, 1, 'added')), ['I changed notes C1', 'I added C1']);

  // The same thing done to many contracts
  const added = (n: number) => Array.from({ length: n }, (_, i) => row(0, i + 1, 'added', [], null));
  assert.deepEqual(lines(...added(3)), [' added C1', ' added C2', ' added C3']);
  assert.deepEqual(lines(...added(5)), [' added C1 C2 C3 C4 C5']);
  const edits = [['type'], ['type'], ['type'], ['price'], ['type']] as ChangeRow['parts'][];
  assert.equal(lines(...edits.map((parts, i) => row(i, i, 'changed', parts))).length, 5);
  assert.deepEqual(lines(...edits.map((parts, i) => row(i, i, 'changed', parts, null))), [' changed C0 C1 C2 C3 C4']); // a script: no long list of what
  assert.deepEqual(lines(...edits.map((_, i) => row(i, i, 'changed', ['type']))), ['I changed type C0 C1 C2 C3 C4']);
  assert.equal(changesOf(Array.from({ length: 300 }, (_, i) => row(i * 90, i, 'changed', ['notes'])), 1).length, 100);
});

test('everything someone does leaves a line, with who it was', async () => {
  const lena = await person('lena');
  const tom = await person('tom');
  assert.deepEqual((await lena.lately(9)).map((line: string) => line.slice(0, 45)), [
    'I changed price: Streaming', 'I changed statements: Private pension', 'Tom changed details: Life insurance', 'null added: All-round cover,Job,Life insuranc',
  ]);

  const { id } = await lena.call('POST', '/contracts', { kind: 'subscription', name: 'Paper', amount: 30 });
  const path = `/contracts/${id}`;
  await lena.call('PATCH', path, { amount: 30 }); // nothing new
  assert.deepEqual(await lena.lately(1), ['I added: Paper']);
  assert.deepEqual(await tom.lately(1), ['Lena added: Paper']);
  const [{ at }] = (await lena.call('GET', '/state')).changes;
  assert.ok(Math.abs(Date.now() - Date.parse(at)) < 60_000, at); // the right time zone

  later();
  await tom.call('PATCH', path, { amount: 35, notes: 'On paper' });
  await tom.call('PATCH', path, { name: 'Newspaper' });
  assert.deepEqual(await lena.lately(2), ['Tom changed price notes details: Newspaper', 'I added: Newspaper']);
  later();
  await tom.call('PATCH', path, { keep: true });
  assert.deepEqual(await tom.lately(1), ['I kept: Newspaper']);

  later();
  await lena.call('POST', `${path}/decisions`, { choice: 'cancel' });
  assert.deepEqual(await lena.lately(1), ['Tom kept: Newspaper']); // not before the letter is sent
  await lena.call('POST', `${path}/decisions`, { choice: 'sent' });
  assert.deepEqual(await lena.lately(1), ['I cancelled: Newspaper']);
  await lena.call('DELETE', `${path}/decisions/latest`);
  assert.deepEqual(await lena.lately(1), ['Tom kept: Newspaper']); // undone, as if it never happened

  await lena.call('POST', `${path}/decisions`, { choice: 'sent' });
  await lena.call('DELETE', path);
  assert.deepEqual(await lena.lately(3), ['I deleted: Newspaper', 'I cancelled: Newspaper', 'Tom kept: Newspaper']);
  assert.deepEqual((await lena.call('GET', '/state')).changes[0].contracts, [{ id: null, name: 'Newspaper' }]);
});

test('statements, documents and loans', async () => {
  const lena = await person('lena');
  const store = createStore(db);
  const loan = store.contracts().find((c) => c.name === 'Car loan')!.id;
  const [before] = await lena.lately(1);
  store.decide({ contractId: loan, userId: 1, choice: 'keep', deadline: null, endsOn: null, until: null }); // only "got it"
  store.decide({ contractId: loan, userId: 1, choice: 'later', deadline: null, endsOn: null, until: '2027-03-09' });
  store.unlinkDocument(loan, 99); // was never there
  assert.deepEqual(await lena.lately(1), [before]);
  store.linkDocument(loan, 7, 1);
  store.linkDocument(loan, 7, 1);
  await lena.call('POST', `/contracts/${loan}/statements`, { date: '2027-03-01', value: 3500 });
  assert.deepEqual(await lena.lately(1), ['I changed documents statements: Car loan']);
});

test('every change sets when a contract was last updated', async () => {
  const lena = await person('lena');
  const store = createStore(db);
  const boat = await lena.call('POST', '/members', { name: 'Boat', kind: 'thing' });
  const { id } = await lena.call('POST', '/contracts', { kind: 'saving', name: 'Savings', amount: 5, memberIds: [boat.id] });
  const path = `/contracts/${id}`;
  const edit = (body: object) => () => lena.call('PATCH', path, body);
  const decide = (choice: string) => () => lena.call('POST', `${path}/decisions`, { choice });
  const sets = async (run: () => unknown) => {
    db.prepare("UPDATE contracts SET updated_at = '2020-01-01 10:00:00' WHERE id = ?").run(id);
    await run();
    const { updatedAt } = (await lena.call('GET', '/state')).contracts.find((c: any) => c.id === id);
    assert.ok(updatedAt === '2020-01-01T10:00:00Z' || Math.abs(Date.now() - Date.parse(updatedAt)) < 60_000, updatedAt); // the right time zone
    return updatedAt !== '2020-01-01T10:00:00Z';
  };
  const changes: [string, () => unknown][] = [
    ['an edit', edit({ amount: 6, notes: 'x' })],
    ['asking first', edit({ remind: true })],
    ['keeping it', edit({ keep: true, remind: false })],
    ['coming back to it', edit({ revisit: true })],
    ['checking it', () => lena.call('POST', `${path}/checked`)],
    ['a statement', () => lena.call('POST', `${path}/statements`, { date: '2027-03-01', value: 100 })],
    ['removing it', () => lena.call('DELETE', `${path}/statements/${store.contract(id).statements[0].id}`)],
    ['a document', () => store.linkDocument(id, 7, 1)],
    ['removing that', () => store.unlinkDocument(id, 7, 1)],
    ['asking later', decide('later')],
    ['starting to cancel', decide('cancel')],
    ['cancelling', decide('sent')],
    ['undoing it', () => lena.call('DELETE', `${path}/decisions/latest`)],
    ['removing what it is for', () => lena.call('DELETE', `/members/${boat.id}`)],
  ];
  for (const [what, run] of changes) assert.equal(await sets(run), true, what);
  const same: [string, () => unknown][] = [
    ['saving it as it was', edit({ amount: 6, notes: 'x' })],
    ['a document that was never there', () => store.unlinkDocument(id, 99, 1)],
    ['a document that does not belong to it', () => store.rejectDocument(id, 8)],
    ['a guessed type that is right', () => store.confirmKind(null)],
  ];
  for (const [what, run] of same) assert.equal(await sets(run), false, what);
});

test('old details are worth a look until someone has checked them', async () => {
  const lena = await person('lena');
  const gas = async () => (await lena.call('GET', '/state')).contracts.find((c: any) => c.name === 'Gas heating');
  const { id, stale } = await gas();
  const is = (columns: string) => db.prepare(`UPDATE contracts SET ${columns} WHERE id = ?`).run(id);
  assert.equal(stale, true); // added by a script, and nobody has touched it since
  await lena.call('POST', `/contracts/${id}/checked`);
  assert.equal((await gas()).stale, false);
  assert.deepEqual(await lena.lately(1), ['I checked: Gas heating']);
  is("updated_at = '2026-09-03 10:00:00'");
  assert.equal((await gas()).stale, false);
  is("updated_at = '2026-09-01 10:00:00'"); // more than six months ago
  assert.equal((await gas()).stale, true);
  is("status = 'cancelled'");
  assert.equal((await gas()).stale, false);
  is("status = 'active'");
  await lena.call('PATCH', `/contracts/${id}`, { amount: 97 });
  assert.equal((await gas()).stale, false);
});

test('a reset leaves no names behind', () => {
  clear(db);
  assert.equal(createStore(db).changes().length, 0);
});
