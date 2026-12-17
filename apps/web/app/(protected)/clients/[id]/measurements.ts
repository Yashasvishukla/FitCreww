export function readMeasurements(data: FormData) {
  const measurements: Record<string, number> = {};
  for (const key of ['weight', 'bodyFatPct', 'muscleMass', 'bmi']) {
    const raw = data.get(key);
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const value = Number(raw);
    if (Number.isFinite(value)) measurements[key] = value;
  }
  return measurements;
}
