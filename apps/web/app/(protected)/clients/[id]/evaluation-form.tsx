'use client';
import { readMeasurements } from './measurements';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
export function EvaluationForm({
  tenantId,
  clientId,
  photoConsent,
}: {
  tenantId: string;
  clientId: string;
  photoConsent: boolean;
}) {
  const router = useRouter();
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    const form = e.currentTarget;
    const data = new FormData(form);
    const measurements = readMeasurements(data);
    const response = await fetch('/api/clients/evaluation', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tenantId, clientId, measurements, postureNotes: data.get('postureNotes'), photoAssetIds: [] }),
    });
    const result = (await response.json()) as { error?: string };
    setPending(false);
    setMessage(response.ok ? 'Check-in recorded. Your trajectory is updated.' : (result.error ?? 'Evaluation failed.'));
    if (response.ok) {
      form.reset();
      router.refresh();
    }
  }
  return (
    <form className="auth-form client-measurement-form" onSubmit={submit}>
      <div className="form-grid">
        <label>
          <span>Weight (kg)</span>
          <input name="weight" type="number" inputMode="decimal" min="0" step="0.01" required />
        </label>
        <label>
          <span>Body fat (%)</span>
          <input name="bodyFatPct" type="number" inputMode="decimal" min="0" step="0.01" />
        </label>
        <label>
          <span>Muscle mass (kg)</span>
          <input name="muscleMass" type="number" inputMode="decimal" min="0" step="0.01" />
        </label>
        <label>
          <span>BMI</span>
          <input name="bmi" type="number" inputMode="decimal" min="0" step="0.01" />
        </label>
      </div>
      <label>
        <span>Check-in notes</span>
        <textarea
          name="postureNotes"
          maxLength={4000}
          rows={4}
          placeholder="What changed since the last session?"
          required
        />
      </label>
      <p className="muted">
        {photoConsent
          ? 'Photo capture is available in the media capture flow.'
          : 'Photo capture is disabled until consent is granted.'}
      </p>
      <button className="primary-button" disabled={pending}>
        {pending ? 'Saving...' : 'Save check-in'}
      </button>
      {message ? (
        <p role="status" className={message.startsWith('Check-in recorded') ? 'success-message' : 'form-error'}>
          {message}
        </p>
      ) : null}
    </form>
  );
}
