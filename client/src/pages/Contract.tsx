import { Link, Navigate, useParams } from 'react-router';
import { Chart } from '../Chart.tsx';
import { cost, euro, eventMessage, list, membersOf, monthYear, roundEuro, savingMessage, shortDate, year } from '../copy.ts';
import { useHousehold } from '../household.tsx';
import { TaskView } from '../TaskView.tsx';
import type { Contract } from '../types.ts';

function headline(c: Contract, today: string) {
  if (c.status === 'cancelled') return { title: c.name, text: c.endsOn ? `Cancelled. It runs until ${shortDate(c.endsOn, today)}.` : 'Cancelled.' };
  if (c.kind === 'saving') return savingMessage(c);
  if (c.kind === 'loan') {
    if (!c.loan) return { title: c.name, text: 'Add the loan details to see when it’s paid off.' };
    return c.payoff ? { title: `Paid off in ${year(c.payoff)}.`, text: `${c.name}, if the rate stays the same.` } : { title: c.name, text: 'At this payment it never gets paid off. Please check the details.' };
  }
  const d = c.deadline;
  if (!d) return { title: c.name, text: 'Add when you can cancel, and Pacts reminds you in time.' };
  if (d.overdue) return { title: c.name, text: `The term ended on ${shortDate(d.endsOn!, today)}. Please add how it goes on.` };
  return { title: c.name, text: d.anyTime ? 'You can cancel any time.' : c.remind ? `Nothing to do. You can cancel until ${shortDate(d.cancelBy!, today)}.` : `It just runs. If you cancel by ${shortDate(d.cancelBy!, today)}, it ends on ${shortDate(d.endsOn!, today)}.` };
}

export function ContractPage() {
  const { contracts, tasks, members, today, change } = useHousehold();
  const id = Number(useParams().id);
  const c = contracts.find((x) => x.id === id);
  if (!c) return <Navigate to="/contracts" replace />;
  const task = tasks.find((t) => t.contractId === id);
  const { title, text } = headline(c, today);
  const names = membersOf(c, members).map((m) => m.name);
  const rate = c.loan?.fixedUntil && c.payoff && c.loan.fixedUntil < c.payoff && c.loan.fixedUntil >= today;

  const facts: [string, string | false | null | undefined][] = [
    ['With', c.company],
    [c.kind === 'saving' ? 'You pay in' : 'Cost', c.amount > 0 && cost(c)],
    ['That’s', c.amount > 0 && c.frequency !== 'monthly' && c.frequency !== 'one-time' && `${euro(c.monthly)} a month`],
    ['For', list(names)],
    ['Filed under', c.category],
    ['Number', c.reference],
    ['Borrowed', c.loan && `${roundEuro(c.loan.principal)} in ${year(c.loan.start)}`],
    ['Interest rate', c.loan && `${c.loan.rate}%`],
    ['Starts', c.saving?.payoutDate && monthYear(c.saving.payoutDate)],
    ['Notes', c.notes],
  ];

  return (
    <main className="page">
      <Link className="link" to="/contracts">All contracts</Link>
      {task ? <TaskView key={task.type} task={task} contract={c} onDone={() => {}} /> : <div className="say"><h1>{title}</h1><p>{text}</p></div>}
      {c.series && <Chart series={c.series} today={today} unit={c.loan ? 'left' : 'paid in'} label={c.loan ? `What is left of ${c.name} each year` : `What is paid into ${c.name} each year`} />}
      {rate && !task && <p>{eventMessage({ type: 'rate', date: c.loan!.fixedUntil!, contractId: c.id }, c, today).text}</p>}
      <dl className="facts">{facts.filter(([, value]) => value).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
      <div className="answers">
        <Link className="link" to={`/contracts/${id}/edit`}>Change details</Link>
        {c.kind === 'running' && c.status === 'active' && c.deadline?.cancelBy && <button className="link" onClick={() => change('PATCH', `/contracts/${id}`, { remind: !c.remind })}>{c.remind ? 'Stop asking, let it run' : 'Ask me before it renews'}</button>}
        {c.kind === 'running' && c.status === 'active' && !task && <button className="link" onClick={() => change('POST', `/contracts/${id}/decisions`, { choice: 'cancel' })}>Cancel it</button>}
        {c.status === 'cancelled' && <button className="link" onClick={() => change('DELETE', `/contracts/${id}/decisions/latest`)}>Undo cancellation</button>}
      </div>
    </main>
  );
}
