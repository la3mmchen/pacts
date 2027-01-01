import { type FormEvent, useState } from 'react';
import { euro, longDate } from './copy.ts';
import { parseDate, parseNumber, showDate } from './draft.ts';
import { DateField, Field } from './Fields.tsx';
import { useHousehold } from './household.tsx';
import { t } from './i18n/index.ts';
import type { Contract } from './types.ts';

/** What the bank or insurer writes once a year. It puts right what Pacts can only work out. */
export function Statements({ contract: c }: { contract: Contract }) {
  const { today, change } = useHousehold();
  const [draft, setDraft] = useState<{ date: string; value: string; paidIn: string } | null>(null);
  const [problem, setProblem] = useState('');
  const [sure, setSure] = useState(0);
  const w = t.statements;
  const kind = c.kind === 'loan' ? 'loan' : 'saving';
  const path = `/contracts/${c.id}/statements`;
  const close = () => {
    setDraft(null);
    setProblem('');
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      setProblem('');
      const value = parseNumber(draft!.value, w.value[kind]);
      const paidIn = parseNumber(draft!.paidIn, t.problems.labels.paidIn);
      const date = parseDate(draft!.date, w.date);
      if (value === undefined || !date) throw new Error(w.incomplete);
      if (date > today) throw new Error(w.future);
      if (await change('POST', path, { date, value, paidIn: paidIn ?? null })) close();
    } catch (error) {
      setProblem((error as Error).message);
    }
  };
  const remove = async (id: number) => {
    if (sure !== id) return setSure(id);
    if (await change('DELETE', `${path}/${id}`)) setSure(0);
  };
  return (
    <div className="statements">
      {!draft ? (
        <>
          {!c.statements.length && <p className="muted">{w.why[kind]}</p>}
          <button className="link" onClick={() => setDraft({ date: showDate(today), value: '', paidIn: '' })}>{w.add}</button>
        </>
      ) : (
        <form className="form" onSubmit={save}>
          <div className="field-row">
            <DateField label={w.date} value={draft.date} onChange={(date) => setDraft({ ...draft, date })} />
            <Field label={w.value[kind]} money autoFocus value={draft.value} onChange={(value) => setDraft({ ...draft, value })} />
          </div>
          {kind === 'saving' && <Field label={t.fields.paidIn} money value={draft.paidIn} onChange={(paidIn) => setDraft({ ...draft, paidIn })} hint={w.paidInHint} />}
          {problem && <p role="alert" className="problem">{problem}</p>}
          <div className="choices-row"><button className="link">{t.save}</button><button type="button" className="link quiet" onClick={close}>{t.household.cancel}</button></div>
        </form>
      )}
      {c.statements.length > 0 && (
        <details>
          <summary className="row small muted"><span>{w.count(c.statements.length)}</span></summary>
          <ul className="rows">
            {[...c.statements].reverse().map((s) => (
              <li key={s.id} className="row small">
                <span>{euro(s.value)}<small>{longDate(s.date)}</small></span>
                <button className="link quiet" aria-label={sure === s.id ? undefined : w.remove(longDate(s.date))} onClick={() => remove(s.id)}>{sure === s.id ? t.fields.deleteSure : t.remove}</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
