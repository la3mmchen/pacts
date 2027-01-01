import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from './api.ts';
import { shortDate } from './copy.ts';
import { useHousehold } from './household.tsx';
import type { Contract, Doc, Source } from './types.ts';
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

export const sourceName = ({ type, name, count, state }: Source) =>
  (state === 'missing' ? t.documents.missingSource[type] : name === null ? t.documents.unnamedSource[type] : t.documents.all[type](count ?? 0, name));

/** Opens the list of a sender or a tag in Paperless. */
export function SourceLink({ source, linked = false }: { source: Source; linked?: boolean }) {
  if (source.state === 'missing') return <span className="muted">{sourceName(source)}</span>;
  return <span><a href={source.url} target="_blank" rel="noreferrer">{sourceName(source)}</a>{linked && <small>{t.documents.itself}</small>}</span>;
}

const newestFirst = (a: Doc, b: Doc) => (b.created ?? '').localeCompare(a.created ?? '');

/** The documents on a contract's page, and below them what Paperless has that could belong here. */
export function Documents({ contract }: { contract: Contract }) {
  const { refresh } = useHousehold();
  const path = `/contracts/${contract.id}/documents`;
  const sourcesPath = `/contracts/${contract.id}/sources`;
  const running = contract.status === 'active';
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [from, setFrom] = useState<{ sources: Source[]; newest: Doc[] }>({ sources: [], newest: [] });
  const [found, setFound] = useState<Doc[]>([]);
  const [offer, setOffer] = useState<Source>(); // asked first, as it may spare many single ones
  const [round, setRound] = useState(0);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    let current = true;
    Promise.all([api<Doc[]>('GET', path), api<typeof from>('GET', sourcesPath)]).then(([d, s]) => {
      if (!current) return;
      setDocs(d);
      setFrom(s);
    }, (e: Error) => current && setProblem(e.message));
    // Only an offer, so nobody needs to hear about it if it fails.
    const quietly = <T,>(asked: string) => api<T[]>('GET', asked).catch((): T[] => []);
    if (running) void Promise.all([quietly<Source>(`${sourcesPath}/offered`), quietly<Doc>(`${path}/suggested`)]).then(([[source], d]) => {
      if (!current) return;
      setOffer(source);
      setFound(d);
    });
    return () => { current = false; };
  }, [path, sourcesPath, running, round]);

  const answer = async (doc: Doc, belongs: boolean) => {
    try {
      setProblem('');
      await api('PUT', `${path}/${doc.id}${belongs ? '' : '/rejected'}`);
      if (belongs) refresh(); // the contract shows when it was last updated
      setFound((all) => all.filter((d) => d.id !== doc.id));
      if (belongs) setDocs((all) => [...(all ?? []), doc]);
    } catch (e) {
      setProblem((e as Error).message);
    }
  };
  const answerAll = async (source: Source, belong: boolean) => {
    try {
      setProblem('');
      await api('PUT', `${sourcesPath}/${source.type}/${source.id}${belong ? '' : '/rejected'}`);
      setOffer(undefined);
      if (!belong) return;
      setFound([]); // most of them are part of it now
      refresh();
      setRound((n) => n + 1);
    } catch (e) {
      setProblem((e as Error).message);
    }
  };
  const offered = offer ? [] : found.slice(0, OFFERED);
  const shown = [...new Map([...from.newest, ...(docs ?? [])].map((d) => [d.id, d])).values()].sort(newestFirst);
  const name = (d: Doc) => d.title ?? t.documents.unnamed(d.id);
  return (
    <section className="documents">
      <h2>{t.documents.title}</h2>
      {(problem || [...shown, ...from.sources].some((d) => d.state === 'unknown')) && <p className="muted" role="status">{problem || t.documents.noNames}</p>}
      {shown.length + from.sources.length > 0 && (
        <ul className="rows">
          {shown.map((d) => <li key={d.id} className="row"><DocumentLink doc={d} /></li>)}
          {from.sources.map((s) => <li key={`${s.type}${s.id}`} className="row"><SourceLink source={s} linked /></li>)}
        </ul>
      )}
      {offer && (
        <div className="found">
          <h3>{t.documents.ask[offer.type](offer.count ?? 0, offer.name ?? '')}</h3>
          <a href={offer.url} target="_blank" rel="noreferrer">{t.documents.showAll}</a>
          <div className="choices-row">
            <button className="link" onClick={() => answerAll(offer, true)}>{t.documents.yesAll}</button>
            <button className="link quiet" onClick={() => answerAll(offer, false)}>{t.documents.pickSingle}</button>
          </div>
        </div>
      )}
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
      <Link className="link" to={path}>{shown.length + from.sources.length ? t.documents.change : t.documents.search}</Link>
    </section>
  );
}
