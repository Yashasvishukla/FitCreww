import { auth } from '@/auth';
import { getMoneyWorkspaceForUser, prisma } from '@fitcrew/db';
import { NetworkNav } from '../network-nav';
import { MoneyWorkspace } from './workspace';
import { requireFeature, requireTenantContext } from '@/lib/authorization';
import { AccessFallback } from '../access-fallback';

const checkoutMode = process.env.PAYMENT_GATEWAY_MODE === 'mock'
  ? 'mock'
  : process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET
    ? process.env.RAZORPAY_KEY_ID.startsWith('rzp_test_') ? 'test' : 'live'
    : 'unavailable';

export default async function MoneyPage({ searchParams }: { searchParams: { tenantId?: string; month?: string } }) {
  const session = await auth();
  if (!session?.user?.id) return null;
  const tenantId = requireTenantContext(searchParams.tenantId);
  await requireFeature(session.user.id, tenantId, ['OwnerAdmin', 'Coach']);
  try {
    const data = await getMoneyWorkspaceForUser(prisma, tenantId, session.user.id, searchParams.month);
    return (
      <main className="dashboard-page money-page">
        <NetworkNav tenantId={tenantId} />
        <MoneyWorkspace key={tenantId + data.reportingPeriod.key} tenantId={tenantId} initial={data} checkoutMode={checkoutMode} />
      </main>
    );
  } catch {
    return <main className="dashboard-page money-page"><NetworkNav tenantId={tenantId} /><AccessFallback tenantId={tenantId} title="Payments are not available" message="You are signed in, but payments and reconciliation are not available to this account in the selected workspace. Ask an administrator to verify your role." primaryHref="/dashboard" primaryLabel="Go to workspace" /></main>;
  }
}
