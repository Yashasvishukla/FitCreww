import { auth } from '@/auth';
import { listTrainingDashboardForUser, prisma } from '@fitcrew/db';
import { NetworkNav } from '../network-nav';
import { TrainingWorkspace } from './training-workspace';
import { hasRole, requireFeature, requireTenantContext } from '@/lib/authorization';
import { AccessFallback } from '../access-fallback';

export default async function TrainingPage({ searchParams }: { searchParams: { tenantId?: string; clientId?: string } }) {
  const session = await auth();
  if (!session?.user?.id) return null;
  const tenantId = requireTenantContext(searchParams.tenantId);
  const principal = await requireFeature(session.user.id, tenantId, ['OwnerAdmin', 'Coach']);
  const canEditTraining = hasRole(principal, 'OwnerAdmin') || hasRole(principal, 'Coach');
  let dashboard: Awaited<ReturnType<typeof listTrainingDashboardForUser>> | null = null;
  let loadError = false;
  try {
    dashboard = await listTrainingDashboardForUser(prisma, tenantId, session.user.id, searchParams.clientId);
  } catch {
    loadError = true;
  }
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
      ) : <TrainingWorkspace key={searchParams.clientId} initialClientId={searchParams.clientId} tenantId={tenantId} dashboard={dashboard} canEdit={canEditTraining} showWorkoutHistory={hasRole(principal, 'OwnerAdmin')} />}
    </main>
  );
}
