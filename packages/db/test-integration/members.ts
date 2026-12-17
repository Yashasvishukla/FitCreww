import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { enrollClientForUser, withTenant } from '../src/index.js';

/** A fresh workspace for each test. Both members are assigned to the same coach. */
export async function memberFixture(admin: PrismaClient, app: PrismaClient) {
  const tenantId = randomUUID();
  const owner = randomUUID(), coach = randomUUID(), partner = randomUUID();
  const ownerParty = randomUUID(), coachParty = randomUUID(), partnerParty = randomUUID();
  const x = randomUUID(), y = randomUUID();
  const today = new Date(new Date().toISOString().slice(0, 10));
  const yesterday = new Date(today.getTime() - 86400000);
  const tomorrow = new Date(today.getTime() + 86400000);
  await admin.tenant.create({ data: { id: tenantId, name: 'Member test', status: 'active' } });
  await withTenant(app, tenantId, async (tx) => {
    for (const id of [owner, coach, partner]) {
      await tx.user.create({ data: { id, email: `${id}@fitcrew.test`, tenantMemberships: { create: { tenantId } } } });
    }
    await tx.party.createMany({ data: [
      { id: ownerParty, tenantId, userId: owner, kind: 'person', displayName: 'Owner' },
      { id: coachParty, tenantId, userId: coach, kind: 'person', displayName: 'Coach' },
      { id: partnerParty, tenantId, userId: partner, kind: 'person', displayName: 'Partner' },
    ] });
    for (const id of [x, y]) {
      const party = await tx.party.create({ data: { tenantId, kind: 'institution', displayName: id } });
      await tx.organization.create({ data: { id, tenantId, partyId: party.id, agreementTerms: { amount: '24500' } } });
    }
    await tx.roleAssignment.createMany({ data: [
      { tenantId, partyId: ownerParty, role: 'OwnerAdmin', scopeType: 'tenant', validFrom: yesterday },
      { tenantId, partyId: coachParty, role: 'Coach', scopeType: 'organization', scopeId: x, validFrom: yesterday, validTo: today },
      { tenantId, partyId: coachParty, role: 'Coach', scopeType: 'organization', scopeId: y, validFrom: yesterday },
      { tenantId, partyId: partnerParty, role: 'OrgAdmin', scopeType: 'organization', scopeId: x, validFrom: yesterday },
    ] });
    await tx.engagement.create({ data: {
      tenantId, upstreamPartyId: ownerParty, downstreamPartyId: coachParty,
      commissionRate: '15.00', commissionLifespanMonths: 3, validFrom: yesterday,
    } });
    await tx.tenantConfig.create({ data: {
      tenantId, currency: 'INR', defaultCommissionRate: 10, defaultCommissionLifespanMonths: 3,
      defaultEvaluationCadence: 'monthly', feeBearer: 'tenant', satisfactionMode: 'per_session',
    } });
  });

  const enroll = (organizationId: string, name: string, email?: string) => enrollClientForUser(app, tenantId, owner, {
    name, email, password: email && randomUUID(), price: '3500', coachPartyId: coachParty, organizationId,
    schedule: {}, photoConsent: true, subscriptionDurationMonths: 3,
  });
  const email = `${randomUUID()}@fitcrew.test`;
  const { clientId: first } = await enroll(x, 'First member', email);
  const { clientId: second } = await enroll(y, 'Second member');
  const member = await admin.user.findUniqueOrThrow({ where: { email } });
  return { tenantId, owner, coach, partner, partnerParty, coachParty, x, y, first, second, member, enroll, today, yesterday, tomorrow };
}
