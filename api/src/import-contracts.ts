// Brings over contracts from the older "contracts" app. Reads its JSON backup, never the app itself.
//   node src/import-contracts.ts [--write] [--fill] [file.json] [--everyone=Name,Name]
// --fill adds nothing new, but fills in empty details of contracts that were imported before.
// Without a file it reads from standard input. Without --write it only shows what would happen.
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { backup } from './backup.ts';
import { today } from './dates.ts';
import { type Db, openDb, transaction } from './db.ts';
import { paperlessFromEnv } from './paperless.ts';
import { createStore } from './store.ts';
import { type CATEGORIES, type ContractInput, newContractSchema, runs, termsSchema } from './types.ts';

const text = z.string().nullish().transform((value) => value?.trim() ?? '');
const texts = z.array(z.string()).nullish().transform((value) => value ?? []);
const oldSchema = z.object({
  id: text, contractId: text, reference: text, name: text, company: text, description: text, startDate: text, endDate: text,
  amount: z.number().nullish(), currency: text, frequency: text, status: text, category: text, notes: text, familyMember: text,
  contactInfo: z.record(z.string(), z.unknown()).nullish(), customFields: z.record(z.string(), z.unknown()).nullish(),
  tags: texts, needs: texts, coveredPersons: texts, connections: texts,
  attachments: z.array(z.object({ name: text })).nullish(), documents: z.array(z.object({ documentId: z.number().int().positive() })).nullish(),
  documentLink: text, paperlessTag: text, direction: text, draft: z.boolean().nullish(), needsMoreInfo: z.boolean().nullish(),
  terms: z.record(z.string(), z.unknown()).nullish(), optimizable: z.boolean().nullish(),
});
type Old = z.infer<typeof oldSchema>;
type Category = (typeof CATEGORIES)[number];

const BY_NEED: Record<string, Category> = {
  retirement: 'Retirement', housing: 'Home', electricity: 'Home', heating: 'Home', water: 'Home', broadcasting: 'Home',
  internet: 'Phone & Internet', mobile: 'Phone & Internet', transit: 'Mobility',
  health: 'Insurance', liability: 'Insurance', disability: 'Insurance', life: 'Insurance', accident: 'Insurance', 'supplementary-health': 'Insurance',
  contents: 'Insurance', legal: 'Insurance', building: 'Insurance', 'car-insurance': 'Insurance',
};
const BY_CATEGORY: Record<string, Category> = { subscription: 'Leisure', insurance: 'Insurance', utilities: 'Home', rent: 'Home' };
const FREQUENCIES = ['weekly', 'bi-weekly', 'monthly', 'quarterly', 'yearly', 'one-time'];
const ENDED = ['expired', 'cancelled', 'terminated', 'closed'];
const EVERYONE = ['family', 'familie', 'everyone', 'alle', 'household', 'haushalt'];
const LOAN = /kredit|darlehen|finanzierung|loan|mortgage|hypothek/i;
const CONTACT = { contactPerson: 'person', email: 'email', phone: 'phone', website: 'website', address: 'address' } as const;
const NAME_LENGTH = 80;
const NOTES_LENGTH = 5000;

const date = (value: string) => (termsSchema.shape.termEnd.safeParse(value.slice(0, 10)).success ? value.slice(0, 10) : undefined);

interface Plan {
  sourceId: string;
  input: Omit<ContractInput, 'memberIds'>;
  people: string[];
  everyone: boolean;
  ended: boolean;
  endsOn: string | null;
  endDate?: string;
  tag: string; // of its documents in Paperless
  documentIds: number[];
  check: string[]; // what someone should look at afterwards
}

function planOf(old: Old, names: Map<string, string>, everyone: string[]): Plan {
  const check: string[] = [];
  const euro = !old.currency || old.currency === 'EUR';
  const amountIsFine = typeof old.amount === 'number';
  if (!euro) check.push(`cost was ${old.amount ?? '?'} ${old.currency}, not converted`);
  else if (!amountIsFine) check.push('has no cost');
  const frequency = FREQUENCIES.includes(old.frequency) ? old.frequency : 'monthly';
  if (frequency !== old.frequency) check.push(`unknown rhythm "${old.frequency}", set to monthly`);

  const ended = ENDED.includes(old.status);
  const parsed = termsSchema.safeParse(old.terms ?? {});
  if (!parsed.success) check.push('cancellation terms could not be read');
  const terms = parsed.success ? parsed.data : {};
  const endDate = date(old.endDate);
  if (!terms.termEnd && !ended && endDate) terms.termEnd = endDate;
  if (!ended && !(terms.noticeTo || (terms.termEnd && terms.noticeValue !== undefined && terms.noticeUnit))) check.push('does not say when it can be cancelled');
  if (old.draft) check.push('was a draft');
  if (old.needsMoreInfo) check.push('was marked "needs more info"');
  if (LOAN.test(`${old.name} ${old.description}`)) check.push('looks like a loan: change it to "something I owe"');
  if (old.attachments?.length) check.push(`attached files stay behind: ${old.attachments.map((a) => a.name || '?').join(', ')}`);

  const name = old.name || old.company || old.contractId || 'Without a name';
  const lines = (values: Record<string, unknown> | null | undefined) =>
    Object.entries(values ?? {}).filter(([, value]) => value !== null && value !== undefined && value !== '').map(([key, value]) => `${key}: ${typeof value === 'object' ? JSON.stringify(value) : value}`);
  const contact: ContractInput['contact'] = {};
  const otherContact = { ...old.contactInfo };
  for (const [from, to] of Object.entries(CONTACT)) {
    const value = otherContact[from];
    if (typeof value !== 'string' || value.trim().length > 300) continue; // stays in the notes
    if (value.trim()) contact[to] = value.trim();
    delete otherContact[from];
  }
  const more = [
    name.length > NAME_LENGTH && `Full name: ${name}`,
    old.description,
    old.reference && old.contractId && `Contract ID: ${old.contractId}`,
    !ended && endDate && terms.termEnd !== endDate && `End date: ${endDate}`,
    !euro && `Cost: ${old.amount ?? '?'} ${old.currency} (${old.frequency})`,
    ...lines(otherContact),
    ...lines(old.customFields),
    old.tags.length > 0 && `Tags: ${old.tags.join(', ')}`,
    old.connections.length > 0 && `Belongs with: ${old.connections.map((id) => names.get(id) ?? id).join(', ')}`,
    old.documentLink && `Document: ${old.documentLink}`,
    old.paperlessTag && `Paperless tag: ${old.paperlessTag}`,
  ].filter(Boolean);
  let notes = [old.notes, more.length ? `From the contracts app:\n${more.join('\n')}` : ''].filter(Boolean).join('\n\n');
  if (notes.length > NOTES_LENGTH) {
    notes = notes.slice(0, NOTES_LENGTH);
    check.push('notes were too long, the end is cut off');
  }

  const mentioned = [old.familyMember, ...old.coveredPersons].flatMap((value) => value.split(/[,;&/]/)).map((value) => value.trim().slice(0, 60)).filter(Boolean);
  const isEveryone = (value: string) => everyone.includes(value.toLowerCase());
  const category = old.needs.map((need) => BY_NEED[need]).find(Boolean) ?? BY_CATEGORY[old.category] ?? 'Other';
  const income = old.direction === 'income' || (old.amount ?? 0) < 0; // older ones only have a negative amount
  const kind = income ? 'income' : old.needs.includes('retirement') ? 'saving' : category === 'Insurance' ? 'insurance' : category === 'Home' ? 'home' : 'subscription';
  const { memberIds: _, ...input } = newContractSchema.parse({
    // Only a confirmed need says for sure that something is for retirement.
    kind,
    name: name.slice(0, NAME_LENGTH), company: old.company.slice(0, 120), reference: (old.reference || old.contractId).slice(0, 80),
    category,
    amount: euro && amountIsFine ? Math.abs(old.amount!) : 0, frequency, direction: income ? 'income' : 'expense', notes, terms, contact, since: date(old.startDate) ?? null,
    remind: runs({ kind }) && !ended && Boolean(old.optimizable), // what could be better is worth a question
  });
  return {
    sourceId: `contracts:${old.id || old.contractId}`, input, check, ended, endDate, endsOn: ended ? (endDate ?? null) : null,
    people: mentioned.filter((value) => !isEveryone(value)), everyone: mentioned.some(isEveryone),
    // Without a tag of its own, the old app looks for the start of the ID.
    tag: old.paperlessTag || (old.id ? `c:${old.id.slice(0, 8)}` : ''), documentIds: (old.documents ?? []).map((d) => d.documentId),
  };
}

export interface Report {
  added: number;
  ended: number;
  skipped: number;
  newPeople: string[];
  check: { name: string; what: string[] }[];
}

/** Documents by tag, as Paperless has them. */
export type Tagged = Map<string, number[]>;
const documentsOf = (plan: Plan, tagged: Tagged) => [...new Set([...plan.documentIds, ...(tagged.get(plan.tag) ?? [])])];
export const tagsIn = (data: unknown) => plansOf(data).map((p) => p.tag).filter(Boolean);

function plansOf(data: unknown, everyoneNames: string[] = []): Plan[] {
  const list = z.union([z.array(z.unknown()), z.object({ contracts: z.array(z.unknown()) }).transform((d) => d.contracts)], 'This is not a backup of the contracts app').parse(data);
  const contracts = list.map((entry, i) => {
    const result = oldSchema.safeParse(entry);
    if (!result.success) throw new Error(`Contract ${i + 1} cannot be read (${result.error.issues[0].path.join('.')}). Nothing was imported.`);
    if (!result.data.id && !result.data.contractId) throw new Error(`Contract ${i + 1} has no ID. Nothing was imported.`);
    return result.data;
  });
  const names = new Map(contracts.map((c) => [c.contractId, c.name]));
  const everyone = [...EVERYONE, ...everyoneNames.map((name) => name.trim().toLowerCase())];
  const plans = contracts.map((c) => planOf(c, names, everyone));
  const doubles = plans.length - new Set(plans.map((p) => p.sourceId)).size;
  if (doubles) throw new Error(`${doubles} contracts share an ID with another one. Nothing was imported.`);
  return plans;
}

/** Adds what is not there yet, all or nothing. Existing contracts are never touched. */
export function importContracts(db: Db, data: unknown, write: boolean, everyoneNames: string[] = [], tagged: Tagged = new Map()): Report {
  const plans = plansOf(data, everyoneNames);
  const store = createStore(db);
  const known = (sourceId: string) => db.prepare('SELECT 1 FROM contracts WHERE source_id = ?').get(sourceId);
  const fresh = plans.filter((p) => !known(p.sourceId));
  const key = (name: string) => name.toLowerCase();
  const members = new Map(store.members().map((m) => [key(m.name), m]));
  const newPeople = [...new Map(fresh.flatMap((p) => p.people).filter((name) => !members.has(key(name))).map((name) => [key(name), name])).values()];

  if (write) {
    transaction(db, () => {
      for (const name of newPeople) store.addMember(name, 'person');
      const all = store.members();
      const idOf = (name: string) => all.find((m) => key(m.name) === key(name))!.id;
      for (const plan of fresh) {
        const memberIds = plan.everyone ? all.filter((m) => m.kind === 'person').map((m) => m.id) : plan.people.map(idOf);
        const id = store.addContract({ ...plan.input, memberIds });
        db.prepare('UPDATE contracts SET source_id = ?, kind_guessed = ? WHERE id = ?').run(plan.sourceId, Number(plan.input.kind !== 'income'), id);
        for (const documentId of documentsOf(plan, tagged)) store.linkDocument(id, documentId);
        // Recorded like a cancellation made here, so it can be undone here too.
        if (plan.ended) store.decide({ contractId: id, userId: null, choice: 'sent', deadline: null, endsOn: plan.endsOn, until: null });
      }
    });
  }
  return {
    added: fresh.length, ended: fresh.filter((p) => p.ended).length, skipped: plans.length - fresh.length, newPeople,
    check: fresh.filter((p) => p.check.length).map((p) => ({ name: p.input.name, what: p.check })),
  };
}

export interface FillReport {
  filled: { name: string; what: string[] }[];
  complete: number;
  notHere: number;
}

/** Fills in empty details of contracts that were imported before, all or nothing. Never replaces what someone entered here. */
export function fillIn(db: Db, data: unknown, write: boolean, tagged: Tagged = new Map()): FillReport {
  const store = createStore(db);
  const report: FillReport = { filled: [], complete: 0, notHere: 0 };
  const plans = plansOf(data);
  transaction(db, () => {
    for (const plan of plans) {
      const { sourceId, input, endDate } = plan;
      const row = db.prepare('SELECT id FROM contracts WHERE source_id = ?').get(sourceId) as { id: number } | undefined;
      if (!row) {
        report.notHere++;
        continue;
      }
      const c = store.contract(row.id);
      const what: string[] = [];
      const contact = { ...input.contact, ...c.contact };
      if (Object.keys(contact).length > Object.keys(c.contact).length) what.push('contact details');
      const since = c.since ?? (c.kind === 'loan' ? null : input.since);
      if (since !== c.since) what.push('start date');

      let { terms, remind } = c;
      // Terms belong together, so they are left alone as soon as someone has said how to cancel.
      if (runs(c) && c.status === 'active' && terms.noticeValue === undefined && !terms.noticeTo) {
        // An end date from the first import may be replaced by the confirmed one, but not a date entered here.
        const own = terms.termEnd !== endDate ? terms.termEnd : undefined;
        const next = { ...input.terms, termEnd: own ?? input.terms.termEnd ?? terms.termEnd, renewalMonths: terms.renewalMonths ?? input.terms.renewalMonths };
        if ((['termEnd', 'noticeValue', 'noticeTo', 'renewalMonths'] as const).some((k) => next[k] !== terms[k])) {
          terms = next;
          what.push('cancellation terms');
        }
        if (!remind && input.remind && !c.keep) {
          remind = true;
          what.push('ask first');
        }
      }
      // Only if there are none yet, so removed ones do not come back.
      const documentIds = store.documentIds(c.id).length ? [] : documentsOf(plan, tagged);
      if (documentIds.length) what.push('documents');

      if (!what.length) {
        report.complete++;
        continue;
      }
      report.filled.push({ name: c.name, what });
      if (!write) continue;
      store.updateContract(c.id, { ...c, contact, since, terms, remind }, today());
      for (const documentId of documentIds) store.linkDocument(c.id, documentId);
    }
  });
  return report;
}

if (import.meta.main) {
  try {
    const args = process.argv.slice(2);
    const write = args.includes('--write');
    const fill = args.includes('--fill');
    const everyone = args.find((a) => a.startsWith('--everyone='))?.slice('--everyone='.length).split(',') ?? [];
    const file = args.find((a) => !a.startsWith('--'));
    const input = readFileSync(file ?? 0, 'utf8');
    if (!input.trim()) throw new Error('The backup is empty.');
    const data = JSON.parse(input);
    const folder = process.env.DATA_DIR ?? '../data';
    const db = openDb(folder);
    // Finds problems before anything is written
    const paperless = paperlessFromEnv();
    let tagged: Tagged = new Map();
    if (paperless) tagged = await paperless.byTag(tagsIn(data));
    if (fill) fillIn(db, data, false, tagged);
    else importContracts(db, data, false, everyone);
    if (write) console.log(`Backup written to ${backup(db, folder)}`);
    if (fill) {
      const { filled, complete, notHere } = fillIn(db, data, write, tagged);
      console.log(`${write ? 'Filled in' : 'Would fill in'} details of ${filled.length} contracts. ${complete} have nothing to fill in, ${notHere} are not in Pacts.`);
      for (const what of ['contact details', 'start date', 'cancellation terms', 'ask first', 'documents']) console.log(`  ${what}: ${filled.filter((f) => f.what.includes(what)).length}`);
      if (filled.length) console.log(`\n${filled.map((f) => `- ${f.name}: ${f.what.join(', ')}`).join('\n')}`);
    } else {
      const report = importContracts(db, data, write, everyone, tagged);
      console.log(`${write ? 'Imported' : 'Would import'} ${report.added} contracts (${report.ended} of them already ended), skipped ${report.skipped} that are already here.`);
      if (report.newPeople.length) console.log(`New people: ${report.newPeople.join(', ')}`);
      if (report.check.length) console.log(`\nWorth a look:\n${report.check.map((c) => `- ${c.name}: ${c.what.join('; ')}`).join('\n')}`);
    }
    db.close();
    if (!paperless) console.log('\nPaperless is not connected, so documents that are only tagged there were not looked up.');
    if (!write) console.log('\nNothing was changed. Add --write (or WRITE=yes with task) to do it.');
  } catch (error) {
    console.error(error instanceof SyntaxError ? 'This file is not valid JSON.' : error instanceof z.ZodError ? error.issues[0].message : (error as Error).message);
    process.exit(1);
  }
}
