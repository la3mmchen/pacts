import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from './api.ts';
import { shortDate } from './copy.ts';
import { useHousehold } from './household.tsx';
import type { Contract, Doc } from './types.ts';
import { t } from './i18n/index.ts';

const OFFERED = 3; // at once, so the page stays calm

/** Opens the document in Paperless. */
export function DocumentLink({ doc }: { doc: Doc }) {
  const { today } = useHousehold();
  if (doc.state === 'missing') return <span className="muted">{t.documents.missing(doc.id)}</span>;
  return (
    <span>
      <a href={doc.url} target="_blank" rel="noreferrer">{doc.title ?? t.documents.unnamed(doc.id)}</a>
      <small>{[doc.from, doc.type, doc.created && shortDate(doc.created, today)].filter(Boolean).join(', ')}</small>
    </span>
  );
}

/** The documents on a contract's page, and below them what Paperless has that could belong here. */
export function Documents({ contract }: { contract: Contract }) {
  const { refresh } = useHousehold();
  const path = `/contracts/${contract.id}/documents`;
  const running = contract.status === 'active';
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [found, setFound] = useState<Doc[]>([]);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    let current = true;
    api<Doc[]>('GET', path).then((d) => current && setDocs(d), (e: Error) => current && setProblem(e.message));
    // Only an offer, so nobody needs to hear about it if it fails.
    if (running) api<Doc[]>('GET', `${path}/suggested`).then((d) => current && setFound(d), () => {});
    return () => { current = false; };
  }, [path, running]);

  const answer = async (doc: Doc, belongs: boolean) => {
    try {
      setProblem('');
      await api('PUT', `${path}/${doc.id}${belongs ? '' : '/rejected'}`);
      if (belongs) refresh(); // the contract shows when it was last updated
      setFound((all) => all.filter((d) => d.id !== doc.id));
      if (belongs) setDocs((all) => [...(all ?? []), doc].sort((a, b) => (b.created ?? '').localeCompare(a.created ?? '')));
    } catch (e) {
      setProblem((e as Error).message);
    }
  };
  const offered = found.slice(0, OFFERED);
  const name = (d: Doc) => d.title ?? t.documents.unnamed(d.id);
  return (
    <section className="documents">
      <h2>{t.documents.title}</h2>
      {(problem || docs?.some((d) => d.state === 'unknown')) && <p className="muted" role="status">{problem || t.documents.noNames}</p>}
      {docs && docs.length > 0 && <ul className="rows">{docs.map((d) => <li key={d.id} className="row"><DocumentLink doc={d} /></li>)}</ul>}
      {offered.length > 0 && (
        <div className="found">
          <h3>{t.documents.belongs(offered.length)}</h3>
          <ul>{offered.map((d) => (
            <li key={d.id}>
              <DocumentLink doc={d} />
              <div className="choices-row">
                <button className="link" aria-label={t.documents.addNamed(name(d))} onClick={() => answer(d, true)}>{t.documents.add}</button>
                <button className="link quiet" aria-label={t.documents.rejectNamed(name(d))} onClick={() => answer(d, false)}>{t.documents.reject}</button>
              </div>
            </li>
          ))}</ul>
        </div>
      )}
      <Link className="link" to={path}>{docs?.length ? t.documents.change : t.documents.search}</Link>
    </section>
  );
}
