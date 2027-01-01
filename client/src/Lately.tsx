import { Link } from 'react-router';
import { ago, shortChange } from './copy.ts';
import { useHousehold } from './household.tsx';
import { t } from './i18n/index.ts';
import { Popover } from './Popover.tsx';
import type { Change } from './types.ts';

const ROOM = 6;
const Eye = () => <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M1.500 12S5.500 5 12 5s10.500 7 10.500 7-4 7-10.500 7S1.500 12 1.500 12Z" /><circle cx="12" cy="12" r="3.200" /></svg>;

/** What happened to the contracts, behind the eye in the bar. */
export function Lately() {
  const { changes, refresh } = useHousehold();
  const shown = changes.slice(0, ROOM);
  const isToday = (c: Change) => new Date(c.at).toDateString() === new Date().toDateString();
  const groups: [string, Change[]][] = [[t.today, shown.filter(isToday)], [t.changes.earlier, shown.filter((c) => !isToday(c))]];
  return (
    <Popover name="lately" label={t.changes.title} face={<Eye />} onOpen={refresh}>
      {!shown.length && <p className="muted">{t.changes.none}</p>}
      {groups.filter(([, list]) => list.length).map(([title, list]) => (
        <section key={title}>
          <h2>{title}</h2>
          <ul>{list.map((change) => <li key={change.id}><Row change={change} /></li>)}</ul>
        </section>
      ))}
      {changes.length > ROOM && <Link className="lately-more" to="/changes">{t.changes.more}</Link>}
    </Popover>
  );
}

/** Several contracts in one line lead to the page that lists them. A deleted one leads nowhere. */
function Row({ change }: { change: Change }) {
  const [first, ...others] = change.contracts;
  const line = <><b>{others.length ? t.changes.contracts(change.contracts.length) : first.name}</b><span>{shortChange(change)}</span><small>{ago(change.at)}</small></>;
  const to = others.length ? '/changes' : first.id && `/contracts/${first.id}`;
  return to ? <Link className="lately-row" to={to}>{line}</Link> : <div className="lately-row">{line}</div>;
}
