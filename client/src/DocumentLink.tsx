import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from './api.ts';
import { shortDate } from './copy.ts';
import { useHousehold } from './household.tsx';
import type { Doc } from './types.ts';
import { t } from './i18n/index.ts';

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

/** The documents on a contract's page. */
export function Documents({ contractId }: { contractId: number }) {
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    let current = true;
    api<Doc[]>('GET', `/contracts/${contractId}/documents`).then((d) => current && setDocs(d), (e: Error) => current && setProblem(e.message));
    return () => { current = false; };
  }, [contractId]);
  return (
    <section>
      <h2>{t.documents.title}</h2>
      {(problem || docs?.some((d) => d.state === 'unknown')) && <p className="muted">{problem || t.documents.noNames}</p>}
      {docs && docs.length > 0 && <ul className="rows">{docs.map((d) => <li key={d.id} className="row"><DocumentLink doc={d} /></li>)}</ul>}
      <Link className="link" to={`/contracts/${contractId}/documents`}>{docs?.length ? t.documents.change : t.documents.find}</Link>
    </section>
  );
}
