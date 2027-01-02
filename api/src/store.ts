import { isDeepStrictEqual } from 'node:util';
import { type Action, type ChangeRow, type Part, partsOf } from './changes.ts';
import { addMonths } from './dates.ts';
import { type Db, transaction } from './db.ts';
import { HttpError } from './errors.ts';
import { samePrice } from './money.ts';
import type { SourceRef } from './paperless.ts';
import { type Choice, type Contract, type ContractInput, type Decision, runs, type Statement } from './types.ts';

export interface Member {
  id: number;
  name: string;
  kind: 'person' | 'thing';
  access: 'login' | 'invited' | 'none';
}

const COLUMNS = ['kind', 'name', 'company', 'reference', 'category', 'amount', 'frequency', 'direction', 'notes', 'remind', 'terms', 'loan', 'saving', 'insurance', 'blocks', 'home', 'contact', 'since', 'keep', 'revisit'] as const;
const values = (input: ContractInput) =>
  COLUMNS.map((column) => {
    const value = input[column];
    if (typeof value === 'boolean') return Number(value);
    return typeof value === 'object' ? value && JSON.stringify(value) : value;
  });

/** What brings in money is a kind of its own, so the direction follows the kind. Imported loans and savings keep theirs until someone changes the kind. */
const withDirection = (input: ContractInput, old?: Contract): ContractInput => ({
  ...input, direction: input.kind === 'income' ? 'income' : runs(input) || (old && old.kind !== input.kind) ? 'expense' : input.direction,
});

type Row = Record<string, any>;
const SELECT = `SELECT c.*, (SELECT json_group_array(member_id) FROM (SELECT member_id FROM contract_members WHERE contract_id = c.id ORDER BY member_id)) AS member_ids,
  (SELECT json_group_array(json_object('id', id, 'amount', amount, 'frequency', frequency, 'until', until)) FROM (SELECT * FROM prices WHERE contract_id = c.id ORDER BY until DESC, id DESC)) AS prices,
  (SELECT json_group_array(json_object('id', id, 'date', date, 'value', value, 'paidIn', paid_in)) FROM (SELECT * FROM statements WHERE contract_id = c.id ORDER BY date)) AS statements,
  EXISTS (SELECT 1 FROM changes WHERE contract_id = c.id AND user_id IS NOT NULL) AS seen FROM contracts c`;
/** SQLite keeps moments in UTC, but does not say so. */
const iso = (at: string) => `${at.replace(' ', 'T')}Z`;
const toContract = (row: Row): Contract => ({
  id: row.id, kind: row.kind, name: row.name, company: row.company, reference: row.reference, category: row.category,
  amount: row.amount, frequency: row.frequency, direction: row.direction, notes: row.notes, remind: Boolean(row.remind), terms: JSON.parse(row.terms),
  loan: row.loan && JSON.parse(row.loan), saving: row.saving && JSON.parse(row.saving), insurance: row.insurance && JSON.parse(row.insurance), blocks: JSON.parse(row.blocks), home: row.home && JSON.parse(row.home),
  contact: JSON.parse(row.contact), since: row.since, keep: Boolean(row.keep), revisit: Boolean(row.revisit),
  status: row.status, endsOn: row.ends_on, memberIds: JSON.parse(row.member_ids), prices: JSON.parse(row.prices), statements: JSON.parse(row.statements), guessed: Boolean(row.kind_guessed), updatedAt: iso(row.updated_at), seen: Boolean(row.seen),
});
const toDecision = (row: Row): Decision => ({
  contractId: row.contract_id, choice: row.choice, deadline: row.deadline, endsOn: row.ends_on, until: row.until,
});

/** Who did it. Null for scripts. */
type Who = number | null;

export function createStore(db: Db) {
  /** A contract shows when it was last updated, so every change to one has to end up here. */
  const touch = (contractId: number) => void db.prepare('UPDATE contracts SET updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(contractId);
  const log = (contractId: number, userId: Who, action: Action, parts: Part[] = [], decisionId: number | null = null) => {
    db.prepare('INSERT INTO changes (contract_id, user_id, action, parts, decision_id) VALUES (?, ?, ?, ?, ?)').run(contractId, userId, action, JSON.stringify(parts), decisionId);
    touch(contractId);
  };
  /** Runs one statement and remembers it, unless it changed nothing. */
  const logged = (contractId: number, userId: Who, part: Part, sql: string, ...params: (string | number | null)[]) =>
    transaction(db, () => {
      if (db.prepare(sql).run(...params).changes) log(contractId, userId, 'changed', [part]);
    });
  const setMembers = (id: number, memberIds: number[]) => {
    db.prepare('DELETE FROM contract_members WHERE contract_id = ?').run(id);
    for (const memberId of new Set(memberIds)) {
      if (!db.prepare('SELECT 1 FROM members WHERE id = ?').get(memberId)) throw new HttpError(400, 'Unknown person or thing');
      db.prepare('INSERT INTO contract_members VALUES (?, ?)').run(id, memberId);
    }
  };

  /**
   * Keeps the old price before a new one replaces it.
   * Within a month of adding the contract or of the last change, a new price is taken as a correction.
   */
  const keepPrice = (id: number, next: ContractInput, today: string) => {
    const old = store.contract(id);
    if (samePrice(old, next)) return;
    const { priced } = db.prepare("SELECT MAX(substr(created_at, 1, 10), COALESCE(priced_on, '')) AS priced FROM contracts WHERE id = ?").get(id) as { priced: string };
    const correction = priced > addMonths(today, -1);
    const last = old.prices[0];
    const back = correction && last && samePrice(last, next); // back to what it was, so it never changed
    if (back) store.deletePrice(id, last.id);
    db.prepare('UPDATE contracts SET priced_on = ? WHERE id = ?').run(back ? null : today, id);
    const over = old.status === 'cancelled' && (!old.endsOn || old.endsOn < today);
    const notStarted = next.since && next.since > today;
    if (correction || over || notStarted || !old.amount || old.frequency === 'one-time' || next.frequency === 'one-time') return;
    db.prepare('INSERT INTO prices (contract_id, amount, frequency, until) VALUES (?, ?, ?, ?)').run(id, old.amount, old.frequency, today);
  };

  const store = {
    contracts: (): Contract[] => (db.prepare(`${SELECT} ORDER BY c.id`).all() as Row[]).map(toContract),
    contract(id: number): Contract {
      const row = db.prepare(`${SELECT} WHERE c.id = ?`).get(id) as Row | undefined;
      if (!row) throw new HttpError(404, 'Contract not found');
      return toContract(row);
    },
    addContract: (given: ContractInput, userId: Who = null): number =>
      transaction(db, () => {
        const input = withDirection(given);
        const { lastInsertRowid } = db.prepare(`INSERT INTO contracts (${COLUMNS.join(', ')}) VALUES (${COLUMNS.map(() => '?').join(', ')})`).run(...values(input));
        setMembers(Number(lastInsertRowid), input.memberIds);
        log(Number(lastInsertRowid), userId, 'added');
        return Number(lastInsertRowid);
      }),
    updateContract: (id: number, given: ContractInput, today: string, userId: Who = null, removedPrices: number[] = []) =>
      transaction(db, () => {
        const old = store.contract(id);
        const input = withDirection(given, old);
        const kept = input.keep && !old.keep;
        const parts = partsOf(old, input).filter((part) => !kept || part !== 'reminder');
        if (kept) log(id, userId, 'kept');
        if (parts.length) log(id, userId, 'changed', parts);
        keepPrice(id, input, today);
        db.prepare(`UPDATE contracts SET ${COLUMNS.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...values(input), id);
        setMembers(id, input.memberIds);
        for (const priceId of removedPrices) store.deletePrice(id, priceId, userId);
        if (!isDeepStrictEqual(store.contract(id), old)) touch(id); // also for what is no news, but not if it was saved as it was
      }),
    deletePrice: (contractId: number, priceId: number, userId: Who = null) => logged(contractId, userId, 'price', 'DELETE FROM prices WHERE contract_id = ? AND id = ?', contractId, priceId),
    /** One per day: entering the same day again corrects it. */
    addStatement: (contractId: number, s: Omit<Statement, 'id'>, userId: Who = null) =>
      logged(contractId, userId, 'statements', 'INSERT INTO statements (contract_id, date, value, paid_in) VALUES (?, ?, ?, ?) ON CONFLICT (contract_id, date) DO UPDATE SET value = excluded.value, paid_in = excluded.paid_in', contractId, s.date, s.value, s.paidIn),
    deleteStatement: (contractId: number, statementId: number, userId: Who = null) => logged(contractId, userId, 'statements', 'DELETE FROM statements WHERE contract_id = ? AND id = ?', contractId, statementId),
    /** Someone has looked at it, and everything is still right. */
    check: (id: number, userId: Who) => transaction(db, () => log(id, userId, 'checked')),
    /** Someone has looked at the kind Pacts guessed: of one contract, or of all. */
    confirmKind: (id: number | null) => void db.prepare('UPDATE contracts SET kind_guessed = 0 WHERE ? IS NULL OR id = ?').run(id, id),
    deleteContract: (id: number, userId: Who = null) =>
      transaction(db, () => {
        log(id, userId, 'deleted');
        db.prepare('UPDATE changes SET name = (SELECT name FROM contracts WHERE id = ?) WHERE contract_id = ?').run(id, id); // all that is left of it
        db.prepare('DELETE FROM contracts WHERE id = ?').run(id);
      }),
    /** Everything that happened, newest first. */
    changes: (): ChangeRow[] =>
      (db.prepare(`
        SELECT h.id, h.contract_id, COALESCE(c.name, h.name, '') AS name, h.user_id, m.name AS who, h.action, h.parts, h.at
        FROM changes h LEFT JOIN contracts c ON c.id = h.contract_id LEFT JOIN users u ON u.id = h.user_id LEFT JOIN members m ON m.id = u.member_id ORDER BY h.at DESC, h.id DESC
      `).all() as Row[]).map((row) => ({
        id: row.id, contractId: row.contract_id, name: row.name, userId: row.user_id, by: row.who, action: row.action, parts: JSON.parse(row.parts), at: iso(row.at),
      })),

    documentIds: (contractId: number): number[] =>
      (db.prepare('SELECT document_id FROM contract_documents WHERE contract_id = ? ORDER BY document_id').all(contractId) as Row[]).map((row) => row.document_id),
    linkDocument: (contractId: number, documentId: number, userId: Who = null) =>
      transaction(db, () => {
        logged(contractId, userId, 'documents', 'INSERT OR IGNORE INTO contract_documents VALUES (?, ?)', contractId, documentId);
        db.prepare('DELETE FROM rejected_documents WHERE contract_id = ? AND document_id = ?').run(contractId, documentId);
      }),
    rejectDocument: (contractId: number, documentId: number) => void db.prepare('INSERT OR IGNORE INTO rejected_documents VALUES (?, ?)').run(contractId, documentId),
    rejectedIds: (contractId: number): number[] =>
      (db.prepare('SELECT document_id FROM rejected_documents WHERE contract_id = ?').all(contractId) as Row[]).map((row) => row.document_id),
    unlinkDocument: (contractId: number, documentId: number, userId: Who = null) => logged(contractId, userId, 'documents', 'DELETE FROM contract_documents WHERE contract_id = ? AND document_id = ?', contractId, documentId),

    /** Senders and tags someone was asked about. Of those that are linked, all documents belong to the contract. */
    sources: (contractId: number): (SourceRef & { linked: boolean })[] =>
      (db.prepare('SELECT * FROM contract_sources WHERE contract_id = ? ORDER BY type DESC, paperless_id').all(contractId) as Row[]).map((row) => ({ type: row.type, id: row.paperless_id, linked: Boolean(row.linked) })),
    linkSource: (contractId: number, { type, id }: SourceRef, userId: Who = null) =>
      logged(contractId, userId, 'documents', 'INSERT INTO contract_sources VALUES (?, ?, ?, 1) ON CONFLICT DO UPDATE SET linked = 1 WHERE linked = 0', contractId, type, id),
    rejectSource: (contractId: number, { type, id }: SourceRef) => void db.prepare('INSERT OR IGNORE INTO contract_sources VALUES (?, ?, ?, 0)').run(contractId, type, id),
    /** Taking it back is a no, too. */
    unlinkSource: (contractId: number, { type, id }: SourceRef, userId: Who = null) =>
      logged(contractId, userId, 'documents', 'UPDATE contract_sources SET linked = 0 WHERE contract_id = ? AND type = ? AND paperless_id = ? AND linked = 1', contractId, type, id),
    /** Senders that belong to another contract as a whole. */
    takenSenders: (contractId: number): number[] =>
      (db.prepare("SELECT paperless_id FROM contract_sources WHERE contract_id <> ? AND type = 'sender' AND linked = 1").all(contractId) as Row[]).map((row) => row.paperless_id),
    /** The tag for the documents of a contract in Paperless: the one someone chose, or else the original one. */
    paperlessTag(contractId: number): string {
      const { paperless_tag: chosen } = db.prepare('SELECT paperless_tag FROM contracts WHERE id = ?').get(contractId) as Row;
      return chosen ?? store.originalTag(contractId);
    },
    /** An imported contract brings its tag along, or has the start of its old ID. The others go by their number. */
    originalTag(contractId: number): string {
      const { notes, source_id: source } = db.prepare('SELECT notes, source_id FROM contracts WHERE id = ?').get(contractId) as Row;
      const own = /^Paperless tag: (.+)$/m.exec(notes)?.[1].trim();
      return own || (source?.startsWith('contracts:') ? `c:${source.slice('contracts:'.length).slice(0, 8)}` : `pacts:${contractId}`);
    },
    /** Without a name, it is the original one again. */
    setPaperlessTag(contractId: number, tag: string, userId: Who = null) {
      const chosen = tag && tag !== store.originalTag(contractId) ? tag : null;
      logged(contractId, userId, 'details', 'UPDATE contracts SET paperless_tag = ? WHERE id = ? AND paperless_tag IS NOT ?', chosen, contractId, chosen);
    },

    /** The latest decision per contract. */
    decisions: (): Decision[] =>
      (db.prepare('SELECT * FROM decisions WHERE id IN (SELECT MAX(id) FROM decisions GROUP BY contract_id)').all() as Row[]).map(toDecision),
    decide: (d: { contractId: number; userId: number | null; choice: Choice; deadline: string | null; endsOn: string | null; until: string | null }) =>
      transaction(db, () => {
        const { lastInsertRowid } = db.prepare('INSERT INTO decisions (contract_id, user_id, choice, deadline, ends_on, until) VALUES (?, ?, ?, ?, ?, ?)')
          .run(d.contractId, d.userId, d.choice, d.deadline, d.endsOn, d.until);
        // An import only repeats what happened long ago. For a loan, "keep" just means that someone has read the message.
        const news = d.userId === null ? null : d.choice === 'sent' ? 'cancelled' : d.choice === 'keep' && runs(store.contract(d.contractId)) ? 'kept' : null;
        if (news) log(d.contractId, d.userId, news, [], Number(lastInsertRowid));
        else touch(d.contractId);
        if (d.choice === 'sent') db.prepare("UPDATE contracts SET status = 'cancelled', ends_on = ? WHERE id = ?").run(d.endsOn, d.contractId);
      }),
    undo: (contractId: number) =>
      transaction(db, () => {
        const last = db.prepare('SELECT * FROM decisions WHERE contract_id = ? ORDER BY id DESC LIMIT 1').get(contractId) as Row | undefined;
        if (!last) throw new HttpError(404, 'Nothing to undo');
        db.prepare('DELETE FROM changes WHERE decision_id = ?').run(last.id);
        db.prepare('DELETE FROM decisions WHERE id = ?').run(last.id);
        if (last.choice === 'sent') db.prepare("UPDATE contracts SET status = 'active', ends_on = NULL WHERE id = ?").run(contractId);
        touch(contractId);
      }),

    members: (): Member[] =>
      db.prepare(`
        SELECT m.id, m.name, m.kind,
          CASE WHEN u.id IS NOT NULL THEN 'login' WHEN i.expires_at > ? THEN 'invited' ELSE 'none' END AS access
        FROM members m LEFT JOIN users u ON u.member_id = m.id LEFT JOIN invites i ON i.member_id = m.id ORDER BY m.id
      `).all(Date.now()).map((row) => ({ ...row }) as unknown as Member),
    member(id: number): Member {
      const member = store.members().find((m) => m.id === id);
      if (!member) throw new HttpError(404, 'Person or thing not found');
      return member;
    },
    addMember(name: string, kind: Member['kind']): number {
      if (db.prepare('SELECT 1 FROM members WHERE name = ?').get(name)) throw new HttpError(409, 'That name is already taken');
      return Number(db.prepare('INSERT INTO members (name, kind) VALUES (?, ?)').run(name, kind).lastInsertRowid);
    },
    updateMember(id: number, change: Partial<Pick<Member, 'name' | 'kind'>>) {
      const member = store.member(id);
      const { name, kind } = { ...member, ...change };
      if (kind === 'thing' && member.access === 'login') throw new HttpError(409, 'Someone with a login cannot be a thing');
      if (db.prepare('SELECT 1 FROM members WHERE name = ? AND id <> ?').get(name, id)) throw new HttpError(409, 'That name is already taken');
      transaction(db, () => {
        db.prepare('UPDATE members SET name = ?, kind = ? WHERE id = ?').run(name, kind, id);
        if (kind === 'thing') db.prepare('DELETE FROM invites WHERE member_id = ?').run(id); // things cannot join
      });
    },
    deleteMember(id: number) {
      if (store.member(id).access === 'login') throw new HttpError(409, 'People with a login cannot be removed');
      transaction(db, () => {
        for (const c of store.contracts()) if (c.memberIds.includes(id)) touch(c.id); // no longer for them
        db.prepare('DELETE FROM members WHERE id = ?').run(id);
      });
    },
  };
  return store;
}
