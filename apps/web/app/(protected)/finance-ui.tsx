'use client';

import { useCallback, useRef, useState, useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';

const wholeInr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const dateFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

function minorUnits(value: string) {
  const [whole, fraction = ''] = value.replace(/^-/, '').split('.');
  const minor = BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, '0'));
  return value.startsWith('-') ? -minor : minor;
}

export function sumAmounts(values: string[]) {
  const total = values.reduce((sum, value) => sum + minorUnits(value), 0n);
  const absolute = total < 0n ? -total : total;
  return `${total < 0n ? '-' : ''}${absolute / 100n}.${String(absolute % 100n).padStart(2, '0')}`;
}

export function rupees(value: string) {
  const minor = minorUnits(value);
  const absolute = minor < 0n ? -minor : minor;
  const fraction = absolute % 100n;
  return `${minor < 0n ? '−' : ''}${wholeInr.format(absolute / 100n)}${fraction ? `.${String(fraction).padStart(2, '0')}` : ''}`;
}

export const financeDate = (value: string) => dateFormat.format(new Date(value));
export const dateRange = (start: string, end: string) => dateFormat.formatRange(new Date(start), new Date(end));
export const referencePattern = '[A-Za-z0-9_\\x2f\\x2d]{6,64}';
export const referenceHint = 'Use 6–64 letters, numbers, slashes, underscores or hyphens.';

export async function financeRequest<T>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PATCH'; body?: object | FormData } = {},
): Promise<T> {
  const { method = 'GET', body } = options;
  const multipart = body instanceof FormData;
  const response = await fetch(path, {
    method, cache: 'no-store', signal: AbortSignal.timeout(25_000),
    headers: body && !multipart ? { 'content-type': 'application/json' } : undefined,
    body: multipart ? body : body ? JSON.stringify(body) : undefined,
  }).catch(() => { throw new Error('FitCrew did not receive a response. Refresh to check the latest status before trying again.'); });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    throw new Error(response.status === 401
      ? 'Your session expired. Reload this page to sign in again.'
      : result?.error ?? 'FitCrew could not complete this request. Refresh to check the latest status.');
  }
  return result;
}

type Feedback = { key: string; message: string; type: 'status' | 'error' };
export const status = (message: string) => ({ message, type: 'status' as const });

export function useFinanceAction() {
  const router = useRouter();
  const running = useRef(false);
  const [action, setAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const refresh = useCallback(() => startRefresh(() => router.refresh()), [router]);

  async function run(key: string, operation: () => Promise<Omit<Feedback, 'key'> | void>) {
    if (running.current || refreshing) return;
    running.current = true;
    setAction(key);
    setFeedback(null);
    try {
      const result = await operation();
      if (result) setFeedback({ key, ...result });
    } catch (error) {
      setFeedback({ key, type: 'error', message: error instanceof Error ? error.message : 'This action could not be completed.' });
    } finally {
      running.current = false;
      setAction(null);
    }
  }

  return { action, feedback, busy: action !== null || refreshing, refreshing, run, refresh, clear: () => setFeedback(null) };
}

export function FinanceFeedback({ feedback, name }: { feedback: Feedback | null; name: string }) {
  if (feedback?.key !== name) return null;
  return <p className="finance-notice" data-kind={feedback.type} role={feedback.type === 'error' ? 'alert' : 'status'}>
    {feedback.message}
  </p>;
}

export function FinanceSummary({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return <section className="finance-panel finance-overview" aria-label={label}>
    <div className="finance-hero"><span>{label}</span><strong>{value}</strong></div>
    <dl className="finance-stats">{children}</dl>
  </section>;
}

export function FinanceRow({ title, subtitle, amount, badge, tone, children }: {
  title: string;
  subtitle?: string;
  amount: string;
  badge?: string;
  tone?: 'green' | 'amber' | 'gray';
  children: ReactNode;
}) {
  return <details className="finance-list-row">
    <summary>
      <span className="finance-row-name"><strong>{title}</strong>{subtitle && <small>{subtitle}</small>}</span>
      <span className="finance-row-value"><strong>{amount}</strong>{badge && <small data-tone={tone}>{badge}</small>}</span>
    </summary>
    <div className="finance-row-detail">{children}</div>
  </details>;
}
