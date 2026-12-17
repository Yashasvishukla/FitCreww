import {
  createAccessGate,
  effectiveDateFilter,
  type AccessGate,
  type Principal,
  type PrincipalAssignment,
} from '@fitcrew/application';
import { Prisma, PrismaClient } from '@prisma/client';
import type { TransactionCapableClient } from './with-tenant.js';
import { withTenant } from './with-tenant.js';

type TransactionClient = Prisma.TransactionClient;

export async function resolvePrincipal(
  tx: TransactionClient,
  tenantId: string,
  userId: string,
): Promise<Principal | null> {
  const party = await tx.party.findFirst({
    where: {
      tenantId, userId, status: 'active',
      tenant: { status: { in: ['active', 'trial'] }, userMemberships: { some: { userId } } },
    },
    select: { id: true, roleAssignments: { where: { tenantId, ...effectiveDateFilter() } } },
  });

  if (!party?.roleAssignments.length) return null;
  const ids = party.roleAssignments.flatMap((a) => a.scopeType === 'organization' && a.scopeId ? [a.scopeId] : []);
  const organizations = ids.length ? await tx.organization.findMany({
    where: { tenantId, id: { in: ids }, status: 'active' }, select: { id: true },
  }) : [];
  const grants = party.roleAssignments.filter((a) => {
    if (a.scopeType === 'organization') return (a.role === 'Coach' || a.role === 'OrgAdmin') && organizations.some((o) => o.id === a.scopeId);
    if (a.scopeType === 'self') return a.role === 'Client';
    return a.scopeType === 'tenant' && (a.role === 'OwnerAdmin' || a.role === 'Coach');
  });
  if (!grants.length) return null;

  return {
    tenantId,
    partyId: party.id,
    assignments: grants.map((assignment): PrincipalAssignment => ({
      role: assignment.role,
      scopeType: assignment.scopeType === 'organization' ? 'organization' : assignment.scopeType === 'self' ? 'self' : 'tenant',
      scopeId: assignment.scopeId,
      validFrom: assignment.validFrom.toISOString().slice(0, 10),
      validTo: assignment.validTo?.toISOString().slice(0, 10) ?? null,
    })),
  };
}

export function currentCoach(assignment: { clientId: string; coachPartyId: string; validFrom: Date; validTo: Date | null } | null, clientId: string) {
  const today = effectiveDateFilter().validFrom.lte;
  return assignment && assignment.clientId === clientId && assignment.validFrom <= today &&
    (!assignment.validTo || assignment.validTo >= today) ? assignment.coachPartyId : undefined;
}

export function accessGateForPrincipal(
  tx: TransactionClient,
  principal: Principal,
  now = new Date(),
): AccessGate {
  return createAccessGate(now, async (audit) => {
    await tx.auditLog.create({
      data: {
        tenantId: audit.tenantId,
        actorPartyId: audit.actorPartyId,
        action: audit.action,
        resourceType: audit.resourceType,
        resourceId: audit.resourceId,
        before: audit.before ?? Prisma.JsonNull,
        after: audit.after,
      },
    });
  });
}

export async function canUserAccess(
  prisma: PrismaClient,
  tenantId: string,
  userId: string,
  action: Parameters<AccessGate['can']>[1],
  resource: Parameters<AccessGate['can']>[2],
): Promise<boolean | null> {
  return withTenant(
    prisma as unknown as TransactionCapableClient<Prisma.TransactionClient>,
    tenantId,
    async (tx) => {
      const principal = await resolvePrincipal(tx, tenantId, userId);
      if (!principal) return null;
      return accessGateForPrincipal(tx, principal).can(principal, action, resource);
    },
  );
}

export async function getPrincipalForUser(prisma: PrismaClient, tenantId: string, userId: string): Promise<Principal | null> {
  return withTenant(prisma as unknown as TransactionCapableClient<Prisma.TransactionClient>, tenantId, (tx) => resolvePrincipal(tx, tenantId, userId));
}
