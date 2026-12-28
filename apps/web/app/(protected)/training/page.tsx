import { auth } from '@/auth';
import { listTrainingDashboardForUser, prisma } from '@fitcrew/db';
import { NetworkNav } from '../network-nav';
import { TrainingWorkspace } from './training-workspace';
import { requireFeature, requireTenantContext } from '@/lib/authorization';
import { AccessFallback } from '../access-fallback';

export default async function TrainingPage({ searchParams }: { searchParams: { tenantId?: string; clientId?: string; log?: string; view?: string } }) {
  const session = await auth();
  if (!session?.user?.id) return null;
  const tenantId = requireTenantContext(searchParams.tenantId);
  await requireFeature(session.user.id, tenantId, ['OwnerAdmin', 'Coach']);
  let dashboard: Awaited<ReturnType<typeof listTrainingDashboardForUser>> | null = null;
  let loadError = false;
  try {
    dashboard = await listTrainingDashboardForUser(prisma, tenantId, session.user.id, searchParams.clientId);
  } catch {
    loadError = true;
  }
  const openLogger = searchParams.log === '1';
  const initialView = openLogger ? 'log' : searchParams.view === 'history' ? 'history' : 'progress';
  const logClientUnavailable = openLogger && !!searchParams.clientId && !dashboard?.clients.some((client) => client.clientId === searchParams.clientId);
  return (
    <main className="dashboard-page training-page">
      <NetworkNav tenantId={tenantId} />
      <header className="page-title"><h1>Training</h1></header>
      {loadError || !dashboard ? (
        <AccessFallback
          tenantId={tenantId}
          eyebrow="Training"
          title="Training workspace could not be loaded"
          message="Your sign-in is valid, but the training data for this workspace is not available to your current role. Ask an administrator to check your coach or organization assignment."
          primaryHref="/dashboard"
          primaryLabel="Go to workspace"
        />
      ) : logClientUnavailable ? (
        <AccessFallback
          tenantId={tenantId}
          title="This client is unavailable"
          message="Choose a client from your roster to log a session."
          primaryHref="/clients"
          primaryLabel="Open clients"
        />
      ) : <TrainingWorkspace
        key={JSON.stringify([tenantId, searchParams.clientId, initialView])}
        initialView={initialView}
        initialClientId={searchParams.clientId}
        openLogger={openLogger}
        tenantId={tenantId}
        dashboard={dashboard}
      />}
    </main>
  );
}
