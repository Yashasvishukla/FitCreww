"use client";

import { useState } from "react";
import { Icon } from "../../design";
import type { TrainingDashboard } from "@fitcrew/db";

type Progress = NonNullable<TrainingDashboard["monthlyProgress"]>;
type Counts = Progress["exercises"][number]["months"][number];
type Metric = "sessions" | "sets" | "reps";

const metrics: { id: Metric; label: string }[] = [
  { id: "sessions", label: "Workouts" },
  { id: "sets", label: "Sets" },
  { id: "reps", label: "Reps" },
];
const number = new Intl.NumberFormat("en-IN");
const monthName = (key: string) => new Intl.DateTimeFormat("en", {
  month: "long", year: "numeric", timeZone: "UTC",
}).format(new Date(`${key}-01T00:00:00Z`));

function isRepCountMissing(counts: Counts) {
  return counts.setsWithReps === 0;
}

function repCount(counts: Counts) {
  return isRepCountMissing(counts) ? "Reps not recorded" :
    `${number.format(counts.reps)} reps${counts.setsWithReps < counts.sets ? " recorded" : ""}`;
}

export function TrainingProgress({ progress }: { progress: Progress }) {
  const [selectedMonth, setSelectedMonth] = useState<string>();
  const [metric, setMetric] = useState<Metric>("sessions");
  const current = progress.months[progress.months.length - 1]!;
  const monthIndex = progress.months.findIndex(month => month.key === (selectedMonth ?? current.key));
  const index = monthIndex < 0 ? progress.months.length - 1 : monthIndex;
  const month = progress.months[index]!;
  const previous = progress.months[index - 1];
  const maximum = Math.max(1, ...progress.months.map(period => period[metric]));
  const exercises = progress.exercises.filter(exercise => exercise.months[index]!.sets > 0 || (exercise.months[index - 1]?.sets ?? 0) > 0);
  const metricLabel = metrics.find(option => option.id === metric)!.label;
  const dateLabel = monthName(month.key);

  return <>
    <section className="surface training-progress-card" aria-labelledby="training-summary-heading">
      <header className="training-section-heading">
        <div>
          <h2 id="training-summary-heading">{dateLabel}</h2>
          <p className="muted">{month.key === current.key ? "Month to date" : "Completed month"}</p>
        </div>
        {previous && <p className="training-comparison">
          {previous.sessions === 0 ? `No workouts in ${monthName(previous.key)}` :
            `${number.format(previous.sessions)} ${previous.sessions === 1 ? "workout" : "workouts"} in ${monthName(previous.key)}`}
        </p>}
      </header>
      <dl className="training-metrics">
        {metrics.map(option => <div key={option.id}>
          <dt>{option.label}</dt>
          <dd>{option.id === "reps" && month.sessions > 0 && isRepCountMissing(month)
            ? "—" : number.format(month[option.id])}</dd>
          {option.id === "reps" && month.sessions > 0 && isRepCountMissing(month) && <small>Not recorded</small>}
          {option.id === "reps" && month.setsWithReps > 0 && month.setsWithReps < month.sets && <small>Partial count</small>}
        </div>)}
      </dl>
      <div className="training-trend">
        <div className="training-section-heading">
          <h3>Last 4 months</h3>
          <div className="training-segments" role="group" aria-label="Chart metric">
            {metrics.map(option => <button key={option.id} type="button" aria-pressed={metric === option.id} onClick={() => setMetric(option.id)}>{option.label}</button>)}
          </div>
        </div>
        <ul className="training-bars" aria-label={`${metricLabel} by month. Choose a month to review it.`}>
          {progress.months.map(period => {
            const missing = metric === "reps" && period.sessions > 0 && isRepCountMissing(period);
            const partial = metric === "reps" && period.setsWithReps > 0 && period.setsWithReps < period.sets;
            const value = period[metric];
            const readableValue = missing ? "reps not recorded" : `${number.format(value)} ${metricLabel.toLowerCase()}${partial ? " recorded, partial count" : ""}`;
            return <li key={period.key}>
              <button type="button" aria-pressed={period.key === month.key} aria-label={`${monthName(period.key)}, ${readableValue}`} onClick={() => setSelectedMonth(period.key)}>
                <span>{period.label}</span>
                <span className="training-bar-track" aria-hidden="true"><span style={{ width: `${100 * value / maximum}%` }} /></span>
                <strong>{missing ? "—" : number.format(value)}{partial && <small aria-hidden="true"> *</small>}</strong>
              </button>
            </li>;
          })}
        </ul>
        {metric === "reps" && progress.months.some(period => period.setsWithReps > 0 && period.setsWithReps < period.sets) &&
          <p className="muted training-chart-note">* Some sets have no rep count.</p>}
      </div>
    </section>
    <section className="surface training-exercises" aria-labelledby="training-exercises-heading">
      <header className="training-section-heading">
        <div><h2 id="training-exercises-heading">Exercise progress</h2><p className="muted">{dateLabel}</p></div>
      </header>
      {exercises.length ? <div className="training-exercise-list">{exercises.map(exercise => {
        const counts = exercise.months[index]!;
        const earlier = exercise.months[index - 1];
        const hasComparison = earlier && earlier.sets > 0 && counts.sets > 0;
        const delta = hasComparison ? counts.sets - earlier.sets : 0;
        return <details key={exercise.name} className="training-exercise-row">
          <summary>
            <span>
              <strong>{exercise.name}</strong>
              {hasComparison && <small>{delta > 0 ? "+" : ""}{number.format(delta)} sets vs {previous!.label}</small>}
            </span>
            <span>{counts.sets > 0 ? <><strong>{number.format(counts.sets)} {counts.sets === 1 ? "set" : "sets"}</strong><small>{repCount(counts)}</small></> : <small>No sets this month</small>}</span>
            <Icon name="down" size={15} />
          </summary>
          <dl className="training-exercise-months">
            {exercise.months.map((period, periodIndex) => {
              const label = progress.months[periodIndex]!;
              return <div key={label.key}><dt>{label.label}</dt><dd>{period.sets ? `${number.format(period.sets)} sets · ${repCount(period)}` : "No sets logged"}</dd></div>;
            })}
          </dl>
        </details>;
      })}</div> : <p className="training-empty-copy">{month.sessions ? "There are no sets to compare in this period." : "No workouts logged for this period."}</p>}
    </section>
  </>;
}
