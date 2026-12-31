// Turns stored contracts into what the app shows: what to decide now, and what is ahead.
import { addDays, addMonths, monthsBetween } from './dates.ts';
import { nextDeadline } from './deadlines.ts';
import { balanceAfter, loanSeries, monthlyCost, payoffDate, savingSeries } from './money.ts';
import type { Contract, Decision } from './types.ts';

const ASK_DAYS_BEFORE = 30;
const RATE_MONTHS_BEFORE = 12;
export const SNOOZE_DAYS = 7;

export function viewOf(contract: Contract, today: string) {
  const monthly = monthlyCost(contract);
  const { loan, saving } = contract;
  const payoff = loan && payoffDate(loan, monthly);
  return {
    ...contract,
    monthly,
    prices: contract.prices.map((p) => ({ ...p, monthly: monthlyCost(p) })),
    deadline: contract.kind === 'running' && contract.status === 'active' ? nextDeadline(contract.terms, today) : null,
    payoff,
    // Only if there is still something to pay by then
    rateEnd: payoff && loan?.fixedUntil && loan.fixedUntil < payoff ? loan.fixedUntil : null,
    leftAtFixedUntil: loan?.fixedUntil ? balanceAfter(loan, monthly, monthsBetween(loan.start, loan.fixedUntil)) : null,
    series: loan ? loanSeries(loan, monthly, today) : saving ? savingSeries(saving, monthly, today) : null,
  };
}
export type ContractView = ReturnType<typeof viewOf>;

export interface Task {
  contractId: number;
  type: 'decide' | 'send' | 'rate';
  by: string | null;
  endsOn: string | null;
  canSnooze: boolean;
}

/** What needs an answer now, most urgent first. */
export function tasksOf(contracts: ContractView[], decisions: Decision[], today: string): Task[] {
  const tasks: Task[] = [];
  for (const c of contracts) {
    if (c.status !== 'active') continue;
    const last = decisions.find((d) => d.contractId === c.id);
    // A cancellation stays open until someone says the letter was sent, even past the deadline.
    if (last?.choice === 'cancel') {
      tasks.push({ contractId: c.id, type: 'send', by: last.deadline, endsOn: last.endsOn, canSnooze: false });
      continue;
    }
    const { rateEnd } = c;
    const by = (c.remind && c.deadline?.cancelBy) || rateEnd;
    if (!by || by < today) continue;
    const askFrom = rateEnd ? addMonths(rateEnd, -RATE_MONTHS_BEFORE) : addDays(by, -ASK_DAYS_BEFORE);
    if (today < askFrom) continue;
    if (last?.choice === 'keep' && last.deadline === by) continue;
    if (last?.choice === 'later' && last.until! > today) continue;
    tasks.push({ contractId: c.id, type: rateEnd ? 'rate' : 'decide', by, endsOn: c.deadline?.endsOn ?? null, canSnooze: by > addDays(today, SNOOZE_DAYS) });
  }
  return tasks.sort((a, b) => (a.by ?? '').localeCompare(b.by ?? ''));
}

export interface Event {
  date: string;
  contractId: number;
  type: 'deadline' | 'ends' | 'rate' | 'payoff' | 'payout';
}

/** Everything with a date ahead, except what is already asked now. */
export function eventsOf(contracts: ContractView[], tasks: Task[], decisions: Decision[], today: string): Event[] {
  const events: Event[] = [];
  for (const c of contracts) {
    const add = (type: Event['type'], date: string | null | undefined) => {
      if (date && date >= today) events.push({ date, contractId: c.id, type });
    };
    if (c.status === 'cancelled') {
      add('ends', c.endsOn);
      continue;
    }
    const asked = tasks.some((t) => t.contractId === c.id);
    const last = decisions.find((d) => d.contractId === c.id);
    const kept = last?.choice === 'keep' && last.deadline === c.deadline?.cancelBy;
    if (c.remind && !asked && !kept) add('deadline', c.deadline?.cancelBy);
    // The end is known, but not how to cancel. Contracts that can be cancelled show the last day for that instead.
    if (!asked && c.kind === 'running' && !c.deadline) add('ends', c.terms.termEnd);
    if (!asked) add('rate', c.rateEnd);
    add('payoff', c.payoff);
    add('payout', c.saving?.payoutDate);
  }
  return events.sort((a, b) => a.date.localeCompare(b.date));
}

const german = (date: string) => date.split('-').reverse().join('.');

/** The letter is in German, because it goes to German companies. */
export function cancellationLetter(c: Contract, endsOn: string | null, sender: string, today: string): string {
  const reference = c.reference ? ` (Vertrags-/Kundennummer ${c.reference})` : '';
  const when = endsOn ? `fristgerecht zum ${german(endsOn)}, hilfsweise zum nächstmöglichen Zeitpunkt` : 'zum nächstmöglichen Zeitpunkt';
  const address = c.contact.address ? `\n${c.contact.address.split(/\s*[,\n]\s*/).filter(Boolean).join('\n')}` : '';
  return `${c.company || '[Firma]'}${address}

${german(today)}

Kündigung: ${c.name}${reference}

Sehr geehrte Damen und Herren,

hiermit kündige ich den oben genannten Vertrag ${when}.

Bitte bestätigen Sie mir die Kündigung und das Datum des Vertragsendes schriftlich.

Mit freundlichen Grüßen
${sender}`;
}
