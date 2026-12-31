import { type FormEvent, useState } from 'react';
import { Link } from 'react-router';
import { type Draft, emptyDraft, toInput } from '../draft.ts';
import { CategoryField, CostFields, Field, KindFields, MemberPicker } from '../Fields.tsx';
import { useHousehold } from '../household.tsx';
import type { Kind } from '../types.ts';

const KINDS: [Kind, string, string][] = [
  ['running', 'Something I use', 'Phone, power, insurance'],
  ['loan', 'Something I owe', 'Mortgage, car loan'],
  ['saving', 'Something I’m saving for', 'Pension, life insurance'],
];
const LAST = 6;

export function Add() {
  const { members, today, change } = useHousehold();
  const [step, setStep] = useState(1);
  const [draft, setDraft] = useState<Draft>(emptyDraft('running'));
  const [problem, setProblem] = useState('');
  const [saved, setSaved] = useState<number | null>(null);
  const set = (part: Partial<Draft>) => setDraft((d) => ({ ...d, ...part }));

  const next = async (e: FormEvent) => {
    e.preventDefault();
    try {
      setProblem('');
      const input = toInput(draft, today); // checks what is there so far
      if (step < LAST) return setStep(step + 1);
      const made = await change<{ id: number }>('POST', '/contracts', input);
      if (made) setSaved(made.id);
    } catch (error) {
      setProblem((error as Error).message);
    }
  };
  const restart = () => {
    setDraft(emptyDraft('running'));
    setSaved(null);
    setStep(1);
  };

  if (saved) {
    return (
      <main className="page">
        <div className="say"><h1>That’s it.</h1><p className="muted">We’ll speak up when it matters.</p></div>
        <div className="answers"><Link className="solid" to="/">Done</Link><Link className="link" to={`/contracts/${saved}`}>See it</Link><button className="link" onClick={restart}>Add another</button></div>
      </main>
    );
  }
  const title = ['', 'What is it?', 'What do you call it?', 'Who is it with?', draft.kind === 'saving' ? 'What do you pay in?' : 'What does it cost?',
    { running: 'When can you cancel?', loan: 'How does the loan run?', saving: 'When does it pay out?' }[draft.kind], 'Who or what is it for?'][step];

  return (
    <main className="page">
      <p className="muted">Question {step} of {LAST}</p>
      <h1 aria-live="polite">{title}</h1>
      {step === 1 ? (
        <div className="choices">{KINDS.map(([kind, name, examples]) => (
          <button key={kind} onClick={() => { setDraft((d) => (d.kind === kind && d.name ? d : { ...emptyDraft(kind), name: d.name, company: d.company })); setStep(2); }}><b>{name}</b><span>{examples}</span></button>
        ))}</div>
      ) : (
        <form className="form" onSubmit={next} key={step}>
          {step === 2 && <Field big autoFocus label="Name" value={draft.name} onChange={(name) => set({ name })} />}
          {step === 3 && <Field big autoFocus label="Company" value={draft.company} onChange={(company) => set({ company })} />}
          {step === 4 && <CostFields draft={draft} set={set} />}
          {step === 5 && <KindFields draft={draft} set={set} />}
          {step === 6 && <><p className="muted">Pick as many as you like.</p><MemberPicker draft={draft} set={set} members={members} /><CategoryField draft={draft} set={set} /></>}
          {step > 2 && step < 6 && <p className="muted">Not sure? Leave it empty, you can add it later.</p>}
          {problem && <p role="alert" className="problem">{problem}</p>}
          <div className="answers"><button className="solid">{step === LAST ? 'Save' : 'Next'}</button><button type="button" className="link" onClick={() => { setProblem(''); setStep(step - 1); }}>Back</button></div>
        </form>
      )}
    </main>
  );
}
