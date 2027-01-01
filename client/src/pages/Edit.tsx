import { type FormEvent, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { cost, monthYear } from '../copy.ts';
import { type Draft, toDraft, toInput } from '../draft.ts';
import { CategoryField, CostFields, Field, KindField, KindFields, MemberPicker, MoreFields } from '../Fields.tsx';
import { useHousehold } from '../household.tsx';
import type { Contact, Contract } from '../types.ts';
import { t } from '../i18n/index.ts';

const CONTACT: (keyof Contact)[] = ['person', 'email', 'phone', 'website', 'address'];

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
  const [removed, setRemoved] = useState<number[]>([]); // earlier prices, gone once saved
  const set = (part: Partial<Draft>) => setDraft((d) => ({ ...d, ...part }));
  const path = `/contracts/${contract.id}`;
  const prices = contract.prices.filter((p) => !removed.includes(p.id));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      setProblem('');
      if (!(await change('PATCH', path, toInput(draft, today, contract)))) return;
      for (const priceId of removed) if (!(await change('DELETE', `${path}/prices/${priceId}`))) return;
      navigate(path);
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
      <Link className="link" to={path}>{t.back}</Link>
      <h1>{contract.name}</h1>
      <form className="form" onSubmit={save}>
        <Field label={t.fields.name} value={draft.name} onChange={(name) => set({ name })} />
        <Field label={t.fields.with} value={draft.company} onChange={(company) => set({ company })} />
        <KindField draft={draft} set={set} />
        <CostFields draft={draft} set={set} />
        {prices.length > 0 && (
          <div>
            <h2 className="label">{t.fields.earlierPrices}</h2>
            <ul className="rows">
              {prices.map((p) => {
                const text = t.fields.priceUntil(cost(p), monthYear(p.until));
                return <li key={p.id} className="row small"><span>{text}</span><button type="button" className="link quiet" aria-label={t.fields.removePrice(text)} onClick={() => setRemoved([...removed, p.id])}>{t.remove}</button></li>;
              })}
            </ul>
          </div>
        )}
        <MoreFields draft={draft} set={set} />
        <KindFields draft={draft} set={set} />
        <CategoryField draft={draft} set={set} />
        <Field label={t.fields.number} value={draft.reference} onChange={(reference) => set({ reference })} />
        {draft.kind !== 'loan' && <Field label={t.fields.since} type="date" value={draft.since} onChange={(since) => set({ since })} />}
        <h2>{t.fields.reach}</h2>
        {CONTACT.map((key) => <Field key={key} label={t.fields.contact[key]} value={draft.contact[key] ?? ''} onChange={(value) => set({ contact: { ...draft.contact, [key]: value } })} autoComplete="off" />)}
        <div className="field"><label htmlFor="notes">{t.fields.notes}</label><textarea id="notes" rows={3} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} /></div>
        <div className="field"><h2>{t.fields.who}</h2><MemberPicker draft={draft} set={set} members={members} /></div>
        {problem && <p role="alert" className="problem">{problem}</p>}
        <div className="answers"><button className="solid">{t.save}</button><Link className="link" to={path}>{t.fields.discard}</Link><button type="button" className="link quiet" onClick={remove}>{sure ? t.fields.deleteSure : t.fields.delete}</button></div>
      </form>
    </main>
  );
}
