export type TrainingCounts = { sets: number; reps: number; setsWithReps: number };
export type MonthlyTrainingVolume = TrainingCounts & { key: string; label: string; sessions: number };
export type ExerciseMonthlyProgress = { name: string; months: readonly TrainingCounts[] };
type Exercise = { name: string; sets?: string; reps?: string };

const emptyCounts = (): TrainingCounts => ({ sets: 0, reps: 0, setsWithReps: 0 });

function countsForExercise(exercise: Exercise): TrainingCounts {
  const declaredSets = /^\d+$/.test(exercise.sets ?? '') ? Number(exercise.sets) : 0;
  const reps = exercise.reps?.trim() ?? '';
  // The workout logger stores one weight × reps pair per set. Older
  // sessions store a single reps-per-set number alongside the set count.
  const pairs = reps.split(',').map(value => /^\s*\d+(?:\.\d+)?\s*[×x]\s*(\d+)\s*$/i.exec(value));
  const recorded = pairs.flatMap(pair => pair ? [Number(pair[1])] : []);
  if (recorded.length) {
    return { sets: Math.max(declaredSets, recorded.length), reps: recorded.reduce((sum, value) => sum + value, 0), setsWithReps: recorded.length };
  }
  if (/^\d+$/.test(reps)) {
    return { sets: declaredSets, reps: declaredSets * Number(reps), setsWithReps: declaredSets };
  }
  return { sets: declaredSets, reps: 0, setsWithReps: 0 };
}

function addCounts(target: TrainingCounts, source: TrainingCounts) {
  target.sets += source.sets;
  target.reps += source.reps;
  target.setsWithReps += source.setsWithReps;
}

export function monthlyTrainingProgress(rows: readonly { sessionDate: Date; exercises: readonly Exercise[] }[], historyStart: Date) {
  const label = new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'UTC' });
  const months: MonthlyTrainingVolume[] = Array.from({ length: 4 }, (_, index) => {
    const start = new Date(Date.UTC(historyStart.getUTCFullYear(), historyStart.getUTCMonth() + index, 1));
    return { key: start.toISOString().slice(0, 7), label: label.format(start), sessions: 0, ...emptyCounts() };
  });
  const exercises = new Map<string, ExerciseMonthlyProgress>();
  for (const row of rows) {
    const monthIndex = months.findIndex(month => month.key === row.sessionDate.toISOString().slice(0, 7));
    const month = months[monthIndex];
    if (!month) continue;
    month.sessions += 1;

    for (const exercise of row.exercises) {
      const counts = countsForExercise(exercise);
      addCounts(month, counts);
      const key = exercise.name.toLowerCase();
      const progress = exercises.get(key) ?? { name: exercise.name, months: months.map(emptyCounts) };
      addCounts(progress.months[monthIndex]!, counts);
      exercises.set(key, progress);
    }
  }
  return { months, exercises: [...exercises.values()].sort((a, b) => a.name.localeCompare(b.name)) };
}
