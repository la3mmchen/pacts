import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// Each entry upgrades the database by one version. Only ever add to the end.
export const MIGRATIONS = [
  `
  CREATE TABLE members (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    kind TEXT NOT NULL CHECK (kind IN ('person', 'thing'))
  ) STRICT;
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    member_id INTEGER NOT NULL UNIQUE REFERENCES members(id),
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL
  ) STRICT;
  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE invites (
    member_id INTEGER PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE contracts (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL,
    name TEXT NOT NULL,
    company TEXT NOT NULL,
    reference TEXT NOT NULL,
    category TEXT NOT NULL,
    amount REAL NOT NULL,
    frequency TEXT NOT NULL,
    direction TEXT NOT NULL,
    notes TEXT NOT NULL,
    terms TEXT NOT NULL,
    loan TEXT,
    saving TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    ends_on TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) STRICT;
  CREATE TABLE contract_members (
    contract_id INTEGER NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    PRIMARY KEY (contract_id, member_id)
  ) STRICT;
  CREATE TABLE decisions (
    id INTEGER PRIMARY KEY,
    contract_id INTEGER NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    choice TEXT NOT NULL,
    deadline TEXT,
    ends_on TEXT,
    until TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) STRICT;
  CREATE INDEX decisions_by_contract ON decisions(contract_id, id);
  `,
  'ALTER TABLE contracts ADD COLUMN remind INTEGER NOT NULL DEFAULT 0',
  // Where an imported contract came from, so importing twice does not make doubles.
  'ALTER TABLE contracts ADD COLUMN source_id TEXT; CREATE UNIQUE INDEX contracts_by_source ON contracts(source_id);',
  "ALTER TABLE contracts ADD COLUMN contact TEXT NOT NULL DEFAULT '{}'; ALTER TABLE contracts ADD COLUMN since TEXT;",
  // Numbers of documents in Paperless
  `CREATE TABLE contract_documents (
    contract_id INTEGER NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    document_id INTEGER NOT NULL,
    PRIMARY KEY (contract_id, document_id)
  ) STRICT;`,
  'ALTER TABLE contracts ADD COLUMN keep INTEGER NOT NULL DEFAULT 0',
  // Documents someone said do not belong to a contract, so they are not suggested again.
  `CREATE TABLE rejected_documents (
    contract_id INTEGER NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    document_id INTEGER NOT NULL,
    PRIMARY KEY (contract_id, document_id)
  ) STRICT;`,
  // What a contract cost before its price changed. `until` is the day the new price was entered.
  `CREATE TABLE prices (
    id INTEGER PRIMARY KEY,
    contract_id INTEGER NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    amount REAL NOT NULL,
    frequency TEXT NOT NULL,
    until TEXT NOT NULL
  ) STRICT;
  CREATE INDEX prices_by_contract ON prices(contract_id, until);`,
  // The last day someone entered a different price, to tell corrections from real changes.
  'ALTER TABLE contracts ADD COLUMN priced_on TEXT',
  // "running" becomes three kinds. The first guess is marked, so someone can check it.
  `ALTER TABLE contracts ADD COLUMN insurance TEXT;
  ALTER TABLE contracts ADD COLUMN home TEXT;
  ALTER TABLE contracts ADD COLUMN kind_guessed INTEGER NOT NULL DEFAULT 0;
  UPDATE contracts SET kind_guessed = 1, kind = CASE
    WHEN category = 'Insurance' OR name LIKE '%versicherung%' OR name LIKE '%insurance%' THEN 'insurance'
    WHEN category = 'Home' THEN 'home'
    ELSE 'subscription' END WHERE kind = 'running';`,
  // What is left of a loan, or what savings are worth, as the bank or insurer wrote it
  `CREATE TABLE statements (
    id INTEGER PRIMARY KEY,
    contract_id INTEGER NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    value REAL NOT NULL,
    paid_in REAL,
    UNIQUE (contract_id, date)
  ) STRICT;`,
  // What happened to the contracts. It starts with what is known from before: when they were added, decisions and new prices.
  `CREATE TABLE changes (
    id INTEGER PRIMARY KEY,
    contract_id INTEGER REFERENCES contracts(id) ON DELETE SET NULL,
    name TEXT,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    decision_id INTEGER REFERENCES decisions(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    parts TEXT NOT NULL DEFAULT '[]',
    at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) STRICT;
  CREATE INDEX changes_by_contract ON changes(contract_id);
  INSERT INTO changes (contract_id, user_id, decision_id, action, parts, at)
    SELECT id AS contract_id, NULL AS user_id, NULL AS decision_id, 'added' AS action, '[]' AS parts, created_at AS at FROM contracts
    UNION ALL
    SELECT d.contract_id, d.user_id, d.id, CASE d.choice WHEN 'sent' THEN 'cancelled' ELSE 'kept' END, '[]', d.created_at
      FROM decisions d JOIN contracts c ON c.id = d.contract_id
      WHERE d.user_id IS NOT NULL AND (d.choice = 'sent' OR (d.choice = 'keep' AND c.kind NOT IN ('loan', 'saving')))
    UNION ALL
    SELECT p.contract_id, NULL, NULL, 'changed', '["price"]', MIN(p.until || ' 12:00:00', CURRENT_TIMESTAMP)
      FROM prices p JOIN contracts c ON c.id = p.contract_id WHERE p.until > substr(c.created_at, 1, 10)
    ORDER BY at;`,
  // What brings in money becomes a kind of its own. The old app said which contracts do, so this is no guess.
  "UPDATE contracts SET kind = 'income', kind_guessed = 0 WHERE direction = 'income' AND kind NOT IN ('loan', 'saving')",
  'ALTER TABLE contracts ADD COLUMN revisit INTEGER NOT NULL DEFAULT 0',
  // Only the form used to set the last update. Now that it is shown, it catches up with everything else that is known.
  `UPDATE contracts SET updated_at = MAX(updated_at,
    COALESCE((SELECT MAX(at) FROM changes WHERE contract_id = contracts.id), ''),
    COALESCE((SELECT MAX(created_at) FROM decisions WHERE contract_id = contracts.id), ''))`,
  // Senders and tags in Paperless whose documents all belong to a contract. linked = 0: someone said no, so Pacts does not ask again.
  `CREATE TABLE contract_sources (
    contract_id INTEGER NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('sender', 'tag')),
    paperless_id INTEGER NOT NULL,
    linked INTEGER NOT NULL,
    PRIMARY KEY (contract_id, type, paperless_id)
  ) STRICT;`,
  // Several insurances in one contract
  "ALTER TABLE contracts ADD COLUMN blocks TEXT NOT NULL DEFAULT '[]'",
  // The tag someone chose for the documents of a contract in Paperless. Without one, Pacts has a name for it.
  'ALTER TABLE contracts ADD COLUMN paperless_tag TEXT',
];

export type Db = DatabaseSync;

export function openDb(dir: string | null): Db {
  if (dir) mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(dir ? join(dir, 'pacts.db') : ':memory:');
  // No WAL mode: it needs shared memory, which is not reliable on folders mounted into Docker.
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  if (version > MIGRATIONS.length) throw new Error('This database was made by a newer version of Pacts.');
  for (let i = version; i < MIGRATIONS.length; i++) transaction(db, () => db.exec(`${MIGRATIONS[i]}; PRAGMA user_version = ${i + 1};`));
  return db;
}

/** All or nothing. Inside another transaction, it becomes part of that one. */
export function transaction<T>(db: Db, run: () => T): T {
  if (db.isTransaction) return run();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = run();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
