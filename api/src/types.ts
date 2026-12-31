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

export const contractSchema = z.object({
  kind: z.enum(['running', 'loan', 'saving']),
  name: text(80).min(1),
  company: text(120),
  reference: text(80),
  category: z.enum(CATEGORIES),
  amount: money,
  frequency: z.enum(['weekly', 'bi-weekly', 'monthly', 'quarterly', 'yearly', 'one-time']),
  direction: z.enum(['expense', 'income']),
  notes: text(5000),
  remind: z.boolean(), // ask before it renews; otherwise it just runs
  terms: termsSchema,
  loan: loanSchema.nullable(),
  saving: savingSchema.nullable(),
  memberIds: z.array(z.number().int()).max(100),
});
export const newContractSchema = contractSchema.extend({
  company: contractSchema.shape.company.default(''),
  reference: contractSchema.shape.reference.default(''),
  category: contractSchema.shape.category.default('Other'),
  amount: contractSchema.shape.amount.default(0),
  frequency: contractSchema.shape.frequency.default('monthly'),
  direction: contractSchema.shape.direction.default('expense'),
  notes: contractSchema.shape.notes.default(''),
  remind: z.boolean().default(false),
  terms: termsSchema.default({}),
  loan: loanSchema.nullable().default(null),
  saving: savingSchema.nullable().default(null),
  memberIds: contractSchema.shape.memberIds.default([]),
});
export const memberSchema = z.object({ name: text(60).min(1), kind: z.enum(['person', 'thing']) });
export const credentialsSchema = z.object({
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9._@-]{2,60}$/),
  password: z.string().min(10).max(200),
});
export const choiceSchema = z.object({ choice: z.enum(['keep', 'cancel', 'later', 'sent']) });

export type Terms = z.infer<typeof termsSchema>;
export type Loan = z.infer<typeof loanSchema>;
export type Saving = z.infer<typeof savingSchema>;
export type ContractInput = z.infer<typeof contractSchema>;
export type Choice = z.infer<typeof choiceSchema>['choice'];

export interface Contract extends ContractInput {
  id: number;
  status: 'active' | 'cancelled';
  endsOn: string | null; // set once cancelled, if known
}

export interface Decision {
  id: number;
  contractId: number;
  choice: Choice;
  deadline: string | null; // the cancel-by date (or end of a fixed rate) it was made for
  endsOn: string | null;
  until: string | null; // for "later"
}
