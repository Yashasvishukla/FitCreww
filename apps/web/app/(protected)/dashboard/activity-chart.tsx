'use client';

import { useState } from 'react';

type Day = { date: string; count: number };
const label = (day: Day) => new Date(day.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function ActivityChart({ days }: { days: Day[] }) {
  const [duration, setDuration] = useState(14);
  const [hover, setHover] = useState<number | null>(null);
  const visible = days.slice(-duration);
  const total = visible.reduce((sum, day) => sum + day.count, 0);
  const step = Math.max(1, Math.ceil(Math.max(...visible.map(day => day.count)) / 4));
  const last = visible.length - 1;
  const points = visible.map((day, i) => ({ x: 100 * i / last, y: 100 - day.count * 25 / step }));
  // Keep the line inside the observed range between each pair of days.
  const path = points.map(({ x, y }, i) => {
    const prior = points[i - 1];
    if (!prior) return `M0 ${y}`;
    const offset = (x - prior.x) * 0.38;
    return `C${prior.x + offset} ${prior.y} ${x - offset} ${y} ${x} ${y}`;
  }).join(' ');
  const index = hover ?? last;
  const selected = visible[index]!;
  const point = points[index]!;
  const description = `${label(selected)} · ${selected.count} session${selected.count === 1 ? '' : 's'}`;

  return <section className="summary-panel activity-panel" aria-label="Training activity">
    <div className="panel-title">
      <h2>Training activity</h2>
      <div className="period-choice" role="group" aria-label="Range in days">
        {[7, 14, 30].map(range => <button type="button" key={range} aria-pressed={duration === range}
          aria-label={`Last ${range} days`} onClick={() => { setDuration(range); setHover(null); }}>{range}D</button>)}
      </div>
    </div>
    {total ? <>
      <p className="chart-total"><strong>{total}</strong> {total === 1 ? 'session' : 'sessions'} in the last {duration} days</p>
      <div className="plot" onPointerLeave={() => setHover(null)}
        onPointerMove={event => {
          const rect = event.currentTarget.getBoundingClientRect();
          const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
          setHover(Math.round(ratio * last));
        }}>
        {[4, 3, 2, 1, 0].map(n => <div className="plot-rule" key={n} style={{ bottom: n * 25 + '%' }}><span>{n * step}</span></div>)}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id="activity-fill" x2="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".23" /><stop offset="1" stopColor="currentColor" stopOpacity=".015" />
          </linearGradient></defs>
          <path d={path + ' L100 100 H0 Z'} fill="url(#activity-fill)" />
          <path d={path} stroke="currentColor" strokeWidth="3" strokeLinecap="round" fill="none" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="plot-point" style={{ top: point.y + '%', left: point.x + '%' }} />
        {hover !== null && <span className="plot-tooltip" style={{ left: `clamp(4rem, ${point.x}%, 100% - 4rem)`, top: point.y + '%' }}>{description}</span>}
        <input type="range" min={0} max={last} value={index} aria-label="Explore daily sessions"
          aria-valuetext={description} onFocus={() => setHover(index)} onBlur={() => setHover(null)}
          onChange={e => setHover(Number(e.target.value))} />
        <div className="plot-dates" aria-hidden="true">
          {Array.from({ length: 7 }, (_, i) => {
            const slot = Math.round(last * i / 6);
            return <span key={i} style={{ left: points[slot]!.x + '%' }}>{label(visible[slot]!)}</span>;
          })}
        </div>
      </div>
    </> : <p className="blank-message">No sessions logged in the last {duration} days.</p>}
  </section>;
}
