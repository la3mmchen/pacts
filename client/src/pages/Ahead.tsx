import { Link } from 'react-router';
import { shortDate } from '../copy.ts';
import { useHousehold } from '../household.tsx';
import { itemsOf, summary, yearsOf } from '../periods.ts';
import { t } from '../i18n/index.ts';
import { runs } from '../types.ts';

export function Ahead() {
  const { today, tasks, events, contracts } = useHousehold();
  const years = yearsOf(itemsOf(events, [], contracts, today));
  return (
    <main className="page">
      <h1>{t.nav.ahead}</h1>
      {!tasks.length && !years.length && <p className="muted">{t.ahead.nothing}</p>}
      <ol className="rows">
        {tasks.length > 0 && <li><Link className="row dated now-row" to="/"><b>{t.nav.now}</b><span>{t.ahead.open(tasks.length)}</span></Link></li>}
        {years.map((y) => (
          <li key={y.key}>
            {y.items.length === 1 ? (
              <Link className="row dated" to={`/contracts/${y.items[0].event.contractId}`}><b>{y.short}</b><span>{summary(y)}</span></Link>
            ) : (
              <details>
                <summary className="row dated"><b>{y.short}</b><span>{summary(y)}</span></summary>
                <ul>{y.items.map(({ event, text }) => <li key={`${event.type}${event.contractId}`}><Link className="row small" to={`/contracts/${event.contractId}`}><span>{text}</span><span className="muted">{shortDate(event.date, event.date)}</span></Link></li>)}</ul>
              </details>
            )}
          </li>
        ))}
      </ol>
      {contracts.some((c) => runs(c) && c.status === 'active') && <Link className="link" to="/ask">{t.ahead.choose}</Link>}
    </main>
  );
}
