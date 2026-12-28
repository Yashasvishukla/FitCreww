import { describe, expect, it } from 'vitest';
import { monthlyTrainingProgress } from '../src/training-progress.js';

describe('monthly training progress', () => {
  const start = new Date('2026-09-01');
  const row = (date: string, sets: string, reps?: string) => ({
    sessionDate: new Date(date),
    exercises: [{ name: 'Goblet squat', sets, reps }],
  });

  it('combines legacy reps per set with individual weighted sets', () => {
    const result = monthlyTrainingProgress([
      row('2026-12-01', '3', '10'),
      row('2026-12-04', '2', '12.5×8, 15×10'),
      row('2026-12-07', '1', '0×0'),
    ], start);
    expect(result.months[3]).toMatchObject({ sessions: 3, sets: 6, reps: 48, setsWithReps: 6 });
  });

  it('keeps each month separate and tracks incomplete rep counts', () => {
    const result = monthlyTrainingProgress([
      row('2026-09-01', '2', '8'),
      row('2026-11-01', '3', '8–12'),
      row('2026-12-01', '3', '20×10, 20×8'),
    ], start);
    expect(result.exercises[0]?.months).toEqual([
      { sets: 2, reps: 16, setsWithReps: 2 },
      { sets: 0, reps: 0, setsWithReps: 0 },
      { sets: 3, reps: 0, setsWithReps: 0 },
      { sets: 3, reps: 18, setsWithReps: 2 },
    ]);
  });
});
