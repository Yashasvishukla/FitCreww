import { listEvaluationsForUser, listTrainingDashboardForUser, prisma } from '@fitcrew/db';
import { Icon } from '../design';
import { WithdrawPhotos } from './clients/withdraw-photos';
import { NetworkNav } from './network-nav';
import { QuickMeal } from './quick-meal';

export async function ClientHome({
  tenantId,
  userId,
  clientId,
  name,
  photoConsent,
  pendingPhotoDeletion,
}: {
  photoConsent?: boolean;
  pendingPhotoDeletion?: boolean;
  tenantId: string;
  userId: string;
  clientId: string;
  name: string;
}) {
  const [dashboard, evaluations] = await Promise.all([
    listTrainingDashboardForUser(prisma, tenantId, userId, clientId),
    listEvaluationsForUser(prisma, tenantId, userId, clientId),
  ]);
  const plan = dashboard.currentPlan;
  const [latestEvaluation, ...earlierEvaluations] = [...evaluations].reverse();
  return (
    <main className="dashboard-page client-home">
      <NetworkNav tenantId={tenantId} />
      <header className="page-title">
        <div>
          <h1>My progress</h1>
          <p>{name}</p>
        </div>
        <QuickMeal tenantId={tenantId} clientId={clientId} />
      </header>
      {(photoConsent || pendingPhotoDeletion) && (
        <WithdrawPhotos tenantId={tenantId} clientId={clientId} granted={!!photoConsent} />
      )}
      <div className="client-columns">
        <section className="surface">
          <h2 className="client-card-title"><Icon name="dumbbell" size={18} />Workout plan</h2>
          {plan?.days.length ? (
            <div className="client-plan">
              {plan.days.map((day) => (
                <section className="client-plan-day" key={day.dayNumber}>
                  <h3>Day {day.dayNumber}</h3>
                  <ul>
                    {day.exercises.map((exercise, i) => (
                      <li key={i}>
                        <span>{exercise.name}</span>
                        <small>{[
                          exercise.sets && `${exercise.sets} sets`,
                          exercise.reps && `${exercise.reps} reps`,
                        ].filter(Boolean).join(' · ')}</small>
                      </li>
                    ))}
                  </ul>
                  {day.notes && <p className="muted">{day.notes}</p>}
                </section>
              ))}
            </div>
          ) : (
            <p className="client-card-empty muted">Your plan will appear here when your coach publishes it.</p>
          )}
        </section>
        <section className="surface">
          <h2 className="client-card-title"><Icon name="clipboard" size={18} />Latest assessment</h2>
          {latestEvaluation ? (
            <div className="client-assessments">
              <Assessment evaluation={latestEvaluation} />
              {earlierEvaluations.length > 0 && (
                <details className="workspace-fold client-assessment-history">
                  <summary>Assessment history<span>{earlierEvaluations.length}</span></summary>
                  <div className="data-list">
                    {earlierEvaluations.map(evaluation => <Assessment key={evaluation.id} evaluation={evaluation} />)}
                  </div>
                </details>
              )}
            </div>
          ) : (
            <p className="client-card-empty muted">Your first assessment will appear here after your coach records it.</p>
          )}
        </section>
      </div>
      <details className="workspace-fold">
        <summary>
          <Icon name="calendar" size={18} />Recent sessions<span>{dashboard.sessions.length}</span>
        </summary>
        <div className="data-list">
          {dashboard.sessions.length ? (
            dashboard.sessions.map((session) => (
              <article className="data-row" key={session.id}>
                <div>
                  <h3>
                    {shortDate(session.sessionDate)} · {session.startTime}
                  </h3>
                  {session.notes && <p className="muted">{session.notes}</p>}
                </div>
                <span>
                  {session.exerciseCount} {session.exerciseCount === 1 ? 'exercise' : 'exercises'}
                </span>
              </article>
            ))
          ) : (
            <p className="muted">No sessions logged yet.</p>
          )}
        </div>
      </details>
    </main>
  );
}

const shortDate = (value: string) =>
  new Date(value).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

type Evaluation = Awaited<ReturnType<typeof listEvaluationsForUser>>[number];

function Assessment({ evaluation }: { evaluation: Evaluation }) {
  return (
    <article className="client-assessment">
      <h3>{evaluation.type === 'baseline' ? 'Baseline' : 'Check-in'} · {shortDate(evaluation.evaluatedAt)}</h3>
      {evaluation.photosRemoved && <p className="muted">Photo removed</p>}
      <Measurements values={evaluation.measurements} changes={evaluation.deltas} />
    </article>
  );
}

function Measurements({ values, changes }: { values: unknown; changes: unknown }) {
  if (!values || typeof values !== 'object') return null;
  const deltas = (changes ?? {}) as Record<string, unknown>;
  const labels: Record<string, string> = {
    weight: 'Weight (kg)',
    bodyFatPct: 'Body fat (%)',
    muscleMass: 'Muscle mass (kg)',
    bmi: 'BMI',
  };
  return (
    <dl>
      {Object.entries(values).map(([key, value]) => {
        const change = deltas[key];
        return (
          <div key={key}>
            <dt>{labels[key] ?? key}</dt>
            <dd>
              {String(value)}{' '}
              {typeof change === 'number' && (
                <small>
                  ({change > 0 ? '+' : ''}
                  {change})
                </small>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
