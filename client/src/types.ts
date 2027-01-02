export type Kind = 'subscription' | 'insurance' | 'home' | 'loan' | 'saving' | 'income';
/** Runs until someone cancels it. Loans and savings run towards a goal instead. */
export const runs = (c: { kind: Kind }) => c.kind !== 'loan' && c.kind !== 'saving';
export type Choice = 'keep' | 'cancel' | 'later' | 'sent';
export type Frequency = 'weekly' | 'bi-weekly' | 'monthly' | 'quarterly' | 'yearly' | 'one-time';

export interface Terms {
  termEnd?: string;
  noticeValue?: number;
  noticeUnit?: 'days' | 'weeks' | 'months';
  noticeTo?: 'term-end' | 'month-end' | 'quarter-end' | 'year-end' | 'any-time';
  renewalMonths?: number;
}
export interface Loan {
  principal: number;
  rate: number;
  start: string;
  fixedUntil?: string;
}
export interface Saving {
  payoutDate?: string;
  payoutType: 'monthly' | 'once';
  expected?: number;
  guaranteed?: number;
  paidIn?: number;
  paidInDate?: string;
}
export interface Insurance {
  covered?: number;
  deductible?: number;
}
/** One of several insurances in the same contract. */
export interface Block {
  name: string;
  reference?: string;
  covered?: number;
  deductible?: number;
  amount?: number; // its share of the price, only to look at
  note?: string;
}
export interface Home {
  meter?: string;
  usage?: number; // kWh a year
  unitPrice?: number; // cents per kWh
  basePrice?: number; // euros a month
  deposit?: number;
}
export interface Statement {
  id: number;
  date: string;
  value: number;
  paidIn: number | null;
}
export interface Contact {
  person?: string;
  email?: string;
  phone?: string;
  website?: string;
  address?: string;
}
export interface ContractInput {
  kind: Kind;
  name: string;
  company: string;
  reference: string;
  category: string;
  amount: number;
  frequency: Frequency;
  notes: string;
  contact: Contact;
  since: string | null;
  remind: boolean;
  keep: boolean;
  terms: Terms;
  loan: Loan | null;
  saving: Saving | null;
  insurance: Insurance | null;
  blocks: Block[]; // instead of `insurance`, if there are several
  home: Home | null;
  memberIds: number[];
}
export interface Series {
  points: { date: string; value: number; worth?: number }[]; // worth: only on days with a statement
  now: number;
}
export interface Contract extends ContractInput {
  id: number;
  prices: { id: number; amount: number; frequency: Frequency; monthly: number; until: string }[]; // earlier ones, newest first
  direction: 'expense' | 'income';
  status: 'active' | 'cancelled';
  endsOn: string | null;
  monthly: number;
  deadline: { cancelBy: string | null; endsOn: string | null; anyTime: boolean; overdue: boolean } | null;
  askOn: string | null; // when Pacts asks before the deadline, if someone wants that
  renewsFirst: string | null; // the term that ends before the one the deadline is about, as it is too late to cancel for it
  payoff: string | null;
  rateEnd: string | null;
  leftAtFixedUntil: number | null;
  series: Series | null;
  statements: Statement[]; // oldest first
  revisit: boolean; // someone wants to come back to it soon
  guessed: boolean; // Pacts chose the kind, and nobody has checked it yet
  updatedAt: string; // the last change of any sort
  stale: boolean; // worth a look, as nobody has touched it for a long time or ever
  progress: { left: number; paid: number; share: number } | null; // of a loan
  growth: { worth: number; on: string; paidIn: number | null; since: string; rate: number | null; lately: number | null } | null; // of savings
  energy: { need: number; short: number } | null; // a month, and missing (or too much) after a year
}
export interface Member {
  id: number;
  name: string;
  kind: 'person' | 'thing';
  access: 'login' | 'invited' | 'none';
}
export interface Task {
  contractId: number;
  type: 'decide' | 'send' | 'rate';
  by: string | null;
  endsOn: string | null;
  canSnooze: boolean;
}
export interface Event {
  date: string;
  contractId: number;
  type: 'deadline' | 'renews' | 'ends' | 'payment' | 'anniversary' | 'rate' | 'payoff' | 'payout';
}
export interface Doc {
  id: number;
  url: string;
  title: string | null;
  created: string | null;
  type: string | null;
  from: string | null;
  state: 'ok' | 'missing' | 'unknown';
}
/** A sender or a tag in Paperless. */
export interface Source {
  type: 'sender' | 'tag';
  id: number;
  url: string;
  name: string | null;
  count: number | null;
  state: Doc['state'];
}
export type ChangePart = 'price' | 'terms' | 'reminder' | 'type' | 'assignment' | 'contact' | 'notes' | 'documents' | 'statements' | 'details';
/** Something that happened to one contract, or the same thing to many. */
export interface Change {
  id: number;
  action: 'added' | 'changed' | 'checked' | 'kept' | 'cancelled' | 'deleted';
  parts: ChangePart[]; // empty if there is no short way to say it
  at: string;
  by: string | null;
  mine: boolean;
  contracts: { id: number | null; name: string }[]; // no id: deleted
}
export interface State {
  today: string;
  paperless: boolean;
  me: { id: number; memberId: number; name: string };
  members: Member[];
  contracts: Contract[];
  tasks: Task[];
  events: Event[];
  changes: Change[]; // newest first
}
