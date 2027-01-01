import { type FormEvent, type ReactNode, useState } from 'react';
import { type Draft, toDraft, toInput } from './draft.ts';
import { KindFields } from './Fields.tsx';
import { useHousehold } from './household.tsx';
import { t } from './i18n/index.ts';
import type { Contract } from './types.ts';

/** Adds the date that is missing, or says that it is not needed. */
export function TermsForm({ contract, children }: { contract: Contract; children?: ReactNode }) {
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
      const { terms, remind } = toInput({ ...draft, since: '' }, today, contract); // the start is not asked here
      if (draft.cancel === 'term' && !draft.noticeValue.trim()) throw new Error(t.ask.needNotice);
      await change('PATCH', `/contracts/${contract.id}`, { terms, remind, keep: false });
    } catch (error) {
      setProblem((error as Error).message);
    }
  };
  return (
    <form className="form terms" onSubmit={save}>
      <KindFields draft={draft} set={(part) => setDraft((d) => ({ ...d, ...part }))} />
      {problem && <p role="alert" className="problem">{problem}</p>}
      <div className="answers"><button className="solid">{t.save}</button><button type="button" className="link" onClick={() => change('PATCH', `/contracts/${contract.id}`, { keep: true, remind: false })}>{t.keeping}</button>{children}</div>
    </form>
  );
}
