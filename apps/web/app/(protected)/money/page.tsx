import { auth } from '@/auth';
import { getMoneyWorkspaceForUser, getRazorpayCheckoutMode, prisma } from '@fitcrew/db';
import { NetworkNav } from '../network-nav';
import { MoneyWorkspace } from './workspace';
import { requireFeature, requireTenantContext } from '@/lib/authorization';
import { AccessFallback } from '../access-fallback';

export default async function MoneyPage({ searchParams }: {
  searchParams: { tenantId?: string; month?: string; q?: string; status?: string; page?: string };
}) {
  const session = await auth();
  if (!session?.user?.id) return null;
  const tenantId = requireTenantContext(searchParams.tenantId);
  await requireFeature(session.user.id, tenantId, ['OwnerAdmin', 'Coach']);
  try {
    const filter = searchParams.status;
    const status = filter === 'pending' || filter === 'confirmed' || filter === 'reversed' ? filter : undefined;
    const page = typeof searchParams.page === 'string' && /^\d{1,5}$/.test(searchParams.page) ? Number(searchParams.page) : 1;
    const data = await getMoneyWorkspaceForUser(prisma, tenantId, session.user.id, searchParams.month, {
      query: typeof searchParams.q === 'string' ? searchParams.q : undefined, status, page,
    });
    const { ownerAccess, collected, refunded, reportingPeriod, payments, collectionsDue, organizations, refundCoachClawbackRate, activity } = data;
    return (
      <main className="dashboard-page money-page">
        <NetworkNav tenantId={tenantId} />
        <MoneyWorkspace key={JSON.stringify([tenantId, reportingPeriod.key, activity.page, activity.status, activity.query])}
          tenantId={tenantId} checkoutMode={getRazorpayCheckoutMode()}
          initial={{ ownerAccess, collected, refunded, reportingPeriod, payments, collectionsDue, organizations, refundCoachClawbackRate, activity }} />
      </main>
    );
  } catch {
    return <main className="dashboard-page money-page"><NetworkNav tenantId={tenantId} /><AccessFallback tenantId={tenantId} title="Payments are unavailable" message="Try reloading Payments. If the problem continues, ask your workspace administrator to check your access." primaryHref="/money" primaryLabel="Reload payments" /></main>;
  }
}
