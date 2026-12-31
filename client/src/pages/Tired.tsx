import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { cost, euro, isKept, roundEuro, shortDate, willAsk } from '../copy.ts';
import { useHousehold } from '../household.tsx';
import { t } from '../i18n/index.ts';
import { Others } from '../Others.tsx';
import type { Contract } from '../types.ts';

const TOP = 5;
const sum = (contracts: Contract[]) => contracts.reduce((total, c) => total + c.monthly, 0);

/** Everything that just runs, most expensive first, with the way out. What someone is keeping is not up for discussion. */
export function Tired() {
  const { contracts, tasks, today, change } = useHousehold();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  // Those with a letter to send are on their way out already.
  const all = contracts.filter((c) => c.kind === 'running' && c.status === 'active' && c.direction === 'expense' && !tasks.some((x) => x.contractId === c.id && x.type === 'send'));
  const kept = all.filter(isKept);
  const running = all.filter((c) => !isKept(c)).sort((a, b) => b.monthly - a.monthly || b.amount - a.amount);
  const cancel = async (id: number) => {
    setBusy(true);
    const ok = await change('POST', `/contracts/${id}/decisions`, { choice: 'cancel' });
    setBusy(false);
    if (ok) navigate(`/contracts/${id}`);
  };
  /** The row goes away, so the focus moves on to the next one. */
  const keep = async (id: number, row: Element) => {
    const next = (row.nextElementSibling ?? row.previousElementSibling)?.querySelector('summary');
    if (await change('PATCH', `/contracts/${id}`, { keep: true, remind: false })) next?.focus();
  };
  const total = sum(running);
  const w = t.tiredPage;
  // In a short list, the top five would be nearly all of it.
  const intro = !running.length ? t.nothingRuns : running.filter((c) => c.monthly).length > TOP + 2 ? w.top(roundEuro(sum(running.slice(0, TOP))), roundEuro(total)) : w.sum(total ? euro(total) : '');
  return (
    <main className="page">
      <h1>{t.tired}</h1>
      {(running.length > 0 || !kept.length) && <p className="muted">{intro}</p>}
      <ul className="rows">
        {running.map((c) => (
          <li key={c.id}>
            <details>
              <summary className="row small"><span>{c.name}</span><span className="muted">{!c.amount ? w.noCost : c.monthly ? euro(c.monthly) : cost(c)}</span></summary>
              <div className="tired">
                <p className="muted">{c.deadline?.endsOn && c.deadline.cancelBy ? w.endsOn(shortDate(c.deadline.endsOn, today)) : c.deadline?.anyTime ? t.anyTime : w.unknown}</p>
                <button className="link" disabled={busy} onClick={() => cancel(c.id)}>{t.cancelIt}</button>
                {!willAsk(c) && <button className="link" disabled={busy} onClick={(e) => keep(c.id, e.currentTarget.closest('li')!)}>{t.keeping}</button>}
                <Link className="link" to={`/contracts/${c.id}`}>{t.seeContract}</Link>
              </div>
            </details>
          </li>
        ))}
      </ul>
      {kept.length > 0 && <Others text={w.kept(kept.length)} contracts={kept} />}
    </main>
  );
}
