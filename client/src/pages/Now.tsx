import { useState } from 'react';
import { Link } from 'react-router';
import { count, eventLine, eventMessage, facts, longDay, monthYear } from '../copy.ts';
import { useHousehold } from '../household.tsx';
import { datesOf, type Item, itemsOf, monthsOf, type Place } from '../periods.ts';
import { DONE, TaskView } from '../TaskView.tsx';
import { Timeline } from '../Timeline.tsx';
import type { Choice, Task } from '../types.ts';

export function Now() {
  const { today, tasks, contracts, events, members, me, change } = useHousehold();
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
      setLast(choice === 'undo' || choice === 'cancel' ? null : { id: task.contractId, text: DONE[choice] });
      setPlace({});
    };
    return <TaskView key={`${task.contractId}${task.type}`} task={task} contract={contract(task.contractId)} onDone={done} />;
  };
  const milestone = ({ event, task }: Item) => {
    if (task) return ask(task);
    const c = contract(event.contractId);
    const { title, text } = eventMessage(event, c, today);
    return <div className="say" aria-live="polite"><h1 className="huge">{title}</h1><p>{text}</p><p className="muted">{facts(c, members)}</p><Link className="link" to={`/contracts/${c.id}`}>See the contract</Link></div>;
  };

  const next = events[0];
  const running = contracts.filter((c) => c.kind === 'running' && c.status === 'active' && !c.keep);
  const nobodyAsks = running.length > 0 && !running.some((c) => c.remind && c.deadline?.cancelBy);
  let body;
  if (shown.length === 1) body = milestone(shown[0]);
  else if (shown.length) {
    const title = month ? monthsOf(items, year!, today).find((s) => s.key === month)?.title : year;
    body = <div className="say" aria-live="polite"><h1 className="huge">{title}.</h1><p>{count(shown.length, 'date')}. Pick one on the line.</p></div>;
  }
  else if (tasks[0]) body = ask(tasks[0]);
  else if (!contracts.length) {
    body = <><div className="say"><h1 className="huge">Hello {me.name}.</h1><p>Add your first contract, and Pacts tells you when it needs you.</p></div><div className="answers"><Link className="solid" to="/add">Add one</Link></div></>;
  } else {
    body = <div className="say" aria-live="polite"><h1 className="huge">Nothing to do.</h1><p>{next ? `Next up: ${eventLine(next, contract(next.contractId))}, in ${monthYear(next.date)}.` : 'Everything just runs.'}</p>{nobodyAsks && <Link className="link" to="/ask">Which ones should ask you first?</Link>}</div>;
  }

  return (
    <main className="page now">
      <p className="muted">{longDay(today)}{tasks.length > 1 && `, ${tasks.length} questions open`}</p>
      {body}
      {last && !year && <p className="undo" role="status">{last.text} <button className="link" onClick={undo}>Undo</button></p>}
      {!year && contracts.some((c) => c.kind === 'running') && <Link className="link quiet" to="/tired">Tired of something?</Link>}
      {items.length > 0 && <Timeline items={items} today={today} place={shown.length ? place : {}} onPick={setPlace} />}
    </main>
  );
}
