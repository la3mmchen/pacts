import { Link, useSearchParams } from 'react-router';
import { Sentence } from '../About.tsx';
import { cost, euro, wholeEuro } from '../copy.ts';
import { useHousehold } from '../household.tsx';
import { t } from '../i18n/index.ts';
import { DIMENSIONS, type Dimension, type Measure, sharesOf } from '../shares.ts';

const MEASURES: Measure[] = ['cost', 'number'];

/** Where the contracts are, and where the money goes. Each bar opens to its contracts. */
export function Overview() {
  const { contracts, members } = useHousehold();
  const [params, setParams] = useSearchParams();
  const pick = <T extends string>(key: string, options: readonly T[]) => options.find((o) => o === params.get(key)) ?? options[0];
  const by: Dimension = pick('by', DIMENSIONS);
  const measure: Measure = pick('show', MEASURES);
  const choose = (key: string, value: string) => setParams((old) => { old.set(key, value); return old; }, { replace: true });
  const w = t.overview;
  const shares = sharesOf(contracts, members, by, measure);
  const counted = shares.flatMap((s) => s.contracts);
  const total = counted.reduce((sum, c) => sum + c.monthly, 0);
  const noCost = counted.filter((c) => !c.amount).length;
  const earning = contracts.filter((c) => c.status === 'active' && c.direction === 'income');
  const earned = earning.reduce((sum, c) => sum + c.monthly, 0);
  const income = earned > 0 && <p><Sentence text={w.income(wholeEuro(earned), t.now.contracts(earning.length))} part={t.now.contracts(earning.length)} to="/contracts?kind=income" /></p>;
  const most = Math.max(...shares.map((s) => s.value), 0) || 1;
  if (!counted.length) return <main className="page"><h1>{w.title}</h1>{income}<p className="muted">{earning.length ? w.nothing : t.all.none} <Link className="link" to="/add">{t.addOne}</Link></p></main>;
  return (
    <main className="page">
      <h1>{w.title}</h1>
      <p>{w.sum(t.now.contracts(counted.length), total ? wholeEuro(total) : '', wholeEuro(total * 12))}</p>
      {income}
      <div className="filters">
        <div className="filter">
          <label htmlFor="show">{t.all.showing}</label>
          <select id="show" value={measure} onChange={(e) => choose('show', e.target.value)}>{MEASURES.map((key) => <option key={key} value={key}>{w.measures[key]}</option>)}</select>
        </div>
        <div className="filter">
          <label htmlFor="by">{w.by}</label>
          <select id="by" value={by} onChange={(e) => choose('by', e.target.value)}>{DIMENSIONS.map((key) => <option key={key} value={key}>{w.dimensions[key]}</option>)}</select>
        </div>
      </div>
      <ul className="bars" key={`${by}${measure}`}>
        {shares.map((s) => (
          <li key={s.key}>
            <details>
              <summary>
                <span className="bar-text"><b>{s.name}</b><span>{measure === 'cost' ? euro(s.value) : s.value}<small>{t.percent(s.value ? Math.max(1, Math.round(s.part * 100)) : 0)}</small></span></span>
                <span className="bar-line" aria-hidden="true"><i style={{ width: `${(s.value / most) * 100}%` }} /></span>
              </summary>
              <ul>{s.contracts.map((c) => <li key={c.id}><Link className="row small" to={`/contracts/${c.id}`}><span>{c.name}</span><span className="muted">{c.amount ? cost(c) : t.tiredPage.noCost}</span></Link></li>)}</ul>
            </details>
          </li>
        ))}
      </ul>
      {measure === 'cost' && noCost > 0 && <p className="muted">{w.noCost(noCost)}</p>}
    </main>
  );
}
