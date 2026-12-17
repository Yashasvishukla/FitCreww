import { describe, expect, it } from 'vitest';
import {
  canAccess,
  createAccessGate,
  CLIENT_LIFECYCLE_MODULE,
  IDENTITY_ACCESS_MODULE,
  MEDIA_MODULE,
  MONEY_MODULE,
  NETWORK_MODULE,
  NOTIFICATIONS_MODULE,
  PLATFORM_MODULE,
} from '../src/index.js';

const tenantId = 'tenant-1';
const ownerId = 'owner-1';
const coachId = 'coach-1';
const otherCoachId = 'coach-2';

const owner = {
  tenantId,
  partyId: ownerId,
  assignments: [{ role: 'OwnerAdmin' as const, scopeType: 'tenant' as const, scopeId: null, validFrom: '2026-01-01', validTo: null }],
};

const coach = {
  tenantId,
  partyId: coachId,
  assignments: [{ role: 'Coach' as const, scopeType: 'tenant' as const, scopeId: null, validFrom: '2026-01-01', validTo: null }],
};

describe('@fitcrew/application module barrels', () => {
  it('exposes exactly the seven modules named in Architecture §12', () => {
    expect([
      IDENTITY_ACCESS_MODULE,
      NETWORK_MODULE,
      CLIENT_LIFECYCLE_MODULE,
      MONEY_MODULE,
      MEDIA_MODULE,
      PLATFORM_MODULE,
      NOTIFICATIONS_MODULE,
    ]).toEqual([
      'identity-access',
      'network',
      'client-lifecycle',
      'money',
      'media',
      'platform',
      'notifications',
    ]);
  });
});

describe('AccessGate permission matrix', () => {
  it('denies by default when the principal has no effective assignment', () => {
    expect(canAccess({ tenantId, partyId: coachId, assignments: [] }, 'read', { type: 'client', coachPartyId: coachId })).toBe(false);
    expect(canAccess(coach, 'read', { type: 'ledger' })).toBe(false);
  });

  it('allows an owner to access tenant resources', () => {
    expect(canAccess(owner, 'read', { type: 'engagement', id: 'edge-1' })).toBe(true);
    expect(canAccess(owner, 'update', { type: 'config' })).toBe(true);
  });

  it('allows a coach only their own client resources', () => {
    expect(canAccess(coach, 'read', { type: 'session', id: 'session-1', coachPartyId: coachId })).toBe(true);
    expect(canAccess(coach, 'read', { type: 'session', id: 'session-2', coachPartyId: otherCoachId })).toBe(false);
    expect(canAccess(coach, 'read', { type: 'engagement', id: 'edge-1', coachPartyId: coachId })).toBe(false);
  });

  it('allows a coach to collect only for their assigned clients', () => {
    expect(canAccess(coach, 'create', { type: 'payment', coachPartyId: coachId, clientId: 'client-1' })).toBe(true);
    expect(canAccess(coach, 'update', { type: 'payment', coachPartyId: coachId, clientId: 'client-1' })).toBe(false);
    expect(canAccess(coach, 'create', { type: 'payment', coachPartyId: otherCoachId, clientId: 'client-2' })).toBe(false);
  });

  it('unions owner and coach capabilities for one principal', () => {
    const ownerCoach = { ...owner, assignments: [...owner.assignments, ...coach.assignments] };
    expect(canAccess(ownerCoach, 'read', { type: 'ledger' })).toBe(true);
    expect(canAccess(ownerCoach, 'read', { type: 'session', coachPartyId: coachId })).toBe(true);
  });

  it('writes a denial through the audit writer', async () => {
    const audits: unknown[] = [];
    const gate = createAccessGate(new Date('2026-09-04T00:00:00.000Z'), async (audit) => audits.push(audit));
    const allowed = await gate.can(coach, 'read', { type: 'session', id: 'session-2', coachPartyId: otherCoachId });

    expect(allowed).toBe(false);
    expect(audits).toEqual([expect.objectContaining({
      tenantId,
      actorPartyId: coachId,
      action: 'read',
      resourceType: 'session',
      resourceId: 'session-2',
      after: { allowed: false, reason: 'denied' },
    })]);
  });

  it('returns query predicates instead of an in-memory filter', () => {
    const today = new Date('2026-09-04');
    expect(createAccessGate(today).scopeQuery(coach, 'Client')).toEqual({
      tenantId, currentCoachAssignment: { coachPartyId: coachId, validFrom: { lte: today }, OR: [{ validTo: null }, { validTo: { gte: today } }] },
    });
    expect(createAccessGate().scopeQuery(owner, 'Client')).toEqual({ tenantId });
    expect(createAccessGate().scopeQuery(coach, 'Engagement')).toEqual({ id: { in: [] } });
  });

  it('keeps a coach who is also an OrgAdmin bounded to the admin organization', () => {
    const orgAdminCoach = {
      tenantId,
      partyId: coachId,
      assignments: [
        { role: 'OrgAdmin' as const, scopeType: 'organization' as const, scopeId: 'org-1', validFrom: '2026-01-01', validTo: null },
        { role: 'Coach' as const, scopeType: 'tenant' as const, scopeId: null, validFrom: '2026-01-01', validTo: null },
      ],
    };

    expect(createAccessGate().scopeQuery(orgAdminCoach, 'Client')).toEqual({
      tenantId,
      organizationId: { in: ['org-1'] },
    });
  });

  it('keeps organization administrators to member management and read-only progress', () => {
    const orgAdmin = {
      tenantId,
      partyId: 'org-admin-1',
      assignments: [{ role: 'OrgAdmin' as const, scopeType: 'organization' as const, scopeId: 'org-1', validFrom: '2026-01-01', validTo: null }],
    };

    expect(canAccess(orgAdmin, 'create', { type: 'client', organizationId: 'org-1' })).toBe(true);
    expect(canAccess(orgAdmin, 'update', { type: 'client', organizationId: 'org-1' })).toBe(true);
    expect(canAccess(orgAdmin, 'read', { type: 'evaluation', organizationId: 'org-1' })).toBe(false);
    expect(canAccess(orgAdmin, 'update', { type: 'session', organizationId: 'org-1' })).toBe(false);
    expect(canAccess(orgAdmin, 'update', { type: 'plan', organizationId: 'org-1' })).toBe(false);
    expect(canAccess(orgAdmin, 'read', { type: 'photo', organizationId: 'org-1' })).toBe(false);
    expect(canAccess(orgAdmin, 'read', { type: 'client', organizationId: 'org-2' })).toBe(false);
  });

  it('does not honor an expired owner assignment', () => {
    const expiredOwner = {
      ...owner,
      assignments: [{ ...owner.assignments[0]!, validTo: '2026-01-02' }],
    };

    expect(canAccess(expiredOwner, 'read', { type: 'ledger' }, new Date('2026-09-04T00:00:00.000Z'))).toBe(false);
  });
});
