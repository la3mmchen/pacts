import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { isIPv6 } from 'node:net';
import { type Db, transaction } from './db.ts';
import { HttpError } from './errors.ts';

const DAY = 864e5;
export const SESSION_DAYS = 30;
const INVITE_DAYS = 7;

// Tokens are random, so a plain hash is enough. The database never holds a usable one.
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const newToken = () => randomBytes(32).toString('base64url');

/** Compares two texts without giving away through timing how much of them matches. */
export const sameText = (a: string, b: string) => timingSafeEqual(Buffer.from(hashToken(a)), Buffer.from(hashToken(b)));

const COST = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) => scrypt(password.normalize('NFKC'), salt, 32, COST, (error, key) => (error ? reject(error) : resolve(key))));

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString('base64')}:${(await derive(password, salt)).toString('base64')}`;
}
async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [salt, key] = stored.split(':').map((part) => Buffer.from(part, 'base64'));
  return timingSafeEqual(await derive(password, salt), key);
}
// Checked for unknown usernames, so they take as long as known ones.
const DUMMY = `${Buffer.alloc(16).toString('base64')}:${Buffer.alloc(32).toString('base64')}`;

export interface User {
  id: number;
  memberId: number;
  name: string;
}

export function createAuth(db: Db) {
  const hasUsers = () => Boolean(db.prepare('SELECT 1 FROM users LIMIT 1').get());
  const insertUser = (memberId: number, username: string, hash: string) => {
    if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) throw new HttpError(409, 'That username is already taken');
    return Number(db.prepare('INSERT INTO users (member_id, username, password_hash) VALUES (?, ?, ?)').run(memberId, username, hash).lastInsertRowid);
  };
  const openInvite = (token: string) =>
    db.prepare('SELECT i.member_id AS memberId, m.name FROM invites i JOIN members m ON m.id = i.member_id WHERE i.token_hash = ? AND i.expires_at > ?')
      .get(hashToken(token), Date.now()) as { memberId: number; name: string } | undefined;

  return {
    hasUsers,
    /** The very first account. Only works while there is none. */
    async setup(name: string, username: string, password: string): Promise<number> {
      if (hasUsers()) throw new HttpError(409, 'Pacts is already set up');
      const hash = await hashPassword(password);
      return transaction(db, () => {
        if (hasUsers()) throw new HttpError(409, 'Pacts is already set up');
        const known = db.prepare("SELECT id FROM members WHERE name = ? AND kind = 'person'").get(name) as { id: number } | undefined;
        const memberId = known?.id ?? Number(db.prepare("INSERT INTO members (name, kind) VALUES (?, 'person')").run(name).lastInsertRowid);
        return insertUser(memberId, username, hash);
      });
    },
    async login(username: string, password: string): Promise<number | null> {
      const { password_hash } = (db.prepare('SELECT password_hash FROM users WHERE username = ?').get(username) ?? { password_hash: DUMMY }) as { password_hash: string };
      if (!(await checkPassword(password, password_hash))) return null;
      // Asked again, because the password may have been changed while checking.
      const user = db.prepare('SELECT id FROM users WHERE username = ? AND password_hash = ?').get(username, password_hash) as { id: number } | undefined;
      return user?.id ?? null;
    },
    startSession(userId: number): string {
      const token = newToken();
      db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
      db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(hashToken(token), userId, Date.now() + SESSION_DAYS * DAY);
      return token;
    },
    /** Also signs out every other device. */
    async changePassword(userId: number, current: string, next: string, keepToken: string): Promise<boolean> {
      const { password_hash } = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId) as { password_hash: string };
      if (!(await checkPassword(current, password_hash))) return false;
      const hash = await hashPassword(next);
      transaction(db, () => {
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, userId);
        db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').run(userId, hashToken(keepToken));
      });
      return true;
    },
    async resetPassword(username: string, next: string): Promise<boolean> {
      const user = db.prepare('SELECT id FROM users WHERE username = ?').get(username) as { id: number } | undefined;
      if (!user) return false;
      const hash = await hashPassword(next);
      transaction(db, () => {
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, user.id);
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
      });
      return true;
    },
    endSession: (token: string) => void db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token)),
    userOf: (token: string | undefined): User | null =>
      (token &&
        (db.prepare(`SELECT u.id, u.member_id AS memberId, m.name FROM sessions s JOIN users u ON u.id = s.user_id JOIN members m ON m.id = u.member_id
          WHERE s.token_hash = ? AND s.expires_at > ?`).get(hashToken(token), Date.now()) as User | undefined)) || null,

    /** A one-time link for a person. Making a new one replaces the old one. */
    invite(memberId: number): string {
      const token = newToken();
      db.prepare('INSERT OR REPLACE INTO invites (member_id, token_hash, expires_at) VALUES (?, ?, ?)').run(memberId, hashToken(token), Date.now() + INVITE_DAYS * DAY);
      return token;
    },
    cancelInvite: (memberId: number) => void db.prepare('DELETE FROM invites WHERE member_id = ?').run(memberId),
    inviteName(token: string): string {
      const invite = openInvite(token);
      if (!invite) throw new HttpError(404, 'This invite is no longer valid');
      return invite.name;
    },
    async acceptInvite(token: string, username: string, password: string): Promise<number> {
      if (!openInvite(token)) throw new HttpError(404, 'This invite is no longer valid');
      const hash = await hashPassword(password);
      return transaction(db, () => {
        const invite = openInvite(token); // it may have been used while hashing
        if (!invite) throw new HttpError(404, 'This invite is no longer valid');
        db.prepare('DELETE FROM invites WHERE member_id = ?').run(invite.memberId);
        return insertUser(invite.memberId, username, hash);
      });
    },
  };
}

const WINDOW = 15 * 60 * 1000;
const MAX_FAILURES = 10;

/** One IPv6 connection owns a whole block of addresses (/56), so the block counts as one address. */
export function addressBlock(ip: string): string {
  if (!isIPv6(ip)) return ip;
  const [head, tail = []] = new URL(`http://[${ip.replace(/%.*/, '')}]`).hostname.slice(1, -1).split('::').map((part) => part.split(':').filter(Boolean));
  if (!head.length && tail.length === 3 && tail[0] === 'ffff') return tail.join(':'); // an IPv4 address written as IPv6
  const groups = [...head, ...Array(8 - head.length - tail.length).fill('0'), ...tail];
  return groups.slice(0, 4).map((group) => group.padStart(4, '0')).join('').slice(0, 14);
}

/** Slows down password guessing, per address. In memory, so a restart clears it. */
export class LoginLimiter {
  private failures = new Map<string, { count: number; resetAt: number }>();

  /** Seconds to wait, or 0. */
  retryAfter(ip: string): number {
    const entry = this.failures.get(ip);
    return entry && entry.resetAt > Date.now() && entry.count >= MAX_FAILURES ? Math.ceil((entry.resetAt - Date.now()) / 1000) : 0;
  }
  fail(ip: string) {
    const now = Date.now();
    if (this.failures.size > 5000) for (const [key, e] of this.failures) if (e.resetAt <= now) this.failures.delete(key);
    const entry = this.failures.get(ip);
    if (entry && entry.resetAt > now) entry.count++;
    else this.failures.set(ip, { count: 1, resetAt: now + WINDOW });
  }
  /** Takes back the one attempt that was right. The wrong ones still count. */
  forgive(ip: string) {
    const entry = this.failures.get(ip);
    if (entry && --entry.count <= 0) this.failures.delete(ip);
  }
}
