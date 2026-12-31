import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { cost, count, shortDate } from '../copy.ts';
import { type Draft, toDraft, toInput } from '../draft.ts';
import { KindFields } from '../Fields.tsx';
import { useHousehold } from '../household.tsx';
import type { Contract } from '../types.ts';

/** One place to choose which contracts ask before they renew, and to add the dates that are missing for it. */
export function Ask() {
  const { contracts, tasks, today, change } = useHousehold();
  const running = contracts.filter((c) => c.kind === 'running' && c.status === 'active' && !tasks.some((t) => t.contractId === c.id && t.type === 'send'));
  const dated = running.filter((c) => c.deadline?.cancelBy).sort((a, b) => a.deadline!.cancelBy!.localeCompare(b.deadline!.cancelBy!));
  const undated = running.filter((c) => !c.deadline || c.deadline.overdue);
  const missing = undated.filter((c) => !c.keep).sort((a, b) => Number(b.remind) - Number(a.remind) || b.monthly - a.monthly);
  const anyTime = running.length - dated.length - undated.length;
  const kept = undated.length - missing.length;
  return (
    <main className="page">
      <h1>Which ones should ask you first?</h1>
      <p className="muted">Pacts asks 30 days before the last day to cancel. The others just run.</p>
      {dated.length > 0 && (
        <ul className="rows">
          {dated.map((c) => (
            <li key={c.id}>
              <label className="row check">
                <input type="checkbox" checked={c.remind} onChange={(e) => change('PATCH', `/contracts/${c.id}`, { remind: e.target.checked, keep: false })} />
                <span>{c.name}<small>Cancel by {shortDate(c.deadline!.cancelBy!, today)}{c.amount > 0 && `, ${cost(c)}`}</small></span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {missing.length > 0 && (
        <section>
          <h2>Date missing</h2>
          <p className="muted">Pacts can’t ask about {missing.length === 1 ? 'this one' : `these ${missing.length}`} yet. Add a date where you might want to cancel. For the others, choose “I’m keeping this”.</p>
          <ul className="rows">{missing.map((c) => <li key={c.id}><Missing contract={c} /></li>)}</ul>
        </section>
      )}
      {kept > 0 && <p className="muted">You’re keeping {count(kept, 'more contract').toLowerCase()}, so Pacts leaves {kept === 1 ? 'it' : 'them'} alone.</p>}
      {anyTime > 0 && <p className="muted">{count(anyTime, 'contract')} can be cancelled any time, so there’s nothing to ask.</p>}
      {!running.length && <p>Nothing is running right now.</p>}
      <Link className="link" to="/">Done</Link>
    </main>
  );
}

function Missing({ contract }: { contract: Contract }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="row small"><span>{contract.name}{contract.remind && <small>Asks you as soon as it has a date</small>}</span>{contract.amount > 0 && <span className="muted">{cost(contract)}</span>}</summary>
      {open && <TermsForm contract={contract} />}
    </details>
  );
}

function TermsForm({ contract }: { contract: Contract }) {
  const { today, change } = useHousehold();
  const [draft, setDraft] = useState<Draft>(() => {
    const known = toDraft(contract);
    // Whoever adds a date here most likely wants to be asked.
    return { ...known, cancel: known.cancel === 'unknown' ? 'term' : known.cancel, remind: true };
  });
  const [problem, setProblem] = useState('');
  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      setProblem('');
      const { terms, remind } = toInput(draft, today, contract);
      if (draft.cancel === 'term' && !draft.noticeValue.trim()) throw new Error('Please add the notice, or 0 if there is none.');
      await change('PATCH', `/contracts/${contract.id}`, { terms, remind, keep: false });
    } catch (error) {
      setProblem((error as Error).message);
    }
  };
  return (
    <form className="form terms" onSubmit={save}>
      <KindFields draft={draft} set={(part) => setDraft((d) => ({ ...d, ...part }))} />
      {problem && <p role="alert" className="problem">{problem}</p>}
      <div className="answers"><button className="solid">Save</button><button type="button" className="link" onClick={() => change('PATCH', `/contracts/${contract.id}`, { keep: true, remind: false })}>I’m keeping this</button><Link className="link" to={`/contracts/${contract.id}`}>See the contract</Link></div>
    </form>
  );
}
