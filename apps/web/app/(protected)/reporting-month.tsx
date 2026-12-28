'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTransition } from 'react';
import { LoadingStatus } from '../loading-ui';
import { Icon } from '../design';

export function ReportingMonth({ period, busy }: { period: { key: string; label: string }; busy: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const current = new Date().toISOString().slice(0, 7);

  function navigate(offset: number) {
    const month = new Date(period.key + '-01T00:00:00Z');
    month.setUTCMonth(month.getUTCMonth() + offset);
    const params = new URLSearchParams(searchParams.toString());
    params.delete('page');
    params.set('month', offset ? month.toISOString().slice(0, 7) : current);
    startTransition(() => router.push(pathname + '?' + params.toString(), { scroll: false }));
  }

  return <div className="money-period-controls" role="group" aria-label="Change reporting month">
    <div className="month-switcher">
      <button type="button" className="month-switcher-button" disabled={busy || pending} onClick={() => navigate(-1)} aria-label="View previous month">
        <Icon name="right" size={19} />
      </button>
      <span className="month-switcher-label" aria-live="polite">{period.label}</span>
      <button type="button" className="month-switcher-button" disabled={busy || pending} onClick={() => navigate(1)} aria-label="View next month">
        <Icon name="right" size={19} />
      </button>
    </div>
    {period.key !== current && <button type="button" className="month-current-button" disabled={busy || pending} onClick={() => navigate(0)}>This month</button>}
    <LoadingStatus className="month-loading-status">{pending ? 'Loading month…' : null}</LoadingStatus>
  </div>;
}
