'use client';
import { useState, type ReactNode } from 'react';

/** One hue for the measured figure, the text colour for reference marks; every chart has its numbers as text too. */
const share = (won: number, n: number) => (n ? Math.round((won / n) * 100) : 0);

function TableToggle({ children, head, rows }: { children: ReactNode; head: string[]; rows: (string | number)[][] }) {
  const [table, setTable] = useState(false);
  return (
    <div className="flex flex-col gap-gutter-sm">
      {table ? (
        <table className="w-full font-body text-body-sm tabular-nums">
          <thead><tr>{head.map((h, i) => <th key={h} scope="col" className={`py-1 font-label text-label-sm text-dark-on-surface-variant ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((r) => <tr key={String(r[0])} className="border-t border-dark-outline-variant">{r.map((c, i) => <td key={i} className={`py-1 text-dark-on-surface ${i ? 'text-right' : ''}`}>{c}</td>)}</tr>)}</tbody>
        </table>
      ) : children}
      <button type="button" onClick={() => setTable((v) => !v)} className="self-start font-label text-label-sm text-dark-primary">{table ? 'Show as chart' : 'Show as table'}</button>
    </div>
  );
}

/** Hit rate by week: one column each, from a zero baseline. */
export function WeeklyColumns({ weeks }: { weeks: { week: string; n: number; won: number }[] }) {
  const [on, setOn] = useState<number | null>(null);
  const day = (w: string) => new Date(`${w}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const active = weeks[on ?? weeks.length - 1];
  return (
    <TableToggle head={['Week from', 'Tips', 'Came in', 'Hit rate']} rows={weeks.map((w) => [day(w.week), w.n, w.won, `${share(w.won, w.n)}%`])}>
      <p className="font-label text-label-sm text-dark-on-surface-variant tabular-nums" aria-live="polite">
        Week from {day(active.week)}: <span className="text-dark-on-surface">{share(active.won, active.n)}%</span> ({active.won} of {active.n})
      </p>
      <div className="flex gap-gutter-sm">
        <div aria-hidden="true" className="flex flex-col justify-between h-36 font-label text-label-sm text-dark-on-surface-variant tabular-nums text-right w-9"><span>100%</span><span>50%</span><span>0%</span></div>
        <div className="relative flex-1 h-36 border-b border-dark-outline" onMouseLeave={() => setOn(null)}>
          <div aria-hidden="true" className="absolute inset-x-0 top-0 border-t border-dark-outline-variant" />
          <div aria-hidden="true" className="absolute inset-x-0 top-1/2 border-t border-dark-outline-variant" />
          <div className="absolute inset-0 flex items-end gap-0.5">
            {weeks.map((w, i) => (
              <button key={w.week} type="button" onMouseEnter={() => setOn(i)} onFocus={() => setOn(i)}
                aria-label={`Week from ${day(w.week)}: ${share(w.won, w.n)}%, ${w.won} of ${w.n}`} className="flex-1 max-w-8 h-full flex items-end justify-center">
                <span className={`block w-full rounded-t ${on === null || on === i ? 'bg-dark-primary' : 'bg-dark-primary/50'}`} style={{ height: `${Math.max(share(w.won, w.n), 1)}%` }} />
              </button>
            ))}
          </div>
        </div>
      </div>
      <div aria-hidden="true" className="flex justify-between pl-11 font-label text-label-sm text-dark-on-surface-variant">
        <span>{day(weeks[0].week)}</span>{weeks.length > 1 && <span>{day(weeks.at(-1)!.week)}</span>}
      </div>
    </TableToggle>
  );
}

/** Horizontal hit-rate bars. With `stated`, a tick marks the confidence the model gave on average. */
export function RateBars({ rows }: { rows: { label: string; n: number; won: number; stated?: number }[] }) {
  const reference = rows.some((r) => r.stated !== undefined);
  return (
    <div className="flex flex-col gap-gutter-sm">
      {reference && (
        <p className="flex items-center gap-gutter-md font-label text-label-sm text-dark-on-surface-variant">
          <span className="flex items-center gap-1"><span aria-hidden="true" className="w-3 h-2 rounded-sm bg-dark-primary" />Came in</span>
          <span className="flex items-center gap-1"><span aria-hidden="true" className="w-0.5 h-3 bg-dark-on-surface" />Confidence the model gave</span>
        </p>
      )}
      <ul className="flex flex-col gap-gutter-sm">
        {rows.map((r) => (
          <li key={r.label} className="flex flex-col gap-1" title={`${r.won} of ${r.n} came in${r.stated !== undefined ? `; the model said ${r.stated}% on average` : ''}`}>
            <div className="flex justify-between gap-gutter-sm font-label text-label-sm tabular-nums">
              <span className="text-dark-on-surface truncate">{r.label}</span>
              <span className="text-dark-on-surface-variant shrink-0">
                <span className="text-dark-on-surface">{share(r.won, r.n)}%</span> of {r.n}{r.stated !== undefined && ` · model said ${r.stated}%`}
              </span>
            </div>
            <div className="relative h-2 rounded-full bg-dark-surface-container-high">
              <div className="h-full rounded-full bg-dark-primary" style={{ width: `${share(r.won, r.n)}%` }} />
              {r.stated !== undefined && <span aria-hidden="true" className="absolute -top-0.5 h-3 w-0.5 bg-dark-on-surface" style={{ left: `calc(${r.stated}% - 1px)` }} />}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The bookmakers' probability over time for one market. */
export function MovementLine({ points }: { points: { at: string; implied: number; odds: number }[] }) {
  const [on, setOn] = useState<number | null>(null);
  const time = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const xs = points.map((p) => Date.parse(p.at)), ys = points.map((p) => p.implied);
  const [x0, x1] = [xs[0], xs.at(-1)!];
  const low = Math.max(0, Math.floor(Math.min(...ys) - 3)), high = Math.min(100, Math.ceil(Math.max(...ys) + 3));
  // Positions in percent of the plot.
  const x = (i: number) => (x1 === x0 ? 50 : ((xs[i] - x0) / (x1 - x0)) * 100);
  const y = (i: number) => 100 - ((ys[i] - low) / (high - low)) * 100;
  const active = on ?? points.length - 1;
  const p = points[active];

  function nearest(e: React.PointerEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const at = ((e.clientX - box.left) / box.width) * 100;
    setOn(points.reduce((best, _, i) => (Math.abs(x(i) - at) < Math.abs(x(best) - at) ? i : best), 0));
  }
  return (
    <TableToggle head={['Recorded', 'Bookmakers’ chance', 'Best odds']} rows={points.map((q) => [time(q.at), `${q.implied.toFixed(1)}%`, q.odds.toFixed(2)])}>
      <p className="font-label text-label-sm text-dark-on-surface-variant tabular-nums" aria-live="polite">
        {time(p.at)}: <span className="text-dark-on-surface">{p.implied.toFixed(1)}%</span> · best odds {p.odds.toFixed(2)}
      </p>
      <div className="flex gap-gutter-sm">
        <div aria-hidden="true" className="flex flex-col justify-between h-32 w-9 text-right font-label text-label-sm text-dark-on-surface-variant tabular-nums"><span>{high}%</span><span>{low}%</span></div>
        <div className="relative flex-1 h-32 border-b border-dark-outline touch-none" onPointerMove={nearest} onPointerDown={nearest} onPointerLeave={() => setOn(null)}
          role="img" aria-label={`Bookmakers' chance moved from ${ys[0].toFixed(1)}% to ${ys.at(-1)!.toFixed(1)}%`}>
          <div aria-hidden="true" className="absolute inset-x-0 top-0 border-t border-dark-outline-variant" />
          <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full overflow-visible">
            <polyline points={points.map((_, i) => `${x(i)},${y(i)}`).join(' ')} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" className="text-dark-primary" />
          </svg>
          {on !== null && <div aria-hidden="true" className="absolute top-0 bottom-0 border-l border-dark-on-surface-variant" style={{ left: `${x(active)}%` }} />}
          <span aria-hidden="true" className="absolute w-2 h-2 -ml-1 -mt-1 rounded-full bg-dark-primary ring-2 ring-dark-surface-container" style={{ left: `${x(active)}%`, top: `${y(active)}%` }} />
        </div>
      </div>
      <div aria-hidden="true" className="flex justify-between pl-11 font-label text-label-sm text-dark-on-surface-variant"><span>{time(points[0].at)}</span><span>{time(points.at(-1)!.at)}</span></div>
    </TableToggle>
  );
}
