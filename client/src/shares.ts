// Where the contracts are: each one counts in exactly one group, so the parts add up.
import { companyKey } from './companies.ts';
import { membersOf } from './copy.ts';
import { t } from './i18n/index.ts';
import type { Contract, Member } from './types.ts';

export const DIMENSIONS = ['category', 'kind', 'who', 'company'] as const;
export type Dimension = (typeof DIMENSIONS)[number];
export type Measure = 'cost' | 'number';

export interface Share {
  key: string;
  name: string;
  contracts: Contract[]; // most expensive first
  value: number; // euros a month, or how many
  part: number; // of everything, 0 to 1
}

const ROOM = 10; // bars that are still easy to take in

function groupOf(c: Contract, by: Dimension, members: Member[]): [key: string, name: string] {
  const w = t.overview;
  if (by === 'category') return [c.category, t.categories[c.category] ?? c.category];
  if (by === 'kind') return [c.kind, t.kinds[c.kind]];
  if (by === 'company') return c.company.trim() ? [`company ${companyKey(c.company)}`, c.company.trim()] : ['none', t.all.noCompany];
  // Nobody pays an even part of a shared contract, so those are a group of their own. A person does not share with the car.
  const all = membersOf(c, members);
  const people = all.filter((m) => m.kind === 'person');
  const own = people.length ? people : all;
  return own.length === 1 ? [`member ${own[0].id}`, own[0].name] : people.length ? ['shared', w.shared] : all.length ? ['things', w.things] : ['none', w.nobody];
}

/** What is paid for now, biggest part first. Small ones beyond the tenth share a bar. */
export function sharesOf(contracts: Contract[], members: Member[], by: Dimension, measure: Measure): Share[] {
  const counted = contracts.filter((c) => c.status === 'active' && c.direction === 'expense').sort((a, b) => b.monthly - a.monthly || a.name.localeCompare(b.name));
  const valueOf = (list: Contract[]) => (measure === 'number' ? list.length : list.reduce((sum, c) => sum + c.monthly, 0));
  const total = valueOf(counted) || 1;
  const groups = new Map<string, { name: string; contracts: Contract[] }>();
  for (const c of counted) {
    const [key, name] = groupOf(c, by, members);
    if (!groups.has(key)) groups.set(key, { name, contracts: [] });
    groups.get(key)!.contracts.push(c);
  }
  const share = (key: string, name: string, list: Contract[]): Share => ({ key, name, contracts: list, value: valueOf(list), part: valueOf(list) / total });
  const shares = [...groups].map(([key, g]) => share(key, g.name, g.contracts)).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
  if (shares.length <= ROOM) return shares;
  const rest = shares.slice(ROOM - 1);
  return [...shares.slice(0, ROOM - 1), share('rest', t.overview.rest(rest.length), rest.flatMap((s) => s.contracts))];
}
