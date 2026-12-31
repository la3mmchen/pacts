import { useState } from 'react';
import { monthYear, roundEuro, wholeEuro, year } from './copy.ts';
import type { Series } from './types.ts';
import { t } from './i18n/index.ts';

const W = 640;
const H = 220;

/** One line over the years. Solid is the past, dotted is ahead. Drag to read any point. */
export function Chart({ series, today, unit, label }: { series: Series; today: string; unit: 'left' | 'paidIn'; label: string }) {
  const { points } = series;
  const now = Math.max(0, points.findLastIndex((p) => p.date <= today));
  // A date and not a position, because a new statement moves the positions. Until someone picks one, it is today.
  const [picked, setPicked] = useState<string | null>(null);
  const at = picked === null ? now : Math.max(0, points.findLastIndex((p) => p.date <= picked));
  const time = (date: string) => Date.parse(date);
  const start = time(points[0].date);
  const span = time(points.at(-1)!.date) - start;
  const top = Math.max(...points.map((p) => Math.max(p.value, p.worth ?? 0)), 1);
  const spot = (date: string, value: number) => [10 + ((time(date) - start) / span) * (W - 20), H - 12 - (value / top) * (H - 30)];
  const xy = points.map((p) => spot(p.date, p.value));
  const worth = points.flatMap((p) => (p.worth === undefined ? [] : [spot(p.date, p.worth)]));
  const path = (part: number[][]) => part.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
  const point = points[at];
  const [x, y] = xy[at];
  const readout = `${point.date === today ? t.today : point.worth === undefined ? year(point.date) : monthYear(point.date)}: ${t.chart[unit](point.value ? roundEuro(point.value) : '')}${point.worth === undefined ? '' : `, ${t.chart.worth(wholeEuro(point.worth))}`}`;

  return (
    <figure className="chart">
      <figcaption aria-live="polite">{readout}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        <path d={`M0 ${H - 12}H${W}`} className="axis" />
        <path d={path(xy.slice(0, now + 1))} className="past" />
        <path d={path(xy.slice(now))} className="ahead" />
        {worth.length > 1 && <path d={path(worth)} className="worth" />}
        {worth.map(([cx, cy]) => <circle key={cx} cx={cx} cy={cy} r="6" className="worth" />)}
        <path d={`M${x} ${y}V${H - 12}`} className="stem" />
        <circle cx={x} cy={y} r="9" />
      </svg>
      {worth.length > 0 && <p className="chart-key"><span>{t.chart.keyPaidIn}</span><span className="worth">{t.chart.keyWorth}</span></p>}
      <input type="range" aria-label={t.chart.year} aria-valuetext={readout} min={0} max={points.length - 1} value={at} onChange={(e) => setPicked(points[Number(e.target.value)].date)} />
      <div className="chart-ends"><span>{year(points[0].date)}</span><span>{t.chart.drag}</span><span>{year(points.at(-1)!.date)}</span></div>
    </figure>
  );
}
