import type { Contract } from './types.ts';

export interface Company {
  key: string;
  name: string;
  contracts: Contract[];
  monthly: number; // what the running ones cost together
}

// "Alba", "ALBA " and "Alba AG" are the same company.
const LEGAL = /[\s,]+(gmbh|mbh|ag|se|kg|kgaa|ohg|ug|gbr|e\.?\s?v\.?|e\.?\s?g\.?|ltd\.?|inc\.?|llc|s\.?a\.?|b\.?v\.?|& co\.?|co\.?|a\.?\s?g\.?)$/i;
export function companyKey(name: string): string {
  let key = name.trim().replace(/\s+/g, ' ');
  for (let shorter = key.replace(LEGAL, ''); shorter !== key; shorter = key.replace(LEGAL, '')) key = shorter;
  return key.toLowerCase();
}

/** Companies with several contracts first, most contracts on top. Contracts without a company are left out. */
export function byCompany(contracts: Contract[]): Company[] {
  const found = new Map<string, Company>();
  for (const c of contracts) {
    const key = companyKey(c.company);
    if (!key) continue;
    const company = found.get(key) ?? { key, name: c.company.trim(), contracts: [], monthly: 0 };
    if (c.company.trim().length < company.name.length) company.name = c.company.trim();
    company.contracts.push(c);
    if (c.status === 'active' && c.direction === 'expense') company.monthly += c.monthly;
    found.set(key, company);
  }
  return [...found.values()].sort((a, b) => b.contracts.length - a.contracts.length || a.name.localeCompare(b.name));
}
