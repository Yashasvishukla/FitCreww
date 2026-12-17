import { listEvaluationsForUser, listTrainingDashboardForUser, prisma } from '@fitcrew/db';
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
          <h2>Workout plan</h2>
          {plan ? (
            <div className="data-list">
              {plan.days.map((day) => (
                <article className="data-row" key={day.dayNumber}>
                  <div>
                    <h3>Day {day.dayNumber}</h3>
                    {day.exercises.map((exercise, i) => (
                      <p key={i}>
                        {exercise.name}
                        {exercise.sets && ' · ' + exercise.sets + ' sets'}
                        {exercise.reps && ' · ' + exercise.reps + ' reps'}
                      </p>
                    ))}
                    {day.notes && <p className="muted">{day.notes}</p>}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="muted">Your plan will appear here when your coach publishes it.</p>
          )}
        </section>
        <section className="surface">
          <h2>Progress</h2>
          <div className="data-list">
            {evaluations.length ? (
              evaluations.map((evaluation) => (
                <article className="data-row" key={evaluation.id}>
                  <div>
                    <h3>
                      {evaluation.type === 'baseline' ? 'Baseline' : 'Check-in'} · {shortDate(evaluation.evaluatedAt)}
                    </h3>
                    {evaluation.photosRemoved && <p>Photo removed</p>}
                    <Measurements values={evaluation.measurements} changes={evaluation.deltas} />
                  </div>
                </article>
              ))
            ) : (
              <p className="muted">Your first evaluation will appear here.</p>
            )}
          </div>
        </section>
      </div>
      <details className="workspace-fold">
        <summary>
          Recent sessions<span>{dashboard.sessions.length}</span>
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
