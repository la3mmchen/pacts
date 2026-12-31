import { useState } from 'react';
import { useNavigate } from 'react-router';
import { euro, shortDate } from '../copy.ts';
import { useHousehold } from '../household.tsx';

/** Everything that just runs, most expensive first, with the way out. */
export function Tired() {
  const { contracts, today, change } = useHousehold();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const running = contracts.filter((c) => c.kind === 'running' && c.status === 'active' && c.direction === 'expense').sort((a, b) => b.monthly - a.monthly);
  const cancel = async (id: number) => {
    setBusy(true);
    const ok = await change('POST', `/contracts/${id}/decisions`, { choice: 'cancel' });
    setBusy(false);
    if (ok) navigate(`/contracts/${id}`);
  };
  return (
    <main className="page">
      <h1>Tired of something?</h1>
      <p className="muted">{running.length ? `This all just runs, for ${euro(running.reduce((sum, c) => sum + c.monthly, 0))} a month.` : 'Nothing is running right now.'}</p>
      <ul className="rows">
        {running.map((c) => (
          <li key={c.id}>
            <details>
              <summary className="row small"><span>{c.name}</span><span className="muted">{euro(c.monthly)}</span></summary>
              <div className="tired">
                <p className="muted">{c.deadline?.endsOn && c.deadline.cancelBy ? `Cancel today, and it ends on ${shortDate(c.deadline.endsOn, today)}.` : c.deadline?.anyTime ? 'You can cancel any time.' : 'Pacts doesn’t know yet when you can cancel this.'}</p>
                <button className="link" disabled={busy} onClick={() => cancel(c.id)}>Cancel it</button>
              </div>
            </details>
          </li>
        ))}
      </ul>
    </main>
  );
}
