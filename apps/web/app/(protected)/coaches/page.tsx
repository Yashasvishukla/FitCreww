import { DirectoryHeading } from '../directory-heading';
import { auth } from '@/auth';
import { listCoachRosterForUser } from '@fitcrew/db';
import { CoachInviteForm } from './invite-form';
import { NetworkNav } from '../network-nav';
import { requireFeature, requireTenantContext } from '@/lib/authorization';
import { CoachList } from './coach-list';
import { AccessFallback } from '../access-fallback';

export default async function CoachesPage({ searchParams }: { searchParams: { tenantId?: string; add?: string } }) {
  const session = await auth();
  if (!session?.user?.id) return null;
  const tenantId = requireTenantContext(searchParams.tenantId);
  await requireFeature(session.user.id, tenantId, ['OwnerAdmin']);
  let coaches; let loadError = false;
  try { coaches = await listCoachRosterForUser((await import('@fitcrew/db')).prisma, tenantId, session.user.id); }
  catch { coaches = []; loadError = true; }
  return (
    <main className="dashboard-page coaches-page">
      <NetworkNav tenantId={tenantId} />
      <DirectoryHeading title="Coaches" count={coaches.length} action="Invite coach" open={searchParams.add === '1'} description="The invitation expires in 24 hours.">
        <CoachInviteForm tenantId={tenantId} />
      </DirectoryHeading>
      <section className="surface directory-panel" aria-label="Coaches">
          {loadError ? (
            <AccessFallback tenantId={tenantId} eyebrow="Coaches" title="Coach roster could not be loaded" message="The workspace is open, but coach data is unavailable right now. Try again, or check that your owner access is still active." primaryHref="/coaches" primaryLabel="Try again" embedded />
          ) : coaches.length === 0 ? (
            <div className="coach-empty-state">
              <strong>No coaches yet</strong>
              <p>Invite a coach to start assigning clients.</p>
            </div>
          ) : (
            <CoachList tenantId={tenantId} coaches={coaches} />
          )}
      </section>
    </main>
  );
}
