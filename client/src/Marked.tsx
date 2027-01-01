import { Link } from 'react-router';
import { cost } from './copy.ts';
import { useHousehold } from './household.tsx';
import { t } from './i18n/index.ts';
import { Popover } from './Popover.tsx';

const ROOM = 6;
/** The same in every language. */
export const FutureMe = () => <p className="muted" lang="en"><q>that was a problem for future-me. now I am future me.</q></p>;
const Bookmark = () => <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M6 3.500h12V20.500l-6-4.500-6 4.500Z" /></svg>;

/** What someone wants to come back to, beside the eye. Only there while something is marked. Phones have no room for it, so the start page leads there. */
export function Marked() {
  const marked = useHousehold().contracts.filter((c) => c.revisit);
  if (!marked.length) return null;
  return (
    <Popover name="marked" label={t.now.marked} face={<Bookmark />}>
      <h2>{t.now.marked}</h2>
      <ul>{marked.slice(0, ROOM).map((c) => <li key={c.id}><Link className="pop-row" to={`/contracts/${c.id}`}><b>{c.name}</b><span>{c.company}</span>{c.amount > 0 && <small>{cost(c)}</small>}</Link></li>)}</ul>
      <FutureMe />
      {marked.length > ROOM && <Link className="pop-more" to="/contracts?marked=1">{t.now.revisit(t.now.contracts(marked.length))}</Link>}
    </Popover>
  );
}
