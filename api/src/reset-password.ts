// Gives someone a new password and signs them out everywhere:  node src/reset-password.ts <username>
import { randomBytes } from 'node:crypto';
import { createAuth } from './auth.ts';
import { openDb } from './db.ts';

const username = process.argv[2]?.trim().toLowerCase();
const password = randomBytes(12).toString('base64url');
const db = openDb(process.env.DATA_DIR ?? '../data');
if (!username || !(await createAuth(db).resetPassword(username, password))) {
  console.error(username ? `There is no login "${username}".` : 'Please give a username.');
  process.exitCode = 1;
} else console.log(`New password for ${username}: ${password}\nPlease change it on the Household page after signing in.`);
db.close();
