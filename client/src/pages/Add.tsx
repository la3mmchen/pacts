import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { type Draft, emptyDraft, KINDS, toInput } from '../draft.ts';
import { CategoryField, CostFields, Field, KindFields, MemberPicker, MoreFields } from '../Fields.tsx';
import { useHousehold } from '../household.tsx';
import { runs } from '../types.ts';
import { t } from '../i18n/index.ts';

const LAST = 6;
/** Asked in step 5, so the steps before it cannot fail because of them. */
const LATER = { cancel: 'unknown', principal: '', rate: '', start: '', fixedUntil: '', payoutDate: '', expected: '', guaranteed: '', paidIn: '' } as const;

export function Add() {
  const { members, today, change } = useHousehold();
  const [step, setStep] = useState(1);
  const [draft, setDraft] = useState<Draft>(emptyDraft('subscription'));
  const [problem, setProblem] = useState('');
  const [saved, setSaved] = useState<number | null>(null);
  const set = (part: Partial<Draft>) => setDraft((d) => ({ ...d, ...part }));

  const next = async (e: FormEvent) => {
    e.preventDefault();
    try {
      setProblem('');
      const input = toInput(step < 5 ? { ...draft, ...LATER } : draft, today); // checks what is there so far
      if (step < LAST) return setStep(step + 1);
      const made = await change<{ id: number }>('POST', '/contracts', input);
      if (made) setSaved(made.id);
    } catch (error) {
      setProblem((error as Error).message);
    }
  };
  const restart = () => {
    setDraft(emptyDraft('subscription'));
    setSaved(null);
    setStep(1);
  };

  if (saved) {
    return (
      <main className="page">
        <div className="say"><h1>{t.add.saved}</h1><p className="muted">{t.add.savedText}</p></div>
        <div className="answers"><Link className="solid" to="/">{t.done}</Link><Link className="link" to={`/contracts/${saved}`}>{t.add.see}</Link><button className="link" onClick={restart}>{t.add.another}</button></div>
      </main>
    );
  }
  const a = t.add;
  const title = ['', a.what, a.call, a.withWhom, draft.kind === 'saving' ? a.payIn : draft.kind === 'income' ? a.earn : a.cost, runs(draft) ? t.fields.whenCancel : a.details[draft.kind as 'loan' | 'saving'], t.fields.who][step];

  return (
    <main className="page">
      <p className="muted">{a.step(step, LAST)}</p>
      <h1 aria-live="polite">{title}</h1>
      {step === 1 ? (
        <div className="choices">{KINDS.map((kind) => (
          <button key={kind} onClick={() => { setDraft((d) => (d.kind === kind && d.name ? d : { ...emptyDraft(kind), name: d.name, company: d.company })); setStep(2); }}><b>{a.kinds[kind][0]}</b><span>{a.kinds[kind][1]}</span></button>
        ))}</div>
      ) : (
        <form className="form" onSubmit={next} key={step}>
          {step === 2 && <Field big autoFocus label={t.fields.name} value={draft.name} onChange={(name) => set({ name })} />}
          {step === 3 && <Field big autoFocus label={t.fields.company} value={draft.company} onChange={(company) => set({ company })} />}
          {step === 4 && <><CostFields draft={draft} set={set} /><MoreFields draft={draft} set={set} /></>}
          {step === 5 && <KindFields draft={draft} set={set} />}
          {step === 6 && <><p className="muted">{a.many}</p><MemberPicker draft={draft} set={set} members={members} /><CategoryField draft={draft} set={set} /></>}
          {step > 2 && step < 6 && <p className="muted">{a.unsure}</p>}
          {problem && <p role="alert" className="problem">{problem}</p>}
          <div className="answers"><button className="solid">{step === LAST ? t.save : a.next}</button><button type="button" className="link" onClick={() => { setProblem(''); setStep(step - 1); }}>{t.back}</button></div>
        </form>
      )}
    </main>
  );
}
