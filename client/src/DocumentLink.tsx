import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from './api.ts';
import { shortDate } from './copy.ts';
import { useHousehold } from './household.tsx';
import type { Doc } from './types.ts';

/** Opens the document in Paperless. */
export function DocumentLink({ doc }: { doc: Doc }) {
  const { today } = useHousehold();
  if (doc.state === 'missing') return <span className="muted">Document {doc.id} is not in Paperless any more</span>;
  return (
    <span>
      <a href={doc.url} target="_blank" rel="noreferrer">{doc.title ?? `Document ${doc.id}`}</a>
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
      <h2>Documents</h2>
      {(problem || docs?.some((d) => d.state === 'unknown')) && <p className="muted">{problem || 'Paperless can’t be reached right now, so the names are missing.'}</p>}
      {docs && docs.length > 0 && <ul className="rows">{docs.map((d) => <li key={d.id} className="row"><DocumentLink doc={d} /></li>)}</ul>}
      <Link className="link" to={`/contracts/${contractId}/documents`}>{docs?.length ? 'Add or remove documents' : 'Find documents'}</Link>
    </section>
  );
}
