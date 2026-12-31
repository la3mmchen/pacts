import { webLink } from './copy.ts';
import { useHousehold } from './household.tsx';
import { splitNotes } from './notes.ts';
import type { Contract } from './types.ts';
import { t } from './i18n/index.ts';

/** Your own notes first. What the import added is tidied up and one tap away. */
export function Notes({ contract }: { contract: Contract }) {
  const { paperless } = useHousehold();
  const { own, text, rows } = splitNotes(contract, paperless);
  return (
    <>
      {own && <section><h2>{t.contract.notes}</h2><p className="notes">{own}</p></section>}
      {(text || rows.length > 0) && (
        <details className="old-notes">
          <summary className="row"><span>{t.contract.oldApp}</span></summary>
          {text && <p className="notes">{text}</p>}
          {rows.length > 0 && <dl className="facts">{rows.map(([key, value], i) => <div key={i}><dt>{key}</dt><dd>{/^https?:\/\/\S+$/.test(value) && webLink(value) ? <a href={webLink(value)!}>{value}</a> : value}</dd></div>)}</dl>}
        </details>
      )}
    </>
  );
}
