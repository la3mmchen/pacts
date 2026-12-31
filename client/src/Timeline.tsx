import { type CSSProperties, useEffect, useRef } from 'react';
import { datesOf, isZoomedMonth, type Item, monthsOf, type Place, type Stop, summary, yearsOf } from './periods.ts';
import { t } from './i18n/index.ts';

interface Props {
  items: Item[];
  today: string;
  place: Place;
  onPick: (place: Place) => void;
}

/** One line with evenly spaced stops. Clicking a stop opens it: years into months, busy months into dates. */
export function Timeline({ items, today, place, onPick }: Props) {
  const TODAY: Stop = { key: 'today', title: t.today, short: t.today, items: [] };
  const box = useRef<HTMLElement>(null);
  // What the line shows, as the keys zoomed into: [], ['2027'] or ['2027', '2027-06'].
  const path = [place.year, isZoomedMonth(items, place) ? place.month : undefined].filter((key) => key !== undefined);
  const before = useRef(path);
  const stopsAt = ([year, month]: string[]) => (month ? datesOf(items, month) : year ? monthsOf(items, year, today) : [TODAY, ...yearsOf(items)]);
  const stops = stopsAt(path);
  const view = path.join('/');

  // The stop that was opened, or closed again: everything moves out of it, or back in towards it.
  const zoomIn = path.length > before.current.length;
  const parent = zoomIn ? stopsAt(before.current) : stops;
  const door = (zoomIn ? path : before.current)[zoomIn ? before.current.length : path.length];
  const at = (index: number, of: Stop[]) => ((index + 0.5) / of.length) * 100;
  const index = parent.findIndex((s) => s.key === door);
  const from = (x: number) => (index < 0 ? 0 : zoomIn ? at(index, parent) - x : (x - at(index, parent)) * 0.7);

  // The clicked stop is gone after zooming, so keep the keyboard where the action was.
  useEffect(() => {
    if (view === before.current.join('/')) return;
    const closed = before.current[path.length];
    const target = path.length > before.current.length ? '.zoom-out' : `[data-key="${closed}"]`;
    box.current?.querySelector<HTMLElement>(target)?.focus({ preventScroll: true });
    before.current = path;
  }, [view]);

  const pick = (key: string) => {
    if (key === TODAY.key) onPick({});
    else if (path.length === 2) onPick({ ...place, date: key });
    else if (path.length === 1) onPick({ year: place.year, month: key });
    else onPick({ year: key });
  };
  const chosen = path.length === 2 ? place.date : path.length === 1 ? place.month : TODAY.key;
  const [year, month] = path;

  let side = 0;
  return (
    <section className="line" ref={box} aria-label={t.nav.ahead}>
      <div className="line-head">
        {month ? (
          <><button className="link year" onClick={() => onPick({ year })}>{year}</button><span aria-hidden="true">›</span><b>{monthsOf(items, year, today).find((s) => s.key === month)?.title.split(' ')[0]}</b></>
        ) : year && <b>{year}</b>}
        {year && <button className="link zoom-out" onClick={() => onPick(month ? { year } : {})}>{t.timeline.zoomOut}</button>}
      </div>
      <ol key={view} className="stops" style={{ '--stops': stops.length } as CSSProperties}>
        {stops.map((stop, i) => {
          const isToday = stop.key === TODAY.key;
          const empty = !isToday && !stop.items.length;
          const label = <span className="stop-text"><b>{stop.short}</b>{!empty && !isToday && <span>{summary(stop)}</span>}</span>;
          const style = { '--from': `${from(at(i, stops)).toFixed(1)}cqw` } as CSSProperties;
          if (empty) return <li key={stop.key} className="stop quiet" style={style}>{label}</li>;
          return (
            <li key={stop.key} className={`stop ${side++ % 2 ? 'down' : 'up'}${stop.items.some((item) => item.task) ? ' open' : ''}`} style={style}>
              <button data-key={stop.key} aria-pressed={chosen === stop.key} aria-label={isToday ? t.today : `${stop.title}: ${summary(stop)}`} onClick={() => pick(stop.key)}>{label}</button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
