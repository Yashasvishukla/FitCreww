import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHmac, randomUUID } from 'node:crypto';
import { Prisma, PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { accessGateForPrincipal, assignCoachToOrganizationForUser, confirmPaymentForUser, confirmSettlementForUser, consumeInvite, createInviteForPrincipal, createOrganizationAndInviteForUser, createSettlementForUser, deletePayoutHandleForUser, downloadPayslipForUser, enrollClientForUser, getEarningsForUser, getOrgDashboardForUser, listAssignableCoachesForUser, listClientsForUser, listOrganizationsForUser, PrismaLedgerRepository, recordBaselineForUser, recordClientPaymentForUser, recordOrganizationPaymentForUser, reverseClientPaymentForUser, savePayoutHandleForUser, updatePayoutHandleForUser, updateRefundClawbackRateForUser, withTenant } from '../src/index.js';
import { ConsoleEmailAdapter, createAccessGate, postLedgerEntry } from '@fitcrew/application';
import { nutritionDayKey } from '@fitcrew/domain';
import sharp from 'sharp';
import { memberFixture } from './members.js';
import { checkSessions } from './session-checks.js';
import {
  confirmRazorpayPaymentForUser, confirmRazorpayWebhookPayment, createRazorpayOrderForUser, getClientForUser, getMoneyWorkspaceForUser,
  getPrincipalForUser, listClientPageForUser, listEvaluationsForUser, previewSettlementForUser,
  listNutritionForUser, listTrainingDashboardForUser, logBarcodeMealForUser, lookupBarcodeForUser, reassignClientCoachForUser, recordNutritionForUser,
} from '../src/index.js';
import { MemoryPrivateBlobStorage, mintClientPhotoReadUrl, readClientPhoto, uploadClientPhoto, withdrawPhotoConsent } from '../src/media-pipeline.js';

const tenantId = '11111111-1111-4111-8111-111111111111';
const otherTenantId = '22222222-2222-4222-8222-222222222222';
const previousPaymentCollectionMode = process.env.PAYMENT_COLLECTION_MODE;

loadPackageEnv();
// This suite exercises the legacy manual payment path alongside settlement
// invariants. Production remains gateway-only because this value is set only
// in the integration-test process.
process.env.PAYMENT_COLLECTION_MODE = 'manual';

const adminPrisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.DATABASE_URL,
    },
  },
});

const appPrisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.APP_DATABASE_URL,
    },
  },
});

describe('tenancy core RLS', () => {
  beforeAll(async () => {
    await seedTenant(adminPrisma, tenantId, 'FitCrew Demo', 'INR');
    await seedTenant(adminPrisma, otherTenantId, 'FitCrew Other', 'USD');
  });

  afterAll(async () => {
    await adminPrisma.$disconnect();
    await appPrisma.$disconnect();
    if (previousPaymentCollectionMode === undefined) delete process.env.PAYMENT_COLLECTION_MODE;
    else process.env.PAYMENT_COLLECTION_MODE = previousPaymentCollectionMode;
  });

  it.runIf(process.env.FITCREW_TEST_WEB === '1')('rechecks permissions with signed-in sessions against the production build', async () => {
    await checkSessions(adminPrisma, appPrisma);
  }, 30_000);

  it('allows the app role to read only the tenant selected by withTenant', async () => {
    const visibleConfigs = await withTenant(appPrisma, tenantId, async (tx) =>
      tx.tenantConfig.findMany({
        orderBy: { tenantId: 'asc' },
      }),
    );

    expect(visibleConfigs).toHaveLength(1);
    expect(visibleConfigs[0]?.tenantId).toBe(tenantId);
    expect(visibleConfigs[0]?.currency).toBe('INR');
  });

  it('blocks cross-tenant raw SQL under the app role even when Prisma scoping is bypassed', async () => {
    const rows = await withTenant(appPrisma, tenantId, async (tx) =>
      tx.$queryRaw<Array<{ tenant_id: string }>>`
        SELECT tenant_id
        FROM public.tenant_config
        WHERE tenant_id = ${otherTenantId}::uuid
      `,
    );

    expect(rows).toEqual([]);
  });

  it('rejects app-role writes for a different tenant through RLS', async () => {
    await expect(
      withTenant(appPrisma, tenantId, async (tx) =>
        tx.$executeRaw`
          INSERT INTO public.tenant_config (
            tenant_id,
            default_commission_rate,
            default_commission_lifespan_months,
            default_evaluation_cadence,
            fee_bearer,
            satisfaction_mode,
            currency
          )
          VALUES (
            ${otherTenantId}::uuid,
            12.00,
            4,
            'monthly'::public."EvaluationCadence",
            'tenant'::public."FeeBearer",
            'per_session'::public."SatisfactionMode",
            'EUR'
          )
          ON CONFLICT (tenant_id) DO UPDATE SET currency = EXCLUDED.currency
        `,
      ),
    ).rejects.toThrow();
  });

  it('commits balanced journals and rejects mutation or an unbalanced commit at the database', async () => {
    const ownerPartyId = randomUUID();
    const clientPartyId = randomUUID();
    const paymentId = randomUUID();

    const posted = await withTenant(appPrisma, tenantId, async (tx) => {
      await tx.party.createMany({ data: [
        { id: ownerPartyId, tenantId, kind: 'person', displayName: 'Ledger Owner' },
        { id: clientPartyId, tenantId, kind: 'person', displayName: 'Ledger Client' },
      ] });
      return postLedgerEntry(new PrismaLedgerRepository(tx), {
        tenantId,
        description: 'Confirmed client payment',
        referenceType: 'payment',
        referenceId: paymentId,
        lines: [
          { partyId: ownerPartyId, purpose: 'owner_cash', direction: 'debit', amountMinor: 250_000n },
          { partyId: clientPartyId, purpose: 'client_receivable', direction: 'credit', amountMinor: 250_000n },
        ],
      });
    });

    await expect(withTenant(appPrisma, tenantId, (tx) => tx.ledgerEntry.updateMany({
      where: { id: posted.id, tenantId },
      data: { description: 'tampered' },
    }))).rejects.toThrow(/permission denied|append-only/);
    await expect(adminPrisma.ledgerEntry.update({
      where: { id: posted.id },
      data: { description: 'admin tamper attempt' },
    })).rejects.toThrow(/append-only/);

    await expect(withTenant(appPrisma, tenantId, async (tx) => {
      const account = await tx.ledgerAccount.findFirstOrThrow({ where: { partyId: ownerPartyId } });
      const unbalanced = await tx.ledgerEntry.create({
        data: {
          tenantId,
          description: 'Unbalanced journal',
          referenceType: 'correction',
          referenceId: randomUUID(),
        },
      });
      await tx.ledgerLine.create({
        data: { tenantId, entryId: unbalanced.id, accountId: account.id, direction: 'debit', amount: '1.00' },
      });
      return tx.$executeRaw`SET CONSTRAINTS ledger_line_balance_check IMMEDIATE`;
    })).rejects.toThrow(/balance to zero/);
  });

  it('records and manually confirms a client payment with ledger and audit atomically', async () => {
    const userId = randomUUID(); const ownerId = randomUUID(); const coachId = randomUUID(); const clientPartyId = randomUUID(); const clientId = randomUUID(); const assignmentId = randomUUID(); const subscriptionId = randomUUID();
    const today = new Date();
    const planStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1));
    const planEnd = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0));
    await adminPrisma.user.create({ data: { id: userId, tenantMemberships: { create: { tenantId } }, email: `money-${userId}@fitcrew.test` } });
    await withTenant(appPrisma, tenantId, async (tx) => {
      await tx.party.createMany({ data: [
        { id: ownerId, tenantId, userId, kind: 'person', displayName: 'Payment Owner' },
        { id: coachId, tenantId, kind: 'person', displayName: 'Payment Coach' },
        { id: clientPartyId, tenantId, kind: 'person', displayName: 'Payment Client' },
      ] });
      await tx.roleAssignment.create({ data: { tenantId, partyId: ownerId, role: 'OwnerAdmin', scopeType: 'tenant', validFrom: new Date('2026-01-01') } });
      await tx.engagement.create({ data: { tenantId, upstreamPartyId: ownerId, downstreamPartyId: coachId, commissionRate: '20.00', commissionLifespanMonths: 3, validFrom: new Date('2026-01-01') } });
      await tx.client.create({ data: { id: clientId, tenantId, partyId: clientPartyId, enrolledByPartyId: ownerId, customPrice: '6000.00' } });
      await tx.clientCoachAssignment.create({ data: { id: assignmentId, tenantId, clientId, coachPartyId: coachId, assignedByPartyId: ownerId, validFrom: new Date('2026-01-01') } });
      await tx.client.updateMany({ where: { id: clientId }, data: { currentCoachAssignmentId: assignmentId } });
      await tx.subscription.create({ data: { id: subscriptionId, tenantId, clientId, price: '6000.00', totalContractValue: '6000.00', installmentAmount: '3000.00', billingCadence: 'monthly', startDate: planStart, durationMonths: 2, endDate: planEnd } });
    });
    const temporaryHandle = await savePayoutHandleForUser(appPrisma, tenantId, userId, { partyId: ownerId, type: 'phone', value: '+919876543210' });
    await updatePayoutHandleForUser(appPrisma, tenantId, userId, { handleId: temporaryHandle.id, partyId: ownerId, type: 'upi', value: 'owner.secondary@okbank', label: 'Secondary' });
    await deletePayoutHandleForUser(appPrisma, tenantId, userId, temporaryHandle.id);
    expect(await withTenant(appPrisma, tenantId, (tx) => tx.payoutHandle.count({ where: { id: temporaryHandle.id } }))).toBe(0);
    await savePayoutHandleForUser(appPrisma, tenantId, userId, { partyId: ownerId, type: 'upi', value: 'owner@okbank', isDefault: true });
    const pending = await recordClientPaymentForUser(appPrisma, tenantId, userId, { subscriptionId, amount: '3000.00', method: 'upi' });
    const confirmed = await confirmPaymentForUser(appPrisma, tenantId, userId, { paymentId: pending.id, utr: 'UTR123456789' });
    expect(confirmed).toMatchObject({ id: pending.id, status: 'confirmed' });
    const evidence = await withTenant(appPrisma, tenantId, async (tx) => ({
      payment: await tx.paymentRecord.findFirst({ where: { id: pending.id } }),
      entry: await tx.ledgerEntry.findFirst({ where: { referenceType: 'payment', referenceId: pending.id }, include: { lines: true } }),
      accrual: await tx.commissionAccrual.findFirst({ where: { paymentId: pending.id } }),
      clockCount: await tx.clientEngagementClock.count({ where: { clientId } }),
      audits: await tx.auditLog.count({ where: { resourceId: pending.id, resourceType: 'payment' } }),
    }));
    expect(evidence.payment).toMatchObject({ status: 'confirmed', confirmationSource: 'manual', utr: 'UTR123456789' });
    expect(evidence.entry?.lines).toHaveLength(5);
    expect(evidence.accrual).toMatchObject({ grossAmount: new Prisma.Decimal('3000.00'), rateApplied: new Prisma.Decimal('20.00'), commissionAmount: new Prisma.Decimal('600.00'), coachPayableAmount: new Prisma.Decimal('2400.00'), withinLifespan: true });
    expect(evidence.clockCount).toBe(1);
    expect(evidence.audits).toBe(2);
    await expect(withTenant(appPrisma, tenantId, (tx) => tx.commissionAccrual.updateMany({ where: { paymentId: pending.id }, data: { commissionAmount: '1.00' } }))).rejects.toThrow(/snapshots are immutable/);
    await expect(confirmPaymentForUser(appPrisma, tenantId, userId, { paymentId: pending.id, utr: 'UTR999999' })).rejects.toThrow('unavailable');
    const payoutInput = { coachPartyId: coachId, periodStart: pending.billingPeriodStart!, periodEnd: planEnd.toISOString().slice(0, 10), method: 'upi' } as const;
    const priorPreview = await previewSettlementForUser(appPrisma, tenantId, userId, payoutInput);
    const secondPending = await recordClientPaymentForUser(appPrisma, tenantId, userId, { subscriptionId, amount: '3000.00', method: 'upi' });
    await confirmPaymentForUser(appPrisma, tenantId, userId, { paymentId: secondPending.id, utr: 'UTRSECOND123' });
    const settlementPeriodStart = payoutInput.periodStart; const settlementPeriodEnd = payoutInput.periodEnd; const storage = new MemoryPrivateBlobStorage();
    await expect(createSettlementForUser(appPrisma, tenantId, userId, { ...payoutInput, review: priorPreview.review })).rejects.toThrow(/have changed/);
    const preview = await previewSettlementForUser(appPrisma, tenantId, userId, payoutInput);
    expect(preview).toMatchObject({ accrualCount: 2, net: '4800.00' });
    const batch = await createSettlementForUser(appPrisma, tenantId, userId, { ...payoutInput, review: preview.review });
    expect(batch).toMatchObject({ accrualCount: 2, totalAmount: '4800.00', status: 'draft' });
    await expect(confirmPaymentForUser(appPrisma, tenantId, userId, { paymentId: batch.payoutPaymentId, utr: 'PAYOUT123456' })).rejects.toThrow('Coach payouts must be confirmed from Earnings.');
    const payoutReference = 'PAYOUT' + userId;
    const confirm = () => confirmSettlementForUser(appPrisma, tenantId, userId, { settlementId: batch.id, utr: payoutReference }, storage);
    const [paid, retry] = await Promise.all([confirm(), confirm()]);
    expect(retry).toEqual(paid);
    expect(paid.status).toBe('paid');
    const document = await downloadPayslipForUser(appPrisma, tenantId, userId, paid.payslipMediaAssetId, storage);
    expect(String.fromCharCode(...document.bytes.slice(0, 8))).toBe('%PDF-1.4');
    const coldStorage = new MemoryPrivateBlobStorage();
    await withTenant(appPrisma, tenantId, (tx) => tx.party.updateMany({ where: { id: coachId }, data: { displayName: 'Coach renamed after issue' } }));
    try {
      const recovered = await downloadPayslipForUser(appPrisma, tenantId, userId, paid.payslipMediaAssetId, coldStorage);
      expect(recovered.bytes).toEqual(document.bytes);
    } finally {
      await withTenant(appPrisma, tenantId, (tx) => tx.party.updateMany({ where: { id: coachId }, data: { displayName: 'Payment Coach' } }));
    }
    const earnings = await getEarningsForUser(appPrisma, tenantId, userId);
    expect(earnings.payables.find((row) => row.coachPartyId === coachId)).toBeUndefined();
    expect(earnings.settlements).toContainEqual(expect.objectContaining({ id: batch.id, totalAmount: '4800', status: 'paid', payslipMediaAssetId: paid.payslipMediaAssetId }));
    const settlementEntry = await withTenant(appPrisma, tenantId, (tx) => tx.ledgerEntry.findFirst({ where: { referenceType: 'settlement', referenceId: batch.id }, include: { lines: true } }));
    expect(settlementEntry?.lines).toHaveLength(2);
    const coachUserId = randomUUID(); await adminPrisma.user.create({ data: { id: coachUserId, tenantMemberships: { create: { tenantId } }, email: `coach-money-${coachUserId}@fitcrew.test` } });
    await withTenant(appPrisma, tenantId, async (tx) => { await tx.party.updateMany({ where: { id: coachId }, data: { userId: coachUserId } }); await tx.roleAssignment.create({ data: { tenantId, partyId: coachId, role: 'Coach', scopeType: 'tenant', validFrom: new Date('2026-01-01') } }); });
    const coachEarnings = await getEarningsForUser(appPrisma, tenantId, coachUserId);
    expect(coachEarnings.owner).toBe(false); expect(coachEarnings.accruals.every((row) => row.coachPartyId === coachId)).toBe(true); expect(coachEarnings.settlements).toContainEqual(expect.objectContaining({ id: batch.id }));
    await expect(downloadPayslipForUser(appPrisma, tenantId, coachUserId, paid.payslipMediaAssetId, storage)).resolves.toMatchObject({ filename: expect.stringContaining(batch.id) });
    await expect(withTenant(appPrisma, tenantId, (tx) => tx.payslip.updateMany({ where: { settlementId: batch.id }, data: { netPaid: '1.00' } }))).rejects.toThrow(/append-only/);
    await expect(confirmSettlementForUser(appPrisma, tenantId, userId, { settlementId: batch.id, utr: 'DUPLICATEPAYOUT' }, storage)).rejects.toThrow(/already been processed/);

    // A transfer moves collection duties, never historic rates or liabilities.
    const replacement = randomUUID();
    const replacementUser = randomUUID();
    await withTenant(appPrisma, tenantId, async (tx) => {
      await tx.user.create({ data: { id: replacementUser, email: `${replacementUser}@fitcrew.test`, tenantMemberships: { create: { tenantId } } } });
      await tx.party.create({ data: { id: replacement, tenantId, userId: replacementUser, kind: 'person', displayName: 'Replacement' } });
      await tx.roleAssignment.create({ data: { tenantId, partyId: replacement, role: 'Coach', scopeType: 'tenant', validFrom: planStart } });
      await tx.engagement.create({ data: { tenantId, upstreamPartyId: ownerId, downstreamPartyId: replacement, commissionRate: '10.00', commissionLifespanMonths: 3, validFrom: planStart } });
    });
    const money = (id: string) => getMoneyWorkspaceForUser(appPrisma, tenantId, id);
    expect((await money(coachUserId)).payments.find((p) => p.id === pending.id)?.accrual?.rateApplied).toBe('20');
    await reassignClientCoachForUser(appPrisma, tenantId, userId, { clientId, coachPartyId: replacement });
    expect((await money(coachUserId)).subscriptions).toHaveLength(0);
    expect((await money(replacementUser)).subscriptions).toHaveLength(1);
    expect((await money(replacementUser)).payments.find((p) => p.id === pending.id)?.accrual).toBeNull();
    expect((await money(userId)).payments.find((p) => p.id === pending.id)).toMatchObject({ coachName: 'Payment Coach', accrual: { rateApplied: '20' } });

    // 4.5: a paid period stays immutable; its refund is a linked reversal and signed next-period correction.
    await updateRefundClawbackRateForUser(appPrisma, tenantId, userId, '50.00');
    const refund = await reverseClientPaymentForUser(appPrisma, tenantId, userId, { paymentId: pending.id, method: 'upi', utr: 'REFUND123456' });
    expect(refund).toMatchObject({ reversesPaymentId: pending.id, coachClawbackAmount: '1200.00', ownerAbsorptionAmount: '1200.00' });
    const refundEvidence = await withTenant(appPrisma, tenantId, async (tx) => ({
      original: await tx.paymentRecord.findFirstOrThrow({ where: { id: pending.id } }),
      correction: await tx.paymentRecord.findFirstOrThrow({ where: { id: refund.id } }),
      correctionAccrual: await tx.commissionAccrual.findFirstOrThrow({ where: { paymentId: refund.id } }),
      correctionEntry: await tx.ledgerEntry.findFirstOrThrow({ where: { referenceType: 'correction', referenceId: refund.id }, include: { lines: { include: { account: true } } } }),
      originalEntry: await tx.ledgerEntry.findFirstOrThrow({ where: { referenceType: 'payment', referenceId: pending.id } }),
      originalPayslipCount: await tx.payslip.count({ where: { settlementId: batch.id } }),
    }));
    expect(refundEvidence.original.status).toBe('reversed');
    expect(refundEvidence.correction).toMatchObject({ status: 'confirmed', purpose: 'correction', reversesPaymentId: pending.id });
    expect(refundEvidence.correctionAccrual).toMatchObject({ kind: 'correction', grossAmount: new Prisma.Decimal('-3000.00'), commissionAmount: new Prisma.Decimal('-1800.00'), coachPayableAmount: new Prisma.Decimal('-1200.00'), settlementId: null });
    expect(refundEvidence.correctionEntry.reversesEntryId).toBe(refundEvidence.originalEntry.id);
    expect(refundEvidence.correctionEntry.lines).toHaveLength(4);
    expect(refundEvidence.correctionAccrual.coachAssignmentId).toBe(assignmentId);
    expect(refundEvidence.correctionEntry.lines.find((line) => line.account.purpose === 'coach_payable')?.account.partyId).toBe(coachId);
    expect((await getEarningsForUser(appPrisma, tenantId, coachUserId)).payables).toContainEqual(expect.objectContaining({ coachPartyId: coachId, amount: '-1200.00' }));
    expect((await getEarningsForUser(appPrisma, tenantId, replacementUser)).accruals).toHaveLength(0);
    expect(refundEvidence.originalPayslipCount).toBe(1);
    const reversedBalances = await withTenant(appPrisma, tenantId, (tx) => tx.$queryRaw<Array<{ purpose: string; balance: Prisma.Decimal }>>`
      SELECT a.purpose::text AS purpose,
        SUM(CASE WHEN l.direction = 'debit' THEN l.amount ELSE -l.amount END) AS balance
      FROM public.ledger_line l JOIN public.ledger_account a ON a.id = l.account_id
      WHERE l.entry_id IN (${refundEvidence.originalEntry.id}::uuid, ${refundEvidence.correctionEntry.id}::uuid)
      GROUP BY a.purpose
    `);
    const reversedBalanceByPurpose = new Map(reversedBalances.map((row) => [row.purpose, row.balance]));
    expect(reversedBalanceByPurpose.get('owner_cash')?.equals(0)).toBe(true);
    expect(reversedBalanceByPurpose.get('client_receivable')?.equals(0)).toBe(true);
    expect(reversedBalanceByPurpose.get('commission_income')?.equals(0)).toBe(true);
    expect(reversedBalanceByPurpose.get('coach_payable')?.equals(new Prisma.Decimal('-1200.00'))).toBe(true);
    expect(reversedBalanceByPurpose.get('refund_absorption_expense')?.equals(new Prisma.Decimal('1200.00'))).toBe(true);
    await expect(reverseClientPaymentForUser(appPrisma, tenantId, userId, { paymentId: pending.id, method: 'upi', utr: 'REFUNDAGAIN123' })).rejects.toThrow(/confirmed, unreversed/);

    // The original coach earns the next installment in a later assignment.
    await withTenant(appPrisma, tenantId, async (tx) => {
      const yesterday = new Date(today.getTime() - 86400000);
      await tx.clientCoachAssignment.update({ where: { id: assignmentId }, data: { validTo: new Date(today.getTime() - 172800000) } });
      await tx.clientCoachAssignment.updateMany({ where: { clientId, coachPartyId: replacement }, data: { validFrom: yesterday } });
    });
    await reassignClientCoachForUser(appPrisma, tenantId, userId, { clientId, coachPartyId: coachId });
    const nextPayment = await recordClientPaymentForUser(appPrisma, tenantId, userId, { subscriptionId, amount: '3000.00', method: 'upi' });
    await confirmPaymentForUser(appPrisma, tenantId, userId, { paymentId: nextPayment.id, utr: 'NEXTCYCLE1234' });
    const nextBatch = await createSettlementForUser(appPrisma, tenantId, userId, { coachPartyId: coachId, periodStart: settlementPeriodStart, periodEnd: settlementPeriodEnd, method: 'upi' });
    expect(nextBatch).toMatchObject({ accrualCount: 2, totalAmount: '1200.00' });
    await expect(confirmSettlementForUser(appPrisma, tenantId, userId, { settlementId: nextBatch.id, utr: payoutReference.toLowerCase() }, storage)).rejects.toThrow(/already recorded/);
    const nextPaid = await confirmSettlementForUser(appPrisma, tenantId, userId, { settlementId: nextBatch.id, utr: 'NEXT' + userId }, storage);
    const nextPayslip = await withTenant(appPrisma, tenantId, (tx) => tx.payslip.findFirstOrThrow({ where: { settlementId: nextBatch.id } }));
    expect(nextPayslip.detail).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'correction', paymentId: refund.id, net: '-1200' })]));
    expect(nextPaid.status).toBe('paid');

    // Organization agreement collection is one-time and follows the same pending -> manual confirmation -> ledger path.
    const organizationPartyId = randomUUID(); const organizationId = randomUUID();
    await withTenant(appPrisma, tenantId, async (tx) => { await tx.party.create({ data: { id: organizationPartyId, tenantId, kind: 'institution', displayName: 'Money Partner Org' } }); await tx.organization.create({ data: { id: organizationId, tenantId, partyId: organizationPartyId, agreementTerms: { oneTimePayment: true } } }); });
    const orgPending = await recordOrganizationPaymentForUser(appPrisma, tenantId, userId, { organizationId, amount: '10000.00', method: 'upi' });
    const orgConfirmed = await confirmPaymentForUser(appPrisma, tenantId, userId, { paymentId: orgPending.id, utr: 'ORGAGREE1234' });
    expect(orgConfirmed).toMatchObject({ status: 'confirmed', commissionAmount: null, coachPayableAmount: null });
    const orgEntry = await withTenant(appPrisma, tenantId, (tx) => tx.ledgerEntry.findFirst({ where: { referenceType: 'payment', referenceId: orgPending.id }, include: { lines: { include: { account: true } } } }));
    expect(orgEntry?.lines).toHaveLength(2); expect(orgEntry?.lines.map((line) => line.account.purpose)).toEqual(expect.arrayContaining(['owner_cash', 'org_agreement_receivable']));
    await expect(recordOrganizationPaymentForUser(appPrisma, tenantId, userId, { organizationId, amount: '1.00', method: 'other' })).rejects.toThrow(/already has an agreement payment/);
  });

  it('resumes the same gateway installment and reconciles concurrent checkout and webhook delivery once', async () => {
    const fixture = await memberFixture(adminPrisma, appPrisma);
    const { tenantId, owner, coach } = fixture;
    const money = await getMoneyWorkspaceForUser(appPrisma, tenantId, coach);
    const due = money.collectionsDue.find((row) => row.canCollect);
    expect(due).toBeDefined();
    const input = { kind: 'client' as const, subscriptionId: due!.id, amount: due!.price, installmentNumber: due!.installmentNumber };
    const secret = 'fitcrew-integration-test-webhook';
    vi.stubEnv('PAYMENT_GATEWAY_MODE', 'mock');
    vi.stubEnv('RAZORPAY_WEBHOOK_SECRET', secret);
    try {
      await expect(createRazorpayOrderForUser(appPrisma, tenantId, coach, { ...input, amount: '1.00' })).rejects.toThrow(/installment has changed/);
      const [orderOne, orderTwo] = await Promise.all([
        createRazorpayOrderForUser(appPrisma, tenantId, coach, input),
        createRazorpayOrderForUser(appPrisma, tenantId, coach, input),
      ]);
      expect(orderTwo.orderId).toBe(orderOne.orderId);
      const workspace = await getMoneyWorkspaceForUser(appPrisma, tenantId, coach);
      expect(workspace.collectionsDue.find((row) => row.id === input.subscriptionId)).toMatchObject({ paymentId: orderOne.paymentId, canCollect: true, paymentStatus: 'pending' });
      await expect(confirmPaymentForUser(appPrisma, tenantId, owner, { paymentId: orderOne.paymentId, utr: 'MANUAL1234' })).rejects.toThrow(/verified gateway evidence/);
      const capture = {
        event: 'payment.captured',
        created_at: Math.floor(Date.now() / 1000),
        payload: { payment: { entity: {
          id: orderOne.mockConfirmation!.razorpayPaymentId, order_id: orderOne.orderId,
          amount: orderOne.amountMinor, currency: 'INR', status: 'captured', captured: true,
          notes: { tenantId, paymentId: orderOne.paymentId },
        } } },
      };
      const rawBody = JSON.stringify(capture);
      const webhook = { rawBody, signature: createHmac('sha256', secret).update(rawBody).digest('hex'), eventId: 'evt_finance_capture' };
      const [callback, delivery] = await Promise.all([
        confirmRazorpayPaymentForUser(appPrisma, tenantId, coach, {
          paymentId: orderOne.paymentId, razorpayOrderId: orderOne.orderId, ...orderOne.mockConfirmation!,
        }),
        confirmRazorpayWebhookPayment(appPrisma, webhook),
      ]);
      expect(callback.status).toBe('confirmed');
      expect(delivery).toMatchObject({ status: 'confirmed' });
      await expect(confirmRazorpayWebhookPayment(appPrisma, webhook)).resolves.toMatchObject({ duplicate: true });
      const records = await withTenant(appPrisma, tenantId, async (tx) => ({
        count: await tx.ledgerEntry.count({ where: { referenceType: 'payment', referenceId: orderOne.paymentId } }),
        installmentCount: await tx.paymentRecord.count({ where: { subscriptionId: due!.id } }),
      }));
      expect(records.count).toBe(1);
      expect(records.installmentCount).toBe(1);
      await expect(createRazorpayOrderForUser(appPrisma, tenantId, coach, input)).rejects.toThrow(/installments|installment has changed/);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('applies tenant isolation to parties', async () => {
    const partyId = randomUUID();
    const otherPartyId = randomUUID();

    await withTenant(appPrisma, tenantId, async (tx) =>
      tx.party.create({
        data: {
          id: partyId,
          tenantId,
          kind: 'person',
          displayName: 'Visible Coach',
          status: 'active',
        },
      }),
    );

    await withTenant(appPrisma, otherTenantId, async (tx) =>
      tx.party.create({
        data: {
          id: otherPartyId,
          tenantId: otherTenantId,
          kind: 'person',
          displayName: 'Hidden Coach',
          status: 'active',
        },
      }),
    );

    const visibleParties = await withTenant(appPrisma, tenantId, async (tx) =>
      tx.party.findMany({
        where: {
          id: {
            in: [partyId, otherPartyId],
          },
        },
        orderBy: { id: 'asc' },
      }),
    );

    expect(visibleParties.map((party) => party.id)).toEqual([partyId]);
  });

  it('rejects engagement self-loops and overlapping duplicate edges', async () => {
    const ownerPartyId = randomUUID();
    const coachPartyId = randomUUID();

    await withTenant(appPrisma, tenantId, async (tx) =>
      tx.party.createMany({
        data: [
          {
            id: ownerPartyId,
            tenantId,
            kind: 'person',
            displayName: 'Owner',
            status: 'active',
          },
          {
            id: coachPartyId,
            tenantId,
            kind: 'person',
            displayName: 'Coach',
            status: 'active',
          },
        ],
      }),
    );

    await expect(
      withTenant(appPrisma, tenantId, async (tx) =>
        tx.engagement.create({
          data: {
            id: randomUUID(),
            tenantId,
            upstreamPartyId: ownerPartyId,
            downstreamPartyId: ownerPartyId,
            commissionRate: 10,
            commissionLifespanMonths: 3,
            validFrom: new Date('2026-09-01T00:00:00.000Z'),
          },
        }),
      ),
    ).rejects.toThrow();

    await withTenant(appPrisma, tenantId, async (tx) =>
      tx.engagement.create({
        data: {
          id: randomUUID(),
          tenantId,
          upstreamPartyId: ownerPartyId,
          downstreamPartyId: coachPartyId,
          commissionRate: 12.5,
          commissionLifespanMonths: 3,
          validFrom: new Date('2026-09-01T00:00:00.000Z'),
          validTo: null,
        },
      }),
    );

    await expect(
      withTenant(appPrisma, tenantId, async (tx) =>
        tx.engagement.create({
          data: {
            id: randomUUID(),
            tenantId,
            upstreamPartyId: ownerPartyId,
            downstreamPartyId: coachPartyId,
            commissionRate: 18,
            commissionLifespanMonths: 8,
            validFrom: new Date('2026-10-01T00:00:00.000Z'),
            validTo: null,
          },
        }),
      ),
    ).rejects.toThrow();
  });

  it('writes an audit row when a coach is denied another coach resource', async () => {
    const actorPartyId = randomUUID();
    const otherCoachPartyId = randomUUID();

    await withTenant(appPrisma, tenantId, async (tx) => {
      await tx.party.createMany({
        data: [
          { id: actorPartyId, tenantId, kind: 'person', displayName: 'Actor Coach', status: 'active' },
          { id: otherCoachPartyId, tenantId, kind: 'person', displayName: 'Other Coach', status: 'active' },
        ],
      });

      const principal = {
        tenantId,
        partyId: actorPartyId,
        assignments: [{
          role: 'Coach' as const,
          scopeType: 'tenant' as const,
          scopeId: null,
          validFrom: '2026-01-01',
          validTo: null,
        }],
      };
      const gate = accessGateForPrincipal(tx, principal);

      await expect(gate.can(principal, 'read', {
        type: 'session',
        id: randomUUID(),
        coachPartyId: otherCoachPartyId,
        tenantId,
      })).resolves.toBe(false);
    });

    const auditRows = await withTenant(appPrisma, tenantId, (tx) => tx.auditLog.findMany({
      where: { actorPartyId },
    }));
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0]).toMatchObject({
      action: 'read',
      resourceType: 'session',
      actorPartyId,
      after: { allowed: false, reason: 'denied' },
    });
  });

  it('consumes an invite once and creates the account and role assignment', async () => {
    const ownerPartyId = randomUUID();
    const emailAdapter = new ConsoleEmailAdapter();
    const principal = {
      tenantId,
      partyId: ownerPartyId,
      assignments: [{
        role: 'OwnerAdmin' as const,
        scopeType: 'tenant' as const,
        scopeId: null,
        validFrom: '2026-01-01',
        validTo: null,
      }],
    };

    const invite = await withTenant(appPrisma, tenantId, async (tx) => {
      await tx.party.create({
        data: { id: ownerPartyId, tenantId, kind: 'person', displayName: 'Invite Owner', status: 'active' },
      });
      return createInviteForPrincipal(
        tx,
        principal,
        createAccessGate(new Date('2026-09-05T00:00:00.000Z')),
        {
          email: `coach-${randomUUID()}@fitcrew.test`,
          role: 'Coach',
          scopeType: 'tenant',
          scopeId: null,
          baseUrl: 'https://fitcrew.test',
        },
        emailAdapter,
        new Date('2026-09-05T00:00:00.000Z'),
      );
    });

    const rawToken = new URL(emailAdapter.sent[0].inviteUrl).searchParams.get('token');
    expect(rawToken).toBeTruthy();

    const consumed = await consumeInvite(appPrisma, {
      tenantId,
      token: rawToken!,
      password: 'CoachPassword!2026',
      displayName: 'Invited Coach',
    }, new Date('2026-09-05T01:00:00.000Z'));
    expect(consumed.role).toBe('Coach');

    await expect(consumeInvite(appPrisma, {
      tenantId,
      token: rawToken!,
      password: 'CoachPassword!2026',
      displayName: 'Invited Coach Again',
    }, new Date('2026-09-05T01:01:00.000Z'))).rejects.toThrow('invalid or expired');

    const roleCount = await withTenant(appPrisma, tenantId, (tx) => tx.roleAssignment.count({
      where: { role: 'Coach', partyId: consumed.partyId },
    }));
    expect(roleCount).toBe(1);
    expect(invite.role).toBe('Coach');
  });

  it('requires organization scope for OrgAdmin invites', async () => {
    const ownerPartyId = randomUUID();
    const emailAdapter = new ConsoleEmailAdapter();
    const principal = {
      tenantId,
      partyId: ownerPartyId,
      assignments: [{
        role: 'OwnerAdmin' as const,
        scopeType: 'tenant' as const,
        scopeId: null,
        validFrom: '2026-01-01',
        validTo: null,
      }],
    };

    await expect(withTenant(appPrisma, tenantId, async (tx) => {
      await tx.party.create({
        data: { id: ownerPartyId, tenantId, kind: 'person', displayName: 'Org Owner', status: 'active' },
      });
      return createInviteForPrincipal(
        tx,
        principal,
        createAccessGate(),
        {
          email: `org-${randomUUID()}@fitcrew.test`,
          role: 'OrgAdmin',
          scopeType: 'tenant',
          scopeId: null,
          baseUrl: 'https://fitcrew.test',
        },
        emailAdapter,
      );
    })).rejects.toThrow('organization scope');
  });

  it('creates an institution and gives its invited admin an organization-scoped home', async () => {
    const ownerPartyId = randomUUID();
    const ownerUserId = randomUUID();
    const email = `hospital-${randomUUID()}@fitcrew.test`;
    const emailAdapter = new ConsoleEmailAdapter();
    await withTenant(appPrisma, tenantId, async (tx) => {
      await tx.user.create({ data: { id: ownerUserId, tenantMemberships: { create: { tenantId } }, email: email.replace('hospital-', 'owner-'), name: 'Hospital Owner' } });
      await tx.party.create({ data: { id: ownerPartyId, tenantId, userId: ownerUserId, kind: 'person', displayName: 'Hospital Owner', status: 'active' } });
    });
    await withTenant(appPrisma, tenantId, (tx) => tx.roleAssignment.create({
      data: { tenantId, partyId: ownerPartyId, role: 'OwnerAdmin', scopeType: 'tenant', validFrom: new Date('2026-01-01') },
    }));
    const result = await createOrganizationAndInviteForUser(appPrisma, tenantId, ownerUserId, {
      name: 'General Hospital', email, agreementAmount: '25000', agreementStart: '2026-09-01', agreementEnd: null, baseUrl: 'https://fitcrew.test',
    }, emailAdapter);
    const token = new URL(emailAdapter.sent[0].inviteUrl).searchParams.get('token');
    const admin = await consumeInvite(appPrisma, { tenantId, token: token!, password: 'HospitalPassword!2026', displayName: 'Hospital Admin' });
    const visible = await listOrganizationsForUser(appPrisma, tenantId, admin.userId);
    expect(visible).toHaveLength(1);
    expect(visible[0]?.organizationId).toBe(result.organizationId);
  });

  it('shows an organization administrator only coaches assigned to that organization', async () => {
    const ownerPartyId = randomUUID();
    const ownerUserId = randomUUID();
    const coachPartyId = randomUUID();
    const email = `org-admin-${randomUUID()}@fitcrew.test`;
    const emailAdapter = new ConsoleEmailAdapter();
    await withTenant(appPrisma, tenantId, async (tx) => {
      await tx.user.create({ data: { id: ownerUserId, tenantMemberships: { create: { tenantId } }, email: `owner-${randomUUID()}@fitcrew.test`, name: 'Organization Owner' } });
      await tx.party.createMany({ data: [
        { id: ownerPartyId, tenantId, userId: ownerUserId, kind: 'person', displayName: 'Organization Owner', status: 'active' },
        { id: coachPartyId, tenantId, kind: 'person', displayName: 'Tenant Coach', status: 'active' },
      ] });
      await tx.roleAssignment.createMany({ data: [
        { tenantId, partyId: ownerPartyId, role: 'OwnerAdmin', scopeType: 'tenant', validFrom: new Date('2026-01-01') },
        { tenantId, partyId: coachPartyId, role: 'Coach', scopeType: 'tenant', validFrom: new Date('2026-01-01') },
      ] });
    });
    const organization = await createOrganizationAndInviteForUser(appPrisma, tenantId, ownerUserId, {
      name: `Scoped Organization ${randomUUID()}`, email, agreementAmount: '25000', agreementStart: '2026-01-01', agreementEnd: null, baseUrl: 'https://fitcrew.test',
    }, emailAdapter);
    const token = new URL(emailAdapter.sent[0].inviteUrl).searchParams.get('token');
    const admin = await consumeInvite(appPrisma, { tenantId, token: token!, password: 'OrganizationAdminPassword!2026', displayName: 'Organization Admin' });

    expect((await getOrgDashboardForUser(appPrisma, tenantId, admin.userId)).coaches).toEqual([]);
    expect(await listAssignableCoachesForUser(appPrisma, tenantId, admin.userId, organization.organizationId)).toEqual([]);
    expect((await listOrganizationsForUser(appPrisma, tenantId, admin.userId))[0]?.coaches).toEqual([]);

    await assignCoachToOrganizationForUser(appPrisma, tenantId, ownerUserId, { organizationId: organization.organizationId, coachPartyId });
    expect((await getOrgDashboardForUser(appPrisma, tenantId, admin.userId)).coaches).toEqual([{ partyId: coachPartyId, name: 'Tenant Coach', members: 0 }]);
    expect(await listAssignableCoachesForUser(appPrisma, tenantId, admin.userId, organization.organizationId)).toEqual([{ partyId: coachPartyId, displayName: 'Tenant Coach', email: null }]);
  });

  it('rechecks active party, membership and tenant on each request with the same identity', async () => {
    const { tenantId, coach, coachParty } = await memberFixture(adminPrisma, appPrisma);
    const roster = () => listClientsForUser(appPrisma, tenantId, coach);
    const denied = async () => {
      expect(await getPrincipalForUser(appPrisma, tenantId, coach)).toBeNull();
      await expect(roster()).rejects.toThrow('Forbidden');
      await expect(getMoneyWorkspaceForUser(appPrisma, tenantId, coach)).rejects.toThrow('Forbidden');
    };
    expect(await roster()).toHaveLength(2);
    await adminPrisma.party.update({ where: { id: coachParty }, data: { status: 'inactive' } });
    await denied();
    await adminPrisma.party.update({ where: { id: coachParty }, data: { status: 'active' } });
    await adminPrisma.userTenantMembership.deleteMany({ where: { tenantId, userId: coach } });
    await denied();
    await adminPrisma.userTenantMembership.create({ data: { tenantId, userId: coach } });
    await adminPrisma.tenant.update({ where: { id: tenantId }, data: { status: 'suspended' } });
    await denied();
    await adminPrisma.tenant.update({ where: { id: tenantId }, data: { status: 'trial' } });
    expect(await roster()).toHaveLength(2);
  });

  it('intersects the current coach assignment with eligible organizations across rosters, searches, training and collections', async () => {
    const { tenantId, coach, coachParty, x, y, first, second, yesterday, tomorrow, enroll } = await memberFixture(adminPrisma, appPrisma);
    const money = () => getMoneyWorkspaceForUser(appPrisma, tenantId, coach);
    const training = () => listTrainingDashboardForUser(appPrisma, tenantId, coach, first);
    expect((await money()).subscriptions).toHaveLength(2); // Last day is inclusive.
    await adminPrisma.roleAssignment.updateMany({ where: { partyId: coachParty, scopeId: x }, data: { validTo: yesterday } });
    expect((await listClientsForUser(appPrisma, tenantId, coach)).map((c) => c.clientId)).toEqual([second]);
    expect(await listClientPageForUser(appPrisma, tenantId, coach, { query: 'First' })).toMatchObject({ total: 0, clients: [] });
    expect(await getClientForUser(appPrisma, tenantId, coach, first)).toBeNull();
    expect((await training()).clients.map((c) => c.clientId)).toEqual([second]);
    expect((await money()).subscriptions.map((s) => s.clientName)).toEqual(['Second member']);
    await expect(enroll(x, 'Not allowed')).rejects.toThrow('valid active coach');
    await expect(recordBaselineForUser(appPrisma, tenantId, coach, { clientId: first, measurements: { weight: 70 }, postureNotes: '' })).rejects.toThrow('Forbidden');
    await adminPrisma.clientCoachAssignment.updateMany({ where: { clientId: second }, data: { validFrom: yesterday, validTo: yesterday } });
    expect((await training()).clients).toHaveLength(0);
    expect((await money()).subscriptions).toHaveLength(0);
    await expect(listEvaluationsForUser(appPrisma, tenantId, coach, second)).rejects.toThrow('Forbidden');
    await adminPrisma.roleAssignment.updateMany({ where: { partyId: coachParty, scopeId: y }, data: { validTo: yesterday } });
    await expect(money()).rejects.toThrow('Forbidden');
    await expect(training()).rejects.toThrow('Forbidden');
    await adminPrisma.roleAssignment.updateMany({ where: { partyId: coachParty, scopeId: y }, data: { validFrom: tomorrow, validTo: null } });
    await expect(training()).rejects.toThrow('Forbidden');
  });

  it('allows member summaries without leaking billing, agreement terms, notes, measurements, meals or email searches', async () => {
    const { tenantId, partner, partnerParty, coachParty, first, member, second, owner, x, y, yesterday } = await memberFixture(adminPrisma, appPrisma);
    await recordBaselineForUser(appPrisma, tenantId, owner, { clientId: first, measurements: { weight: 70 }, postureNotes: 'Sensitive' });
    await expect(enrollClientForUser(appPrisma, tenantId, partner, {
      name: 'New member', price: '2500', coachPartyId: coachParty, organizationId: x, schedule: {}, subscriptionDurationMonths: 1,
      email: `${randomUUID()}@fitcrew.test`, password: randomUUID(), photoConsent: true,
    })).rejects.toThrow('Organization enrollment');
    const summary = await listClientsForUser(appPrisma, tenantId, partner);
    expect(summary.map((c) => c.clientId)).toEqual([first]);
    expect(summary[0]).not.toHaveProperty('subscription');
    expect(summary[0]).not.toHaveProperty('photoConsent');
    expect(summary[0]?.email).toBeNull();
    expect(await getClientForUser(appPrisma, tenantId, partner, first)).toEqual(summary[0]);
    expect((await listClientPageForUser(appPrisma, tenantId, partner, { query: member.email })).total).toBe(0);
    expect((await listOrganizationsForUser(appPrisma, tenantId, partner))[0]).not.toHaveProperty('agreementTerms');
    expect((await getOrgDashboardForUser(appPrisma, tenantId, partner)).members[0]?.latestEvaluation).toBeTruthy();
    expect((await listEvaluationsForUser(appPrisma, tenantId, member.id, first))[0]?.postureNotes).toBe('Sensitive');
    await expect(listEvaluationsForUser(appPrisma, tenantId, partner, first)).rejects.toThrow('Forbidden');
    await expect(listNutritionForUser(appPrisma, tenantId, partner, first)).rejects.toThrow('Forbidden');
    await expect(getMoneyWorkspaceForUser(appPrisma, tenantId, partner)).rejects.toThrow('Forbidden');
    await expect(listTrainingDashboardForUser(appPrisma, tenantId, partner)).rejects.toThrow('Forbidden');
    await adminPrisma.roleAssignment.create({ data: { tenantId, partyId: partnerParty, role: 'Coach', scopeType: 'organization', scopeId: y, validFrom: yesterday } });
    await adminPrisma.clientCoachAssignment.updateMany({ where: { clientId: second }, data: { coachPartyId: partnerParty } });
    expect((await listTrainingDashboardForUser(appPrisma, tenantId, partner)).clients.map((c) => c.clientId)).toEqual([second]);
    await expect(listEvaluationsForUser(appPrisma, tenantId, partner, first)).rejects.toThrow('Forbidden');
  });

  it('allows clients to log meals in their own journal within the existing role scopes', async () => {
    const { tenantId, coach, partner, first, second, member } = await memberFixture(adminPrisma, appPrisma);
    const input = { clientId: first, foodName: 'Oats', mealType: 'breakfast' as const, nutrition: { calories: 150 }, loggedAt: nutritionDayKey() + 'T12:00:00.000Z' };

    const entry = await recordNutritionForUser(appPrisma, tenantId, member.id, input);
    expect((await listNutritionForUser(appPrisma, tenantId, member.id, first)).entries).toEqual([
      expect.objectContaining({ id: entry.id, calories: 150 }),
    ]);
    await expect(recordNutritionForUser(appPrisma, tenantId, coach, input)).resolves.toHaveProperty('id');
    await expect(recordNutritionForUser(appPrisma, tenantId, member.id, { ...input, clientId: second })).rejects.toThrow('Forbidden');
    await expect(recordNutritionForUser(appPrisma, tenantId, partner, input)).rejects.toThrow('Forbidden');
    await expect(recordBaselineForUser(appPrisma, tenantId, member.id, {
      clientId: first, measurements: { weight: 70 }, postureNotes: '',
    })).rejects.toThrow('Forbidden');
  });

  it('logs the reviewed label once, with exact volume and client scope', async () => {
    const { tenantId, partner, first, second, member } = await memberFixture(adminPrisma, appPrisma);
    const barcode = '8902080000227';
    const provider = vi.fn(async () => Response.json({ status: 'success', product: {
      code: barcode, product_name: 'Example drink', quantity: '250 ml',
      nutrition: { input_sets: [{
        source: 'packaging', preparation: 'as_sold', per: '100ml', per_quantity: 100, per_unit: 'ml',
        nutrients: {
          'energy-kcal': { unit: 'kcal', value: 40 }, proteins: { unit: 'g', value: 1 },
          carbohydrates: { unit: 'g', value: 8 }, fat: { unit: 'g', value: 0.5 },
        },
      }] },
    } }));
    vi.stubGlobal('fetch', provider);
    try {
      await expect(lookupBarcodeForUser(appPrisma, tenantId, partner, first, barcode)).rejects.toThrow('Forbidden');
      await expect(lookupBarcodeForUser(appPrisma, tenantId, member.id, second, barcode)).rejects.toThrow('Forbidden');
      expect(provider).not.toHaveBeenCalled();
      const product = await lookupBarcodeForUser(appPrisma, tenantId, member.id, first, barcode);
      const input = { entryId: randomUUID(), clientId: first, barcode, review: product.review, amount: 125,
        unit: 'ml' as const, date: nutritionDayKey(), mealType: 'snack' as const };
      await expect(logBarcodeMealForUser(appPrisma, otherTenantId, member.id, input)).rejects.toThrow('Forbidden');
      await expect(logBarcodeMealForUser(appPrisma, tenantId, member.id, { ...input, unit: 'g' })).rejects.toThrow(/data changed/);
      await expect(logBarcodeMealForUser(appPrisma, tenantId, member.id, { ...input, review: '0'.repeat(64) })).rejects.toThrow(/data changed/);
      const [entry, duplicate] = await Promise.all([logBarcodeMealForUser(appPrisma, tenantId, member.id, input),
        logBarcodeMealForUser(appPrisma, tenantId, member.id, input)]);
      expect(duplicate).toEqual(entry);
      expect(entry).toMatchObject({
        id: input.entryId, quantityText: '125 mL', servingGrams: null, calories: 50,
        carbGrams: 10, proteinGrams: 1.25, fatGrams: 0.63, fiberGrams: null,
        source: 'open-food-facts', sourceId: barcode, inputSource: 'barcode',
      });
      expect(provider).toHaveBeenCalledTimes(1);
      await expect(logBarcodeMealForUser(appPrisma, tenantId, member.id, { ...input, amount: 126 })).rejects.toThrow(/already used/);
      const day = await listNutritionForUser(appPrisma, tenantId, member.id, first, input.date);
      expect(day.entries).toEqual([entry]);
      expect(day.totals).toMatchObject({ calories: 50, carbGrams: 10, proteinGrams: 1.25, fatGrams: 0.63 });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('checks progress consent again for existing photo links, blocks capture, and retries deletion without restoring access', async () => {
    const { tenantId, owner, coach, partner, first, member } = await memberFixture(adminPrisma, appPrisma);
    const storage = new MemoryPrivateBlobStorage();
    const bytes = await sharp({ create: { width: 4, height: 4, channels: 3, background: 'blue' } }).png().toBuffer();
    const upload = () => uploadClientPhoto(appPrisma, tenantId, coach, { clientId: first, bytes, contentType: 'image/png' }, storage);
    const { mediaAssetId } = await upload();
    const key = (await adminPrisma.mediaAsset.findUniqueOrThrow({ where: { id: mediaAssetId } })).blobKey;
    await recordBaselineForUser(appPrisma, tenantId, coach, { clientId: first, measurements: { weight: 65 }, postureNotes: '', photoAssetIds: [mediaAssetId] });
    const link = (id: string) => mintClientPhotoReadUrl(appPrisma, tenantId, id, mediaAssetId, storage);
    const { expiresAt } = await link(owner);
    const read = (until = expiresAt.getTime()) => readClientPhoto(appPrisma, tenantId, coach, mediaAssetId, until, storage);
    expect((await read()).length).toBeGreaterThan(0);
    await expect(read(Date.now() - 1)).rejects.toThrow('expired');
    await expect(link(partner)).rejects.toThrow('denied');
    await expect(withdrawPhotoConsent(appPrisma, tenantId, coach, first, storage)).rejects.toThrow('Forbidden');
    await adminPrisma.client.update({ where: { id: first }, data: { photoConsent: false } });
    await expect(read()).rejects.toThrow('denied');
    await expect(link(owner)).rejects.toThrow('denied');
    await expect(upload()).rejects.toThrow('not permitted');
    await adminPrisma.client.update({ where: { id: first }, data: { photoConsent: true } });
    const remove = storage.delete.bind(storage);
    storage.delete = async () => { throw new Error('offline'); };
    expect(await withdrawPhotoConsent(appPrisma, tenantId, member.id, first, storage)).toEqual({ withdrawn: true, pendingDeletion: 1 });
    await expect(read()).rejects.toThrow('denied');
    await adminPrisma.client.update({ where: { id: first }, data: { photoConsent: true } }); // stale cache cannot re-enable consent
    await expect(upload()).rejects.toThrow('not permitted');
    storage.delete = remove;
    expect(await withdrawPhotoConsent(appPrisma, tenantId, owner, first, storage)).toEqual({ withdrawn: true, pendingDeletion: 0 });
    await expect(storage.readPrivate(key)).rejects.toThrow('not found');
    const history = await listEvaluationsForUser(appPrisma, tenantId, owner, first);
    expect(history[0]).toMatchObject({ photos: [], photosRemoved: true, measurements: { weight: 65 } });
    expect(await adminPrisma.consentRecord.count({ where: { clientId: first, state: 'withdrawn' } })).toBe(1);
  });

  it('enrolls a client, creates a subscription, and advances after baseline intake', async () => {
    const ownerUserId = randomUUID(); const ownerPartyId = randomUUID(); const coachPartyId = randomUUID();
    await withTenant(appPrisma, tenantId, async (tx) => {
      await tx.user.create({ data: { id: ownerUserId, tenantMemberships: { create: { tenantId } }, email: `${randomUUID()}@fitcrew.test`, name: 'Lifecycle Owner' } });
      await tx.party.createMany({ data: [
        { id: ownerPartyId, tenantId, userId: ownerUserId, kind: 'person', displayName: 'Lifecycle Owner', status: 'active' },
        { id: coachPartyId, tenantId, kind: 'person', displayName: 'Lifecycle Coach', status: 'active' },
      ] });
      await tx.roleAssignment.createMany({ data: [
        { tenantId, partyId: ownerPartyId, role: 'OwnerAdmin', scopeType: 'tenant', validFrom: new Date('2026-01-01') },
        { tenantId, partyId: coachPartyId, role: 'Coach', scopeType: 'tenant', validFrom: new Date('2026-01-01') },
      ] });
    });
    const enrolled = await enrollClientForUser(appPrisma, tenantId, ownerUserId, { name: 'Baseline Client', price: '3500', coachPartyId, organizationId: null, schedule: { days: ['monday'] }, photoConsent: false, subscriptionDurationMonths: 3 });
    expect((await listClientsForUser(appPrisma, tenantId, ownerUserId)).some((client) => client.clientId === enrolled.clientId)).toBe(true);
    const baseline = await recordBaselineForUser(appPrisma, tenantId, ownerUserId, { clientId: enrolled.clientId, measurements: { weight: 80, bmi: 25 }, postureNotes: 'Initial assessment' });
    expect(baseline.clientId).toBe(enrolled.clientId);
    await withTenant(appPrisma, tenantId, async (tx) => {
      await expect(tx.evaluation.findFirst({ where: { id: baseline.evaluationId } })).resolves.toMatchObject({ type: 'baseline' });
      await expect(tx.subscription.count({ where: { clientId: enrolled.clientId } })).resolves.toBe(1);
    });
  });
});

async function seedTenant(prisma: PrismaClient, id: string, name: string, currency: string): Promise<void> {
  await prisma.tenant.upsert({
    where: { id },
    update: { name, status: 'trial' },
    create: { id, name, status: 'trial' },
  });

  await prisma.tenantConfig.upsert({
    where: { tenantId: id },
    update: {
      currency,
      defaultCommissionRate: 10,
      defaultCommissionLifespanMonths: 3,
      defaultEvaluationCadence: 'monthly',
      feeBearer: 'tenant',
      satisfactionMode: 'per_session',
    },
    create: {
      tenantId: id,
      currency,
      defaultCommissionRate: 10,
      defaultCommissionLifespanMonths: 3,
      defaultEvaluationCadence: 'monthly',
      feeBearer: 'tenant',
      satisfactionMode: 'per_session',
    },
  });
}

function loadPackageEnv(): void {
  const envPath = resolve(process.cwd(), '.env');

  if (!existsSync(envPath)) {
    return;
  }

  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const match = /^([A-Z_][A-Z0-9_]*)=(.*)$/.exec(line.trim());
    if (match === null || process.env[match[1]] !== undefined) {
      continue;
    }

    process.env[match[1]] = match[2].replace(/^"(.*)"$/, '$1');
  }
}
