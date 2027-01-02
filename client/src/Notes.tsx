import { useState } from 'react';
import { mailLink, webLink } from './copy.ts';
import { useHousehold } from './household.tsx';
import { joinNotes, splitNotes } from './notes.ts';
import type { Contract } from './types.ts';
import { t } from './i18n/index.ts';

/** Always in view, and changed right where they are. Takes the contract as it is stored. */
export function Notes({ contract }: { contract: Contract }) {
  const { change } = useHousehold();
  const { shown } = splitNotes(contract);
  const [draft, setDraft] = useState<string | null>(null); // null: just reading
  const save = async () => {
    if (await change('PATCH', `/contracts/${contract.id}`, { notes: joinNotes(draft!, contract) })) setDraft(null);
  };
  return (
    <section className="card my-notes">
      <div className="bar"><h2>{t.contract.notes}</h2>{draft === null && shown && <button className="link" onClick={() => setDraft(shown)}>{t.contract.edit}</button>}</div>
      {draft !== null ? (
        <>
          <textarea aria-label={t.contract.notes} autoFocus rows={Math.max(5, draft.split('\n').length + 2)} maxLength={5000} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="choices-row"><button className="link" onClick={save}>{t.save}</button><button className="link quiet" onClick={() => setDraft(null)}>{t.household.cancel}</button></div>
        </>
      ) : shown ? <NoteText text={shown} /> : <button className="link" onClick={() => setDraft('')}>{t.contract.writeNote}</button>}
    </section>
  );
}

/** A note as it was written. Lines that begin with > are quotes. */
export function NoteText({ text, className = '' }: { text: string; className?: string }) {
  const parts: { quote: boolean; lines: string[] }[] = [];
  for (const line of text.split('\n')) {
    const quote = line.startsWith('>');
    const last = parts.at(-1);
    const words = quote ? line.replace(/^> ?/, '') : line;
    if (last?.quote === quote) last.lines.push(words);
    else parts.push({ quote, lines: [words] });
  }
  const trimmed = parts.map(({ quote, lines }) => ({ quote, text: lines.join('\n').replace(/^\n+|\n+$/g, '') })).filter((part) => part.text);
  return <div className={`notes ${className}`}>{trimmed.map((part, i) => <p key={i} className={part.quote ? 'quote' : undefined}><Linked text={part.text} /></p>)}</div>;
}

/** Text with its web and email addresses as links. */
function Linked({ text }: { text: string }) {
  return text.split(/((?:https?:\/\/|www\.)[^\s<>"]*[^\s<>".,;:!?)]|[\w.+-]+@[\w-]+(?:\.[\w-]+)+)/).map((part, i) => {
    if (i % 2 === 0) return part;
    const mail = mailLink(part);
    if (mail) return <a key={i} href={mail}>{part}</a>;
    const url = webLink(part);
    return url ? <a key={i} href={url} target="_blank" rel="noreferrer">{part}</a> : part;
  });
}
