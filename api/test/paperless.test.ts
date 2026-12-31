import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.ts';
import { createAuth } from '../src/auth.ts';
import { openDb } from '../src/db.ts';
import { fillIn, importContracts } from '../src/import-contracts.ts';
import { clues, createPaperless, type Paperless, wordsOf } from '../src/paperless.ts';
import { createStore } from '../src/store.ts';
import { newContractSchema } from '../src/types.ts';

// Answers like Paperless-ngx 3.6, as far as Pacts asks.
let mode: 'ok' | 'down' | 'login' = 'ok';
const asked: URL[] = [];
const DOCS = [
  { id: 1, title: 'Rechnung', created: '2026-02-01', correspondent: 5, document_type: null, tags: [] as number[] },
  { id: 2, title: 'Kfz Police', created: '2025-01-01T00:00:00+01:00', correspondent: 5, document_type: 9, tags: [3] },
  { id: 3, title: 'Other', created: '2026-03-01', correspondent: null, document_type: null, tags: [3] },
];
const fake = createServer((req, res) => {
  const url = new URL(req.url!, 'http://x');
  asked.push(url);
  if (mode === 'login') return void res.writeHead(302, { location: 'https://login.example' }).end();
  if (mode === 'down' || req.headers.authorization !== 'Token secret') return void res.writeHead(401).end('{}');
  const all: Record<string, { id: number; tags?: number[] }[]> = {
    '/api/documents/': DOCS, '/api/correspondents/': [{ id: 5, name: 'Alba' }] as any, '/api/document_types/': [{ id: 9, name: 'Contract' }] as any, '/api/tags/': [{ id: 3, name: 'c:abcdef12' }, { id: 4, name: 'x' }] as any,
  };
  const p = url.searchParams;
  const ids = p.get('id__in')?.split(',').map(Number);
  const tag = Number(p.get('tags__id__all'));
  const found = (all[url.pathname] ?? []).filter((d) => (!ids || ids.includes(d.id)) && (!tag || d.tags?.includes(tag)));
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

test('suggestions and search', async () => {
  assert.deepEqual(wordsOf('Alba Versicherung GmbH, Kfz & Kfz'), ['alba', 'versicherung', 'kfz']);
  assert.deepEqual((await paperless.suggest('Alba GmbH', 'Kfz')).map((d) => d.id), [2, 1, 3]);
  assert.equal(asked.findLast((u) => u.searchParams.has('query'))!.searchParams.get('query'), 'alba* OR kfz');
  await paperless.search('Strom (2026) OR:"x');
  assert.equal(asked.findLast((u) => u.searchParams.has('query'))!.searchParams.get('query'), 'strom* 2026* or* x*'); // no search commands
  const before = asked.length;
  assert.deepEqual([await paperless.search('"*('), await paperless.suggest('', 'AG')], [[], []]);
  assert.equal(asked.length, before);
});

test('one word in common is not enough to belong to a contract', async () => {
  const queryFor = async (company: string, name: string) => {
    await paperless.suggest(company, name);
    return asked.findLast((u) => u.searchParams.has('query'))!.searchParams.get('query');
  };
  assert.equal(await queryFor('Disney', 'Disney Plus'), 'disney*');
  assert.equal(await queryFor('', 'Disney Plus'), 'disney*');
  assert.equal(await queryFor('Stadtwerke München GmbH', 'Strom'), '(stadtwerke* AND münchen*) OR strom*');
  assert.equal(await queryFor('Allianz Versicherungs-AG', 'Hausratversicherung'), 'allianz* OR hausratversicherung*');
  assert.equal(await queryFor('Deutsche Bank', 'Premium Service'), 'deutsche* AND bank*');
  assert.equal(await queryFor('', 'Versicherung'), 'versicherung*'); // nothing better to go by

  assert.deepEqual(clues('Netflix', 'Netflix Duo'), [['netflix']]);
  assert.deepEqual(clues('', 'Handy Alex', ['Alex', 'Kim']), [['handy']]);
  assert.deepEqual(clues('', 'Gas heating'), [['gas'], ['heating']]);
  assert.deepEqual(clues('', ''), []);

  const extra = [
    { id: 11, title: 'Privathaftpflicht Plus', created: '2026-05-01' }, { id: 12, title: 'Hausrat PlusSchutz 2026', created: '2026-04-01' },
    { id: 13, title: 'Rechnung Disney+ April', created: '2026-03-01' }, { id: 14, title: 'Stadt München, Bescheid', created: '2026-02-01' }, { id: 15, title: 'Stadtwerke München Abschlag', created: '2026-01-01' },
  ].map((d) => ({ ...d, correspondent: null, document_type: null, tags: [] }));
  DOCS.push(...extra);
  const sure = async (company: string, name: string) => (await paperless.suggest(company, name, { sure: true })).map((d) => d.id);
  try {
    assert.deepEqual(await sure('Disney', 'Disney Plus'), [13]);
    assert.deepEqual(await sure('The Walt Disney Company', 'Disney Plus'), [13]);
    assert.deepEqual(await sure('Stadtwerke München', 'Strom'), [15]);
    assert.deepEqual(await sure('', 'Haftpflicht'), [11]); // also inside a longer word
    assert.deepEqual(await sure('ING', 'Girokonto'), []); // not in every word with these letters
  } finally {
    DOCS.splice(-extra.length);
  }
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
  assert.equal((await call('GET', `${docs}/search`)).body.length, 3);
  assert.deepEqual((await call('GET', '/export')).body.contracts[0].documentIds, [2]);

  const ids = async (path: string) => (await call('GET', `${docs}/${path}`)).body.map((d: any) => d.id).sort();
  assert.deepEqual(await ids('suggested'), [1]); // 2 is linked, and nothing in 3 fits
  assert.equal((await call('PUT', `${docs}/1/rejected`)).status, 200);
  assert.deepEqual([await ids('suggested'), await ids('search'), await ids('search?q=x')], [[], [2, 3], [1, 2, 3]]); // still found by searching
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
