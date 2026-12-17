import { auth } from '@/auth';
import { getEarningsForUser, prisma } from '@fitcrew/db';
import { NetworkNav } from '../network-nav';
import { EarningsWorkspace } from './workspace';
import { requireFeature, requireTenantContext } from '@/lib/authorization';
import { AccessFallback } from '../access-fallback';


export default async function EarningsPage({ searchParams }: { searchParams: { tenantId?: string; month?: string; coachPartyId?: string } }) {
  const session = await auth();
  if (!session?.user?.id) return null;
  const tenantId = requireTenantContext(searchParams.tenantId);
  await requireFeature(session.user.id, tenantId, ['OwnerAdmin', 'Coach']);
  try {
    const data = await getEarningsForUser(prisma, tenantId, session.user.id, searchParams.month);
    const coachPartyId = data.owner ? searchParams.coachPartyId : undefined;
    return <main className="dashboard-page earnings-page">
      <NetworkNav tenantId={tenantId} />
      <EarningsWorkspace key={JSON.stringify([tenantId, data.reportingPeriod.key, coachPartyId])}
        tenantId={tenantId} initial={data} initialCoachPartyId={coachPartyId} />
    </main>;
  } catch { return <main className="dashboard-page earnings-page"><NetworkNav tenantId={tenantId} /><AccessFallback tenantId={tenantId} eyebrow="Earnings" title="Earnings are not available" message="You are signed in, but earnings data is not available to this account in the selected workspace. Ask an administrator to verify your coach or owner role." primaryHref="/dashboard" primaryLabel="Go to workspace" /></main>; }
}
