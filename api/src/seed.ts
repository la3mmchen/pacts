// Example data. Dates are relative to today, so there is always something to decide.
//   node src/seed.ts          only fills an empty database
//   node src/seed.ts --reset  deletes everything first
// Refuses to run on a server (COOKIE_SECURE=true): the password is public, and --reset would delete real contracts.
import { createAuth } from './auth.ts';
import { addDays, addMonths, today as realToday } from './dates.ts';
import { type Db, openDb, transaction } from './db.ts';
import { createStore } from './store.ts';
import { newContractSchema } from './types.ts';

export const DEMO_PASSWORD = 'pacts-demo';

export async function seed(db: Db, today = realToday()) {
  const store = createStore(db);
  const auth = createAuth(db);
  await auth.setup('Lena', 'lena', DEMO_PASSWORD);
  const tom = store.addMember('Tom', 'person');
  await auth.acceptInvite(auth.invite(tom), 'tom', DEMO_PASSWORD);
  store.addMember('Mia', 'person');
  for (const thing of ['Flat', 'Car', 'Bruno']) store.addMember(thing, 'thing');

  const ids = (names: string) => names.split(' ').map((name) => store.members().find((m) => m.name === name)!.id);
  const add = (members: string, contract: object) => store.addContract(newContractSchema.parse({ ...contract, memberIds: ids(members) }));
  // Decide in this many days, one month before the term ends.
  const decideIn = (days: number) => ({ termEnd: addDays(today, days + 30), noticeValue: 30, noticeUnit: 'days', renewalMonths: 12 });
  const later = (months: number) => ({ termEnd: addMonths(today, months + 1), noticeValue: 1, noticeUnit: 'months', renewalMonths: 12 });
  const anyTime = { noticeTo: 'any-time' };
  const run = (members: string, name: string, company: string, category: string, amount: number, terms: object, more = {}) =>
    add(members, { kind: category === 'Insurance' ? 'insurance' : category === 'Home' ? 'home' : 'subscription', name, company, category, amount, terms, ...more });

  run('Lena Tom Mia', 'Mobile plan', 'Funkwerk', 'Phone & Internet', 54, decideIn(12), { reference: 'FW-204418', remind: true });
  run('Tom Mia', 'Climbing gym', 'Kletterhalle Süd', 'Leisure', 45, { ...decideIn(26), renewalMonths: 0 }, { remind: true });
  run('Flat', 'Electricity', 'Nordlicht', 'Home', 84, later(6), { remind: true, home: { meter: '1EMH0042', usage: 2900, unitPrice: 32.5, basePrice: 12 } });
  run('Flat', 'Gas heating', 'Stadtwärme', 'Home', 96, later(7));
  run('Car Tom', 'Car insurance', 'Alba', 'Insurance', 738, later(8), { frequency: 'yearly', since: addMonths(today, -76), insurance: { covered: 100000000, deductible: 500 } });
  run('Car', 'Breakdown cover', 'Pannenhilfe Nord', 'Mobility', 84, {}, { frequency: 'yearly', since: addMonths(today, -39) });
  run('Flat', 'Home contents', 'Hausgut', 'Insurance', 150, later(9), { frequency: 'yearly', insurance: { covered: 65000 } });
  run('Flat', 'Fibre internet', 'Glasfix', 'Phone & Internet', 39.9, anyTime);
  run('Bruno', 'Dog insurance', 'Pfotenschutz', 'Insurance', 24, anyTime);
  run('Tom', 'Transit pass', 'Regiobahn', 'Mobility', 58, anyTime, { since: addMonths(today, -55) });
  const streaming = run('Lena Tom Mia', 'Streaming', 'Filmhaus', 'Leisure', 15, anyTime, { since: addMonths(today, -50) });
  for (const [amount, months] of [[9.99, -31], [12.99, -14]]) db.prepare('INSERT INTO prices (contract_id, amount, frequency, until) VALUES (?, ?, ?, ?)').run(streaming, amount, 'monthly', addMonths(today, months));
  run('Lena Tom', 'Joint account', 'Kontor Bank', 'Money', 4.9, anyTime);

  add('Flat Lena Tom', { kind: 'loan', name: 'Mortgage', company: 'Kontor Bank', category: 'Home', amount: 1180,
    loan: { principal: 300000, rate: 1.9, start: addMonths(today, -112), fixedUntil: addMonths(today, 128) } });
  add('Car Tom', { kind: 'loan', name: 'Car loan', company: 'Kontor Bank', category: 'Mobility', amount: 210,
    loan: { principal: 14000, rate: 3.9, start: addMonths(today, -26) } });
  const saving = (members: string, name: string, company: string, amount: number, details: object) =>
    add(members, { kind: 'saving', name, company, category: 'Retirement', amount, saving: { paidInDate: today, ...details } });
  const pension = saving('Lena', 'Private pension', 'Alba', 120, { payoutDate: addMonths(today, 376), payoutType: 'monthly', expected: 380, guaranteed: 220, paidIn: 18360 });
  db.prepare('UPDATE contracts SET since = ? WHERE id = ?').run(addMonths(today, -153), pension);
  for (const [months, value] of [[-26, 16900], [-14, 18850], [-2, 21040]]) store.addStatement(pension, { date: addMonths(today, months), value, paidIn: null });
  saving('Tom', 'Company pension', 'Alba', 100, { payoutDate: addMonths(today, 350), payoutType: 'monthly', expected: 310, guaranteed: 190, paidIn: 9600 });
  const life = saving('Tom', 'Life insurance', 'Hausgut', 65, { payoutDate: addMonths(today, 230), payoutType: 'once', expected: 31000, guaranteed: 26500, paidIn: 10140 });

  add('Tom', { kind: 'income', name: 'Job', company: 'Nordwerk Design', category: 'Money', amount: 2450, since: addMonths(today, -40), terms: { noticeValue: 3, noticeUnit: 'months', noticeTo: 'month-end' } });
  // One contract with three insurances in it
  run('Lena Tom', 'All-round cover', 'Rundum', 'Insurance', 32, later(10), { reference: 'RS-7741', since: addMonths(today, -28), blocks: [
    { name: 'Liability', reference: 'RS-7741-1', covered: 10000000, deductible: 150, amount: 7.5 },
    { name: 'Legal costs', reference: 'RS-7741-2', covered: 1000000, deductible: 250, amount: 16.5, note: 'Work and traffic, but not rent' },
    { name: 'Bicycle theft', reference: 'RS-7741-3', covered: 4000, amount: 8, note: 'Only if it was locked. Keep the receipt.' },
  ] });

  // As if it had been in use for a while
  db.exec("DELETE FROM changes WHERE action <> 'added'; UPDATE changes SET at = datetime('now', '-40 days')");
  for (const [who, contract, part, ago] of [[2, life, 'details', '-9 days'], [1, pension, 'statements', '-3 days'], [1, streaming, 'price', '-50 minutes']] as const)
    db.prepare("INSERT INTO changes (contract_id, user_id, action, parts, at) VALUES (?, (SELECT id FROM users WHERE member_id = ?), 'changed', ?, datetime('now', ?))").run(contract, who, JSON.stringify([part]), ago);
  db.exec('UPDATE contracts SET updated_at = (SELECT MAX(at) FROM changes WHERE contract_id = contracts.id)');
}

export function clear(db: Db) {
  transaction(db, () => {
    for (const table of ['changes', 'decisions', 'contract_members', 'contracts', 'invites', 'sessions', 'users', 'members']) db.exec(`DELETE FROM ${table}`);
  });
}

if (import.meta.main) {
  if (process.env.COOKIE_SECURE === 'true') {
    console.error('This looks like a real server (COOKIE_SECURE=true), so example data is not allowed here. Nothing was changed.');
    process.exit(1);
  }
  const db = openDb(process.env.DATA_DIR ?? '../data');
  if (process.argv.includes('--reset')) clear(db);
  const used = db.prepare('SELECT (SELECT COUNT(*) FROM members) + (SELECT COUNT(*) FROM contracts) AS n').get() as { n: number };
  if (used.n) {
    console.error('There is already data here, so nothing was changed.');
    process.exit(1);
  }
  await seed(db);
  db.close();
  console.log(`Example data loaded. Sign in as "lena" or "tom" with the password "${DEMO_PASSWORD}".`);
}
