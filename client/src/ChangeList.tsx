import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ago, changeText } from './copy.ts';
import type { Change } from './types.ts';

/** What happened to the contracts. `short`: several contracts in one line lead to the page that lists them. */
export function ChangeList({ changes, short }: { changes: Change[]; short?: boolean }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 60_000); // "10 minutes ago" gets older
    return () => clearInterval(timer);
  }, []);
  return (
    <ul className="rows">
      {changes.map((change) => {
        const [first, ...others] = change.contracts;
        const line = <><span>{changeText(change)}</span><span className="muted">{ago(change.at)}</span></>;
        if (!others.length) return <li key={change.id}>{first.id ? <Link className="row small" to={`/contracts/${first.id}`}>{line}</Link> : <div className="row small">{line}</div>}</li>;
        if (short) return <li key={change.id}><Link className="row small" to="/changes">{line}</Link></li>;
        return (
          <li key={change.id}>
            <details>
              <summary className="row small">{line}</summary>
              <ul>{change.contracts.map((c, i) => <li key={i}>{c.id ? <Link className="row small" to={`/contracts/${c.id}`}><span>{c.name}</span></Link> : <div className="row small">{c.name}</div>}</li>)}</ul>
            </details>
          </li>
        );
      })}
    </ul>
  );
}
