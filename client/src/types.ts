export type Kind = 'running' | 'loan' | 'saving';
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
  memberIds: number[];
}
export interface Series {
  points: { date: string; value: number }[];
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
  payoff: string | null;
  rateEnd: string | null;
  leftAtFixedUntil: number | null;
  series: Series | null;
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
  type: 'deadline' | 'ends' | 'rate' | 'payoff' | 'payout';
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
export interface State {
  today: string;
  paperless: boolean;
  me: { id: number; memberId: number; name: string };
  members: Member[];
  contracts: Contract[];
  tasks: Task[];
  events: Event[];
}
