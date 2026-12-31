import type { Contact, Contract } from './types.ts';
import { de } from './i18n/de.ts';
import { en } from './i18n/en.ts';
import { t } from './i18n/index.ts';

const HEADING = 'From the contracts app:';
const MARK = new RegExp(`(?:^|\\n)${HEADING}\\n`);
const CONTACT: Record<string, keyof Contact> = { contactPerson: 'person', email: 'email', phone: 'phone', website: 'website', address: 'address' };
const NOT_SHOWN = ['Tags', 'Paperless tag', 'Paperless documents'];

/**
 * Takes notes apart. The import wrote lines like "phone: 123" below them.
 * Those with a field of their own fill it if it is empty, tags stay hidden, and the rest reads like any other note.
 */
export function splitNotes({ notes, contact, since }: Pick<Contract, 'notes' | 'contact' | 'since'>, words = t) {
  const [own, ...rest] = notes.split(MARK);
  const text: string[] = [];
  const rows: [string, string][] = [];
  for (const line of rest.join('\n').split('\n')) {
    const [, key, value] = line.match(/^([^:]{1,40}): (.+)$/) ?? [];
    const last = rows.at(-1);
    if (key) rows.push([key, value]);
    else if (last && last[0] !== 'Full name') last[1] += `\n${line}`; // a value with several lines
    else text.push(line);
  }
  const known = { since, contact: { ...contact } };
  const hidden: string[] = [];
  for (const [key, raw] of rows) {
    const value = raw.trim();
    const field = CONTACT[key];
    if (field) known.contact[field] ||= value;
    if (key === 'Since' && /^\d{4}-\d\d-\d\d$/.test(value)) known.since ??= value;
    if (NOT_SHOWN.includes(key) || (field ? known.contact[field] === value : key === 'Since' && known.since === value)) hidden.push(`${key}: ${raw}`);
    else text.push(`${words.contract.oldLabels[key] ?? key[0].toUpperCase() + key.slice(1)}: ${value}`);
  }
  return { shown: [own.trim(), text.join('\n').trim()].filter(Boolean).join('\n\n'), hidden, known };
}

/** The notes to save after someone changed what they saw. What was hidden stays. */
export function joinNotes(text: string, contract: Pick<Contract, 'notes' | 'contact' | 'since'>): string {
  // In any language, as it may have changed while the form was open
  if ([en, de].some((words) => splitNotes(contract, words).shown === text)) return contract.notes;
  const { hidden } = splitNotes(contract);
  return [text.trim(), hidden.length > 0 && `${HEADING}\n${hidden.join('\n')}`].filter(Boolean).join('\n\n');
}

/** The contract with everything the notes know about it. */
export const withOldDetails = (c: Contract): Contract => ({ ...c, ...splitNotes(c).known });
