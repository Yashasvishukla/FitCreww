import Link from 'next/link';
import { nutritionDayKey } from '@fitcrew/domain';
import { auth } from '@/auth';
import {
  listAssignableCoachesForUser,
  listClientsForUser,
  listEvaluationsForUser,
  listNutritionForUser,
  prisma,
  type NutritionDaySummary,
} from '@fitcrew/db';
import { BaselineForm } from './baseline-form';
import { EvaluationForm } from './evaluation-form';
import { ProgressPanel } from './progress-panel';
import { SatisfactionForm } from './satisfaction-form';
import { NetworkNav } from '../../network-nav';
import { hasRole, requireFeature, requireTenantContext } from '@/lib/authorization';
import { WithdrawPhotos } from '../withdraw-photos';
import { CoachAssignmentForm } from './coach-assignment-form';
import { AccessFallback } from '../../access-fallback';

type Evaluation = Awaited<ReturnType<typeof listEvaluationsForUser>>[number];

export default async function ClientIntakePage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { tenantId?: string; capture?: string };
}) {
  const session = await auth();
  if (!session?.user?.id) return null;
  const tenantId = requireTenantContext(searchParams.tenantId);
  const principal = await requireFeature(session.user.id, tenantId, ['OwnerAdmin', 'Coach', 'OrgAdmin']);
  let client = null;
  try {
    client =
      (await listClientsForUser(prisma, tenantId, session.user.id)).find((entry) => entry.clientId === params.id) ?? null;
  } catch {
    client = null;
  }
  if (!client)
    return (
      <main className="dashboard-page">
        <NetworkNav tenantId={tenantId} />
        <AccessFallback
          tenantId={tenantId}
          eyebrow="Client record"
          title="Client is not visible in this scope"
          message="The client may be outside your coach or organization assignment, archived, or no longer connected to this workspace. Use the client roster to open a record you can access."
          primaryHref="/clients"
          primaryLabel="Back to clients"
        />
      </main>
    );

  if (client.photoConsent === undefined) {
    const options = await listAssignableCoachesForUser(prisma, tenantId, session.user.id, client.organizationId).catch(
      () => [],
    );
    return (
      <main className="dashboard-page client-progress-page">
        <NetworkNav tenantId={tenantId} />
        <section className="surface client-record-card">
          <Link href={`/clients?tenantId=${encodeURIComponent(tenantId)}`}>‹ All clients</Link>
          <h1>{client.name}</h1>
          <p>Member status · {client.status}</p>
          <p>Coach · {client.coachName ?? 'Unassigned'}</p>
          {options.length > 0 && (
            <CoachAssignmentForm
              tenantId={tenantId}
              clientId={params.id}
              coaches={options}
              currentCoachId={client.coachPartyId}
            />
          )}
          <Link className="text-link" href={`/organizations?tenantId=${encodeURIComponent(tenantId)}`}>
            View progress summaries
          </Link>
        </section>
      </main>
    );
  }

  let evaluations: Evaluation[] = [];
  try {
    evaluations = await listEvaluationsForUser(prisma, tenantId, session.user.id, params.id);
  } catch {
    /* Keep the workspace usable if history is temporarily unavailable. */
  }
  let nutrition: NutritionDaySummary = {
    date: nutritionDayKey(),
    totals: { calories: 0, proteinGrams: 0, carbGrams: 0, fatGrams: 0, fiberGrams: 0 },
    byMeal: {},
    entries: [],
  };
  try {
    nutrition = await listNutritionForUser(prisma, tenantId, session.user.id, params.id);
  } catch {
    /* Nutrition has its own journal. */
  }
  let coaches: { partyId: string; displayName: string }[] = [];
  if (hasRole(principal, 'OwnerAdmin') || hasRole(principal, 'OrgAdmin')) {
    try {
      coaches = [...(await listAssignableCoachesForUser(prisma, tenantId, session.user.id, client.organizationId))];
    } catch {
      coaches = [];
    }
  }

  const baseline = evaluations.find((evaluation) => evaluation.type === 'baseline');
  const latest = evaluations.at(-1);
  const checkIns = evaluations.filter((evaluation) => evaluation.type !== 'baseline');
  const nutritionHref = `/nutrition?tenantId=${encodeURIComponent(tenantId)}&clientId=${encodeURIComponent(params.id)}`;
  const captureBaseline = searchParams.capture === 'baseline';
  const captureCheckIn = searchParams.capture === 'check-in';
  const baselineForm = (
    <details key="baseline" className="workspace-fold capture-fold" open={captureBaseline || !baseline}>
      <summary>{baseline ? 'Update baseline' : 'Record baseline'}</summary>
      <section id="baseline" className="surface client-capture-section">
        <div className="client-capture-intro">
          <p className="muted">Use the same scale and time of day for each measurement.</p>
          {!client.photoConsent ? <p className="client-consent-note">Photos require the client’s consent.</p> : null}
        </div>
        <BaselineForm tenantId={tenantId} clientId={params.id} photoConsent={client.photoConsent} />
      </section>
    </details>
  );
  const checkInForm = (
    <details key="check-in" className="workspace-fold capture-fold" open={captureCheckIn || !!baseline}>
      <summary>Record check-in</summary>
      <section id="check-in" className="surface client-capture-section">
        <div className="client-capture-intro">
          <p className="muted">Compare today’s measurements with the previous evaluation.</p>
        </div>
        <EvaluationForm tenantId={tenantId} clientId={params.id} photoConsent={client.photoConsent} />
      </section>
    </details>
  );

  return (
    <main className="dashboard-page client-progress-page">
      <NetworkNav tenantId={tenantId} />
      <header className="page-title record-title">
        <div>
          <Link className="text-link" href={`/clients?tenantId=${encodeURIComponent(tenantId)}`}>
            ‹ All clients
          </Link>
          <h1>{client.name}</h1>
        </div>
        <div className="client-progress-actions">
          <Link className="secondary-button" href={nutritionHref}>
            Nutrition
          </Link>
          <Link
            className="secondary-button"
            href={`/training?tenantId=${encodeURIComponent(tenantId)}&clientId=${encodeURIComponent(params.id)}`}
          >
            Training
          </Link>
          <a className="primary-button" href={baseline ? '#check-in' : '#baseline'}>
            {baseline ? 'Record check-in' : 'Record baseline'}
          </a>
        </div>
      </header>
      {captureBaseline ? baselineForm : captureCheckIn ? checkInForm : null}
      <div className="client-progress-metrics" aria-label="Client progress summary">
        <div>
          <span>Today’s intake</span>
          <strong>{nutrition.totals.calories}</strong>
          <small>kcal · {nutrition.entries.length} items</small>
        </div>
        <div>
          <span>Latest weight (kg)</span>
          <strong>{measurement(latest, 'weight') ?? '—'}</strong>
          <small>{latest ? `recorded ${formatShortDate(latest.evaluatedAt)}` : 'No record'}</small>
        </div>
        <div>
          <span>Check-ins</span>
          <strong>{checkIns.length}</strong>
          <small>{baseline ? 'Recorded' : 'No baseline'}</small>
        </div>
      </div>
      <div className="client-progress-layout">
        {evaluations.length > 0 && (
          <div className="client-progress-main">
            <section className="surface client-trajectory">
              <h2>Weight trend</h2>
              <ProgressPanel tenantId={tenantId} initial={evaluations} />
            </section>
            <section className="surface client-timeline">
              <div className="section-heading">
                <div>
                  <h2>Measurement history</h2>
                </div>
              </div>
              <div className="client-timeline-list">
                {[...evaluations].reverse().map((evaluation) => (
                  <article className="client-timeline-event" key={evaluation.id}>
                    <time>{formatShortDate(evaluation.evaluatedAt)}</time>
                    <div>
                      <h3>{evaluation.type === 'baseline' ? 'Baseline captured' : 'Progress check-in'}</h3>
                      <p>
                        {measurement(evaluation, 'weight')
                          ? `${measurement(evaluation, 'weight')} kg`
                          : 'Measurements saved'}
                        {measurement(evaluation, 'bodyFatPct')
                          ? ` · ${measurement(evaluation, 'bodyFatPct')}% body fat`
                          : ''}
                      </p>
                      {evaluation.photosRemoved && <p>Photo removed</p>}
                    </div>
                    <span>{deltaLabel(evaluation.deltas)}</span>
                  </article>
                ))}
              </div>
            </section>
          </div>
        )}
        <aside className="client-progress-side">
          <section className="surface client-record-card">
            <p className="eyebrow">Client setup</p>
            <div>
              <span>Baseline</span>
              <strong>{baseline ? 'Complete' : 'Needed'}</strong>
            </div>
            <div>
              <span>Photo consent</span>
              <strong>{client.photoConsent ? 'Granted' : 'Not granted'}</strong>
            </div>
            <div>
              <span>Client status</span>
              <strong>{client.status}</strong>
            </div>
          </section>
          {hasRole(principal, 'OwnerAdmin') && (client.photoConsent || client.pendingPhotoDeletion) && (
            <WithdrawPhotos tenantId={tenantId} clientId={params.id} granted={client.photoConsent} />
          )}
          {coaches.length ? (
            <details className="surface client-coach-card">
              <summary>
                {client.coachName ?? 'Assign a coach'} <span>Change coach</span>
              </summary>
              <CoachAssignmentForm
                tenantId={tenantId}
                clientId={params.id}
                coaches={coaches}
                currentCoachId={client.coachPartyId}
              />
            </details>
          ) : null}
        </aside>
      </div>

      {!captureBaseline && baselineForm}
      {!captureCheckIn && checkInForm}
      <details className="workspace-fold capture-fold">
        <summary>Session feedback</summary>
        <section className="surface client-feedback-section">
          <div>
            <h2>How did this session feel?</h2>
            <p className="muted">Capture feedback while it is still fresh.</p>
          </div>
          <SatisfactionForm tenantId={tenantId} clientId={params.id} />
        </section>
      </details>
    </main>
  );
}

function measurement(evaluation: Evaluation | undefined, key: string) {
  const value = Number((evaluation?.measurements as Record<string, unknown> | undefined)?.[key]);
  return Number.isFinite(value) ? value : null;
}
function formatShortDate(value: string) {
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(new Date(value));
}
function deltaLabel(value: unknown) {
  const delta = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const weight = Number(delta.weight);
  return Number.isFinite(weight) ? `${weight > 0 ? '+' : ''}${weight} kg` : 'Snapshot';
}
