import { Link } from 'react-router';
import { cost } from './copy.ts';
import { useHousehold } from './household.tsx';
import { Bookmark } from './icons.tsx';
import { t } from './i18n/index.ts';
import { Popover } from './Popover.tsx';

const ROOM = 6;

/** What someone wants to come back to, beside the eye. Phones have no room for it, so the start page leads there. */
export function Marked() {
  const marked = useHousehold().contracts.filter((c) => c.revisit);
  return (
    <Popover name="marked" label={t.now.marked} face={<Bookmark size={24} />}>
      <h2>{t.now.marked}</h2>
      {!marked.length && <p className="muted">{t.now.noneMarked}</p>}
      <ul>{marked.slice(0, ROOM).map((c) => <li key={c.id}><Link className="pop-row" to={`/contracts/${c.id}`}><b>{c.name}</b><span>{c.company}</span>{c.amount > 0 && <small>{cost(c)}</small>}</Link></li>)}</ul>
      {marked.length > ROOM && <Link className="pop-more" to="/contracts?marked=1">{t.now.revisit(t.now.contracts(marked.length))}</Link>}
    </Popover>
  );
}
