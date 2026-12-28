import Link from 'next/link';
import { nutritionDayKey } from '@fitcrew/domain';
import { auth } from '@/auth';
import { getClientForUser, listClientPageForUser, listNutritionForUser, prisma, type NutritionDaySummary } from '@fitcrew/db';
import { NetworkNav } from '../network-nav';
import { hasRole, requireFeature, requireTenantContext } from '@/lib/authorization';
import { AccessFallback } from '../access-fallback';
import { NutritionPanel } from '../clients/[id]/nutrition-panel';
import { ClientSwitcher } from '../client-switcher';

export default async function NutritionPage({ searchParams }: { searchParams: { tenantId?: string; clientId?: string } }) {
  const session = await auth();
  if (!session?.user?.id) return null;
  const tenantId = requireTenantContext(searchParams.tenantId);
  const principal = await requireFeature(session.user.id, tenantId, ['OwnerAdmin', 'Coach', 'Client']);

  let clientPage: Awaited<ReturnType<typeof listClientPageForUser>>;
  try { clientPage = await listClientPageForUser(prisma, tenantId, session.user.id); } catch {
    return <main className="dashboard-page nutrition-page"><NetworkNav tenantId={tenantId} /><AccessFallback tenantId={tenantId} eyebrow="Nutrition" title="Nutrition workspace could not be loaded" message="You are signed in, but client nutrition access is unavailable in this workspace. Ask an administrator to verify your role or client assignment." primaryHref="/dashboard" primaryLabel="Go to workspace" /></main>;
  }

  let selected = searchParams.clientId ? clientPage.clients.find((client) => client.clientId === searchParams.clientId) ?? null : clientPage.clients[0] ?? null;
  if (searchParams.clientId && !selected) { try { selected = await getClientForUser(prisma, tenantId, session.user.id, searchParams.clientId); } catch { selected = null; } }
  const query = `tenantId=${encodeURIComponent(tenantId)}`;
  let nutrition: Awaited<ReturnType<typeof listNutritionForUser>> | null = null;
  if (selected) {
    try { nutrition = await listNutritionForUser(prisma, tenantId, session.user.id, selected.clientId); } catch { nutrition = null; }
  }
  const emptyNutrition: NutritionDaySummary = {
    date: nutritionDayKey(),
    totals: { calories: 0, proteinGrams: 0, carbGrams: 0, fatGrams: 0, fiberGrams: 0 },
    byMeal: {},
    entries: [],
  };

  return (
    <main className="dashboard-page nutrition-page">
      <NetworkNav tenantId={tenantId} />
      <header className="page-title">
        <h1>Nutrition</h1>
        {selected && clientPage.total > 1 && <ClientSwitcher tenantId={tenantId} selected={selected} initial={clientPage} />}
      </header>
      {selected ? <>
        {!hasRole(principal, 'Client') && <Link className="journal-profile" href={`/clients/${selected.clientId}?${query}`}>
          {clientPage.total > 1 ? 'View client profile' : selected.name + ' · View profile'}
        </Link>}
        <NutritionPanel key={selected.clientId} tenantId={tenantId} clientId={selected.clientId} initial={nutrition ?? emptyNutrition} loadError={!nutrition} />
      </> : <AccessFallback tenantId={tenantId} title="No client selected" message="Choose a client from your roster to start logging meals." primaryHref="/clients" primaryLabel="Open clients" />}
    </main>
  );
}
