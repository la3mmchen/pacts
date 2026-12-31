import type { Contract } from './types.ts';
import { t } from './i18n/index.ts';

const MARK = /(?:^|\n)From the contracts app:\n/;
const CONTACT = { contactPerson: 'person', email: 'email', phone: 'phone', website: 'website', address: 'address' } as const;

/** Takes notes apart for showing. The import wrote lines like "phone: 123" below the notes, and some have their own field by now. */
export function splitNotes({ notes, contact, since }: Pick<Contract, 'notes' | 'contact' | 'since'>, paperless: boolean) {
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
  const shownElsewhere = ([key, value]: [string, string]) =>
    (key === 'Since' && value === since) || (key === 'Paperless documents' && paperless) || (key in CONTACT && contact[CONTACT[key as keyof typeof CONTACT]] === value.trim());
  return {
    own: own.trim(), text: text.join('\n').trim(),
    rows: rows.map(([key, value]): [string, string] => [key, value.trim()]).filter((row) => !shownElsewhere(row)).map(([key, value]): [string, string] => [t.contract.oldLabels[key] ?? key[0].toUpperCase() + key.slice(1), value]),
  };
}
