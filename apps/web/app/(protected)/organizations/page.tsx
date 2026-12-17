import { DirectoryHeading } from '../directory-heading';
import { auth } from '@/auth';
import { getOrgDashboardForUser, listOrganizationsForUser, prisma } from '@fitcrew/db';
import { OrganizationCreateForm } from './create-form';
import { NetworkNav } from '../network-nav';
import { hasRole, requireFeature, requireTenantContext } from '@/lib/authorization';
import { OrgDashboard } from './org-dashboard';
import { OrganizationList } from './organization-list';
import { AccessFallback } from '../access-fallback';

export default async function OrganizationsPage({ searchParams }: { searchParams: { tenantId?: string; add?: string } }) {
  const session = await auth();
  if (!session?.user?.id) return null;
  const tenantId = requireTenantContext(searchParams.tenantId);
  const principal = await requireFeature(session.user.id, tenantId, ['OwnerAdmin', 'OrgAdmin']);
  const canCreate = hasRole(principal, 'OwnerAdmin');
  if (!canCreate) {
    try { return <main className="dashboard-page organizations-page"><NetworkNav tenantId={tenantId} /><OrgDashboard tenantId={tenantId} data={await getOrgDashboardForUser(prisma, tenantId, session.user.id)} /></main>; } catch { return <main className="dashboard-page organizations-page"><NetworkNav tenantId={tenantId} /><AccessFallback tenantId={tenantId} eyebrow="Organizations" title="No organization access found" message="You are signed in, but this account is not assigned to an active organization in this workspace. Ask the workspace owner to connect your role to the correct organization." primaryHref="/profile" primaryLabel="Review account" /></main>; }
  }
  let organizations: Awaited<ReturnType<typeof listOrganizationsForUser>> = [];
  let loadError = false;
  try { organizations = await listOrganizationsForUser(prisma, tenantId, session.user.id); } catch { loadError = true; }
  return (
    <main className="dashboard-page organizations-page">
      <NetworkNav tenantId={tenantId} />
      <DirectoryHeading title="Organizations" count={organizations.length} action="Add organization" open={searchParams.add === '1'} description="The administrator will receive an invitation by email.">
        <OrganizationCreateForm tenantId={tenantId} />
      </DirectoryHeading>
      <section className="surface directory-panel" aria-label="Organizations">
          {loadError ? <AccessFallback tenantId={tenantId} eyebrow="Organizations" title="Organization list could not be loaded" message="The workspace is open, but the organization roster is unavailable right now. Try again, or check that your owner access is still active." primaryHref="/organizations" primaryLabel="Try again" embedded /> : organizations.length === 0 ? (
            <div className="organization-empty-state"><strong>No organizations yet</strong><p>Add an organization to invite its administrator and assign a coach.</p></div>
          ) : (
            <OrganizationList tenantId={tenantId} organizations={organizations} />
          )}
      </section>
    </main>
  );
}
