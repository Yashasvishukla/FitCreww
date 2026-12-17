import { expect, it } from 'vitest';
import { readMeasurements } from './measurements';

it('omits blank measurements while preserving an explicitly entered zero', () => {
  const data = new FormData();
  data.set('weight', '68.5');
  data.set('bmi', '');
  data.set('bodyFatPct', '0');
  data.set('postureNotes', '123');
  expect(readMeasurements(data)).toEqual({ weight: 68.5, bodyFatPct: 0 });
});
