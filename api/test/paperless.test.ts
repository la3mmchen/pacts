import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.ts';
import { createAuth } from '../src/auth.ts';
import { openDb } from '../src/db.ts';
import { fillIn, importContracts } from '../src/import-contracts.ts';
import { createPaperless, type Paperless } from '../src/paperless.ts';
import { createStore } from '../src/store.ts';
import { newContractSchema } from '../src/types.ts';

// Answers like Paperless-ngx 3.6, as far as Pacts asks.
let mode: 'ok' | 'down' | 'login' = 'ok';
const asked: URL[] = [];
const SENDERS = [{ id: 5, name: 'Alba' }];
const TAGS = [{ id: 3, name: 'c:abcdef12' }, { id: 4, name: 'x' }];
const DOCS: { id: number; title: string; created: string; correspondent: number | null; document_type: number | null; tags: number[]; content?: string }[] = [
  { id: 1, title: 'Rechnung', created: '2026-02-01', correspondent: 5, document_type: null, tags: [] },
  { id: 2, title: 'Kfz Police', created: '2025-01-01T00:00:00+01:00', correspondent: 5, document_type: 9, tags: [3] },
  { id: 3, title: 'Other', created: '2026-03-01', correspondent: null, document_type: null, tags: [3] },
];
const fake = createServer((req, res) => {
  const url = new URL(req.url!, 'http://x');
  asked.push(url);
  if (mode === 'login') return void res.writeHead(302, { location: 'https://login.example' }).end();
  if (mode === 'down' || req.headers.authorization !== 'Token secret') return void res.writeHead(401).end('{}');
  const all: Record<string, any[]> = {
    '/api/documents/': DOCS, '/api/correspondents/': SENDERS, '/api/document_types/': [{ id: 9, name: 'Contract' }], '/api/tags/': TAGS,
  };
  const p = url.searchParams;
  const ids = p.get('id__in')?.split(',').map(Number);
  const tag = Number(p.get('tags__id__all'));
  const senders = p.get('correspondent__id__in')?.split(',').map(Number);
  const title = p.get('title__icontains')?.toLowerCase();
  const [exactly, named] = ['name__iexact', 'name__icontains'].map((key) => p.get(key)?.toLowerCase());
  const [noSenders, noTags] = ['correspondent__id__none', 'tags__id__none'].map((key) => p.get(key)?.split(',').map(Number) ?? []);
  const query = p.get('query')?.split(' OR ').map((part) => part.replace(/[()*]/g, '').split(/ AND | /)); // the full-text search looks everywhere
  const words = (d: any) => `${d.title} ${SENDERS.find((s) => s.id === d.correspondent)?.name ?? ''} ${d.content ?? ''}`.toLowerCase().split(/[^\p{L}\p{N}]+/u);
  const found = (all[url.pathname] ?? []).filter((d) => (!ids || ids.includes(d.id)) && (!tag || d.tags?.includes(tag)) && (!senders || senders.includes(d.correspondent))
    && (!exactly || d.name.toLowerCase() === exactly) && (!named || d.name.toLowerCase().includes(named)) && !noSenders.includes(d.correspondent) && !d.tags?.some((t: number) => noTags.includes(t))
    && (!title || d.title.toLowerCase().includes(title)) && (!query || query.some((part) => part.every((word) => words(d).some((w) => w.startsWith(word))))));
  const page = Number(p.get('page') ?? 1); // always one per page, to see that all pages are read
  const results = p.has('page') ? found.slice(page - 1, page) : found;
  res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ count: found.length, next: p.has('page') && page < found.length ? 'http://x/next' : null, results }));
});

let paperless: Paperless;
before(async () => {
  await new Promise<void>((resolve) => fake.listen(0, '127.0.0.1', resolve));
  paperless = createPaperless({ url: `http://127.0.0.1:${(fake.address() as AddressInfo).port}/`, publicUrl: 'https://docs.example.com/', token: 'secret' })!;
});
after(() => {
  fake.close();
  fake.closeAllConnections();
});

test('settings', () => {
  assert.equal(createPaperless({ url: 'http://x' }), null);
  assert.equal(createPaperless({ token: 'x' }), null);
  assert.throws(() => createPaperless({ url: 'javascript:alert(1)', token: 'x' }), /http/);
  assert.throws(() => createPaperless({ url: 'http://x', publicUrl: 'docs.example.com', token: 'x' }), /http/);
});

test('documents with their names, newest first', async () => {
  assert.deepEqual(await paperless.documents([2, 1, 99]), [
    { id: 1, url: 'https://docs.example.com/documents/1/details', title: 'Rechnung', created: '2026-02-01', type: null, from: 'Alba', state: 'ok' },
    { id: 2, url: 'https://docs.example.com/documents/2/details', title: 'Kfz Police', created: '2025-01-01', type: 'Contract', from: 'Alba', state: 'ok' },
    { id: 99, url: 'https://docs.example.com/documents/99/details', title: null, created: null, type: null, from: null, state: 'missing' },
  ]);
});

const asks = () => asked.splice(0).filter((u) => u.pathname === '/api/documents/').flatMap((u) => [...u.searchParams].filter(([key]) => /^(query|title__|correspondent__)/.test(key)).map((x) => x.join('=')));

test('suggestions and search', async () => {
  asks();
  assert.deepEqual((await paperless.suggest({ company: 'Alba GmbH', name: 'Kfz' })).map((d) => d.id), [2, 1]);
  assert.deepEqual(asks(), ['correspondent__id__in=5', 'title__icontains=alba', 'title__icontains=kfz']); // never the full text
  await paperless.search('Strom (2026) OR:"x');
  assert.deepEqual(asks(), ['query=strom* 2026* or* x*']); // no search commands
  assert.deepEqual([await paperless.search('"*('), await paperless.suggest({ company: '', name: 'AG' })], [[], []]);
  assert.equal(asked.length, 0); // an empty filter would bring all documents
});

test('the API links documents, and survives without Paperless', async (t) => {
  const db = openDb(null);
  const store = createStore(db);
  const auth = createAuth(db);
  const cookie = `pacts_session=${auth.startSession(await auth.setup('Ada', 'ada', 'long-enough-1'))}`;
  const start = async (connected: Paperless | null) => {
    const server = createApp(db, { paperless: connected }).listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    t.after(() => { server.close(); server.closeAllConnections(); });
    return async (method: string, path: string, headers: Record<string, string> = { cookie }) => {
      const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api${path}`, { method, headers });
      return { status: res.status, body: (await res.json()) as any };
    };
  };
  const call = await start(paperless);
  const docs = `/contracts/${store.addContract(newContractSchema.parse({ kind: 'subscription', name: 'Kfz', company: 'Alba' }))}/documents`;

  for (const path of [docs, `${docs}/search`]) assert.equal((await call('GET', path, {})).status, 401);
  assert.equal((await call('GET', '/state')).body.paperless, true);
  assert.equal((await call('PUT', `${docs}/2`)).status, 200);
  assert.equal((await call('PUT', `${docs}/2`)).status, 200); // twice is fine
  assert.equal((await call('PUT', `${docs}/99`)).status, 404);
  assert.equal((await call('PUT', `${docs}/2x`)).status, 400);
  assert.deepEqual((await call('GET', docs)).body.map((d: any) => d.title), ['Kfz Police']);
  assert.deepEqual((await call('GET', '/export')).body.contracts[0].documentIds, [2]);

  const ids = async (path: string) => (await call('GET', `${docs}/${path}`)).body.map((d: any) => d.id).sort();
  assert.deepEqual(await ids('suggested'), [1]); // 2 is linked, and nothing in 3 fits
  assert.equal((await call('PUT', `${docs}/1/rejected`)).status, 200);
  assert.deepEqual([await ids('suggested'), await ids('search'), await ids('search?q=rechnung')], [[], [2], [1]]); // still found by searching
  assert.equal((await call('PUT', `${docs}/1`)).status, 200);
  assert.equal((await call('DELETE', `${docs}/1`)).status, 200);
  assert.deepEqual(await ids('suggested'), [1]); // linking it takes the no back

  for (const broken of ['down', 'login'] as const) {
    mode = broken;
    assert.deepEqual((await call('GET', docs)).body.map((d: any) => [d.id, d.state]), [[2, 'unknown']]);
    const search = await call('GET', `${docs}/search?q=x`);
    assert.deepEqual([search.status, search.body.error], [502, 'Paperless can’t be reached right now.']);
    assert.equal((await call('PUT', `${docs}/1`)).status, 502);
  }
  mode = 'ok';
  assert.equal((await call('DELETE', `${docs}/2`)).status, 200);
  assert.deepEqual((await call('GET', docs)).body, []);

  const without = await start(null);
  assert.equal((await without('GET', '/state')).body.paperless, false);
  assert.equal((await without('GET', docs)).status, 404);
});

test('nothing is offered only because of a word inside a document, or one word in common', async (t) => {
  const db = openDb(null);
  const store = createStore(db);
  const auth = createAuth(db);
  const headers = { cookie: `pacts_session=${auth.startSession(await auth.setup('Ada', 'ada', 'long-enough-1'))}` };
  const server = createApp(db, { paperless }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const before = [SENDERS.length, DOCS.length];
  t.after(() => { server.close(); server.closeAllConnections(); SENDERS.length = before[0]; DOCS.length = before[1]; });
  const add = (company: string, name: string) => store.addContract(newContractSchema.parse({ kind: 'subscription', company, name }));
  const offered = async (id: number) => Promise.all(['search', 'suggested'].map(async (path) => {
    const docs = await (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/contracts/${id}/documents/${path}`, { headers })).json();
    return (docs as { title: string }[]).map((d) => d.title);
  }));
  const both = (...titles: string[]) => [titles, titles];

  SENDERS.push({ id: 20, name: 'BSH Bausparkasse Schwäbisch-Hall' }, { id: 21, name: 'VB Kraichgau' }, { id: 22, name: 'ING-DiBa AG' }, { id: 23, name: 'Stadt München' });
  DOCS.push(...[
    [20, 'Altersvorsorge-Zulage 2025', 'Hall'], [20, 'Jahreskontoauszug', ''], [21, 'Umsatzaufstellung Kreditkarte (Mastercard)', 'Disney Plus 8,99 Hall of Game 6,99 Netflix'],
    [22, 'Girokonto Auszug', ''], [22, 'Depotauszug', ''], [22, 'Neue Bedingungen', ''], [23, 'Bescheid', 'Stadtwerke'], [null, 'Hausrat PlusSchutz', ''],
  ].map(([correspondent, title, content], i) => ({ id: 20 + i, title, content, correspondent, created: `2026-01-${30 - i}`, document_type: null, tags: [] }) as (typeof DOCS)[number]));

  const disney = add('Disney', 'Disney Plus');
  assert.deepEqual(await offered(add('', 'Hall-of-Game subscription')), both());
  assert.deepEqual(await offered(disney), both());
  assert.deepEqual(await offered(add('Stadtwerke München', 'Strom')), both());
  assert.deepEqual(await offered(add('Schwäbisch Hall', 'Bausparvertrag')), both('Altersvorsorge-Zulage 2025', 'Jahreskontoauszug'));
  DOCS.push({ id: 40, title: 'Rechnung Disney+ April', created: '2026-04-01', correspondent: null, document_type: null, tags: [] });
  assert.deepEqual(await offered(disney), both('Rechnung Disney+ April'));

  // Of two contracts with one company, the better match gets the document
  const [giro, depot] = [add('ING', 'Girokonto'), add('ING', 'Depot')];
  assert.deepEqual([await offered(giro), await offered(depot)], [both('Girokonto Auszug', 'Neue Bedingungen'), both('Depotauszug', 'Neue Bedingungen')]);

  // A name that does not say what it is about keeps the bills that an older contract would like to have too
  SENDERS.push({ id: 24, name: 'Telekom Deutschland GmbH' });
  DOCS.push({ id: 41, title: 'Mobilfunk-Rechnung', created: '2026-05-01', correspondent: 24, document_type: null, tags: [] });
  const [mobile] = [add('Telekom', 'MagentaMobil M'), add('Telekom', 'Handy alt')];
  assert.deepEqual(await offered(mobile), both('Mobilfunk-Rechnung'));
});

test('a contract takes everything from a sender or with a tag', async (t) => {
  const db = openDb(null);
  const store = createStore(db);
  const auth = createAuth(db);
  const headers = { cookie: `pacts_session=${auth.startSession(await auth.setup('Ada', 'ada', 'long-enough-1'))}` };
  const server = createApp(db, { paperless }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const before = [SENDERS.length, DOCS.length, TAGS.length];
  t.after(() => { mode = 'ok'; server.close(); server.closeAllConnections(); SENDERS.length = before[0]; DOCS.length = before[1]; TAGS.length = before[2]; });
  const call = async (method: string, path: string, given: Record<string, string> = headers) => {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/contracts/${path}`, { method, headers: given });
    return { status: res.status, body: (await res.json()) as any };
  };
  const add = (company: string, name: string, notes = '') => store.addContract(newContractSchema.parse({ kind: 'subscription', company, name, notes }));
  const offered = async (id: number) => (await call('GET', `${id}/sources/offered`)).body.map((s: any) => [s.type, s.name, s.count]);
  const ids = async (path: string) => (await call('GET', path)).body.map((d: any) => d.id);
  let next = 100;
  const scan = (title: string, correspondent: number | null, tags: number[] = []) => {
    DOCS.push({ id: next, title, created: `2026-${String(Math.floor((next - 100) / 28) + 1).padStart(2, '0')}-${String(((next - 100) % 28) + 1).padStart(2, '0')}`, correspondent, document_type: null, tags });
    return next++;
  };

  // A sender of its own, with many documents
  SENDERS.push({ id: 30, name: 'Kletterwerk GmbH' });
  for (let i = 0; i < 5; i++) scan(`Beleg ${i}`, 30);
  const gym = add('Kletterwerk', 'Gym');
  assert.deepEqual(await offered(gym), []); // five are quickly added one by one
  assert.equal((await ids(`${gym}/documents/suggested`)).length, 5);
  for (let i = 5; i < 112; i++) scan(`Beleg ${i}`, 30);
  assert.deepEqual(await offered(gym), [['sender', 'Kletterwerk GmbH', 112]]);

  assert.equal((await call('PUT', `${gym}/documents/100`)).status, 200); // linked by hand before
  assert.equal((await call('PUT', `${gym}/documents/1`)).status, 200); // of another sender
  const updates = () => store.changes().filter((c) => c.contractId === gym && c.action === 'changed').length;
  const then = updates();
  for (const _ of [1, 2]) assert.equal((await call('PUT', `${gym}/sources/sender/30`)).status, 200);
  assert.equal(updates(), then + 1); // twice is fine, and no news
  const { sources, newest } = (await call('GET', `${gym}/sources`)).body;
  assert.deepEqual(sources, [{ type: 'sender', id: 30, url: 'https://docs.example.com/documents?correspondent__id__in=30&sort=created&reverse=1', name: 'Kletterwerk GmbH', count: 112, state: 'ok' }]);
  assert.equal(newest.length, 3);
  assert.deepEqual(await ids(`${gym}/documents`), [1]); // 100 comes with the sender
  assert.deepEqual([await offered(gym), await ids(`${gym}/documents/suggested`), await ids(`${gym}/documents/search?q=beleg`)], [[], [], []]);
  const added = scan('Beleg neu', 30);
  assert.equal((await call('GET', `${gym}/sources`)).body.sources[0].count, 113); // by itself
  assert.ok(added);

  assert.equal((await call('DELETE', `${gym}/sources/sender/30`)).status, 200);
  assert.deepEqual((await call('GET', `${gym}/sources`)).body, { sources: [], newest: [], tag: `pacts:${gym}` });
  assert.deepEqual((await ids(`${gym}/documents`)).sort(), [1, 100]); // what was linked by hand is still there
  assert.deepEqual(await offered(gym), []); // not asked again
  assert.deepEqual(await ids(`${gym}/sources/search`), [30]); // but there to choose

  // A company with several contracts: nobody knows whose documents these are
  SENDERS.push({ id: 31, name: 'Funknetz AG' });
  const tagged = Array.from({ length: 8 }, (_, i) => scan(`Schreiben ${i}`, 31, i < 2 ? [40] : []));
  TAGS.push({ id: 40, name: 'Handy-Lena' });
  const phone = add('Funknetz', 'Handy Lena', 'From the contracts app:\nPaperless tag: handy-lena');
  assert.deepEqual(await offered(phone), [['tag', 'Handy-Lena', 2]]); // even two, as the tag is for this contract
  assert.equal((await call('PUT', `${phone}/sources/tag/40/rejected`)).status, 200);
  assert.deepEqual(await offered(phone), [['sender', 'Funknetz AG', 8]]);
  const other = add('Funknetz', 'Internet');
  assert.deepEqual([await offered(phone), await offered(other)], [[], []]);
  assert.deepEqual((await call('GET', `${other}/sources/search`)).body.map((s: any) => s.name), ['Funknetz AG']);
  assert.deepEqual((await call('GET', `${other}/sources/search?q=HANDY`)).body.map((s: any) => [s.type, s.name]), [['tag', 'Handy-Lena']]);

  // Both at once: each document counts once
  for (const source of ['tag/40', 'sender/31']) assert.equal((await call('PUT', `${phone}/sources/${source}`)).status, 200);
  const both = (await call('GET', `${phone}/sources`)).body;
  assert.deepEqual([both.sources.map((s: any) => s.count), new Set(both.newest.map((d: any) => d.id)).size, both.newest.length], [[2, 8], 3, 3]);
  assert.deepEqual(both.newest.map((d: any) => d.id), tagged.slice(-3).reverse());

  // A sender that belongs to one contract is not offered to another, whatever that is called
  db.prepare("UPDATE contracts SET company = '', name = 'Something' WHERE id = ?").run(phone);
  assert.deepEqual(await offered(other), []);

  for (const [path, status] of [['sender/999', 404], ['tag/999', 404], ['topic/30', 400], ['sender/x', 400]] as const) assert.equal((await call('PUT', `${gym}/sources/${path}`)).status, status);
  assert.equal((await call('GET', `${gym}/sources`, {})).status, 401);
  SENDERS.pop();
  assert.deepEqual((await call('GET', `${phone}/sources`)).body.sources.map((s: any) => s.state), ['ok', 'missing']);
  mode = 'down';
  assert.deepEqual((await call('GET', `${phone}/sources`)).body.sources.map((s: any) => [s.state, s.name, s.count]), [['unknown', null, null], ['unknown', null, null]]);
  assert.equal((await call('PUT', `${gym}/sources/sender/30`)).status, 502);
  store.deleteContract(phone);
  assert.deepEqual(store.sources(phone), []);
});

test('an imported contract knows its tag', () => {
  const db = openDb(null);
  const store = createStore(db);
  importContracts(db, { contracts: [{ id: 'abcdef12-3456', contractId: 'A', name: 'By ID' }, { id: 'ffffffff-3456', contractId: 'B', name: 'Own tag', paperlessTag: 'Strom alt' }] }, true);
  store.addContract(newContractSchema.parse({ kind: 'subscription', name: 'New' }));
  assert.deepEqual([1, 2, 3].map(store.paperlessTag), ['c:abcdef12', 'Strom alt', 'pacts:3']);
  for (const id of [1, 2, 3]) store.setPaperlessTag(id, `Mine ${id}`);
  assert.deepEqual([1, 2, 3].map(store.paperlessTag), ['Mine 1', 'Mine 2', 'Mine 3']);
  for (const id of [1, 2, 3]) store.setPaperlessTag(id, '');
  assert.deepEqual([1, 2, 3].map(store.paperlessTag), ['c:abcdef12', 'Strom alt', 'pacts:3']);
});

test('every contract has a tag, and anyone can change it', async (t) => {
  const db = openDb(null);
  const store = createStore(db);
  const auth = createAuth(db);
  const headers = { cookie: `pacts_session=${auth.startSession(await auth.setup('Ada', 'ada', 'long-enough-1'))}`, 'content-type': 'application/json' };
  const server = createApp(db, { paperless }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const before = [SENDERS.length, DOCS.length, TAGS.length];
  t.after(() => { server.close(); server.closeAllConnections(); SENDERS.length = before[0]; DOCS.length = before[1]; TAGS.length = before[2]; });
  const id = store.addContract(newContractSchema.parse({ kind: 'insurance', company: 'Rundum', name: 'All-round cover' }));
  const call = async (method: string, path: string, body?: object, given: Record<string, string> = headers) => {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api${path}`, { method, headers: given, body: body && JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as any };
  };
  const path = `/contracts/${id}`;
  const rename = async (tag: unknown) => (await call('PUT', `${path}/tag`, { tag })).status;
  const tag = async () => (await call('GET', `${path}/sources`)).body.tag;
  const offered = async () => (await call('GET', `${path}/sources/offered`)).body.map((s: any) => [s.type, s.name, s.count]);

  assert.equal(await tag(), `pacts:${id}`);
  TAGS.push({ id: 60, name: `pacts:${id}` }, { id: 61, name: 'Rundum-Police' });
  assert.deepEqual(await offered(), []); // nothing has the tag yet
  SENDERS.push({ id: 60, name: 'Rundum AG' });
  const scan = (number: number, tags: number[]) => DOCS.push({ id: number, title: 'Scan', created: '2026-06-01', correspondent: null, document_type: null, tags });
  scan(300, [60]);
  assert.deepEqual(await offered(), [['tag', `pacts:${id}`, 1]]);
  assert.equal((await call('PUT', `${path}/sources/sender/60`)).status, 200);
  assert.deepEqual(await offered(), [['tag', `pacts:${id}`, 1]]); // also beside a sender

  const news = () => store.changes().filter((c) => c.action === 'changed' && c.parts.includes('details')).length;
  assert.equal(await rename(`pacts:${id}`), 200);
  assert.equal(news(), 0); // saved as it was
  for (const _ of [1, 2]) assert.equal(await rename(' rundum-police '), 200);
  assert.deepEqual([await tag(), news(), await offered()], ['rundum-police', 1, []]);
  scan(301, [61]);
  scan(302, [61]);
  assert.deepEqual(await offered(), [['tag', 'Rundum-Police', 2]]);
  assert.equal((await call('PATCH', path, { notes: 'x' })).status, 200); // leaves it alone
  assert.equal((await call('GET', '/export')).body.contracts[0].paperlessTag, 'rundum-police');

  for (const wrong of ['x'.repeat(129), 5, null]) assert.equal(await rename(wrong), 400);
  assert.equal((await call('PUT', '/contracts/999/tag', { tag: 'x' })).status, 404);
  assert.equal((await call('PUT', `${path}/tag`, { tag: 'x' }, { 'content-type': 'application/json' })).status, 401);
  assert.equal(await tag(), 'rundum-police');
  assert.equal(await rename(''), 200);
  assert.equal(await tag(), `pacts:${id}`);
});

test('the import brings stored links and tagged documents', async () => {
  const old = { contracts: [
    { id: 'abcdef12-3456', contractId: 'A', name: 'Tagged', documents: [{ documentId: 1 }] },
    { id: 'ffffffff-3456', contractId: 'B', name: 'Own tag', paperlessTag: 'C:ABCDEF12' },
    { id: 'eeeeeeee-3456', contractId: 'C', name: 'None' },
  ] };
  const tagged = await paperless.byTag(['c:abcdef12', 'C:ABCDEF12', 'c:eeeeeeee']);
  const db = openDb(null);
  const store = createStore(db);
  importContracts(db, old, true); // like before Paperless was connected
  assert.deepEqual([1, 2, 3].map(store.documentIds), [[1], [], []]);
  store.unlinkDocument(1, 1);
  assert.equal(fillIn(db, old, false, tagged).filled.length, 2);
  fillIn(db, old, true, tagged);
  assert.deepEqual([1, 2, 3].map(store.documentIds), [[1, 2, 3], [2, 3], []]);
  store.unlinkDocument(2, 3);
  fillIn(db, old, true, tagged);
  assert.deepEqual(store.documentIds(2), [2]); // what was removed stays removed
});
