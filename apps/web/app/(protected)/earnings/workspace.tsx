'use client';

import { PendingButton } from '../../loading-ui';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import type { getEarningsForUser, previewSettlementForUser } from '@fitcrew/db';
import { ReportingMonth } from '../reporting-month';
import {
  dateRange, financeDate, FinanceFeedback, financeRequest, FinanceRow, FinanceSummary,
  referenceHint, referencePattern, rupees, status, sumAmounts, useFinanceAction,
} from '../finance-ui';

type Data = Awaited<ReturnType<typeof getEarningsForUser>>;
type Transfer = Data['settlements'][number];
type DraftInput = { coachPartyId: string; periodStart: string; periodEnd: string; method: string };
type Review = { draft: DraftInput; quote: Awaited<ReturnType<typeof previewSettlementForUser>> };
const methodNames: Record<string, string> = { upi: 'UPI', qr: 'QR', phone: 'Phone', other: 'Other' };

export function EarningsWorkspace({ tenantId, initial, initialCoachPartyId }: {
  tenantId: string;
  initial: Data;
  initialCoachPartyId?: string;
}) {
  const finance = useFinanceAction();
  const [coachId, setCoachId] = useState(initialCoachPartyId ?? '');
  const [review, setReview] = useState<Review | null>(null);
  const [draftValues, setDraftValues] = useState<DraftInput | null>(null);
  const [preparedId, setPreparedId] = useState<string>();
  const [activeTransfer, setActiveTransfer] = useState<string>();
  const [historyLimit, setHistoryLimit] = useState(6);
  const [earningsLimit, setEarningsLimit] = useState(8);
  const [payoutFilter, setPayoutFilter] = useState('');
  const ready = initial.payables.filter((row) => row.settleable);
  const selected = ready.find((row) => row.coachPartyId === coachId) ?? (coachId === '' && ready.length === 1 ? ready[0] : null);
  const drafts = initial.settlements.filter((row) => row.status === 'draft');
  const paid = initial.settlements.filter((row) => row.status === 'paid');
  const inMonth = (date: string | null) => date && date >= initial.reportingPeriod.start && date < initial.reportingPeriod.end;
  const paidThisMonth = sumAmounts(paid.filter((row) => inMonth(row.paidAt)).map((row) => row.totalAmount));
  const eligibleTotal = sumAmounts(ready.map((row) => row.amount));
  const earned = sumAmounts(initial.accruals.map((row) => row.net));
  const unpaid = sumAmounts(initial.accruals.filter((row) => row.payoutStatus !== 'paid').map((row) => row.net));
  const visibleAccruals = payoutFilter ? initial.accruals.filter((row) => row.settlementId === payoutFilter) : initial.accruals;

  function reviewPayout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const values = new FormData(event.currentTarget);
    const draft = {
      coachPartyId: selected.coachPartyId,
      periodStart: String(values.get('periodStart') ?? selected.periodStart ?? ''),
      periodEnd: String(values.get('periodEnd') ?? selected.periodEnd ?? ''),
      method: String(values.get('method')),
    };
    void finance.run('prepare', async () => {
      setDraftValues(draft);
      const search = new URLSearchParams({ tenantId, coachPartyId: draft.coachPartyId, periodStart: draft.periodStart, periodEnd: draft.periodEnd });
      const quote = await financeRequest<Review['quote']>(`/api/settlements?${search}`);
      setReview({ draft, quote });
    });
  }

  function preparePayout() {
    if (!review) return;
    void finance.run('prepare', async () => {
      try {
        const result = await financeRequest<{ id: string }>('/api/settlements', {
          method: 'POST', body: { tenantId, ...review.draft, review: review.quote.review },
        });
        setPreparedId(result.id);
        setActiveTransfer(result.id);
        setReview(null);
        setDraftValues(null);
        return status('Payout prepared. Open it below to review the transfer details.');
      } catch (error) {
        setReview(null);
        throw error;
      } finally {
        finance.refresh();
      }
    });
  }

  const transferFeedback = finance.feedback?.key.startsWith('transfer-') ? finance.feedback : null;

  function recordTransfer(event: FormEvent<HTMLFormElement>, transfer: Transfer) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void finance.run('transfer-' + transfer.id, async () => {
      try {
        await financeRequest('/api/settlements', { method: 'PATCH', body: {
          tenantId, settlementId: transfer.id, utr: form.get('utr'), transferSent: form.get('sent') === 'on',
        } });
        setActiveTransfer(undefined);
        return status(`Payout to ${transfer.coachName} recorded. The payslip is available in payout history.`);
      } finally {
        finance.refresh();
      }
    });
  }

  return <div className="finance-hub">
    <header className="page-title">
      <h1>Earnings</h1>
      <ReportingMonth period={initial.reportingPeriod} busy={finance.busy} />
    </header>

    <FinanceSummary label={initial.owner ? `Ready to pay through ${initial.reportingPeriod.label}` : 'Net earnings this month'}
      value={rupees(initial.owner ? eligibleTotal : earned)}>
      <div><dt>Paid this month</dt><dd>{rupees(paidThisMonth)}</dd></div>
      {initial.owner ? <>
        <div><dt>Coaches ready</dt><dd>{ready.length}</dd></div>
        <div><dt>Transfers to record</dt><dd>{drafts.length}</dd></div>
      </> : <>
        <div><dt>Month’s earnings awaiting payout</dt><dd>{rupees(unpaid)}</dd></div>
        <div><dt>Commission this month</dt><dd>{rupees(sumAmounts(initial.accruals.map((row) => row.commission)))}</dd></div>
      </>}
    </FinanceSummary>

    {initial.owner && <section className="finance-panel" id="prepare-payout">
      <h2>Prepare a payout</h2>
      <FinanceFeedback feedback={finance.feedback} name="prepare" />
      {preparedId && drafts.some((row) => row.id === preparedId) && <a href={`#transfer-${preparedId}`}>Go to prepared payout</a>}
      {ready.length ? <>
        {review && selected ? <div className="finance-controls">
          <dl className="finance-detail-grid">
            <div><dt>Coach</dt><dd>{selected.coachName}</dd></div>
            <div><dt>Earnings period</dt><dd>{dateRange(review.draft.periodStart, review.draft.periodEnd)}</dd></div>
            <div><dt>Transfer method</dt><dd>{methodNames[review.draft.method]}</dd></div>
            <div><dt>Amount to send</dt><dd>{rupees(review.quote.net)}</dd></div>
            <div><dt>Gross earnings</dt><dd>{rupees(review.quote.gross)}</dd></div>
            <div><dt>Commission</dt><dd>{rupees(review.quote.commission)}</dd></div>
          </dl>
          <p className="muted">Includes {review.quote.accrualCount} {review.quote.accrualCount === 1 ? 'earning or adjustment' : 'earnings and adjustments'}. Prepare the payout before sending the transfer.</p>
          <div className="finance-actions">
            <PendingButton className="primary-button" type="button" disabled={finance.busy} onClick={preparePayout} pending={finance.action === 'prepare'} pendingLabel="Preparing…">{`Prepare ${rupees(review.quote.net)} payout`}</PendingButton>
            <button className="secondary-button" type="button" disabled={finance.busy} onClick={() => setReview(null)}>Edit details</button>
          </div>
        </div> : <form className="finance-controls" onSubmit={reviewPayout}>
          <label>Coach
            <select required value={selected?.coachPartyId ?? ''} disabled={finance.busy} onChange={(event) => {
              setCoachId(event.target.value);
              setDraftValues(null);
              finance.clear();
            }}>
              <option value="">Choose a coach</option>
              {ready.map((row) => <option key={row.coachPartyId} value={row.coachPartyId}>{row.coachName}</option>)}
            </select>
          </label>
          {selected && <div className="finance-controls" key={selected.coachPartyId}>
            <label>Transfer method<select name="method" defaultValue={draftValues?.method ?? 'upi'} disabled={finance.busy}>
              {Object.entries(methodNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </select></label>
            {selected.periodStart && selected.periodEnd && <p className="muted">Default earnings period {dateRange(selected.periodStart, selected.periodEnd)}</p>}
            <details className="finance-subsection" open={draftValues && (draftValues.periodStart !== selected.periodStart || draftValues.periodEnd !== selected.periodEnd) ? true : undefined}>
              <summary>Change dates</summary>
              <div className="finance-detail-grid">
                <label>From<input name="periodStart" type="date" defaultValue={draftValues?.periodStart ?? selected.periodStart ?? ''} disabled={finance.busy} /></label>
                <label>Through<input name="periodEnd" type="date" defaultValue={draftValues?.periodEnd ?? selected.periodEnd ?? ''} disabled={finance.busy} /></label>
              </div>
            </details>
            <PendingButton className="primary-button" disabled={finance.busy} pending={finance.action === 'prepare'} pendingLabel="Checking earnings…">Review payout</PendingButton>
          </div>}
        </form>}
        {initialCoachPartyId && coachId === initialCoachPartyId && !selected && <p className="muted">This coach has no payout ready for the selected month.</p>}
      </> : <p className="muted">No coaches have a positive unpaid balance through this month.</p>}
    </section>}

    {(drafts.length > 0 || transferFeedback) && <section className="finance-panel" id="transfers">
      <h2>{initial.owner ? 'Transfers to record' : 'Payouts in progress'}</h2>
      {transferFeedback && <FinanceFeedback feedback={transferFeedback} name={transferFeedback.key} />}
      {initial.owner && drafts.length > 0 && <p className="muted">Send the transfer from your bank or payment app, then record its reference here.</p>}
      <div className="finance-list">
        {drafts.map((row) => <div id={`transfer-${row.id}`} key={row.id}>
          <details className="finance-list-row" open={activeTransfer === row.id || undefined}>
            <summary>
              <span className="finance-row-name"><strong>{row.coachName}</strong><small>{dateRange(row.periodStart, row.periodEnd)}</small></span>
              <span className="finance-row-value"><strong>{rupees(row.totalAmount)}</strong><small data-tone="amber">
                {row.payoutStatus === 'pending' ? 'Awaiting transfer' : 'Needs review'}
              </small></span>
            </summary>
            <div className="finance-row-detail">
              <dl className="finance-detail-grid">
                <div><dt>Method</dt><dd>{methodNames[row.method ?? ''] ?? '—'}</dd></div>
                <div><dt>Earnings and adjustments</dt><dd>{row.accrualCount}</dd></div>
                {row.payoutHandle && <div><dt>Saved recipient details</dt><dd>{row.payoutHandle}</dd></div>}
              </dl>
              {initial.owner && row.payoutStatus === 'pending' && <form className="finance-controls" onSubmit={(event) => recordTransfer(event, row)}>
                {!row.payoutHandle && <p className="muted">Verify the destination directly with {row.coachName} before sending.</p>}
                <label>Transfer reference (UTR)<input name="utr" required pattern={referencePattern} maxLength={64} title={referenceHint}
                  autoComplete="off" autoCapitalize="characters" disabled={finance.busy} /></label>
                <label className="finance-check"><input name="sent" type="checkbox" required disabled={finance.busy} />
                  I sent {rupees(row.totalAmount)} to {row.coachName}.</label>
                <PendingButton className="primary-button" disabled={finance.busy} pending={finance.action === 'transfer-' + row.id} pendingLabel="Recording…">Record transfer and issue payslip</PendingButton>
              </form>}
              {initial.owner && row.payoutStatus !== 'pending' && <p className="finance-notice">Check the existing transfer with your workspace administrator before paying again.</p>}
            </div>
          </details>
        </div>)}
      </div>
    </section>}

    <section className="finance-panel finance-activity">
      <h2>Payout history</h2>
      {paid.length ? <div className="finance-list">
        {paid.slice(0, historyLimit).map((row) => <FinanceRow key={row.id} title={initial.owner ? row.coachName : 'Coach payout'}
          subtitle={row.paidAt ? `Paid ${financeDate(row.paidAt)}` : dateRange(row.periodStart, row.periodEnd)}
          amount={rupees(row.totalAmount)} badge="Paid" tone="green">
          <dl className="finance-detail-grid">
            <div><dt>Earnings period</dt><dd>{dateRange(row.periodStart, row.periodEnd)}</dd></div>
            <div><dt>Gross earnings</dt><dd>{rupees(row.grossRevenue)}</dd></div>
            <div><dt>Commission</dt><dd>{rupees(row.commissionAmount)}</dd></div>
            {row.utr && <div><dt>Transfer reference</dt><dd>{row.utr}</dd></div>}
          </dl>
          <div className="finance-actions">
            {row.payslipMediaAssetId && <Link className="secondary-button" href={`/api/payslips/${row.payslipMediaAssetId}?${new URLSearchParams({ tenantId })}`}
              target="_blank" rel="noopener noreferrer">Open payslip</Link>}
            {initial.accruals.some((accrual) => accrual.settlementId === row.id) &&
              <a href="#accrual-traceability" onClick={() => { setPayoutFilter(row.id); setEarningsLimit(8); }}>View linked earnings this month</a>}
          </div>
        </FinanceRow>)}
      </div> : <p className="muted">No payouts recorded for this period.</p>}
      {paid.length > historyLimit && <button type="button" className="secondary-button" onClick={() => setHistoryLimit(historyLimit + 6)}>Show more payouts</button>}
    </section>

    <section className="finance-panel finance-activity" id="accrual-traceability">
      <div className="finance-section-heading">
        <h2>Earnings activity</h2>
        {payoutFilter && <button className="secondary-button" type="button" onClick={() => { setPayoutFilter(''); setEarningsLimit(8); }}>Show all earnings</button>}
      </div>
      <div className="finance-list">
        {visibleAccruals.slice(0, earningsLimit).map((row) => <FinanceRow key={row.id} title={row.clientName}
          subtitle={`${row.kind === 'correction' ? 'Refund adjustment' : initial.owner ? row.coachName : 'Client payment'} · ${financeDate(row.createdAt)}`}
          amount={rupees(row.net)} badge={row.payoutStatus === 'paid' ? 'Paid out' : row.payoutStatus === 'draft' ? 'In a payout' : 'Unpaid'}
          tone={row.payoutStatus === 'paid' ? 'green' : 'gray'}>
          <dl className="finance-detail-grid">
            <div><dt>Gross</dt><dd>{rupees(row.gross)}</dd></div>
            <div><dt>Commission</dt><dd>{rupees(row.commission)}</dd></div>
            <div><dt>Net earnings</dt><dd>{rupees(row.net)}</dd></div>
          </dl>
        </FinanceRow>)}
        {!visibleAccruals.length && <p className="muted">No confirmed earnings for this month.</p>}
      </div>
      {visibleAccruals.length > earningsLimit && <button type="button" className="secondary-button" onClick={() => setEarningsLimit(earningsLimit + 8)}>Show more earnings</button>}
    </section>
  </div>;
}
