// What happened to the contracts lately, told in as few lines as possible.
import { isDeepStrictEqual } from 'node:util';
import type { ContractInput } from './types.ts';

/** What someone can change, and the fields behind it. */
const FIELDS = {
  price: ['amount', 'frequency'], terms: ['terms'], reminder: ['remind', 'keep'], type: ['kind', 'direction'], notes: ['notes'], contact: ['contact'], assignment: ['memberIds'],
  details: ['name', 'company', 'reference', 'category', 'since', 'loan', 'saving', 'insurance', 'blocks', 'home'],
} satisfies Record<string, (keyof ContractInput)[]>;
export type Part = keyof typeof FIELDS | 'documents' | 'statements';
const ORDER: Part[] = ['price', 'terms', 'reminder', 'type', 'assignment', 'contact', 'notes', 'documents', 'statements', 'details'];
const inOrder = (parts: Iterable<Part>) => [...new Set(parts)].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));

export type Action = 'added' | 'changed' | 'checked' | 'kept' | 'cancelled' | 'deleted';
/** As it is stored, one for each thing someone did. */
export interface ChangeRow {
  id: number;
  contractId: number | null; // null once the contract is deleted
  name: string;
  userId: number | null; // null if it was not done in the app, or is not known
  by: string | null;
  action: Action;
  parts: Part[];
  at: string;
}
/** As it is shown. */
export interface Change {
  id: number;
  action: Action;
  parts: Part[]; // empty if there is no short way to say it
  at: string;
  by: string | null;
  mine: boolean;
  contracts: { id: number | null; name: string }[];
}

const plain = (value: unknown) => JSON.parse(JSON.stringify(value ?? null));
const sorted = (ids: number[]) => [...new Set(ids)].sort((a, b) => a - b);

/** What is different after an edit. */
export function partsOf(old: ContractInput, next: ContractInput): Part[] {
  // An import left contact details and the start in the notes. Saving a form gives them a field of their own, which is no news.
  const same = (before: unknown, after: unknown) => before === after || (!before && typeof after === 'string' && old.notes.includes(after));
  const isSame = (field: keyof ContractInput) => {
    if (field === 'since') return same(old.since, next.since);
    if (field === 'memberIds') return isDeepStrictEqual(sorted(old.memberIds), sorted(next.memberIds));
    if (field === 'contact') return (Object.keys({ ...old.contact, ...next.contact }) as (keyof ContractInput['contact'])[]).every((key) => same(old.contact[key], next.contact[key]));
    return isDeepStrictEqual(plain(old[field]), plain(next[field]));
  };
  return inOrder((Object.keys(FIELDS) as (keyof typeof FIELDS)[]).filter((part) => !FIELDS[part].every(isSame)));
}

const TOGETHER = 60 * 60 * 1000; // an hour
const MANY = 4; // as many contracts share a line
const SHOWN = 100;
type Entry = ChangeRow & { from: number }; // from: the first of several edits
const keyOf = (row: ChangeRow) => row.contractId ?? row.name;

/** Newest first, like the rows. Edits of one contract within an hour are one, and so is the same thing done to many contracts. */
export function changesOf(rows: ChangeRow[], me: number): Change[] {
  const entries = new Set<Entry>();
  const latest = new Map<number | string, Entry>();
  for (const row of rows) {
    const entry = { ...row, from: Date.parse(row.at) };
    const later = latest.get(keyOf(row));
    if (later?.action === 'changed' && later.userId === row.userId && later.from - entry.from <= TOGETHER) {
      if (row.action === 'changed') {
        later.parts = inOrder([...later.parts, ...row.parts]);
        later.from = entry.from;
        continue;
      }
      if (row.action === 'added') entries.delete(later); // completing a new contract is part of adding it
    }
    entries.add(entry);
    latest.set(keyOf(row), entry);
  }

  // Scripts fill in different things for each contract, and nobody wants to read all of that.
  const what = (e: Entry) => [e.action, e.userId, e.userId === null ? '' : e.parts].join();
  const groups: Entry[][] = [];
  for (const entry of entries) {
    const group = groups.at(-1);
    if (group && what(group[0]) === what(entry) && group.at(-1)!.from - Date.parse(entry.at) <= TOGETHER) group.push(entry);
    else groups.push([entry]);
  }
  return groups.flatMap((group) => {
    const contracts = new Map(group.map((e) => [keyOf(e), { id: e.contractId, name: e.name }]));
    const show = (e: Entry, list: Change['contracts']): Change => ({
      id: e.id, action: e.action, at: e.at, by: e.by, mine: e.userId === me, contracts: list,
      parts: list.length === 1 || group.every((other) => isDeepStrictEqual(other.parts, e.parts)) ? e.parts : [],
    });
    return contracts.size >= MANY ? [show(group[0], [...contracts.values()])] : group.map((e) => show(e, [contracts.get(keyOf(e))!]));
  }).slice(0, SHOWN);
}
