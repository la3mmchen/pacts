import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { api } from '../api.ts';
import { DocumentLink } from '../DocumentLink.tsx';
import { Field } from '../Fields.tsx';
import { useHousehold } from '../household.tsx';
import type { Contract, Doc } from '../types.ts';
import { t } from '../i18n/index.ts';

export function DocumentsPage() {
  const { contracts, paperless } = useHousehold();
  const c = contracts.find((x) => x.id === Number(useParams().id));
  return c && paperless ? <Picker key={c.id} contract={c} /> : <Navigate to="/contracts" replace />;
}

function Picker({ contract }: { contract: Contract }) {
  const { refresh } = useHousehold();
  const path = `/contracts/${contract.id}/documents`;
  const [linked, setLinked] = useState<Doc[]>([]);
  const [found, setFound] = useState<Doc[] | null>(null); // null: still looking
  const [text, setText] = useState('');
  const [searched, setSearched] = useState('');
  const [problem, setProblem] = useState('');

  const load = useCallback(() => api<Doc[]>('GET', path).then(setLinked), [path]);
  const search = useCallback(async (q: string) => {
    setProblem('');
    setFound(null);
    setSearched(q);
    try {
      setFound(await api<Doc[]>('GET', `${path}/search?q=${encodeURIComponent(q)}`));
    } catch (e) {
      setFound([]);
      setProblem((e as Error).message);
    }
  }, [path]);
  useEffect(() => {
    load().catch((e: Error) => setProblem(e.message));
    void search('');
  }, [load, search]);

  const set = async (id: number, on: boolean) => {
    try {
      setProblem('');
      await api(on ? 'PUT' : 'DELETE', `${path}/${id}`);
      refresh(); // the contract shows when it was last updated
      await load();
    } catch (e) {
      setProblem((e as Error).message);
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void search(text.trim());
  };
  const others = found?.filter((d) => !linked.some((l) => l.id === d.id));

  return (
    <main className="page">
      <Link className="link" to={`/contracts/${contract.id}`}>{t.back}</Link>
      <h1>{t.documents.for(contract.name)}</h1>
      {problem && <p role="alert" className="problem">{problem}</p>}
      {linked.length > 0 && <ul className="rows">{linked.map((d) => <li key={d.id} className="row"><DocumentLink doc={d} /><button className="link quiet" aria-label={t.documents.removeNamed(d.title ?? t.documents.unnamed(d.id))} onClick={() => set(d.id, false)}>{t.remove}</button></li>)}</ul>}
      <form className="search" onSubmit={submit}><Field label={t.documents.search} value={text} onChange={setText} autoComplete="off" /><button className="link">{t.search}</button></form>
      <section aria-live="polite">
        <h2>{searched ? t.documents.foundFor(searched) : t.documents.suggested}</h2>
        {!others ? <p className="muted">{t.moment}</p> : !others.length ? <p className="muted">{problem ? '' : searched ? t.documents.nothing : t.documents.noneFit}</p> : (
          <ul className="rows">{others.map((d) => <li key={d.id} className="row"><DocumentLink doc={d} /><button className="link" aria-label={t.documents.addNamed(d.title ?? t.documents.unnamed(d.id))} onClick={() => set(d.id, true)}>{t.documents.add}</button></li>)}</ul>
        )}
      </section>
    </main>
  );
}
