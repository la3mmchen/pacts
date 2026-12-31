// Taken over from the older contracts app.
import { addDays, addMonths, monthsBetween } from './dates.ts';
import type { Terms } from './types.ts';

export interface Deadline {
  cancelBy: string | null; // last day to give notice
  endsOn: string | null; // the contract then ends on
  anyTime: boolean; // no fixed term any more, only the notice period counts
  overdue: boolean; // the known term is over and it is not known how it renewed
}

const subtractNotice = (value: string, terms: Terms) => {
  const amount = terms.noticeValue ?? 0;
  return terms.noticeUnit === 'months' ? addMonths(value, -amount) : addDays(value, -amount * (terms.noticeUnit === 'weeks' ? 7 : 1));
};

/** When the term that runs now is over. Once it is too late to cancel, nextDeadline is already about the one after. */
export function currentTermEnd({ termEnd, renewalMonths, noticeTo }: Terms, today: string): string | null {
  if (termEnd && termEnd >= today) return termEnd;
  if (termEnd && renewalMonths) {
    let i = Math.max(1, Math.floor(monthsBetween(termEnd, today) / renewalMonths));
    while (addMonths(termEnd, i * renewalMonths) < today) i++;
    return addMonths(termEnd, i * renewalMonths);
  }
  return noticeTo === 'year-end' ? `${today.slice(0, 4)}-12-31` : (termEnd ?? null);
}

/** The next chance to cancel, or null if too little is known. */
export function nextDeadline(terms: Terms, today: string): Deadline | null {
  if (terms.noticeTo === 'any-time') return { cancelBy: null, endsOn: null, anyTime: true, overdue: false };
  if (terms.noticeValue === undefined || !terms.noticeUnit) return null;
  const fixed = (endsOn: string) => ({ cancelBy: subtractNotice(endsOn, terms), endsOn, anyTime: false, overdue: false });
  const anyTime: Deadline = { cancelBy: null, endsOn: null, anyTime: true, overdue: false };

  if (terms.termEnd) {
    let next = fixed(terms.termEnd);
    if (next.cancelBy >= today) return next;
    if (terms.renewalMonths) {
      // Starts at the last renewal before today, so an old date does not take thousands of steps.
      const first = Math.max(1, Math.floor(monthsBetween(terms.termEnd, today) / terms.renewalMonths));
      for (let i = first; next.cancelBy < today; i++) next = fixed(addMonths(terms.termEnd, i * terms.renewalMonths));
      return next;
    }
    if (terms.renewalMonths === 0) return anyTime;
  }
  if (terms.noticeTo === 'year-end') {
    const year = Number(today.slice(0, 4));
    const next = fixed(`${year}-12-31`);
    return next.cancelBy >= today ? next : fixed(`${year + 1}-12-31`);
  }
  if (terms.noticeTo && terms.noticeTo !== 'term-end') return anyTime;
  return terms.termEnd ? { cancelBy: null, endsOn: terms.termEnd, anyTime: false, overdue: true } : null;
}
