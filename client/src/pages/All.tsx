import { Link, useSearchParams } from 'react-router';
import { byCompany, companyKey } from '../companies.ts';
import { moneyOf, when } from '../copy.ts';
import { useHousehold } from '../household.tsx';
import type { Contract } from '../types.ts';
import { t } from '../i18n/index.ts';
import { FutureMe } from '../Marked.tsx';

const GROUPS: ['loans' | 'savings' | 'home' | 'insurance' | 'subscriptions' | 'income' | 'cancelled', (c: Contract) => boolean][] = [
  ['loans', (c) => c.status === 'active' && c.kind === 'loan'],
  ['savings', (c) => c.status === 'active' && c.kind === 'saving'],
  ['home', (c) => c.status === 'active' && c.kind === 'home'],
  ['insurance', (c) => c.status === 'active' && c.kind === 'insurance'],
  ['subscriptions', (c) => c.status === 'active' && c.kind === 'subscription'],
  ['income', (c) => c.status === 'active' && c.kind === 'income'],
  ['cancelled', (c) => c.status === 'cancelled'],
];

interface Group {
  key: string;
  title: string;
  about: string;
  items: Contract[];
  small: (c: Contract) => string; // below each name
}

export function All() {
  const { contracts, members, today } = useHousehold();
  const [params, setParams] = useSearchParams();
  const who = Number(params.get('for')) || 0;
  const by = params.get('by') === 'company' ? 'company' : 'kind';
  const company = params.get('company') ?? '';
  const category = params.get('category') ?? '';
  const kind = params.get('kind') ?? '';
  const marked = params.get('marked') ?? '';
  const shown = contracts.filter((c) => (!who || c.memberIds.includes(who)) && (!company || companyKey(c.company) === company) && (!category || c.category === category) && (!marked || c.revisit) && (!kind || c.kind === kind || c.direction === kind)); // a pension that is paid out is income too
  // Set by links on other pages
  const only = [
    company && { key: 'company', name: byCompany(contracts).find((x) => x.key === company)?.name ?? company },
    category && { key: 'category', name: t.categories[category as keyof typeof t.categories] ?? category },
    kind && { key: 'kind', name: t.kinds[kind as Contract['kind']] ?? kind },
    marked && { key: 'marked', name: t.all.marked },
  ].filter((x) => x !== '');
  const groups = by === 'company' ? companyGroups(shown) : GROUPS.map(([name, test]): Group => {
    const items = shown.filter(test);
    return { key: name, title: t.all[name], about: String(items.length), items, small: (c) => t.categories[c.category] };
  });
  const guessed = contracts.filter((c) => c.guessed && c.status === 'active').length;
  const filled = groups.filter((g) => g.items.length);
  const choose = (key: string, value: string, standard: string) =>
    setParams((old) => { if (value === standard) old.delete(key); else old.set(key, value); return old; }, { replace: true });
  return (
    <main className="page">
      <h1>{t.allContracts}</h1>
      {marked && <FutureMe />}
      <div className="filters">
        <div className="filter">
          <label htmlFor="who">{t.all.showing}</label>
          <select id="who" value={who} onChange={(e) => choose('for', e.target.value, '0')}>
            <option value={0}>{t.all.everything}</option>
            {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </div>
        <div className="filter">
          <label htmlFor="by">{t.all.groupedBy}</label>
          <select id="by" value={by} onChange={(e) => choose('by', e.target.value, 'kind')}>
            {Object.entries(t.all.by).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select>
        </div>
      </div>
      {only.length > 0 && <div className="filters">{only.map(({ key, name }) => <button key={key} className="chip" aria-label={t.all.showAll(name)} onClick={() => choose(key, '', '')}>{t.all.only(name)}<span aria-hidden="true">×</span></button>)}</div>}
      {guessed > 0 && by === 'kind' && <Link className="link" to="/types">{t.types.check(guessed)}</Link>}
      <Link className="link" to="/tired">{t.tired}</Link>
      {!filled.length && <p className="muted">{t.all.none} <Link className="link" to="/add">{t.addOne}</Link></p>}
      {filled.map((g, i) => (
        <details key={`${who}${company}${category}${kind}${marked}${g.key}`} className="group" open={i === 0 || filled.length < 3 || only.length > 0}>
          <summary><h2>{g.title}</h2><span className="muted">{g.about}</span></summary>
          <ul>{g.items.map((c) => <li key={c.id}><Link className="row small" to={`/contracts/${c.id}`}><span>{c.name}<small>{[g.small(c), c.revisit && t.all.revisit].filter(Boolean).join(' · ')}</small></span><span className="muted">{when(c, today)}</span></Link></li>)}</ul>
        </details>
      ))}
    </main>
  );
}

/** One group per company with several contracts. The others share a group, or the list would be mostly headings. */
function companyGroups(contracts: Contract[]): Group[] {
  const companies = byCompany(contracts);
  const singles = companies.filter((x) => x.contracts.length === 1).sort((a, b) => a.name.localeCompare(b.name)).flatMap((x) => x.contracts);
  const none = contracts.filter((c) => !c.company.trim());
  const category = (c: Contract) => t.categories[c.category];
  return [
    ...companies.filter((x) => x.contracts.length > 1).map((x) => ({ key: `company ${x.key}`, title: x.name, about: [x.contracts.length, moneyOf(x.contracts) && t.a(moneyOf(x.contracts))].filter(Boolean).join(' · '), items: x.contracts, small: category })),
    { key: 'single', title: t.all.single, about: String(singles.length), items: singles, small: (c) => c.company },
    { key: 'none', title: t.all.noCompany, about: String(none.length), items: none, small: category },
  ];
}
