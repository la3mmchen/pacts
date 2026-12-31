import type { ReactNode } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { Documents } from '../DocumentLink.tsx';
import { Chart } from '../Chart.tsx';
import { cost, euro, eventMessage, list, mailLink, membersOf, monthYear, roundEuro, savingMessage, shortDate, webLink, year } from '../copy.ts';
import { useHousehold } from '../household.tsx';
import { Notes } from '../Notes.tsx';
import { TaskView } from '../TaskView.tsx';
import type { Contract } from '../types.ts';
import { t } from '../i18n/index.ts';

function headline(c: Contract, today: string) {
  const w = t.contract;
  const date = (value: string) => shortDate(value, today);
  const say = (text: string) => ({ title: c.name, text });
  if (c.status === 'cancelled') return say(c.endsOn ? w.cancelledUntil(date(c.endsOn)) : w.cancelled);
  if (c.kind === 'saving') return savingMessage(c);
  if (c.kind === 'loan') {
    if (!c.loan) return say(w.addLoan);
    return c.payoff ? { title: t.messages.paidOff(year(c.payoff)), text: t.messages.sameRate(c.name) } : say(w.neverPaidOff);
  }
  const d = c.deadline;
  if (!d && c.terms.termEnd && c.terms.termEnd >= today) return say(t.messages.runsUntil(date(c.terms.termEnd), c.keep));
  if (c.keep && (!d || d.overdue)) return say(w.keeping);
  if (!d) return say(w.addCancel);
  if (d.overdue) return say(w.termOver(date(d.endsOn!)));
  return say(d.anyTime ? t.anyTime : c.remind ? w.willAsk(date(d.cancelBy!)) : w.silent(date(d.cancelBy!), date(d.endsOn!)));
}

export function ContractPage() {
  const { contracts, tasks, members, today, paperless, change } = useHousehold();
  const id = Number(useParams().id);
  const c = contracts.find((x) => x.id === id);
  if (!c) return <Navigate to="/contracts" replace />;
  const task = tasks.find((t) => t.contractId === id);
  const { title, text } = headline(c, today);
  const names = membersOf(c, members).map((m) => m.name);

  const { person, email, phone, website, address } = c.contact;
  const linked = (value: string | undefined, href: string | null | undefined) => (value && href ? <a href={href}>{value}</a> : value);

  const w = t.contract;
  const label = w.facts;
  const facts: [string, ReactNode][] = [
    [label.with, c.company],
    [c.kind === 'saving' ? label.payIn : label.cost, c.amount > 0 && cost(c)],
    [label.thats, c.amount > 0 && c.frequency !== 'monthly' && c.frequency !== 'one-time' && t.a(euro(c.monthly))],
    [label.for, list(names)],
    [label.category, t.categories[c.category]],
    [label.number, c.reference],
    [label.borrowed, c.loan && w.borrowed(roundEuro(c.loan.principal), year(c.loan.start))],
    [label.rate, c.loan && t.percent(c.loan.rate)],
    [label.starts, c.saving?.payoutDate && monthYear(c.saving.payoutDate)],
    [label.since, !c.loan && c.since && monthYear(c.since)],
    [label.contact, person],
    [label.email, linked(email, email && mailLink(email))],
    [label.phone, linked(phone, phone && `tel:${phone.replace(/[^+\d]/g, '')}`)],
    [label.website, linked(website, website && webLink(website))],
    [label.address, address],
  ];

  return (
    <main className="page">
      <Link className="link" to="/contracts">{t.allContracts}</Link>
      {task ? <TaskView key={task.type} task={task} contract={c} onDone={() => {}} /> : <div className="say"><h1>{title}</h1><p>{text}</p></div>}
      {c.series && <Chart series={c.series} today={today} unit={c.loan ? 'left' : 'paidIn'} label={c.loan ? t.chart.leftOf(c.name) : t.chart.paidInto(c.name)} />}
      {c.rateEnd && c.rateEnd >= today && !task && <p>{eventMessage({ type: 'rate', date: c.rateEnd, contractId: c.id }, c, today).text}</p>}
      <dl className="facts">{facts.filter(([, value]) => value).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
      <Notes contract={c} />
      {paperless && <Documents key={id} contractId={id} />}
      <div className="answers">
        <Link className="link" to={`/contracts/${id}/edit`}>{w.change}</Link>
        {c.kind === 'running' && c.status === 'active' && c.deadline?.cancelBy && <button className="link" onClick={() => change('PATCH', `/contracts/${id}`, { remind: !c.remind, keep: false })}>{c.remind ? w.stopAsking : w.askMe}</button>}
        {c.kind === 'running' && c.status === 'active' && !task && (c.keep || !c.deadline || c.deadline.overdue) && <button className="link" onClick={() => change('PATCH', `/contracts/${id}`, { keep: !c.keep, remind: false })}>{c.keep ? w.notSure : t.keeping}</button>}
        {c.kind === 'running' && c.status === 'active' && !task && <button className="link" onClick={() => change('POST', `/contracts/${id}/decisions`, { choice: 'cancel' })}>{t.cancelIt}</button>}
        {c.status === 'cancelled' && <button className="link" onClick={() => change('DELETE', `/contracts/${id}/decisions/latest`)}>{w.undoCancel}</button>}
      </div>
    </main>
  );
}
