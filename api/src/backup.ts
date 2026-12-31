// Writes a complete copy of the database to <data>/backups. Safe while the app is running.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { type Db, openDb } from './db.ts';

export function backup(db: Db, data: string): string {
  const folder = join(data, 'backups');
  mkdirSync(folder, { recursive: true });
  const file = join(folder, `pacts-${new Date().toISOString().replaceAll(':', '-').replace('Z', '')}.db`);
  db.prepare('VACUUM INTO ?').run(file);
  return file;
}

if (import.meta.main) {
  const data = process.env.DATA_DIR ?? '../data';
  console.log(`Backup written to ${backup(openDb(data), data)}`);
}
