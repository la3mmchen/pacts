// Taken over from the older contracts app, so both work out the same dates.
import { addDays, addMonths } from './dates.ts';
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
      for (let i = 1; next.cancelBy < today; i++) next = fixed(addMonths(terms.termEnd, i * terms.renewalMonths));
      return next;
    }
    if (terms.renewalMonths === 0 && terms.termEnd < today) return anyTime;
  }
  if (terms.noticeTo === 'year-end') {
    const year = Number(today.slice(0, 4));
    const next = fixed(`${year}-12-31`);
    return next.cancelBy >= today ? next : fixed(`${year + 1}-12-31`);
  }
  if (terms.noticeTo && terms.noticeTo !== 'term-end') return anyTime;
  return terms.termEnd ? { cancelBy: null, endsOn: terms.termEnd, anyTime: false, overdue: true } : null;
}
