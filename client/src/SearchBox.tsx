import { type FocusEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { cost, euro } from './copy.ts';
import { useHousehold } from './household.tsx';
import { t } from './i18n/index.ts';
import { find } from './search.ts';

const ROOM = 30;

/** Answers while someone types. Arrow keys move through the list, Enter opens the first one, "/" starts a search. */
export function SearchBox() {
  const household = useHousehold();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const w = t.find;

  const close = () => {
    setQuery('');
    setOpen(false);
  };
  useEffect(close, [pathname]);
  useEffect(() => {
    const start = (e: globalThis.KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).closest?.('input, textarea, select, dialog')) return;
      e.preventDefault();
      input.current?.focus();
    };
    document.addEventListener('keydown', start);
    return () => document.removeEventListener('keydown', start);
  }, []);

  const typed = query.trim();
  const { understood, hits, pages } = typed ? find(typed, household) : { understood: [], hits: [], pages: [] };
  const paid = hits.filter(({ contract: c }) => c.status === 'active' && c.direction === 'expense').reduce((sum, { contract: c }) => sum + c.monthly, 0);

  const move = (e: KeyboardEvent) => {
    const links = [...box.current!.querySelectorAll<HTMLElement>('.found-list a')];
    const at = links.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') {
      close();
      input.current?.focus();
    } else if (e.key === 'ArrowDown' && links.length) links[Math.min(at + 1, links.length - 1)].focus();
    else if (e.key === 'ArrowUp' && at >= 0) (links[at - 1] ?? input.current)?.focus();
    else if (e.key === 'Enter' && at < 0 && links.length) {
      navigate(links[0].getAttribute('href')!);
      close();
      input.current?.blur(); // closes the keyboard of a phone
    } else return;
    e.preventDefault();
  };
  const leave = (e: FocusEvent) => { if (!box.current?.contains(e.relatedTarget)) setOpen(false); };

  return (
    <div className="finder" role="search" ref={box} onKeyDown={move} onBlur={leave}>
      <input ref={input} type="search" aria-label={w.label} placeholder={t.search} value={query} autoComplete="off" spellCheck={false} enterKeyHint="go"
        onFocus={() => setOpen(true)} onChange={(e) => { setQuery(e.target.value); setOpen(true); }} />
      {open && (
        <div className="found-list" tabIndex={-1}>
          {!typed ? <p className="muted">{w.hint}</p> : (
            <>
              <p className="muted" role="status">{[...understood, hits.length || pages.length ? hits.length > 0 && w.sum(t.now.contracts(hits.length), paid ? euro(paid) : '') : w.nothing].filter(Boolean).join(' · ')}</p>
              <ul className="rows">
                {pages.map((p) => <li key={p.to}><Link className="row small" to={p.to} onClick={close}><span>{p.name}</span><span className="muted">{w.page}</span></Link></li>)}
                {hits.slice(0, ROOM).map(({ contract: c, why }) => (
                  <li key={c.id}><Link className="row small" to={`/contracts/${c.id}`} onClick={close}><span>{c.name}<small>{[...new Set([c.company, why])].filter(Boolean).join(' · ')}</small></span><span className="muted">{c.status === 'cancelled' ? t.when.cancelled : c.amount > 0 && cost(c)}</span></Link></li>
                ))}
              </ul>
              {hits.length > ROOM && <p className="muted">{w.more(hits.length - ROOM)}</p>}
            </>
          )}
        </div>
      )}
    </div>
  );
}
