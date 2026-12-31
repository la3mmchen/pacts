import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openDb } from '../src/db.ts';
import { createStore } from '../src/store.ts';

test('example data never touches a real server', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'pacts-test-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const run = (secure: string, ...args: string[]) =>
    spawnSync(process.execPath, [join(import.meta.dirname, '../src/seed.ts'), ...args], { env: { ...process.env, DATA_DIR: dir, COOKIE_SECURE: secure }, encoding: 'utf8' });

  assert.equal(run('true').status, 1);
  assert.equal(existsSync(join(dir, 'pacts.db')), false);

  let db = openDb(dir);
  createStore(db).addMember('Someone real', 'person');
  db.close();
  const reset = run('true', '--reset');
  assert.equal(reset.status, 1);
  assert.match(reset.stderr, /real server/);
  assert.equal(run('false').status, 1); // not empty, so not without --reset either
  db = openDb(dir);
  assert.deepEqual(createStore(db).members().map((m) => m.name), ['Someone real']);
  db.close();

  assert.equal(run('false', '--reset').status, 0); // still works locally
});
