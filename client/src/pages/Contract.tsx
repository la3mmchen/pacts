import { Fragment, type ReactNode } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { Chart } from '../Chart.tsx';
import { companyKey } from '../companies.ts';
import { badgeOf, cost, coversOf, eventMessage, growthOf, membersOf, progressOf, savingMessage, year } from '../copy.ts';
import { Costs } from '../Costs.tsx';
import { Details } from '../Details.tsx';
import { Documents } from '../DocumentLink.tsx';
import { useHousehold } from '../household.tsx';
import { t } from '../i18n/index.ts';
import { Bookmark, Copy } from '../icons.tsx';
import { Notes, NoteText } from '../Notes.tsx';
import { withOldDetails } from '../notes.ts';
import { toList } from '../place.ts';
import { Statements } from '../Statements.tsx';
import { CopyButton, TaskView } from '../TaskView.tsx';
import { Term } from '../Term.tsx';
import { type Contract, runs } from '../types.ts';

/** From the question people come with to the details: what is it, what does it cost, where does it stand, what did I note. */
export function ContractPage() {
  const { contracts, tasks, today, paperless } = useHousehold();
  const id = Number(useParams().id);
  const stored = contracts.find((x) => x.id === id);
  if (!stored) return <Navigate to="/contracts" replace />;
  const c = withOldDetails(stored);
  const task = tasks.find((x) => x.contractId === id);
  return (
    <main className="page contract">
      <Head contract={c} today={today} />
      <div className="columns">
        <div>
          {task && <TaskView key={`${id}${task.type}`} task={task} contract={c} bare onDone={() => {}} />}
          <Costs key={`costs${id}`} contract={c} today={today} />
          <Blocks contract={c} />
          {runs(c) || c.status === 'cancelled' ? <Term key={`term${id}`} contract={c} today={today} asked={task?.type} /> : <Plan key={`plan${id}`} contract={c} today={today} asked={Boolean(task)} />}
          <Notes key={`notes${id}`} contract={stored} />
          {paperless && <Documents key={`documents${id}`} contract={c} />}
        </div>
        <aside><Details key={id} contract={c} today={today} asked={task?.type} /></aside>
      </div>
    </main>
  );
}

/** The way back, the company and the people, then the name with how it stands, and a mark to come back to it. */
function Head({ contract: c, today }: { contract: Contract; today: string }) {
  const { members, change } = useHousehold();
  const w = t.contract;
  const badge = badgeOf(c, today);
  const who = membersOf(c, members);
  const crumbs: ReactNode[] = [
    <Link className="link" {...toList()}>{t.allContracts}</Link>,
    c.company && <Link to={`/contracts?company=${encodeURIComponent(companyKey(c.company))}`}>{c.company}</Link>,
    who.length > 0 && who.map((m, i) => <Fragment key={m.id}>{i > 0 && ', '}<Link to={`/contracts?for=${m.id}`}>{m.name}</Link></Fragment>),
  ].filter(Boolean);
  return (
    <header className="head">
      <nav className="crumbs about" aria-label={w.path}><ol>{crumbs.map((crumb, i) => <li key={i}>{crumb}</li>)}</ol></nav>
      <div className="title">
        <h1>{c.name}</h1>
        <span className={`badge ${badge.tone}`}>{badge.text}</span>
        <button type="button" className={`pill small mark ${c.revisit ? 'on' : ''}`} title={w.revisit} onClick={() => change('PATCH', `/contracts/${c.id}`, { revisit: !c.revisit })}><Bookmark />{c.revisit ? w.marked : w.mark}</button>
      </div>
    </header>
  );
}

/** The insurances in one contract. What each costs is part of the price above. */
function Blocks({ contract: c }: { contract: Contract }) {
  const w = t.contract;
  if (!c.blocks.length) return null;
  return (
    <section className="card blocks">
      <h2>{w.blocks}</h2>
      <ul>
        {c.blocks.map((b, i) => {
          const covers = coversOf(b);
          return (
            <li key={i}>
              <div className="bar"><h3>{b.name}</h3>{b.amount ? <span>{cost({ amount: b.amount, frequency: c.frequency })}</span> : null}</div>
              {covers && <p>{covers}</p>}
              {b.note && <NoteText text={b.note} className="muted" />}
              {b.reference && <p className="muted">{w.number} {b.reference}<CopyButton key={b.reference} text={b.reference} label={w.copyNamed(`${w.number} ${b.reference}`)} icon={<Copy />} /></p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function outlook(c: Contract): { title: string; text: string } {
  if (c.kind === 'saving') return savingMessage(c);
  if (!c.loan) return { title: c.name, text: t.contract.addLoan };
  return c.payoff ? { title: t.messages.paidOff(year(c.payoff)), text: t.messages.sameRate(c.name) } : { title: c.name, text: t.contract.neverPaidOff };
}

/** Loans and savings: how it goes on over the years. */
function Plan({ contract: c, today, asked }: { contract: Contract; today: string; asked: boolean }) {
  const { title, text } = outlook(c);
  // Without these, there is no chart or no amount to look forward to
  const noStart = c.kind === 'saving' && !c.since && c.saving?.paidIn === undefined && !c.statements.length;
  const missing = c.kind === 'loan' ? !c.series : noStart || !c.saving?.payoutDate || !c.saving.expected;
  return (
    <section className="card plan">
      {title !== c.name && <h2>{title}</h2>}
      <p>{text}{noStart && ` ${t.contract.addStart}`}</p>
      {missing && <p><Link to={`/contracts/${c.id}/edit`}>{t.contract.addDetails}</Link></p>}
      {c.progress && <div className="progress"><p>{progressOf(c.progress)}</p><div aria-hidden="true"><i style={{ width: `${c.progress.share * 100}%` }} /></div></div>}
      {c.growth && <p>{growthOf(c)}</p>}
      {c.series && <Chart series={c.series} today={today} unit={c.loan ? 'left' : 'paidIn'} label={c.loan ? t.chart.leftOf(c.name) : t.chart.paidInto(c.name)} />}
      {c.rateEnd && c.rateEnd >= today && !asked && <p>{eventMessage({ type: 'rate', date: c.rateEnd, contractId: c.id }, c, today).text}</p>}
      {(c.loan || c.kind === 'saving') && <Statements contract={c} />}
    </section>
  );
}
