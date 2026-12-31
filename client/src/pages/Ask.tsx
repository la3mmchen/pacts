import { useState } from 'react';
import { Link } from 'react-router';
import { cost, shortDate } from '../copy.ts';
import { useHousehold } from '../household.tsx';
import type { Contract } from '../types.ts';
import { t } from '../i18n/index.ts';
import { TermsForm } from '../TermsForm.tsx';

/** One place to choose which contracts ask before they renew, and to add the dates that are missing for it. */
export function Ask() {
  const { contracts, tasks, today, change } = useHousehold();
  const running = contracts.filter((c) => c.kind === 'running' && c.status === 'active' && !tasks.some((t) => t.contractId === c.id && t.type === 'send'));
  const dated = running.filter((c) => c.deadline?.cancelBy).sort((a, b) => a.deadline!.cancelBy!.localeCompare(b.deadline!.cancelBy!));
  const undated = running.filter((c) => !c.deadline || c.deadline.overdue);
  const missing = undated.filter((c) => !c.keep).sort((a, b) => Number(b.remind) - Number(a.remind) || b.monthly - a.monthly);
  const anyTime = running.filter((c) => !dated.includes(c) && !undated.includes(c));
  const kept = undated.filter((c) => c.keep);
  return (
    <main className="page">
      <h1>{t.whichAsk}</h1>
      <p className="muted">{t.ask.intro}</p>
      {dated.length > 0 && (
        <ul className="rows">
          {dated.map((c) => (
            <li key={c.id} className="with-link">
              <label className="row check">
                <input type="checkbox" checked={c.remind} onChange={(e) => change('PATCH', `/contracts/${c.id}`, { remind: e.target.checked, keep: false })} />
                <span>{c.name}<small>{t.ask.cancelBy(shortDate(c.deadline!.cancelBy!, today))}{c.amount > 0 && `, ${cost(c)}`}</small></span>
              </label>
              <Link className="link" aria-label={t.openNamed(c.name)} to={`/contracts/${c.id}`}>{t.open}</Link>
            </li>
          ))}
        </ul>
      )}
      {missing.length > 0 && (
        <section>
          <h2>{t.ask.missing}</h2>
          <p className="muted">{t.ask.missingText(missing.length)}</p>
          <ul className="rows">{missing.map((c) => <li key={c.id}><Missing contract={c} /></li>)}</ul>
        </section>
      )}
      {kept.length > 0 && <Others text={t.ask.kept(kept.length)} contracts={kept} />}
      {anyTime.length > 0 && <Others text={t.ask.anyTime(anyTime.length)} contracts={anyTime} />}
      {!running.length && <p>{t.nothingRuns}</p>}
      <Link className="link" to="/">{t.done}</Link>
    </main>
  );
}

/** Contracts with nothing to choose, one tap away. */
function Others({ text, contracts }: { text: string; contracts: Contract[] }) {
  return (
    <details>
      <summary className="row small muted"><span>{text}</span></summary>
      <ul className="rows">{contracts.map((c) => <li key={c.id}><Link className="row small" to={`/contracts/${c.id}`}>{c.name}</Link></li>)}</ul>
    </details>
  );
}

function Missing({ contract }: { contract: Contract }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="row small"><span>{contract.name}{contract.remind && <small>{t.ask.onceDated}</small>}</span>{contract.amount > 0 && <span className="muted">{cost(contract)}</span>}</summary>
      {open && <TermsForm contract={contract}><Link className="link" to={`/contracts/${contract.id}`}>{t.seeContract}</Link></TermsForm>}
    </details>
  );
}
