import { DirectoryHeading } from '../directory-heading';
import { auth } from '@/auth';
import { getPrincipalForUser, listClientsForUser, listCoachRosterForUser, listOrganizationsForUser, prisma } from '@fitcrew/db';
import { ClientHome } from '../client-home';
import { EnrollmentForm } from './enrollment-form';
import { NetworkNav } from '../network-nav';
import { hasRole, requireFeature, requireTenantContext } from '@/lib/authorization';
import { ClientList } from './client-list';
import { AccessFallback } from '../access-fallback';

export default async function ClientsPage({ searchParams }: { searchParams: { tenantId?: string; add?: string } }) {
  const session = await auth(); if (!session?.user?.id) return null; const tenantId = requireTenantContext(searchParams.tenantId);
  const principal = await getPrincipalForUser(prisma, tenantId, session.user.id).catch(() => null);
  if (principal && hasRole(principal, 'Client') && !hasRole(principal, 'OwnerAdmin')) {
    const own = await listClientsForUser(prisma, tenantId, session.user.id);
    const client = own[0];
    if (client) return <ClientHome tenantId={tenantId} userId={session.user.id} clientId={client.clientId} name={client.name} photoConsent={client.photoConsent} pendingPhotoDeletion={client.pendingPhotoDeletion} />;
  }
  const authorizedPrincipal = await requireFeature(session.user.id, tenantId, ['OwnerAdmin', 'Coach', 'OrgAdmin']);
  let clients: Awaited<ReturnType<typeof listClientsForUser>> = []; let coaches: Awaited<ReturnType<typeof listCoachRosterForUser>> = []; let organizations: Awaited<ReturnType<typeof listOrganizationsForUser>> = []; let loadError = false;
  try { clients = await listClientsForUser(prisma, tenantId, session.user.id); } catch { loadError = true; }
  const organizationAdmin = hasRole(authorizedPrincipal, 'OrgAdmin') && !hasRole(authorizedPrincipal, 'OwnerAdmin');
  if (hasRole(authorizedPrincipal, 'OwnerAdmin')) {
    try { [coaches, organizations] = await Promise.all([listCoachRosterForUser(prisma, tenantId, session.user.id), listOrganizationsForUser(prisma, tenantId, session.user.id)]); } catch { /* Auxiliary owner data should not hide the client roster. */ }
  } else if (organizationAdmin) {
    try {
      organizations = await listOrganizationsForUser(prisma, tenantId, session.user.id);
      const byPartyId = new Map(organizations.flatMap((organization) => organization.coaches).map((coach) => [coach.partyId, coach]));
      coaches = [...byPartyId.values()].map((coach) => ({ partyId: coach.partyId, displayName: coach.displayName, email: null, engagementId: '', commissionRate: '0', commissionLifespanMonths: 1, validFrom: '', validTo: null }));
    } catch { /* Organization options are optional for the roster view. */ }
  } else if (hasRole(authorizedPrincipal, 'Coach')) {
    coaches = [{ partyId: authorizedPrincipal.partyId, displayName: 'Myself', email: null, engagementId: '', commissionRate: '0', commissionLifespanMonths: 1, validFrom: '', validTo: null }];
    try { organizations = await listOrganizationsForUser(prisma, tenantId, session.user.id); } catch { /* Organization labels are optional for the roster. */ }
  } else {
    try {
      organizations = await listOrganizationsForUser(prisma, tenantId, session.user.id);
      const byPartyId = new Map(organizations.flatMap((organization) => organization.coaches).map((coach) => [coach.partyId, coach]));
      coaches = [...byPartyId.values()].map((coach) => ({ partyId: coach.partyId, displayName: coach.displayName, email: null, engagementId: '', commissionRate: '0', commissionLifespanMonths: 1, validFrom: '', validTo: null }));
    } catch { /* Organization options are optional for the roster view. */ }
  }
  return (
    <main className="dashboard-page clients-page">
      <NetworkNav tenantId={tenantId} />
      <DirectoryHeading title="Clients" count={clients.length} action="Add client" open={searchParams.add === '1'}>
        <EnrollmentForm tenantId={tenantId} coaches={coaches.map((coach) => ({ id: coach.partyId, label: coach.displayName }))} organizations={organizations.map((organization) => ({ id: organization.organizationId, label: organization.name }))} organizationRequired={organizationAdmin} />
      </DirectoryHeading>
      <section className="surface directory-panel" aria-label="Clients">
          {loadError ? <AccessFallback tenantId={tenantId} eyebrow="Clients" title="Client workspace could not be loaded" message="Your account is signed in, but the client roster for this scope is unavailable. Ask an administrator to verify your coach or organization assignment." primaryHref="/dashboard" primaryLabel="Go to workspace" /> : clients.length === 0 ? <div className="client-empty-state"><strong>No clients yet</strong><p>{organizationAdmin ? 'Add a member or check your organization access.' : 'Add a client to set up their training schedule.'}</p></div> : (
            <ClientList tenantId={tenantId} clients={clients} showTrainingAction={hasRole(authorizedPrincipal, 'OwnerAdmin') || hasRole(authorizedPrincipal, 'Coach')} organizations={organizations.map((organization) => ({ id: organization.organizationId, name: organization.name }))} />
          )}
      </section>
    </main>
  );
}
