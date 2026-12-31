// Writes a complete copy of the database to <data>/backups. Safe while the app is running.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { openDb } from './db.ts';

const data = process.env.DATA_DIR ?? '../data';
const folder = join(data, 'backups');
mkdirSync(folder, { recursive: true });
const file = join(folder, `pacts-${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}.db`);
openDb(data).prepare('VACUUM INTO ?').run(file);
console.log(`Backup written to ${file}`);
