import { useState } from 'react';
import { Link } from 'react-router';
import { dateOf, eventLine, eventMessage, isKept, longDay, monthYear, shortDate, wholeEuro } from '../copy.ts';
import { About, Sentence } from '../About.tsx';
import { useHousehold } from '../household.tsx';
import { datesOf, type Item, itemsOf, monthsOf, type Place } from '../periods.ts';
import { TaskView } from '../TaskView.tsx';
import { Timeline } from '../Timeline.tsx';
import { type Choice, type Contract, runs, type Task } from '../types.ts';
import { t } from '../i18n/index.ts';

export function Now() {
  const { today, tasks, contracts, events, me, change } = useHousehold();
  const [last, setLast] = useState<{ id: number; text: string } | null>(null);
  const [place, setPlace] = useState<Place>({});
  const contract = (id: number) => contracts.find((c) => c.id === id)!;
  const items = itemsOf(events, tasks, contracts, today);
  const { year, month, date } = place;
  const inside = items.filter((i) => i.event.date.startsWith(month ?? year ?? '-'));
  const shown = date ? datesOf(inside, month!).filter((s) => s.key === date).flatMap((s) => s.items) : inside;

  const undo = async () => {
    if (last && (await change('DELETE', `/contracts/${last.id}/decisions/latest`))) setLast(null);
  };
  const ask = (task: Task) => {
    const done = (choice: Choice | 'undo') => {
      setLast(choice === 'undo' || choice === 'cancel' ? null : { id: task.contractId, text: t.task.done[choice] });
      setPlace({});
    };
    return <TaskView key={`${task.contractId}${task.type}`} task={task} contract={contract(task.contractId)} onDone={done} />;
  };
  const milestone = ({ event, task }: Item) => {
    if (task) return ask(task);
    const c = contract(event.contractId);
    const { title, text } = eventMessage(event, c, today);
    return <div className="say" aria-live="polite"><h1 className="huge">{title}</h1><p>{text}</p><About contract={c} withCost /><Link className="link" to={`/contracts/${c.id}`}>{t.seeContract}</Link></div>;
  };

  /** Leads to each contract, for a month or a day with several dates. */
  const rows = (list: Item[]) => (
    <ul className="rows">
      {list.map(({ event, text }) => <li key={`${event.type}${event.contractId}`}><Link className="row small" to={`/contracts/${event.contractId}`}><span>{text}</span><span className="muted">{shortDate(event.date, today)}</span></Link></li>)}
    </ul>
  );

  const next = events[0];
  const upNext = next ? eventLine(next, contract(next.contractId)) : '';
  const running = contracts.filter((c) => runs(c) && c.status === 'active' && !isKept(c));
  const nobodyAsks = running.length > 0 && !running.some((c) => c.remind && c.deadline?.cancelBy);
  const active = contracts.filter((c) => c.status === 'active');
  const sum = (direction: Contract['direction']) => {
    const total = active.filter((c) => c.direction === direction).reduce((all, c) => all + c.monthly, 0);
    return total ? wholeEuro(total) : '';
  };
  const count = t.now.contracts(active.length);
  const marked = contracts.filter((c) => c.revisit);
  // One at a time, so old details get checked bit by bit
  const old = contracts.filter((c) => c.stale).sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))[0];
  const soon = !year && !tasks.length && events.length > 1; // on narrow screens, which have no timeline
  let body;
  if (shown.length === 1) body = milestone(shown[0]);
  else if (shown.length) {
    const title = date ? shortDate(shown[0].event.date, today) : month ? monthsOf(items, year!, today).find((s) => s.key === month)?.title : year;
    body = <div className="say" aria-live="polite"><h1 className="huge">{title}.</h1>{month ? rows(shown) : <p>{t.now.pick(shown.length)}</p>}</div>;
  }
  else if (tasks[0]) body = ask(tasks[0]);
  else if (!contracts.length) {
    body = <><div className="say"><h1 className="huge">{t.now.hello(me.name)}</h1><p>{t.now.first}</p></div><div className="answers"><Link className="solid" to="/add">{t.addOne}</Link></div></>;
  } else {
    body = <div className="say" aria-live="polite"><h1 className="huge">{t.now.nothing}</h1>{active.length > 0 && <p><Sentence text={t.now.have(count, sum('expense'), sum('income'))} part={count} to="/contracts" /></p>}<p>{next ? <Sentence text={t.now.next(upNext, monthYear(next.date))} part={upNext} to={`/contracts/${next.contractId}`} /> : t.now.justRuns}</p>{nobodyAsks && <Link className="link" to="/ask">{t.whichAsk}</Link>}</div>;
  }

  return (
    <main className="page now">
      <p className="muted">{longDay(today)}{tasks.length > 1 && `, ${t.now.openQuestions(tasks.length)}`}</p>
      {body}
      {last && !year && <p className="undo" role="status">{last.text} <button className="link" onClick={undo}>{t.now.undo}</button></p>}
      {old && !tasks.length && !year && <section className="panel"><p>{t.now.stillRight(old.name, dateOf(old.updatedAt))}</p><div><Link className="link" to={`/contracts/${old.id}`}>{t.seeContract}</Link></div></section>}
      {!year && contracts.length > 0 && (
        <div className="choices-row">
          {marked.length > 0 && <Link className="link revisit narrow-only" to={marked.length > 1 ? '/contracts?marked=1' : `/contracts/${marked[0].id}`}>{t.now.revisit(marked.length > 1 ? t.now.contracts(marked.length) : marked[0].name)}</Link>}
          {contracts.some((c) => runs(c)) && <Link className="link quiet" to="/tired">{t.tired}</Link>}
          <Link className={`link quiet${soon ? ' wide-only' : ''}`} to="/ahead">{t.nav.ahead}</Link>
          <Link className="link quiet" to="/changes">{t.now.recently}</Link>
        </div>
      )}
      {soon && <section className="soon"><h2 className="label">{t.now.soon}</h2>{rows(items.slice(1, 4))}<Link className="link" to="/ahead">{t.nav.ahead}</Link></section>}
      {items.length > 0 && <Timeline items={items} today={today} place={shown.length ? place : {}} onPick={setPlace} />}
    </main>
  );
}
