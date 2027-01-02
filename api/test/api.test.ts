import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Server } from 'node:http';
import { createApp } from '../src/app.ts';
import { createAuth } from '../src/auth.ts';
import { openDb } from '../src/db.ts';
import { seed, DEMO_PASSWORD } from '../src/seed.ts';

let now = '2027-03-02';
const db = openDb(null);
let server: Server;
let base: string;
before(async () => {
  await seed(db, now);
  server = createApp(db, { today: () => now }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
});
after(() => server.close());

let session = '';
async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = { cookie: session }) {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, cookie: res.headers.get('set-cookie') ?? '', body: (await res.json()) as any };
}
const state = async () => (await call('GET', '/state')).body;
const named = (s: any, name: string) => s.contracts.find((c: any) => c.name === name);

test('nothing is readable without a login', async () => {
  for (const path of ['/state', '/export', '/contracts/1/letter']) assert.equal((await call('GET', path, undefined, {})).status, 401);
  assert.equal((await call('POST', '/contracts', {}, {})).status, 401);
  assert.equal((await call('POST', '/auth/setup', { name: 'Eve', username: 'eve', password: 'long-enough-1' }, {})).status, 409);
});

test('login needs the right password and sets a safe cookie', async () => {
  assert.equal((await call('POST', '/auth/login', { username: 'lena', password: 'wrong' }, {})).status, 403);
  assert.equal((await call('POST', '/auth/login', { username: 'nobody', password: 'wrong' }, {})).status, 403);
  const ok = await call('POST', '/auth/login', { username: 'Lena', password: DEMO_PASSWORD }, {});
  assert.equal(ok.status, 200);
  assert.match(ok.cookie, /HttpOnly/);
  assert.match(ok.cookie, /SameSite=Lax/);
  session = ok.cookie.split(';')[0];
  assert.equal((await state()).me.name, 'Lena');
});

test('other sites cannot call the API', async () => {
  assert.equal((await call('POST', '/members', { name: 'X', kind: 'thing' }, { cookie: session, origin: 'https://evil.example' })).status, 403);
});

test('two decisions are open, and later dates are ahead', async () => {
  const s = await state();
  assert.deepEqual(s.tasks.map((t: any) => [t.type, t.by]), [['decide', '2027-03-14'], ['decide', '2027-03-28']]);
  assert.equal(s.events.filter((e: any) => e.type === 'deadline').length, 1);
  assert.deepEqual(s.events.filter((e: any) => e.type === 'payoff').map((e: any) => e.date.slice(0, 4)), ['2031', '2045']);
  assert.equal(named(s, 'Car insurance').monthly, 61.5);
});

test('contracts just run unless someone wants to be asked', async () => {
  const id = named(await state(), 'Mobile plan').id;
  const open = async () => (await state()).tasks.some((t: any) => t.contractId === id);
  await call('PATCH', `/contracts/${id}`, { remind: false });
  assert.equal(await open(), false);
  assert.deepEqual((await state()).events.filter((e: any) => e.contractId === id).map((e: any) => [e.type, e.date]), [['renews', '2027-04-13']]); // on the timeline, but no question
  for (let i = 0; i < 2; i++) await call('POST', `/contracts/${id}/decisions`, { choice: 'cancel' }); // a started cancellation is never silent, and undone in one go
  assert.equal(await open(), true);
  await call('DELETE', `/contracts/${id}/decisions/latest`);
  await call('PATCH', `/contracts/${id}`, { remind: true });
  assert.equal(await open(), true);
});

test('the timeline knows renewals, yearly payments and round anniversaries', async () => {
  const eventsFor = async (contract: object) => {
    const { id } = (await call('POST', '/contracts', { kind: 'subscription', name: 'Paper', amount: 30, memberIds: [], ...contract })).body;
    const events = (await state()).events.filter((e: any) => e.contractId === id).map((e: any) => `${e.type} ${e.date}`);
    await call('DELETE', `/contracts/${id}`);
    return events;
  };
  const terms = { termEnd: '2027-06-30', noticeValue: 1, noticeUnit: 'months', renewalMonths: 12 };
  assert.deepEqual(await eventsFor({ terms }), ['renews 2027-06-30']);
  assert.deepEqual(await eventsFor({ terms, keep: true }), ['renews 2027-06-30']);
  assert.deepEqual(await eventsFor({ terms, remind: true }), ['deadline 2027-05-31']);
  assert.deepEqual(await eventsFor({ terms: { ...terms, renewalMonths: 0 } }), ['ends 2027-06-30']);
  assert.deepEqual(await eventsFor({ terms: { noticeTo: 'any-time' } }), []);
  // Too late to cancel, but it has not renewed yet
  const soon = { ...terms, termEnd: '2027-03-20' };
  assert.deepEqual(await eventsFor({ terms: soon }), ['renews 2027-03-20']);
  assert.deepEqual(await eventsFor({ terms: { ...soon, termEnd: '2019-03-20' } }), ['renews 2027-03-20']);
  assert.deepEqual(await eventsFor({ terms: soon, remind: true }), ['renews 2027-03-20', 'deadline 2028-02-20']);
  assert.deepEqual(await eventsFor({ terms: { noticeTo: 'year-end', noticeValue: 11, noticeUnit: 'months' } }), ['ends 2027-12-31']);
  assert.deepEqual(await eventsFor({}), []);

  const yearly = { frequency: 'yearly' };
  assert.deepEqual(await eventsFor({ ...yearly, since: '2024-05-31' }), ['payment 2027-05-31']);
  assert.deepEqual(await eventsFor({ ...yearly, since: '2024-03-02' }), ['payment 2027-03-02']); // today
  assert.deepEqual(await eventsFor({ ...yearly, since: '2024-03-01' }), ['payment 2028-03-01']);
  assert.deepEqual(await eventsFor({ ...yearly, since: '2027-08-01' }), []); // has not begun
  assert.deepEqual(await eventsFor({ ...yearly, since: '2024-06-15', terms }), ['renews 2027-06-30']); // one entry is enough for that month
  assert.deepEqual(await eventsFor({ ...yearly, since: '2024-05-31', amount: 0 }), []);
  assert.deepEqual(await eventsFor({ ...yearly, since: '2022-05-31' }), ['payment 2027-05-31']); // five years, too, but one line a day

  const pension = (payoutDate: string) => ({ ...yearly, kind: 'saving', since: '2010-06-01', saving: { payoutType: 'once', payoutDate } });
  assert.deepEqual(await eventsFor(pension('2027-08-01')), ['payment 2027-06-01', 'payout 2027-08-01']);
  assert.deepEqual(await eventsFor(pension('2027-05-01')), ['payout 2027-05-01']); // nothing to pay any more after that
  assert.deepEqual(await eventsFor(pension('2026-05-01')), []);

  assert.deepEqual(await eventsFor({ since: '2022-07-01' }), ['anniversary 2027-07-01']);
  assert.deepEqual(await eventsFor({ since: '2007-07-01' }), ['anniversary 2027-07-01']);
  assert.deepEqual(await eventsFor({ since: '2023-07-01' }), []); // over a year away
  assert.deepEqual(await eventsFor({ since: '2012-02-29' }), []); // the 15th was days ago
});

test('keep, undo, later', async () => {
  const id = named(await state(), 'Mobile plan').id;
  const open = async () => (await state()).tasks.some((t: any) => t.contractId === id);
  await call('POST', `/contracts/${id}/decisions`, { choice: 'keep' });
  assert.equal(await open(), false);
  await call('DELETE', `/contracts/${id}/decisions/latest`);
  assert.equal(await open(), true);
  await call('POST', `/contracts/${id}/decisions`, { choice: 'later' });
  assert.equal(await open(), false);
  now = '2027-03-09';
  assert.equal(await open(), true);
  now = '2027-03-02';
  await call('DELETE', `/contracts/${id}/decisions/latest`);
});

test('a kept contract is asked about again a year later', async () => {
  const id = named(await state(), 'Mobile plan').id;
  await call('POST', `/contracts/${id}/decisions`, { choice: 'keep' });
  now = '2028-03-01';
  assert.ok((await state()).tasks.some((t: any) => t.contractId === id && t.type === 'decide'));
  now = '2027-03-02';
  await call('DELETE', `/contracts/${id}/decisions/latest`);
});

test('a letter about the monthly payment, and the day Pacts asks', async () => {
  const view = named(await state(), 'Electricity');
  const { text } = (await call('GET', `/contracts/${view.id}/payment-letter`)).body;
  assert.match(text, /^Nordlicht\n/);
  assert.match(text, /\nAbschlag: Electricity[^\n]*\n[\s\S]*von 84,00 € auf 91,00 €\.[\s\S]*2\.900 kWh im Jahr \(Zählernummer 1EMH0042\)[\s\S]*am Jahresende etwa 78 € nachzahlen[\s\S]*Lena$/);
  assert.equal((await call('GET', `/contracts/${named(await state(), 'Mobile plan').id}/payment-letter`)).status, 404); // no usage to go by
  for (const c of (await state()).contracts) {
    const by = c.deadline?.cancelBy;
    assert.equal(c.askOn, by ? new Date(Date.parse(by) - 30 * 864e5).toISOString().slice(0, 10) : null, c.name);
    assert.ok(!c.renewsFirst || (c.renewsFirst >= now && c.renewsFirst < c.deadline.endsOn), c.name);
  }
});

test('a cancellation stays open until it is sent, even past the deadline', async () => {
  const id = named(await state(), 'Mobile plan').id;
  assert.equal((await call('POST', `/contracts/${id}/decisions`, { choice: 'sent' })).status, 409);
  await call('POST', `/contracts/${id}/decisions`, { choice: 'cancel' });
  assert.match((await call('GET', `/contracts/${id}/letter`)).body.text, /Funkwerk[\s\S]*FW-204418[\s\S]*zum 13\.04\.2027[\s\S]*Lena/);
  now = '2027-05-01';
  assert.equal((await state()).tasks.find((t: any) => t.contractId === id).type, 'send');
  now = '2027-03-02';
  await call('POST', `/contracts/${id}/decisions`, { choice: 'sent' });
  let c = named(await state(), 'Mobile plan');
  assert.deepEqual([c.status, c.endsOn], ['cancelled', '2027-04-13']);
  await call('DELETE', `/contracts/${id}/decisions/latest`);
  await call('DELETE', `/contracts/${id}/decisions/latest`);
  c = named(await state(), 'Mobile plan');
  assert.deepEqual([c.status, c.endsOn], ['active', null]);
});

test('contracts can be added, changed and deleted, and bad input is refused', async () => {
  const made = await call('POST', '/contracts', { kind: 'subscription', name: 'Magazine', amount: 12, memberIds: [1] });
  assert.equal(made.status, 201);
  assert.equal((await call('PATCH', `/contracts/${made.body.id}`, { amount: 13 })).status, 200);
  const c = named(await state(), 'Magazine');
  assert.deepEqual([c.amount, c.memberIds, c.category], [13, [1], 'Other']);
  assert.equal((await call('PATCH', `/contracts/${c.id}`, { company: 'Verlag', contact: { address: 'Hauptstr. 1, 10115 Berlin' }, since: '2020-05-01' })).status, 200);
  assert.equal((await call('PATCH', `/contracts/${c.id}`, { amount: 14 })).status, 200); // leaves the rest alone
  assert.deepEqual([named(await state(), 'Magazine').contact, named(await state(), 'Magazine').since], [{ address: 'Hauptstr. 1, 10115 Berlin' }, '2020-05-01']);
  assert.match((await call('GET', `/contracts/${c.id}/letter`)).body.text, /^Verlag\nHauptstr\. 1\n10115 Berlin\n/);
  assert.equal((await call('PATCH', `/contracts/${c.id}`, { memberIds: [999] })).status, 400);
  assert.deepEqual(named(await state(), 'Magazine').memberIds, [1]);
  assert.equal((await call('PATCH', `/contracts/${c.id}`, { terms: { termEnd: '2027-02-30' } })).status, 400);
  assert.equal((await call('DELETE', `/contracts/${c.id}`)).status, 200);
  assert.equal((await call('DELETE', `/contracts/${c.id}`)).status, 404);
});

test('an old price is kept, and a correction is not', async () => {
  const { id } = (await call('POST', '/contracts', { kind: 'subscription', name: 'Paper', amount: 30, memberIds: [1] })).body;
  const added = (date: string) => db.prepare('UPDATE contracts SET created_at = ? WHERE id = ?').run(`${date} 10:00:00`, id);
  const set = async (body: object, on: string) => {
    now = on;
    assert.equal((await call('PATCH', `/contracts/${id}`, body)).status, 200);
    return named(await state(), 'Paper').prices.map((p: any) => [p.amount, p.frequency, p.monthly, p.until]);
  };
  added('2027-03-02');
  assert.deepEqual(await set({ amount: 32 }, '2027-03-20'), []); // just added, so it was a typo
  assert.deepEqual(await set({ amount: 35 }, '2027-06-10'), [[32, 'monthly', 32, '2027-06-10']]);
  assert.deepEqual(await set({ name: 'Paper', notes: 'x' }, '2027-06-11'), [[32, 'monthly', 32, '2027-06-10']]);
  assert.deepEqual(await set({ amount: 36 }, '2027-06-12'), [[32, 'monthly', 32, '2027-06-10']]); // corrects the new price
  assert.deepEqual(await set({ amount: 32 }, '2027-06-13'), []); // never mind
  assert.deepEqual(await set({ amount: 36 }, '2027-06-14'), [[32, 'monthly', 32, '2027-06-14']]);
  assert.equal((await set({ amount: 432, frequency: 'yearly' }, '2027-09-01')).length, 1); // the same, paid by the year
  assert.deepEqual(await set({ amount: 480 }, '2028-01-05'), [[432, 'yearly', 36, '2028-01-05'], [32, 'monthly', 32, '2027-06-14']]);
  assert.equal((await set({ amount: 0 }, '2029-01-05')).length, 3);
  assert.equal((await set({ amount: 500 }, '2029-06-05')).length, 3); // there was no price in between
  assert.equal((await set({ amount: 90, frequency: 'one-time' }, '2029-09-05')).length, 3);

  const [newest] = named(await state(), 'Paper').prices;
  const other = named(await state(), 'Streaming').id;
  await call('PATCH', `/contracts/${other}`, { removedPrices: [newest.id] }); // belongs to another contract
  assert.equal(named(await state(), 'Paper').prices.length, 3);
  assert.equal((await call('PATCH', `/contracts/${id}`, { name: '', removedPrices: [newest.id] })).status, 400);
  assert.equal(named(await state(), 'Paper').prices.length, 3); // all or nothing
  assert.equal((await call('PATCH', `/contracts/${id}`, { removedPrices: [newest.id] })).status, 200);
  assert.equal(named(await state(), 'Paper').prices.length, 2);
  assert.equal((await call('GET', '/export')).body.contracts.find((c: any) => c.id === id).prices.length, 2);
  await call('DELETE', `/contracts/${id}`);
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM prices WHERE contract_id = ?').get(id) as any).n, 0);
  now = '2027-03-02';
});

test('typos, contracts that end and contracts that start later leave no wrong prices', async () => {
  const { id } = (await call('POST', '/contracts', { kind: 'subscription', name: 'Paper', amount: 49, memberIds: [1] })).body;
  const set = async (body: object, on: string) => {
    now = on;
    assert.equal((await call('PATCH', `/contracts/${id}`, body)).status, 200);
    return named(await state(), 'Paper').prices.map((p: any) => [p.amount, p.until]);
  };
  const is = (columns: string) => db.prepare(`UPDATE contracts SET ${columns} WHERE id = ?`).run(id);
  is("created_at = '2027-03-02 10:00:00'");
  assert.deepEqual(await set({ amount: 540 }, '2027-03-28'), []);
  assert.deepEqual(await set({ amount: 54 }, '2027-04-10'), []); // noticed more than a month after adding
  assert.deepEqual(await set({ amount: 60 }, '2027-06-01'), [[54, '2027-06-01']]);
  await call('PATCH', `/contracts/${id}`, { removedPrices: [named(await state(), 'Paper').prices[0].id] });
  assert.deepEqual(await set({ amount: 60.5 }, '2027-06-04'), []); // still a correction after removing the old price
  assert.deepEqual(await set({ amount: 60.501 }, '2027-08-01'), []); // the same in cents

  is("status = 'cancelled', ends_on = '2028-12-31'"); // still paid for until then
  assert.deepEqual(await set({ amount: 65 }, '2027-09-01'), [[60.501, '2027-09-01']]);
  assert.equal((await set({ amount: 70 }, '2029-01-15')).length, 1);
  is("status = 'active', ends_on = NULL");
  assert.equal((await set({ amount: 75, since: '2029-12-01' }, '2029-06-01')).length, 1); // nobody paid the first offer
  await call('DELETE', `/contracts/${id}`);
  now = '2027-03-02';
});

test('statements of loans and savings', async () => {
  const pension = named(await state(), 'Company pension');
  const path = `/contracts/${pension.id}/statements`;
  assert.deepEqual([pension.statements, pension.growth], [[], null]);
  assert.equal((await call('POST', path, { date: '2025-12-31', value: 9000, paidIn: 8400 })).status, 201);
  assert.equal((await call('POST', path, { date: '2026-12-31', value: 9990 })).status, 201);
  assert.equal((await call('POST', path, { date: '2026-12-31', value: 9900, paidIn: 9600 })).status, 201); // the same day again: a correction
  const { statements, growth } = named(await state(), 'Company pension');
  assert.deepEqual(statements.map((s: any) => [s.date, s.value, s.paidIn]), [['2025-12-31', 9000, 8400], ['2026-12-31', 9900, 9600]]);
  assert.deepEqual([growth.worth, growth.paidIn, growth.rate], [9900, 9600, -3.1]); // 1200 paid in, but only 900 more
  for (const bad of [{ date: '2027-03-03', value: 1 }, { date: '2026-02-30', value: 1 }, { date: '2026-01-01', value: -1 }, { date: '2026-01-01' }]) assert.equal((await call('POST', path, bad)).status, 400);
  assert.equal((await call('POST', `/contracts/${named(await state(), 'Streaming').id}/statements`, { date: '2026-01-01', value: 1 })).status, 400);
  assert.equal((await call('GET', '/export')).body.contracts.find((c: any) => c.id === pension.id).statements.length, 2);

  const loan = named(await state(), 'Car loan');
  await call('POST', `/contracts/${loan.id}/statements`, { date: '2027-03-01', value: 3500 });
  const after = named(await state(), 'Car loan');
  assert.deepEqual([after.progress.left, after.progress.share], [3500, 0.75]);
  assert.ok(after.payoff < loan.payoff);
  await call('DELETE', `/contracts/${pension.id}/statements/${after.statements[0].id}`); // belongs to another contract
  assert.equal(named(await state(), 'Car loan').statements.length, 1);
  for (const c of [after, named(await state(), 'Company pension')]) for (const s of c.statements) assert.equal((await call('DELETE', `/contracts/${c.id}/statements/${s.id}`)).status, 200);
  assert.deepEqual(named(await state(), 'Car loan').payoff, loan.payoff);
});

test('the end of a fixed rate is asked about, also if the loan is never paid off', async () => {
  const loan = { principal: 200000, rate: 3, start: '2017-07-01', fixedUntil: '2027-06-30' };
  const { id } = (await call('POST', '/contracts', { kind: 'loan', name: 'Interest only', amount: 500, loan })).body;
  assert.deepEqual((await state()).tasks.filter((t: any) => t.contractId === id).map((t: any) => [t.type, t.by]), [['rate', '2027-06-30']]);
  await call('DELETE', `/contracts/${id}`);
});

test('the kind of a contract can be changed without losing the details', async () => {
  const { id } = named(await state(), 'Mortgage');
  db.prepare('UPDATE contracts SET kind_guessed = 1 WHERE id = ? OR name = ?').run(id, 'Streaming');
  await call('PATCH', `/contracts/${id}`, { notes: '' });
  assert.equal(named(await state(), 'Mortgage').guessed, true);
  await call('PATCH', `/contracts/${id}`, { kind: 'insurance' });
  const wrong = named(await state(), 'Mortgage');
  assert.deepEqual([wrong.guessed, wrong.loan, wrong.payoff, wrong.series, wrong.progress], [false, null, null, null, null]);
  await call('PATCH', `/contracts/${id}`, { kind: 'loan' });
  assert.equal(named(await state(), 'Mortgage').loan.principal, 300000);
  assert.equal(named(await state(), 'Streaming').guessed, true);
  await call('POST', '/kinds/confirm');
  assert.equal(named(await state(), 'Streaming').guessed, false);
  assert.equal((await call('PATCH', `/contracts/${id}`, { kind: 'running' })).status, 400);
});

test('one contract can hold several insurances', async () => {
  const before = named(await state(), 'All-round cover');
  assert.deepEqual([before.monthly, before.blocks.map((b: any) => b.name)], [32, ['Liability', 'Legal costs', 'Bicycle theft']]);
  const path = `/contracts/${before.id}`;
  const patch = async (body: object) => (await call('PATCH', path, body)).status;
  const now = async () => named(await state(), 'All-round cover');
  // What one costs is only shown: the price of the contract stays as it is
  const blocks = [{ name: ' Liability ', amount: 999, deductible: 0 }, { name: 'Pets', reference: 'P-1', covered: 5000, note: 'Only the dog' }];
  assert.equal(await patch({ blocks }), 200);
  assert.deepEqual([(await now()).blocks, (await now()).monthly], [[{ ...blocks[0], name: 'Liability' }, blocks[1]], 32]);
  assert.equal(await patch({ notes: 'x' }), 200); // leaves them alone
  assert.equal((await now()).blocks.length, 2);
  for (const wrong of [[{ name: '' }], [{ covered: 5 }], [{ name: 'A', covered: -1 }], [{ name: 'A', amount: '5' }], Array(21).fill({ name: 'A' }), null]) assert.equal(await patch({ blocks: wrong }), 400, JSON.stringify(wrong));
  // A note can be as long as the one of the contract, and keeps its lines
  const note = `Call first\n\n${'x'.repeat(4988)}`;
  assert.equal(await patch({ blocks: [blocks[0], { ...blocks[1], note }] }), 200);
  assert.equal((await now()).blocks[1].note, note);
  assert.equal(await patch({ blocks: [{ name: 'A', note: 'x'.repeat(5001) }] }), 400);
  // Hidden while it is something else, and back afterwards
  await patch({ kind: 'subscription' });
  assert.deepEqual((await now()).blocks, []);
  await patch({ kind: 'insurance' });
  assert.equal((await now()).blocks.length, 2);
  assert.equal((await call('GET', '/export')).body.contracts.find((c: any) => c.id === before.id).blocks.length, 2);
  await patch({ blocks: before.blocks, notes: '' });
  assert.deepEqual((await now()).blocks, before.blocks);
  assert.deepEqual(named(await state(), 'Car insurance').blocks, []);
});

test('what brings in money is a type of its own', async () => {
  const { id } = (await call('POST', '/contracts', { kind: 'income', name: 'Rent from tenants', amount: 1200, frequency: 'yearly', since: '2026-04-01' })).body;
  const read = async () => named(await state(), 'Rent from tenants');
  assert.deepEqual([(await read()).direction, (await read()).monthly], ['income', 100]);
  const due = async () => (await state()).events.filter((e: any) => e.contractId === id && e.type === 'payment').length;
  assert.equal(await due(), 0); // nothing to pay
  await call('PATCH', `/contracts/${id}`, { kind: 'home' });
  assert.deepEqual([(await read()).direction, await due()], ['expense', 1]);
  assert.equal((db.prepare('SELECT parts FROM changes ORDER BY id DESC LIMIT 1').get() as any).parts, '["type"]'); // one change, not two
  for (const [kind, direction] of [['income', 'income'], ['loan', 'expense'], ['income', 'income'], ['subscription', 'expense']]) {
    await call('PATCH', `/contracts/${id}`, { kind });
    assert.equal((await read()).direction, direction, kind);
  }
  await call('PATCH', `/contracts/${id}`, { direction: 'income' });
  assert.equal((await read()).direction, 'expense'); // the type decides
  await call('DELETE', `/contracts/${id}`);
});

test('a job for a limited time is over at its end', async () => {
  const terms = { termEnd: '2027-06-30', noticeValue: 1, noticeUnit: 'months', renewalMonths: 0 };
  const { id } = (await call('POST', '/contracts', { kind: 'income', name: 'Project', amount: 900, terms })).body;
  const on = async (day: string) => {
    now = day;
    const { contracts, events } = await state();
    return [events.filter((e: any) => e.contractId === id).map((e: any) => [e.type, e.date]), named({ contracts }, 'Project').deadline?.overdue];
  };
  assert.deepEqual(await on('2027-05-20'), [[['ends', '2027-06-30']], false]);
  assert.deepEqual(await on('2027-06-20'), [[['ends', '2027-06-30']], false]); // also once it is too late to give notice
  assert.deepEqual(await on('2027-07-15'), [[], true]);
  await call('PATCH', `/contracts/${id}`, { kind: 'subscription' });
  assert.deepEqual(await on('2027-07-15'), [[], false]); // anything else runs on
  await call('DELETE', `/contracts/${id}`);
  now = '2027-03-02';
});

test('a contract can be marked to come back to', async () => {
  const { id } = (await call('POST', '/contracts', { kind: 'subscription', name: 'Look again', amount: 5 })).body;
  const read = async () => named(await state(), 'Look again');
  const logged = () => (db.prepare('SELECT COUNT(*) AS n FROM changes').get() as any).n;
  assert.equal((await read()).revisit, false);
  const before = logged();
  assert.equal((await call('PATCH', `/contracts/${id}`, { revisit: true })).status, 200);
  assert.deepEqual([(await read()).revisit, logged()], [true, before]); // a note to oneself is no news
  await call('PATCH', `/contracts/${id}`, { amount: 6 });
  assert.equal((await read()).revisit, true);
  assert.equal((await call('GET', '/export')).body.contracts.find((c: any) => c.id === id).revisit, true);
  await call('PATCH', `/contracts/${id}`, { revisit: false });
  assert.equal((await read()).revisit, false);
  await call('DELETE', `/contracts/${id}`);
});

test('people and things can be renamed and switched', async () => {
  const { id } = (await call('POST', '/members', { name: 'Cats', kind: 'person' })).body;
  const cats = async () => (await state()).members.find((m: any) => m.id === id);
  const made = await call('POST', '/contracts', { kind: 'subscription', name: 'Cat insurance', amount: 12, memberIds: [id] });
  const { token } = (await call('POST', `/members/${id}/invite`)).body;

  assert.equal((await call('PATCH', `/members/${id}`, { name: 'cats' })).status, 200); // only the case changes
  assert.equal((await call('PATCH', `/members/${id}`, { name: 'LENA' })).status, 409);
  assert.equal((await call('PATCH', `/members/${id}`, { name: ' ' })).status, 400);
  assert.equal((await call('PATCH', '/members/999', { name: 'Nobody' })).status, 404);
  assert.deepEqual(await cats(), { id, name: 'cats', kind: 'person', access: 'invited' });

  assert.equal((await call('PATCH', `/members/${id}`, { kind: 'thing' })).status, 200);
  assert.deepEqual(await cats(), { id, name: 'cats', kind: 'thing', access: 'none' });
  assert.equal((await call('GET', `/auth/invite/${token}`, undefined, {})).status, 404); // a thing cannot join
  assert.deepEqual(named(await state(), 'Cat insurance').memberIds, [id]);

  const { me } = await state();
  assert.equal((await call('PATCH', `/members/${me.memberId}`, { kind: 'thing' })).status, 409);
  assert.equal((await call('PATCH', `/members/${me.memberId}`, { name: 'Helena' })).status, 200);
  assert.equal((await state()).me.name, 'Helena');
  await call('PATCH', `/members/${me.memberId}`, { name: me.name });
  await call('DELETE', `/contracts/${made.body.id}`);
  await call('DELETE', `/members/${id}`);
});

test('an invite works once', async () => {
  const mia = (await state()).members.find((m: any) => m.name === 'Mia');
  const { token } = (await call('POST', `/members/${mia.id}/invite`)).body;
  assert.equal((await call('GET', `/auth/invite/${token}`, undefined, {})).body.name, 'Mia');
  assert.equal((await call('POST', `/auth/invite/${token}`, { username: 'mia', password: 'short' }, {})).status, 400);
  assert.equal((await call('POST', `/auth/invite/${token}`, { username: 'mia', password: 'long-enough-1' }, {})).status, 200);
  assert.equal((await call('POST', `/auth/invite/${token}`, { username: 'eve', password: 'long-enough-1' }, {})).status, 404);
  assert.equal((await call('DELETE', `/members/${mia.id}`)).status, 409);
});

test('changing the password signs out other devices, but not this one', async () => {
  const other = (await call('POST', '/auth/login', { username: 'lena', password: DEMO_PASSWORD }, {})).cookie.split(';')[0];
  assert.equal((await call('POST', '/password', { current: 'wrong', next: 'a-better-password' })).status, 403);
  assert.equal((await call('POST', '/password', { current: DEMO_PASSWORD, next: 'short' })).status, 400);
  assert.equal((await call('POST', '/password', { current: DEMO_PASSWORD, next: 'a-better-password' })).status, 200);
  assert.equal((await call('GET', '/state')).status, 200);
  assert.equal((await call('GET', '/state', undefined, { cookie: other })).status, 401);
  assert.equal((await call('POST', '/auth/login', { username: 'lena', password: DEMO_PASSWORD }, {})).status, 403);
  assert.equal((await call('POST', '/auth/login', { username: 'lena', password: 'a-better-password' }, {})).status, 200);
});

test('resetting a password ends all sessions', async () => {
  const tom = (await call('POST', '/auth/login', { username: 'tom', password: DEMO_PASSWORD }, {})).cookie.split(';')[0];
  const auth = createAuth(db);
  assert.equal(await auth.resetPassword('nobody', 'something-new'), false);
  const late = auth.login('tom', DEMO_PASSWORD); // still checking while the password changes
  db.prepare("UPDATE users SET password_hash = 'changed' WHERE username = 'tom'").run();
  assert.equal(await late, null);
  assert.equal(await auth.resetPassword('tom', 'something-new'), true);
  assert.equal((await call('GET', '/state', undefined, { cookie: tom })).status, 401);
  assert.equal((await call('POST', '/auth/login', { username: 'tom', password: 'something-new' }, {})).status, 200);
});

test('a fresh server can only be set up with its code', async () => {
  const fresh = createApp(openDb(null), { setupCode: 'open-sesame' }).listen(0, '127.0.0.1');
  await new Promise((resolve) => fresh.once('listening', resolve));
  const setup = (code: string) => fetch(`http://127.0.0.1:${(fresh.address() as { port: number }).port}/api/auth/setup`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Ada', username: 'ada', password: 'long-enough-1', code }),
  }).then((res) => res.status);
  assert.equal(await setup(''), 403);
  assert.equal(await setup('guess'), 403);
  assert.equal(await setup('open-sesame'), 200);
  assert.equal(await setup('open-sesame'), 409);
  fresh.close();
  fresh.closeAllConnections();
});

test('signing out ends the session on the server', async () => {
  await call('POST', '/auth/logout');
  assert.equal((await call('GET', '/state')).status, 401);
});

test('guessing passwords is slowed down', async () => {
  let last = 0;
  for (let i = 0; i < 11; i++) last = (await call('POST', '/auth/login', { username: 'lena', password: 'wrong' }, {})).status;
  assert.equal(last, 429);
});

test('signing in does not make room for more guesses', async (t) => {
  const fresh = createApp(db).listen(0, '127.0.0.1');
  t.after(() => {
    fresh.close();
    fresh.closeAllConnections();
  });
  await new Promise((resolve) => fresh.once('listening', resolve));
  const login = (username: string, password: string) => fetch(`http://127.0.0.1:${(fresh.address() as { port: number }).port}/api/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }),
  }).then((res) => res.status);
  for (let i = 0; i < 9; i++) assert.equal(await login('lena', 'wrong'), 403);
  assert.equal(await login('tom', 'something-new'), 200);
  assert.equal(await login('lena', 'wrong'), 403);
  assert.equal(await login('lena', 'wrong'), 429);
});

test('one IPv6 connection cannot guess on with its other addresses', async (t) => {
  const proxied = createApp(db, { proxyHops: 1 }).listen(0, '127.0.0.1');
  t.after(() => {
    proxied.close();
    proxied.closeAllConnections();
  });
  await new Promise((resolve) => proxied.once('listening', resolve));
  const guess = (ip: string) => fetch(`http://127.0.0.1:${(proxied.address() as { port: number }).port}/api/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: JSON.stringify({ username: 'lena', password: 'wrong' }),
  }).then((res) => res.status);
  for (let i = 1; i <= 10; i++) assert.equal(await guess(`2001:db8:1:1::${i}`), 403);
  assert.equal(await guess('2001:db8:1:2::1'), 429);
  assert.equal(await guess('2001:db8:2::1'), 403); // someone else
});
