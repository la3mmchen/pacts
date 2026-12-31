import { Link } from 'react-router';
import type { Contract } from './types.ts';

/** Contracts with nothing to do here, one tap away. */
export function Others({ text, contracts }: { text: string; contracts: Contract[] }) {
  return (
    <details>
      <summary className="row small muted"><span>{text}</span></summary>
      <ul className="rows">{contracts.map((c) => <li key={c.id}><Link className="row small" to={`/contracts/${c.id}`}>{c.name}</Link></li>)}</ul>
    </details>
  );
}
