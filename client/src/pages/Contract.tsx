import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { Chart } from '../Chart.tsx';
import { cost, costSoFar, euro, eventMessage, list, mailLink, membersOf, monthYear, roundEuro, savingMessage, shortDate, webLink, year } from '../copy.ts';
import { Documents } from '../DocumentLink.tsx';
import { useHousehold } from '../household.tsx';
import { t } from '../i18n/index.ts';
import { Notes } from '../Notes.tsx';
import { CopyButton, TaskView } from '../TaskView.tsx';
import { TermsForm } from '../TermsForm.tsx';
import type { Contract } from '../types.ts';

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

/** From the question people come with to the details: what is it, what does it cost, what can I do, how do I reach them. */
export function ContractPage() {
  const { contracts, tasks, members, today, paperless } = useHousehold();
  const id = Number(useParams().id);
  const c = contracts.find((x) => x.id === id);
  if (!c) return <Navigate to="/contracts" replace />;
  const task = tasks.find((x) => x.contractId === id);
  const w = t.contract;
  const names = membersOf(c, members).map((m) => m.name);
  const about = [c.company, names.length > 0 && w.for(list(names)), c.category !== 'Other' && t.categories[c.category]].filter(Boolean).join(' · ');

  return (
    <main className="page contract">
      <div className="bar"><Link className="link" to="/contracts">{t.allContracts}</Link><Link className="link" to={`/contracts/${id}/edit`}>{w.change}</Link></div>
      {task ? <TaskView key={task.type} task={task} contract={c} onDone={() => {}} /> : <header><h1>{c.name}</h1>{about && <p className="muted">{about}</p>}</header>}
      <Cost contract={c} today={today} />
      {c.kind === 'running' || c.status === 'cancelled' ? <Status key={id} contract={c} today={today} asked={Boolean(task)} /> : <Plan contract={c} today={today} asked={Boolean(task)} />}
      <Reach contract={c} />
      {paperless && <Documents key={`documents${id}`} contractId={id} />}
      <Notes contract={c} />
    </main>
  );
}

function Cost({ contract: c, today }: { contract: Contract; today: string }) {
  const w = t.contract;
  const soFar = costSoFar(c, today);
  const more = [
    c.amount > 0 && c.frequency !== 'monthly' && c.frequency !== 'one-time' && `${t.a(euro(c.monthly))}.`,
    c.since && !c.loan && (soFar ? w.soFar(roundEuro(soFar), monthYear(c.since)) : w.since(monthYear(c.since))),
    c.loan && w.loan(roundEuro(c.loan.principal), year(c.loan.start), t.percent(c.loan.rate)),
  ].filter(Boolean).join(' ');
  if (!c.amount && !more) return null;
  return <div className="cost">{c.amount > 0 && <p className="price">{cost(c)}</p>}{more && <p className="muted">{more}</p>}</div>;
}

/** Where a contract stands, with everything that can be done about it right below. */
function Status({ contract: c, today, asked }: { contract: Contract; today: string; asked: boolean }) {
  const { change } = useHousehold();
  const [adding, setAdding] = useState(false);
  const w = t.contract;
  const path = `/contracts/${c.id}`;
  const set = (body: Partial<Contract>) => change('PATCH', path, body);
  const remind = c.deadline?.cancelBy && <button className={c.remind ? 'link' : 'solid'} onClick={() => set({ remind: !c.remind, keep: false })}>{c.remind ? w.stopAsking : w.askMe}</button>;
  // The question itself is already at the top of the page.
  if (asked) return c.remind && remind ? <div>{remind}</div> : null;
  if (c.status === 'cancelled') return <section className="panel"><p>{headline(c, today).text}</p><div><button className="link" onClick={() => change('DELETE', `${path}/decisions/latest`)}>{w.undoCancel}</button></div></section>;

  const undated = !c.deadline || c.deadline.overdue;
  const cancel = <button className="link" onClick={() => change('POST', `${path}/decisions`, { choice: 'cancel' })}>{t.cancelIt}</button>;
  return (
    <section className="panel">
      <p>{headline(c, today).text}</p>
      {adding && undated && !c.keep ? <TermsForm contract={c}><button type="button" className="link" onClick={() => setAdding(false)}>{t.back}</button></TermsForm> : (
        <div>
          {remind}
          {undated && !c.keep && <button className="solid" onClick={() => setAdding(true)}>{w.addDate}</button>}
          {undated && <button className="link" onClick={() => set({ keep: !c.keep, remind: false })}>{c.keep ? w.notSure : t.keeping}</button>}
          {cancel}
        </div>
      )}
    </section>
  );
}

/** Loans and savings: how it goes on over the years. */
function Plan({ contract: c, today, asked }: { contract: Contract; today: string; asked: boolean }) {
  const { title, text } = headline(c, today);
  return (
    <section className="plan">
      {title !== c.name && <h2>{title}</h2>}
      <p>{text}</p>
      {c.series && <Chart series={c.series} today={today} unit={c.loan ? 'left' : 'paidIn'} label={c.loan ? t.chart.leftOf(c.name) : t.chart.paidInto(c.name)} />}
      {c.rateEnd && c.rateEnd >= today && !asked && <p>{eventMessage({ type: 'rate', date: c.rateEnd, contractId: c.id }, c, today).text}</p>}
    </section>
  );
}

function Reach({ contract: { contact, reference } }: { contract: Contract }) {
  const { person, email, phone, website, address } = contact;
  const w = t.contract;
  const web = website && webLink(website);
  const mail = email && mailLink(email);
  const dial = phone?.replace(/[^+\d]/g, '');
  // What cannot be a link is still worth reading.
  const plain = [person, address, !web && website, !mail && email, !dial && phone].filter(Boolean).join('\n');
  const any = web || mail || dial || plain;
  if (!any && !reference) return null;
  return (
    <section className="reach">
      {any && <h2>{t.fields.reach}</h2>}
      {(dial || mail || web) && (
        <div className="chips">
          {dial && <a className="chip" href={`tel:${dial}`}>{w.call(phone!)}</a>}
          {mail && <a className="chip" href={mail} title={email}>{w.email}</a>}
          {web && <a className="chip" href={web} title={website} target="_blank" rel="noreferrer">{w.website}</a>}
        </div>
      )}
      {plain && <p className="notes">{plain}</p>}
      {reference && <p className="number"><span className="muted">{w.number}</span> <b>{reference}</b> <CopyButton text={reference} label={w.copy} /></p>}
    </section>
  );
}
