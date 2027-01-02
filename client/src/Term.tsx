import { type ReactNode, useState } from 'react';
import { duration, fixedEnd, isKept, keptText, longDate, mediumDate, shortDate, timeLeft, willAsk } from './copy.ts';
import { useHousehold } from './household.tsx';
import { t } from './i18n/index.ts';
import { Bell } from './icons.tsx';
import { TermsForm } from './TermsForm.tsx';
import { type Contract, runs, type Task } from './types.ts';

/** There is a next day to cancel by, so the box has a line with the dates. */
const isDated = (c: Contract) => Boolean(c.deadline?.cancelBy && c.deadline.endsOn && !c.deadline.overdue);
/** The box has all there is to know about the term, so the details leave it out. */
export const termShown = (c: Contract, asked?: Task['type']) => isDated(c) && asked !== 'send';

/** "1 month notice to the end of a quarter" */
function noticeOf({ noticeValue, noticeUnit, noticeTo }: Contract['terms']): string {
  return noticeValue ? [t.contract.noticeOf(duration(noticeValue, noticeUnit ?? 'months')), t.contract.noticeTo[noticeTo ?? '']].filter(Boolean).join(' ') : '';
}

/** Where a contract stands. */
function standing(c: Contract, today: string): { title: string; text: string } {
  const w = t.contract;
  const { deadline: d, terms } = c;
  if (c.status === 'cancelled') return { title: w.cancelled, text: !c.endsOn ? '' : c.endsOn < today ? w.ended(longDate(c.endsOn)) : t.messages.runsUntil(longDate(c.endsOn), true) };
  const kept = isKept(c);
  const end = fixedEnd(c, today);
  if (end) return { title: w.runsUntil(longDate(end)), text: kept || d ? '' : w.addNotice };
  if (kept && !isDated(c)) return { title: w.itRuns, text: c.kind === 'income' ? '' : w.youKeep };
  if (d?.overdue) return { title: w.howOn, text: w.termOver(longDate(d.endsOn!)) };
  if (!isDated(c)) return { title: d ? w.anyTime : t.fields.whenCancel, text: d ? noticeOf(terms) && `${noticeOf(terms)}.` : w.addCancel };
  const title = c.renewsFirst
    ? (terms.renewalMonths ? w.renewsOn : w.runsOnAfter)(longDate(c.renewsFirst))
    : (terms.renewalMonths ? w.renewsOn : terms.termEnd ? w.termEndsOn : w.canEndOn)(longDate(d!.endsOn!));
  const by = longDate(d!.cancelBy!);
  return { title, text: kept ? keptText(c) : c.renewsFirst ? t.messages.tooLate(by) : w.stopBy(by, terms.renewalMonths) };
}

const Step = ({ label, date, note, className }: { label: string; date: string; note: string; className?: string }) => <li className={className}><span>{label}</span> <b>{mediumDate(date)}</b> <span>{note}</span></li>;

/** Today, the last day to cancel, and the day it is about. */
function Steps({ contract: c, today }: { contract: Contract; today: string }) {
  const w = t.contract;
  const { cancelBy, endsOn } = c.deadline!;
  const { renewalMonths } = c.terms;
  const then = renewalMonths ? `${w.renews} ${duration(renewalMonths, 'months')}` : renewalMonths === 0 ? w.runsOn : '';
  return (
    <ol className="steps">
      <Step label={t.today} date={today} note={w.running} className="past" />
      {c.renewsFirst && <Step label={w.renewal} date={c.renewsFirst} note={w.tooLate} />}
      <Step label={w.cancelBy} date={cancelBy!} note={[timeLeft(cancelBy!, today), noticeOf(c.terms)].filter(Boolean).join(', ')} className="next" />
      {!c.renewsFirst && <Step label={w.termEnds} date={endsOn!} note={then} />}
    </ol>
  );
}

/** How long a contract runs, and what can be done about it. `asked`: what the question at the top of the page is about. */
export function Term({ contract: c, today, asked }: { contract: Contract; today: string; asked?: Task['type'] }) {
  const { change, events } = useHousehold();
  const [adding, setAdding] = useState(false);
  const w = t.contract;
  const path = `/contracts/${c.id}`;
  const active = c.status === 'active';
  const kept = isKept(c);
  const income = c.kind === 'income';
  const undated = active && (!c.deadline || c.deadline.overdue);
  const asks = willAsk(c);
  if (asked === 'send') return null; // it only waits for the letter
  const { title, text } = standing(c, today);
  const cancel = async () => {
    // The letter shows up at the top.
    if (await change('POST', `${path}/decisions`, { choice: 'cancel' })) window.scrollTo(0, 0);
  };
  const reminder = () => {
    if (!asks || asked) return '';
    if (!events.some((e) => e.contractId === c.id && e.type === 'deadline')) return w.keptThisTime; // it was asked, and the answer was to keep it
    return c.askOn! > today ? w.asksOn(shortDate(c.askOn!, today)) : w.willAsk;
  };
  const choices: ReactNode[] = [
    undated && !kept && <button key="date" type="button" className="pill" onClick={() => setAdding(true)}>{w.addDate}</button>,
    active && isDated(c) && (!kept || income) && (
      <button key="ask" type="button" className="pill" onClick={() => change('PATCH', path, { remind: !c.remind, keep: false })}><Bell />{c.remind ? w.dontAsk : c.askOn! > today ? w.remindOn(shortDate(c.askOn!, today)) : w.askMe}</button>
    ),
    active && !asked && !asks && !(income && kept) && <button key="keep" type="button" className="link" onClick={() => change('PATCH', path, { keep: !kept, remind: false })}>{kept ? w.notSure : w.keepQuiet}</button>,
    active && !asked && runs(c) && <button key="cancel" type="button" className="pill red" onClick={cancel}>{w.cancel}</button>,
    !active && <button key="undo" type="button" className="link" onClick={() => change('DELETE', `${path}/decisions/latest`)}>{w.undoCancel}</button>,
  ].filter(Boolean);
  return (
    <section className="card term">
      <div>
        <h2>{title}</h2>
        {(text || reminder()) && <p className="muted">{[text, reminder()].filter(Boolean).join(' ')}</p>}
      </div>
      {active && isDated(c) && <Steps contract={c} today={today} />}
      {adding && undated && !kept
        ? <TermsForm contract={c}><button type="button" className="link" onClick={() => setAdding(false)}>{t.back}</button></TermsForm>
        : choices.length > 0 && <div className="actions">{choices}</div>}
    </section>
  );
}
