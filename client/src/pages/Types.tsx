import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { KINDS } from '../draft.ts';
import { useHousehold } from '../household.tsx';
import { t } from '../i18n/index.ts';
import type { Kind } from '../types.ts';

/** Older contracts had no real type, so Pacts guessed. Here someone corrects what is wrong and confirms the rest. */
export function Types() {
  const { contracts, change } = useHousehold();
  const navigate = useNavigate();
  // Rows stay where they were when the page was opened. With the arrow keys, some browsers choose every type on the way to the right one.
  const [listed] = useState(() => new Map(contracts.filter((c) => c.guessed && c.status === 'active').map((c) => [c.id, c.kind])));
  const [chosen, setChosen] = useState<Record<number, Kind>>({});
  const saving = useRef(Promise.resolve(true));
  const guessed = contracts.filter((c) => listed.has(c.id)).sort((a, b) => a.name.localeCompare(b.name));
  const set = (id: number, kind: Kind) => {
    setChosen((all) => ({ ...all, [id]: kind }));
    // One after the other, so the last choice is the one that stays
    saving.current = saving.current.then(async () => {
      if (await change('PATCH', `/contracts/${id}`, { kind })) return true;
      setChosen(({ [id]: _failed, ...others }) => others);
      return false;
    });
  };
  const confirm = async () => {
    if ((await saving.current) && (await change('POST', '/kinds/confirm'))) navigate('/contracts');
  };
  if (!guessed.length) return <main className="page"><h1>{t.types.title}</h1><p className="muted">{t.types.done}</p><Link className="link" to="/contracts">{t.allContracts}</Link></main>;
  return (
    <main className="page">
      <Link className="link" to="/contracts">{t.allContracts}</Link>
      <h1>{t.types.title}</h1>
      <p className="muted">{t.types.intro}</p>
      <div>
        {KINDS.map((kind) => ({ kind, items: guessed.filter((c) => listed.get(c.id) === kind) })).filter((g) => g.items.length).map(({ kind, items }) => (
          <section key={kind} className="types">
            <h2>{t.kinds[kind]}</h2>
            <ul className="rows">
              {items.map((c) => (
                <li key={c.id} className="row small">
                  <label htmlFor={`kind${c.id}`}><Link to={`/contracts/${c.id}`}><span>{c.name}</span>{c.company && <small>{c.company}</small>}</Link></label>
                  <select id={`kind${c.id}`} value={chosen[c.id] ?? c.kind} onChange={(e) => set(c.id, e.target.value as Kind)}>{KINDS.map((k) => <option key={k} value={k}>{t.kinds[k]}</option>)}</select>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="answers"><button className="solid" onClick={confirm}>{t.types.rest}</button></div>
    </main>
  );
}
