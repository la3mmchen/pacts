import { useRef } from 'react';
import { Link, useNavigate } from 'react-router';
import { KINDS } from '../draft.ts';
import { useHousehold } from '../household.tsx';
import { t } from '../i18n/index.ts';

/** Older contracts had no real type, so Pacts guessed. Here someone corrects what is wrong and confirms the rest. */
export function Types() {
  const { contracts, change } = useHousehold();
  const navigate = useNavigate();
  const list = useRef<HTMLDivElement>(null);
  const guessed = contracts.filter((c) => c.guessed && c.status === 'active').sort((a, b) => a.name.localeCompare(b.name));
  /** The row goes away once it is right, so the focus moves on to the next one. */
  const set = async (id: number, kind: string) => {
    const all = [...list.current!.querySelectorAll('select')];
    const at = all.findIndex((el) => el.id === `kind${id}`);
    if (await change('PATCH', `/contracts/${id}`, { kind })) (all[at + 1] ?? all[at - 1])?.focus();
  };
  const confirm = async () => {
    if (await change('POST', '/kinds/confirm')) navigate('/contracts');
  };
  if (!guessed.length) return <main className="page"><h1>{t.types.title}</h1><p className="muted">{t.types.done}</p><Link className="link" to="/contracts">{t.allContracts}</Link></main>;
  return (
    <main className="page">
      <Link className="link" to="/contracts">{t.allContracts}</Link>
      <h1>{t.types.title}</h1>
      <p className="muted">{t.types.intro}</p>
      <div ref={list}>
        {KINDS.map((kind) => ({ kind, items: guessed.filter((c) => c.kind === kind) })).filter((g) => g.items.length).map(({ kind, items }) => (
          <section key={kind} className="types">
            <h2>{t.kinds[kind]}</h2>
            <ul className="rows">
              {items.map((c) => (
                <li key={c.id} className="row small">
                  <label htmlFor={`kind${c.id}`}>{c.name}{c.company && <small>{c.company}</small>}</label>
                  <select id={`kind${c.id}`} value={c.kind} onChange={(e) => set(c.id, e.target.value)}>{KINDS.map((k) => <option key={k} value={k}>{t.kinds[k]}</option>)}</select>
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
