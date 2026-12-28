'use client';

import { PendingButton } from '../../loading-ui';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import type { getMoneyWorkspaceForUser } from '@fitcrew/db';
import { ReportingMonth } from '../reporting-month';
import {
  dateRange, financeDate, FinanceFeedback, financeRequest, FinanceRow, FinanceSummary,
  referenceHint, referencePattern, rupees, status, useFinanceAction,
} from '../finance-ui';
import { openCheckout } from './checkout';

type Data = Pick<Awaited<ReturnType<typeof getMoneyWorkspaceForUser>>,
  'ownerAccess' | 'collected' | 'refunded' | 'reportingPeriod' | 'payments' | 'collectionsDue' | 'organizations' | 'refundCoachClawbackRate' | 'activity'>;
type Payment = Data['payments'][number];
type CheckoutMode = 'test' | 'live' | 'mock' | 'unavailable';
const purposeLabel = {
  client_subscription: 'Client payment', org_agreement: 'Organization payment',
  coach_payout: 'Coach payout', correction: 'Refund',
};
const isOnline = (payment: Payment) => payment.method === 'razorpay' || payment.gatewayProvider === 'razorpay';

export function MoneyWorkspace({ tenantId, initial, checkoutMode }: { tenantId: string; initial: Data; checkoutMode: CheckoutMode }) {
  const finance = useFinanceAction();
  const { refresh } = finance;
  const [clientId, setClientId] = useState('');
  const [organizationId, setOrganizationId] = useState('');
  const [awaiting, setAwaiting] = useState<{ key: string; paymentId: string } | null>(null);
  const [collected, setCollected] = useState<string | null>(null);
  const upcoming = initial.collectionsDue.filter((row) => row.paymentStatus !== 'confirmed');
  const selected = upcoming.find((row) => row.id === clientId) ?? (clientId === '' && upcoming.length === 1 ? upcoming[0] : null);
  const organizations = initial.organizations.filter((row) => !row.payment || (row.payment.status === 'pending' && row.payment.method === 'razorpay'));
  const organization = organizations.find((row) => row.id === organizationId);
  const latestStatus = awaiting && (
    initial.payments.find((row) => row.id === awaiting.paymentId)?.status ??
    initial.collectionsDue.find((row) => row.paymentId === awaiting.paymentId)?.paymentStatus ??
    initial.organizations.find((row) => row.payment?.id === awaiting.paymentId)?.payment?.status
  );
  const verifying = latestStatus === 'confirmed' || latestStatus === 'reversed' ? null : awaiting;
  const verificationId = verifying?.paymentId;

  useEffect(() => {
    if (!verificationId) return;
    const timers = [2500, 6500, 12500].map((delay) => window.setTimeout(refresh, delay));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [refresh, verificationId]);

  function activityHref(page: number) {
    const params = new URLSearchParams({ tenantId, month: initial.reportingPeriod.key, page: String(page) });
    if (initial.activity.query) params.set('q', initial.activity.query);
    if (initial.activity.status !== 'all') params.set('status', initial.activity.status);
    return `/money?${params}#payment-activity`;
  }

  async function checkout(key: string, selection: Parameters<typeof openCheckout>[2], name: string) {
    if (checkoutMode === 'unavailable') return;
    await finance.run(key, async () => {
      try {
        const result = await openCheckout(tenantId, checkoutMode, selection, (paymentId) => setAwaiting({ key, paymentId }));
        if (result.state === 'closed') return status('Checkout closed. Resume it here when you’re ready.');
        if (result.state === 'pending') return;
        setAwaiting(null);
        setCollected(result.paymentId);
        if (key === 'organization') setOrganizationId('');
        return status(`${checkoutMode === 'live' ? 'Payment' : 'Test payment'} confirmed for ${name}.`);
      } finally {
        refresh();
      }
    });
  }

  function updatePayment(event: FormEvent<HTMLFormElement>, payment: Payment, action: 'confirm' | 'reverse') {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const utr = String(form.get('utr') ?? '').trim();
    const proof = form.get('proof');
    void finance.run(payment.id, async () => {
      let proofMediaAssetId: string | undefined;
      if (proof instanceof File && proof.size) {
        if (proof.size > 10 * 1024 * 1024) throw new Error('Use a proof image up to 10 MB.');
        const upload = new FormData();
        upload.set('tenantId', tenantId);
        upload.set('paymentId', payment.id);
        upload.set('proof', proof);
        const result = await financeRequest<{ mediaAssetId: string }>('/api/money/proof', { method: 'POST', body: upload });
        proofMediaAssetId = result.mediaAssetId;
      }
      if (!utr && !proofMediaAssetId) throw new Error('Enter the reference or attach payment proof.');
      try {
        await financeRequest('/api/money', { method: 'PATCH', body: {
          tenantId, paymentId: payment.id, utr: utr || undefined, proofMediaAssetId,
          ...(action === 'reverse' ? { action, method: form.get('method') } : {}),
        } });
        return status(action === 'reverse' ? 'Refund recorded in FitCrew.' : 'Payment confirmed.');
      } finally {
        refresh();
      }
    });
  }

  function checkoutFeedback(key: string) {
    return <>
      <FinanceFeedback feedback={finance.feedback} name={key} />
      {awaiting?.key === key && <p className="finance-notice" role="status">
        {verifying ? 'Payment submitted. Check the status below before trying to pay again.' :
          latestStatus === 'reversed' ? 'This payment has been refunded.' : 'Payment confirmed.'}
      </p>}
    </>;
  }

  return <div className="finance-hub">
    <header className="page-title">
      <h1>Payments</h1>
      <ReportingMonth period={initial.reportingPeriod} busy={finance.busy} />
    </header>
    <FinanceSummary label="Collected this month" value={rupees(initial.collected)}>
      <div><dt>Ready to collect</dt><dd>{upcoming.filter((row) => row.canCollect && row.paymentStatus === 'unpaid').length}</dd></div>
      <div><dt>Open checkouts</dt><dd>{upcoming.filter((row) => row.canCollect && row.paymentStatus === 'pending').length}</dd></div>
      {initial.ownerAccess && <div><dt>Refunded this month</dt><dd>{rupees(initial.refunded)}</dd></div>}
    </FinanceSummary>

    <section className="finance-panel" id="collection">
      <h2>Collect a client payment</h2>
      {checkoutMode === 'unavailable' && <p className="finance-notice">Online checkout is unavailable. Ask your workspace administrator to check the Razorpay setup.</p>}
      {(checkoutMode === 'mock' || checkoutMode === 'test') && <p className="finance-notice">Test checkout · no money moves</p>}
      {checkoutFeedback('client')}
      {upcoming.length ? <form className="finance-controls" onSubmit={(event) => {
        event.preventDefault();
        if (!selected?.canCollect || finance.busy || verifying?.key === 'client' || (collected && collected === selected.paymentId)) return;
        void checkout('client', { kind: 'client', subscriptionId: selected.id, installmentNumber: selected.installmentNumber, amount: selected.price }, selected.clientName);
      }}>
        <label>Client and installment
          <select required value={selected?.id ?? ''} disabled={finance.busy} onChange={(event) => {
            setClientId(event.target.value);
            finance.clear();
          }}>
            <option value="">Choose a client</option>
            {upcoming.map((row) => <option key={row.id} value={row.id}>
              {row.clientName}{row.coachName ? ` · ${row.coachName}` : ''} · {rupees(row.price)}
              {row.paymentStatus === 'pending' ? ' · Pending' : ''}
            </option>)}
          </select>
        </label>
        {selected && <>
          <dl className="finance-detail-grid">
            <div><dt>{selected.billingCadence === 'monthly' ? `Installment ${selected.installmentNumber} of ${selected.installmentCount}` : 'Full package'}</dt>
              <dd>{dateRange(selected.billingPeriodStart, selected.billingPeriodEnd)}</dd></div>
            <div><dt>Amount</dt><dd>{rupees(selected.price)}</dd></div>
          </dl>
          {!selected.canCollect && <p className="muted">{selected.paymentStatus === 'pending'
            ? 'This payment is awaiting manual reconciliation.' : 'Check earlier installments or choose the month when collection opens.'}</p>}
          {selected.canCollect && <PendingButton className="primary-button" disabled={finance.busy || checkoutMode === 'unavailable' || verifying?.key === 'client' || (collected !== null && collected === selected.paymentId)} pending={finance.action === 'client'} pendingLabel="Processing…">{selected.paymentStatus === 'pending'
              ? `Resume ${rupees(selected.price)} checkout` : `Continue to Razorpay · ${rupees(selected.price)}`}</PendingButton>}
        </>}
      </form> : <p className="muted">{initial.collectionsDue.length ? 'All installments scheduled this month are paid.' : 'No installments are scheduled for this month.'}</p>}
    </section>

    <section className="finance-panel finance-activity" aria-labelledby="payment-activity">
      <div className="finance-section-heading">
        <h2 id="payment-activity">Payment activity</h2>
        <PendingButton type="button" className="secondary-button" disabled={finance.busy} onClick={refresh} pending={finance.refreshing} pendingLabel="Refreshing…">Refresh status</PendingButton>
      </div>
      <form className="finance-toolbar" action="/money#payment-activity">
        <input type="hidden" name="tenantId" value={tenantId} />
        <input type="hidden" name="month" value={initial.reportingPeriod.key} />
        <label className="sr-only" htmlFor="payment-search">Search payments</label>
        <input id="payment-search" name="q" type="search" maxLength={80} defaultValue={initial.activity.query}
          placeholder={initial.ownerAccess ? 'Name or reference' : 'Search by name'} />
        <label className="sr-only" htmlFor="payment-status">Payment status</label>
        <select id="payment-status" name="status" defaultValue={initial.activity.status}>
          <option value="all">All statuses</option><option value="pending">Pending</option>
          <option value="confirmed">Confirmed</option><option value="reversed">Refunded</option>
        </select>
        <button className="secondary-button" disabled={finance.busy}>Apply</button>
      </form>
      <div className="finance-list">
        {initial.payments.map((payment) => <FinanceRow key={payment.id}
          title={payment.purpose === 'coach_payout' ? payment.coachName ?? payment.clientName : payment.clientName}
          subtitle={`${purposeLabel[payment.purpose]} · ${financeDate(payment.confirmedAt ?? payment.createdAt)}`}
          amount={rupees(payment.purpose === 'correction' ? '-' + payment.amount : payment.amount)}
          badge={payment.status === 'pending' ? 'Pending' : payment.status === 'reversed' ? 'Refunded' : 'Confirmed'}
          tone={payment.status === 'confirmed' ? 'green' : payment.status === 'pending' ? 'amber' : 'gray'}>
          <dl className="finance-detail-grid">
            <div><dt>Method</dt><dd>{isOnline(payment) ? 'Razorpay' : payment.method.toUpperCase()}</dd></div>
            {payment.coachName && <div><dt>Coach</dt><dd>{payment.coachName}</dd></div>}
            {payment.utr && <div><dt>Reference</dt><dd>{payment.utr}</dd></div>}
            {payment.hasProof && <div><dt>Evidence</dt><dd>Proof attached</dd></div>}
            {payment.installmentNumber && <div><dt>Installment {payment.installmentNumber}</dt><dd>{payment.billingPeriodStart && payment.billingPeriodEnd
              ? dateRange(payment.billingPeriodStart, payment.billingPeriodEnd) : 'Subscription payment'}</dd></div>}
            {payment.accrual && <div><dt>Coach share</dt><dd>{rupees(payment.accrual.coachPayableAmount)}</dd></div>}
            {payment.accrual && <div><dt>Owner commission</dt><dd>{rupees(payment.accrual.commissionAmount)}</dd></div>}
          </dl>
          {payment.status === 'pending' && payment.purpose === 'coach_payout' &&
            <Link href={`/earnings?${new URLSearchParams({ tenantId, month: initial.reportingPeriod.key })}#transfers`}>Review payout in Earnings</Link>}
          {payment.status === 'pending' && isOnline(payment) &&
            <p className="muted">Razorpay verifies this payment after checkout. If checkout was closed, resume it in the installment’s scheduled month.</p>}
          <FinanceFeedback feedback={finance.feedback} name={payment.id} />
          {initial.ownerAccess && payment.status === 'pending' && payment.purpose !== 'coach_payout' && !isOnline(payment) &&
            <form className="finance-controls" onSubmit={(event) => updatePayment(event, payment, 'confirm')}>
              <label>Bank reference (UTR)<input name="utr" pattern={referencePattern} maxLength={64} title={referenceHint} /></label>
              <label>Or attach proof<input name="proof" type="file" accept="image/jpeg,image/png,image/webp" /></label>
              <PendingButton className="secondary-button" disabled={finance.busy} pending={finance.action === payment.id} pendingLabel="Confirming…">Confirm received payment</PendingButton>
            </form>}
          {initial.ownerAccess && payment.status === 'confirmed' && payment.purpose === 'client_subscription' &&
            <details className="finance-subsection">
              <summary>Record a refund</summary>
              <form className="finance-controls" onSubmit={(event) => updatePayment(event, payment, 'reverse')}>
                <p className="muted">{payment.gatewayRefund
                  ? `Refund ${rupees(payment.amount)} in Razorpay, then enter the refund ID so FitCrew can verify it.`
                  : `Send the ${rupees(payment.amount)} refund first, then enter the transfer reference.`}</p>
                {payment.gatewayRefund ? <input type="hidden" name="method" value="razorpay" /> :
                  <label>Refund method<select name="method"><option value="upi">UPI</option><option value="other">Other</option></select></label>}
                <label>{payment.gatewayRefund ? 'Razorpay refund ID' : 'Refund reference'}
                  <input name="utr" required pattern={payment.gatewayRefund ? 'rfnd_[A-Za-z0-9]+' : referencePattern}
                    maxLength={64} title={payment.gatewayRefund ? 'Enter the ID beginning with rfnd_.' : referenceHint} />
                </label>
                <PendingButton className="secondary-button" disabled={finance.busy} pending={finance.action === payment.id} pendingLabel="Recording…">{`Record ${rupees(payment.amount)} refund`}</PendingButton>
              </form>
            </details>}
        </FinanceRow>)}
        {!initial.payments.length && <p className="muted">{initial.activity.query || initial.activity.status !== 'all' ? 'No payments match these filters.' : 'No payment activity on this page.'}</p>}
      </div>
      {(initial.activity.page > 1 || initial.activity.hasMore) && <nav className="finance-actions" aria-label="Payment activity pages">
        {initial.activity.page > 1 && <Link className="secondary-button" href={activityHref(initial.activity.page - 1)}>Previous</Link>}
        <span>Page {initial.activity.page}</span>
        {initial.activity.hasMore && <Link className="secondary-button" href={activityHref(initial.activity.page + 1)}>Next</Link>}
      </nav>}
    </section>

    {initial.ownerAccess && <details className="finance-panel finance-options">
      <summary>Organization payments and refund settings</summary>
      <div className="finance-options-grid">
        <section>
          <h2>Organization payment</h2>
          {checkoutFeedback('organization')}
          {organizations.length ? <form key={organizationId} className="finance-controls" onSubmit={(event) => {
            event.preventDefault();
            if (!organization || finance.busy || verifying?.key === 'organization') return;
            const form = new FormData(event.currentTarget);
            const amount = organization.payment?.amount ?? String(form.get('amount')).trim();
            void checkout('organization', { kind: 'organization', organizationId: organization.id, amount }, organization.name);
          }}>
            <label>Organization<select required value={organizationId} disabled={finance.busy} onChange={(event) => {
              setOrganizationId(event.target.value);
              finance.clear();
            }}>
              <option value="">Choose an organization</option>
              {organizations.map((row) => <option key={row.id} value={row.id}>{row.name}{row.payment ? ' · Pending' : ''}</option>)}
            </select></label>
            {organization?.payment ? <p className="muted">Pending amount {rupees(organization.payment.amount)}</p> : organization &&
              <label>Amount (INR)<input name="amount" inputMode="decimal" required pattern={'[0-9]{1,13}(\\.[0-9]{1,2})?'} placeholder="0.00" /></label>}
            {organization && <PendingButton className="secondary-button" disabled={finance.busy || checkoutMode === 'unavailable' || verifying?.key === 'organization'} pending={finance.action === 'organization'} pendingLabel="Processing…">{organization.payment ? 'Resume checkout' : 'Continue to Razorpay'}</PendingButton>}
          </form> : <p className="muted">No organizations are ready for collection.</p>}
        </section>
        <section>
          <h2>Refund policy</h2>
          <FinanceFeedback feedback={finance.feedback} name="policy" />
          <form className="finance-controls" onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void finance.run('policy', async () => {
              await financeRequest('/api/money', { method: 'PATCH', body: { tenantId, action: 'config', refundCoachClawbackRate: form.get('rate') } });
              refresh();
              return status('Refund policy saved.');
            });
          }}>
            <label>Coach share reclaimed (%)<input defaultValue={initial.refundCoachClawbackRate ?? ''} type="number" name="rate" min="0" max="100" step="0.01" required /></label>
            <p className="muted">Applies when an owner records a refund.</p>
            <PendingButton className="secondary-button" disabled={finance.busy} pending={finance.action === 'policy'} pendingLabel="Saving…">Save policy</PendingButton>
          </form>
        </section>
      </div>
    </details>}
  </div>;
}
