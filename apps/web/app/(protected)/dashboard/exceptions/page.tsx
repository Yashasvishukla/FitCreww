import Link from 'next/link';
import { auth } from '@/auth';
import { cleanOwnerDashboardError, getOwnerDashboard, getPrincipalForUser, prisma } from '@fitcrew/db';
import { defaultWorkspacePath, isTenantOwner, requireTenantContext } from '@/lib/authorization';
import { NetworkNav } from '../../network-nav';
import { redirect } from 'next/navigation';
import { AccessFallback } from '../../access-fallback';

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

export default async function ExceptionsPage({ searchParams }: { searchParams: { tenantId?: string } }) {
  const session = await auth();
  if (!session?.user?.id) return null;
  const tenantId = requireTenantContext(searchParams.tenantId);
  const query = '?' + new URLSearchParams({ tenantId });
  const principal = await getPrincipalForUser(prisma, tenantId, session.user.id).catch(() => null);
  if (!isTenantOwner(principal)) {
    const destination = defaultWorkspacePath(principal, tenantId);
    if (destination) redirect(destination);
    return <main className="dashboard-page">
      <NetworkNav tenantId={tenantId} />
      <AccessFallback tenantId={tenantId} title="Exceptions are not available" message="You are signed in, but this account does not have owner access in the selected workspace." primaryHref="/dashboard" primaryLabel="Go to workspace" />
    </main>;
  }

  try {
    const { exceptions, refreshedAt } = await getOwnerDashboard(prisma, tenantId, session.user.id);
    const client = (id: string) => `/clients/${id}${query}`;
    return <main className="dashboard-page">
      <NetworkNav tenantId={tenantId} />
      <header className="dashboard-header">
        <div><h1>Needs attention</h1></div>
        <Link className="secondary-button" href={`/dashboard${query}`}>Back to overview</Link>
      </header>
      <div className="exception-sections">
        <ExceptionSection id="subscriptions" title="Expired subscriptions"
          description="Renew or review clients whose active subscription has ended." empty="No lapsed subscriptions.">
          {exceptions.lapsedSubscriptions.map(row => <ExceptionRow key={row.clientId} name={row.clientName}
            detail={`Subscription ended ${row.endDate}`} href={client(row.clientId)} action="Open client" />)}
        </ExceptionSection>
        <ExceptionSection id="evaluations" title="Evaluations due"
          description="Record a baseline or check-in for clients due for an evaluation." empty="No evaluations due.">
          {exceptions.overdueEvaluations.map(row => <ExceptionRow key={`${row.clientId}-${row.dueDate}`} name={row.clientName}
            detail={`Due ${row.dueDate}`} href={client(row.clientId) + '&capture=' + row.capture} action="Record evaluation" />)}
        </ExceptionSection>
        <ExceptionSection id="inactive" title="Inactive clients"
          description="No training session was logged in the last 30 days." empty="No inactive clients.">
          {exceptions.inactiveClients.map(row => <ExceptionRow key={row.clientId} name={row.clientName}
            detail="No recent session activity" href={client(row.clientId)} action="Review client" />)}
        </ExceptionSection>
        <ExceptionSection id="payouts" title="Coach payouts due"
          description="Review outstanding payouts by month." empty="No unsettled coach payables.">
          {exceptions.unsettledPayables.map(row => <ExceptionRow key={row.coachPartyId} name={row.coachName}
            detail={`${inr.format(row.amount)} outstanding`}
            href={row.reportingMonth
              ? '/earnings?' + new URLSearchParams({ tenantId, coachPartyId: row.coachPartyId, month: row.reportingMonth }) + '#prepare-payout'
              : '/earnings' + query}
            action="Review payout" />)}
        </ExceptionSection>
      </div>
      <p className="dashboard-refresh">Last refreshed {new Date(refreshedAt).toLocaleString('en-IN')}</p>
    </main>;
  } catch (error) {
    return <main className="dashboard-page">
      <NetworkNav tenantId={tenantId} />
      <AccessFallback tenantId={tenantId} eyebrow="Exceptions" title="Exceptions could not be loaded" message={cleanOwnerDashboardError(error)} primaryHref="/dashboard" primaryLabel="Back to overview" />
    </main>;
  }
}

function ExceptionSection({ id, title, description, empty, children }: {
  id: string; title: string; description: string; empty: string; children: React.ReactNode[];
}) {
  return <section className="surface" id={id}>
    <div className="section-heading">
      <div><h2>{title}</h2><p className="muted">{description}</p></div>
      <span className="count-label">{children.length}</span>
    </div>
    <div className="data-list">{children.length ? children : <p className="muted">{empty}</p>}</div>
  </section>;
}

function ExceptionRow({ name, detail, href, action }: { name: string; detail: string; href: string; action: string }) {
  return <article className="data-row">
    <div><h3>{name}</h3><p className="muted">{detail}</p></div>
    <Link className="secondary-button" href={href} aria-label={`${action} for ${name}`}>{action}</Link>
  </article>;
}
