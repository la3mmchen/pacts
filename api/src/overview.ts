// Turns stored contracts into what the app shows: what to decide now, and what is ahead.
import { addDays, addMonths } from './dates.ts';
import { currentTermEnd, type Deadline, nextDeadline } from './deadlines.ts';
import { energyOf, growthOf, leftOn, loanEnd, loanProgress, loanSeries, monthlyCost, savingSeries } from './money.ts';
import { type Contract, type Decision, runs } from './types.ts';

const ASK_DAYS_BEFORE = 30;
const RATE_MONTHS_BEFORE = 12;
const STALE_AFTER_MONTHS = 6;
export const SNOOZE_DAYS = 7;

/** A job for two years is over then, while a subscription just runs on. */
const isFixed = ({ kind, terms }: Contract) => kind === 'income' && !terms.renewalMonths && (!terms.noticeTo || terms.noticeTo === 'term-end');
const deadlineOf = (c: Contract, today: string): Deadline | null =>
  isFixed(c) && c.terms.termEnd && c.terms.termEnd < today ? { cancelBy: null, endsOn: c.terms.termEnd, anyTime: false, overdue: true } : nextDeadline(c.terms, today);

export function viewOf(contract: Contract, today: string) {
  const monthly = monthlyCost(contract);
  const { kind, statements } = contract;
  // Details of another kind stay in the database, in case someone only picked the wrong one.
  const only = <T>(own: Contract['kind'], details: T) => (kind === own ? details : null);
  const [loan, saving, insurance, home] = [only('loan', contract.loan), only('saving', contract.saving), only('insurance', contract.insurance), only('home', contract.home)];
  const payoff = loan && loanEnd(loan, monthly, statements);
  const deadline = runs(contract) && contract.status === 'active' ? deadlineOf(contract, today) : null;
  const termNow = deadline?.cancelBy ? currentTermEnd(contract.terms, today) : null;
  const leftAtFixedUntil = loan?.fixedUntil ? Math.min(loan.principal, leftOn(loan, monthly, statements, loan.fixedUntil)) : null;
  return {
    ...contract,
    loan, saving, insurance, home,
    blocks: only('insurance', contract.blocks) ?? [],
    statements: runs(contract) ? [] : statements,
    // Worth a look: nobody has touched it since a script added it, or not for a long time
    stale: contract.status === 'active' && (!contract.seen || contract.updatedAt < addMonths(today, -STALE_AFTER_MONTHS)),
    monthly,
    prices: contract.prices.map((p) => ({ ...p, monthly: monthlyCost(p) })),
    deadline,
    askOn: deadline?.cancelBy ? addDays(deadline.cancelBy, -ASK_DAYS_BEFORE) : null, // when Pacts asks, if someone wants that
    renewsFirst: termNow && termNow < deadline!.endsOn! ? termNow : null, // too late to cancel for this one, so the deadline is about a later term
    payoff,
    // Only if there is still something to pay by then, also if the loan is never paid off
    rateEnd: loan?.fixedUntil && leftAtFixedUntil ? loan.fixedUntil : null,
    leftAtFixedUntil,
    progress: loan && payoff ? loanProgress(loan, monthly, statements, today) : null,
    growth: kind === 'saving' ? growthOf(contract) : null,
    energy: home && energyOf(home, monthly),
    series: loan ? loanSeries(loan, monthly, statements, today) : kind === 'saving' ? savingSeries(contract, today) : null,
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
  type: 'deadline' | 'renews' | 'ends' | 'payment' | 'anniversary' | 'rate' | 'payoff' | 'payout';
}

const next = (since: string, years: number, today: string) => {
  let date = addMonths(since, 12 * years);
  for (let i = 2; date < today; i++) date = addMonths(since, 12 * years * i);
  return date;
};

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
    const { deadline, since } = c;
    let term: string | null | undefined; // when the current term is over
    if (!asked && runs(c)) {
      const ask = c.remind && !kept ? deadline?.cancelBy : null;
      const end = deadline && !isFixed(c) ? deadline.endsOn && currentTermEnd(c.terms, today) : c.terms.termEnd;
      add('deadline', ask);
      // Too late to cancel this time: the question is about a later term, but this one still renews.
      if (!ask || (end && end < ask)) {
        term = end;
        add(deadline && c.terms.renewalMonths ? 'renews' : 'ends', term);
      }
    }
    // Known only roughly, from the day the contract began. The end of a term says more than either of these.
    if (since && since <= today) {
      const due = c.frequency === 'yearly' && c.amount && c.direction === 'expense' ? next(since, 1, today) : null;
      const over = c.payoff ?? c.saving?.payoutDate; // nothing to pay any more from then on
      const payment = due && (!over || due < over) ? due : null;
      const round = next(since, 5, today);
      if (payment && payment.slice(0, 7) !== term?.slice(0, 7)) add('payment', payment);
      if (payment !== round && round !== term && round <= addMonths(today, 12)) add('anniversary', round);
    }
    if (!asked) add('rate', c.rateEnd);
    add('payoff', c.payoff);
    add('payout', c.saving?.payoutDate);
  }
  return events.sort((a, b) => a.date.localeCompare(b.date));
}

const german = (date: string) => date.split('-').reverse().join('.');

/** Letters are in German, because they go to German companies. */
function letter(c: Contract, subject: string, text: string, sender: string, today: string): string {
  const reference = c.reference ? ` (Vertrags-/Kundennummer ${c.reference})` : '';
  const address = c.contact.address ? `\n${c.contact.address.split(/\s*[,\n]\s*/).filter(Boolean).join('\n')}` : '';
  return `${c.company || '[Firma]'}${address}

${german(today)}

${subject}: ${c.name}${reference}

Sehr geehrte Damen und Herren,

${text}

Mit freundlichen Grüßen
${sender}`;
}

export function cancellationLetter(c: Contract, endsOn: string | null, sender: string, today: string): string {
  const when = endsOn ? `fristgerecht zum ${german(endsOn)}, hilfsweise zum nächstmöglichen Zeitpunkt` : 'zum nächstmöglichen Zeitpunkt';
  return letter(c, 'Kündigung', `hiermit kündige ich den oben genannten Vertrag ${when}.

Bitte bestätigen Sie mir die Kündigung und das Datum des Vertragsendes schriftlich.`, sender, today);
}

/** Asks for a monthly payment that fits the usage. Null if usage or price are not known. */
export function paymentLetter(c: ContractView, sender: string, today: string): string | null {
  if (!c.energy || !c.home?.usage) return null;
  const euro = (value: number, digits: number) => `${value.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits })} €`;
  const { need, short } = c.energy;
  const meter = c.home.meter ? ` (Zählernummer ${c.home.meter})` : '';
  const why = short > 0 ? `müsste ich am Jahresende etwa ${euro(short, 0)} nachzahlen` : `zahle ich im Jahr etwa ${euro(-short, 0)} zu viel`;
  return letter(c, 'Abschlag', `bitte ändern Sie den monatlichen Abschlag für den oben genannten Vertrag zum nächstmöglichen Zeitpunkt von ${euro(c.monthly, 2)} auf ${euro(Math.round(need), 2)}.

Mein Verbrauch liegt bei etwa ${c.home.usage.toLocaleString('de-DE')} kWh im Jahr${meter}. Mit dem jetzigen Abschlag ${why}.

Bitte bestätigen Sie mir die Änderung schriftlich.`, sender, today);
}
