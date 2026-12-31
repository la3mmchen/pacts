import { Link, useSearchParams } from 'react-router';
import { when } from '../copy.ts';
import { useHousehold } from '../household.tsx';
import type { Contract } from '../types.ts';

const GROUPS: [string, (c: Contract) => boolean][] = [
  ['Paying off', (c) => c.status === 'active' && c.kind === 'loan'],
  ['Building up', (c) => c.status === 'active' && c.kind === 'saving'],
  ['Running', (c) => c.status === 'active' && c.kind === 'running'],
  ['Cancelled', (c) => c.status === 'cancelled'],
];

export function All() {
  const { contracts, members, today } = useHousehold();
  const [params, setParams] = useSearchParams();
  const who = Number(params.get('for')) || 0;
  const shown = contracts.filter((c) => !who || c.memberIds.includes(who));
  const groups = GROUPS.map(([name, test]) => ({ name, items: shown.filter(test) })).filter((g) => g.items.length);
  return (
    <main className="page">
      <h1>All contracts</h1>
      <div className="filter">
        <label htmlFor="who">Showing</label>
        <select id="who" value={who} onChange={(e) => setParams(e.target.value === '0' ? {} : { for: e.target.value }, { replace: true })}>
          <option value={0}>everyone and everything</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </div>
      <Link className="link" to="/tired">Tired of something?</Link>
      {!groups.length && <p className="muted">No contracts here yet. <Link className="link" to="/add">Add one</Link></p>}
      {groups.map((g, i) => (
        <details key={`${who}${g.name}`} className="group" open={i === 0 || groups.length < 3}>
          <summary><h2>{g.name}</h2><span className="muted">{g.items.length}</span></summary>
          <ul>{g.items.map((c) => <li key={c.id}><Link className="row small" to={`/contracts/${c.id}`}><span>{c.name}<small>{c.category}</small></span><span className="muted">{when(c, today)}</span></Link></li>)}</ul>
        </details>
      ))}
    </main>
  );
}
