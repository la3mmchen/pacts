import { Link, useSearchParams } from 'react-router';
import { when } from '../copy.ts';
import { useHousehold } from '../household.tsx';
import type { Contract } from '../types.ts';
import { t } from '../i18n/index.ts';

const GROUPS: ['loans' | 'savings' | 'running' | 'cancelled', (c: Contract) => boolean][] = [
  ['loans', (c) => c.status === 'active' && c.kind === 'loan'],
  ['savings', (c) => c.status === 'active' && c.kind === 'saving'],
  ['running', (c) => c.status === 'active' && c.kind === 'running'],
  ['cancelled', (c) => c.status === 'cancelled'],
];

export function All() {
  const { contracts, members, today } = useHousehold();
  const [params, setParams] = useSearchParams();
  const who = Number(params.get('for')) || 0;
  const shown = contracts.filter((c) => !who || c.memberIds.includes(who));
  const groups = GROUPS.map(([name, test]) => ({ name, items: shown.filter(test) })).filter((g) => g.items.length);
  return (
    <main className="page">
      <h1>{t.allContracts}</h1>
      <div className="filter">
        <label htmlFor="who">{t.all.showing}</label>
        <select id="who" value={who} onChange={(e) => setParams(e.target.value === '0' ? {} : { for: e.target.value }, { replace: true })}>
          <option value={0}>{t.all.everything}</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </div>
      <Link className="link" to="/tired">{t.tired}</Link>
      {!groups.length && <p className="muted">{t.all.none} <Link className="link" to="/add">{t.addOne}</Link></p>}
      {groups.map((g, i) => (
        <details key={`${who}${g.name}`} className="group" open={i === 0 || groups.length < 3}>
          <summary><h2>{t.all[g.name]}</h2><span className="muted">{g.items.length}</span></summary>
          <ul>{g.items.map((c) => <li key={c.id}><Link className="row small" to={`/contracts/${c.id}`}><span>{c.name}<small>{t.categories[c.category]}</small></span><span className="muted">{when(c, today)}</span></Link></li>)}</ul>
        </details>
      ))}
    </main>
  );
}
