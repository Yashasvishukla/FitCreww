'use client';

import { useEffect, useState } from 'react';
import type { listEvaluationsForUser } from '@fitcrew/db';

type Evaluation = Awaited<ReturnType<typeof listEvaluationsForUser>>[number];

export function ProgressPanel({ tenantId, initial }: { tenantId: string; initial: Evaluation[] }) {
  const photos = initial.slice(-2).flatMap(row => row.photos);
  const weights = initial.flatMap(row => {
    const weight = (row.measurements as { weight?: number } | null)?.weight;
    return typeof weight === 'number' && Number.isFinite(weight) ? [weight] : [];
  });

  return <>
    <WeightTrend weights={weights} />
    {photos.length > 0 && <div className="photo-compare">
      {photos.map(photo => <ProgressPhoto key={photo.id} tenantId={tenantId} photo={photo} />)}
    </div>}
  </>;
}

function WeightTrend({ weights }: { weights: number[] }) {
  const first = weights[0];
  const last = weights.at(-1);
  if (first === undefined || last === undefined) return <p className="muted">No weight recorded yet.</p>;
  if (weights.length === 1) return <p className="muted">Starting weight {first} kg. Add another measurement to see the trend.</p>;

  // Include half a kilogram of headroom and keep at least two kilograms on the scale.
  const low = Math.max(0, Math.floor(Math.min(...weights) - 0.5));
  const high = Math.max(low + 2, Math.ceil(Math.max(...weights) + 0.5));
  const change = Number((last - first).toFixed(2));
  const points = weights.map((weight, index) => {
    const x = index * 600 / (weights.length - 1);
    const y = 140 * (high - weight) / (high - low);
    return x + ',' + y;
  });

  return <div className="weight-trend">
    <div className="trend-caption">
      <strong>{change === 0 ? 'No change' : (change > 0 ? '+' : '') + change + ' kg'}</strong>
      <span>{weights.length} measurements</span>
    </div>
    <div className="trend-plot">
      {[high, (high + low) / 2, low].map(tick => <span key={tick}>{tick}</span>)}
      <svg viewBox="0 0 600 140" preserveAspectRatio="none" role="img"
        aria-label={`Weight in kilograms, oldest to newest: ${weights.join(', ')}`}>
        <polyline fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round"
          vectorEffect="non-scaling-stroke" points={points.join(' ')} />
      </svg>
    </div>
    <div className="trend-caption"><span>First · {first} kg</span><span>Latest · {last} kg</span></div>
  </div>;
}

function ProgressPhoto({ tenantId, photo }: { tenantId: string; photo: Evaluation['photos'][number] }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/media/${photo.mediaAssetId}?tenantId=${encodeURIComponent(tenantId)}`, { signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(result => { if (result?.url && !controller.signal.aborted) setUrl(result.url); })
      .catch(() => undefined);
    return () => controller.abort();
  }, [tenantId, photo.mediaAssetId]);
  return url ? <figure><img src={url} alt="Progress evaluation" /><figcaption>{photo.viewType}</figcaption></figure> : null;
}
