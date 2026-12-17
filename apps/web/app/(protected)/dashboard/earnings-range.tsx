'use client';

import { useState } from 'react';
import { Icon } from '../../design';

export function EarningsRange({ tenantId, from, to }: { tenantId: string; from: string; to: string }) {
  const [start, setStart] = useState(from);
  const [end, setEnd] = useState(to);
  const invalid = !!start && !!end && end < start;
  return <details>
    <summary><Icon name="calendar" size={17} />Change dates<Icon name="down" size={15} /></summary>
    <form action="/dashboard#earnings" method="get">
      <input type="hidden" name="tenantId" value={tenantId} />
      <label>From<input type="date" name="earningsFrom" value={start} onChange={e => setStart(e.target.value)} required /></label>
      <label>To<input type="date" name="earningsTo" value={end} min={start} onChange={e => setEnd(e.target.value)} required /></label>
      {invalid && <p className="form-error" role="alert">Choose an end date on or after the start date.</p>}
      <button className="secondary-button" type="submit" disabled={invalid}>Apply dates</button>
    </form>
  </details>;
}
