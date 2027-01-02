import { z } from 'zod';

const isRealDate = (value: string) => {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
};
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isRealDate, 'Not a real date');
const money = z.number().min(0).max(1e9);
const text = (max: number) => z.string().trim().max(max);

export const CATEGORIES = ['Home', 'Insurance', 'Phone & Internet', 'Mobility', 'Leisure', 'Money', 'Retirement', 'Other'] as const;

/** When and how a contract can be cancelled. Same shape as in the older contracts app. */
export const termsSchema = z.object({
  termEnd: date.optional(),
  noticeValue: z.number().int().min(0).max(120).optional(),
  noticeUnit: z.enum(['days', 'weeks', 'months']).optional(),
  noticeTo: z.enum(['term-end', 'month-end', 'quarter-end', 'year-end', 'any-time']).optional(),
  renewalMonths: z.number().int().min(0).max(120).optional(), // 0: runs on without a new fixed term
});

export const loanSchema = z.object({
  principal: money,
  rate: z.number().min(0).max(30), // percent per year
  start: date,
  fixedUntil: date.optional(),
});

export const savingSchema = z.object({
  payoutDate: date.optional(),
  payoutType: z.enum(['monthly', 'once']),
  expected: money.optional(),
  guaranteed: money.optional(),
  paidIn: money.optional(), // known total ...
  paidInDate: date.optional(), // ... on this day
});

export const insuranceSchema = z.object({
  covered: money.optional(), // pays up to this much
  deductible: money.optional(), // what you pay yourself first
});

/** One of several insurances in the same contract. The contract keeps the price, the dates and the documents. */
export const blockSchema = z.object({
  name: text(80).min(1),
  reference: text(80).optional(),
  covered: money.optional(),
  deductible: money.optional(),
  amount: money.optional(), // its share of the price, only to look at: nothing is added up from it
  note: text(5000).optional(),
});

/** Rent, power, gas, water. */
export const homeSchema = z.object({
  meter: text(80).optional(),
  usage: money.optional(), // kWh a year
  unitPrice: z.number().min(0).max(1000).optional(), // cents per kWh
  basePrice: money.optional(), // euros a month, on top of the usage
  deposit: money.optional(),
});

/** What the bank or insurer wrote: what is left of a loan, or what savings are worth. */
export const statementSchema = z.object({
  date,
  value: money,
  paidIn: money.nullable().default(null), // total so far, only for savings
});

/** How to reach the company. */
export const contactSchema = z.object({
  person: text(300).optional(),
  email: text(300).optional(),
  phone: text(300).optional(),
  website: text(300).optional(),
  address: text(300).optional(),
});

/** Loans and savings run towards a goal. The others run until someone cancels them. */
export const KINDS = ['subscription', 'insurance', 'home', 'loan', 'saving', 'income'] as const;
export const runs = (c: { kind: (typeof KINDS)[number] }) => c.kind !== 'loan' && c.kind !== 'saving';

export const contractSchema = z.object({
  kind: z.enum(KINDS),
  name: text(80).min(1),
  company: text(120),
  reference: text(80),
  category: z.enum(CATEGORIES),
  amount: money,
  frequency: z.enum(['weekly', 'bi-weekly', 'monthly', 'quarterly', 'yearly', 'one-time']),
  direction: z.enum(['expense', 'income']),
  notes: text(5000),
  contact: contactSchema,
  since: date.nullable(), // when it started
  remind: z.boolean(), // ask before it renews; otherwise it just runs
  revisit: z.boolean(), // someone wants to come back to it soon
  keep: z.boolean(), // no plans to cancel, so Pacts neither asks about it nor offers to cancel it
  terms: termsSchema,
  loan: loanSchema.nullable(),
  saving: savingSchema.nullable(),
  insurance: insuranceSchema.nullable(),
  blocks: z.array(blockSchema).max(20), // instead of `insurance`, if there are several
  home: homeSchema.nullable(),
  memberIds: z.array(z.number().int()).max(100),
});
const DEFAULTS = {
  company: '', reference: '', category: 'Other', amount: 0, frequency: 'monthly', direction: 'expense', notes: '', contact: {}, since: null,
  remind: false, revisit: false, keep: false, terms: {}, loan: null, saving: null, insurance: null, blocks: [], home: null, memberIds: [],
};
export const newContractSchema = z.preprocess((value) => ({ ...DEFAULTS, ...(value as object) }), contractSchema);
/** Earlier prices that were typos. They go together with the other changes, or not at all. */
export const removedPricesSchema = z.object({ removedPrices: z.array(z.number().int()).max(100).default([]) });
export const memberSchema = z.object({ name: text(60).min(1), kind: z.enum(['person', 'thing']) });
export const credentialsSchema = z.object({
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9._@-]{2,60}$/),
  password: z.string().min(10).max(200),
});
export const choiceSchema = z.object({ choice: z.enum(['keep', 'cancel', 'later', 'sent']) });

export type Terms = z.infer<typeof termsSchema>;
export type Loan = z.infer<typeof loanSchema>;
export type Saving = z.infer<typeof savingSchema>;
export type Home = z.infer<typeof homeSchema>;
export type ContractInput = z.infer<typeof contractSchema>;
export type Choice = z.infer<typeof choiceSchema>['choice'];

export interface Statement extends z.infer<typeof statementSchema> {
  id: number;
}
/** An earlier price of a contract. */
export interface Price extends Pick<ContractInput, 'amount' | 'frequency'> {
  id: number;
  until: string;
}
export interface Contract extends ContractInput {
  id: number;
  status: 'active' | 'cancelled';
  endsOn: string | null; // set once cancelled, if known
  prices: Price[]; // newest first
  statements: Statement[]; // oldest first
  guessed: boolean; // Pacts chose the kind, and nobody has checked it yet
  updatedAt: string; // the last change of any sort
  seen: boolean; // someone has changed or checked it, not only a script
}

export interface Decision {
  contractId: number;
  choice: Choice;
  deadline: string | null; // the cancel-by date (or end of a fixed rate) it was made for
  endsOn: string | null;
  until: string | null; // for "later"
}
