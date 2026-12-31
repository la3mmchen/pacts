import { type FormEvent, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { type Draft, toDraft, toInput } from '../draft.ts';
import { CategoryField, CostFields, Field, KindFields, MemberPicker, Select } from '../Fields.tsx';
import { useHousehold } from '../household.tsx';
import type { Contact, Contract } from '../types.ts';

const CONTACT: [keyof Contact, string][] = [['person', 'Contact person'], ['email', 'Email'], ['phone', 'Phone'], ['website', 'Website'], ['address', 'Address']];

export function Edit() {
  const { contracts } = useHousehold();
  const c = contracts.find((x) => x.id === Number(useParams().id));
  return c ? <Form key={c.id} contract={c} /> : <Navigate to="/contracts" replace />;
}

function Form({ contract }: { contract: Contract }) {
  const { members, today, change } = useHousehold();
  const navigate = useNavigate();
  const [draft, setDraft] = useState(() => toDraft(contract));
  const [problem, setProblem] = useState('');
  const [sure, setSure] = useState(false);
  const set = (part: Partial<Draft>) => setDraft((d) => ({ ...d, ...part }));
  const path = `/contracts/${contract.id}`;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      setProblem('');
      if (await change('PATCH', path, toInput(draft, today, contract))) navigate(path);
    } catch (error) {
      setProblem((error as Error).message);
    }
  };
  const remove = async () => {
    if (!sure) return setSure(true);
    if (await change('DELETE', path)) navigate('/contracts');
  };

  return (
    <main className="page">
      <Link className="link" to={path}>Back</Link>
      <h1>{contract.name}</h1>
      <form className="form" onSubmit={save}>
        <Field label="Name" value={draft.name} onChange={(name) => set({ name })} />
        <Field label="With" value={draft.company} onChange={(company) => set({ company })} />
        <Select label="This is something" value={draft.kind} onChange={(kind) => set({ kind: kind as Draft['kind'] })} options={[['running', 'I use'], ['loan', 'I owe'], ['saving', 'I’m saving for']]} />
        <CostFields draft={draft} set={set} />
        <KindFields draft={draft} set={set} />
        <CategoryField draft={draft} set={set} />
        <Field label="Contract or customer number" value={draft.reference} onChange={(reference) => set({ reference })} />
        {draft.kind !== 'loan' && <Field label="Since" type="date" value={draft.since} onChange={(since) => set({ since })} />}
        <h2>How to reach them</h2>
        {CONTACT.map(([key, label]) => <Field key={key} label={label} value={draft.contact[key] ?? ''} onChange={(value) => set({ contact: { ...draft.contact, [key]: value } })} autoComplete="off" />)}
        <div className="field"><label htmlFor="notes">Notes</label><textarea id="notes" rows={3} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} /></div>
        <div className="field"><h2>Who or what is it for?</h2><MemberPicker draft={draft} set={set} members={members} /></div>
        {problem && <p role="alert" className="problem">{problem}</p>}
        <div className="answers"><button className="solid">Save</button><button type="button" className="link quiet" onClick={remove}>{sure ? 'Tap again to delete for good' : 'Delete contract'}</button></div>
      </form>
    </main>
  );
}
