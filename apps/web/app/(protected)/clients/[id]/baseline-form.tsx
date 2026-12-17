'use client';
import { readMeasurements } from './measurements';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
export function BaselineForm({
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
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage('');
    const data = new FormData(event.currentTarget);
    const measurements = readMeasurements(data);
    let photoAssetIds: string[] | undefined;
    const photo = data.get('photo');
    if (photo instanceof File && photo.size > 0) {
      const upload = new FormData();
      upload.set('tenantId', tenantId);
      upload.set('clientId', clientId);
      upload.set('photo', photo);
      const uploadResponse = await fetch('/api/media/upload', { method: 'POST', body: upload });
      const uploadResult = (await uploadResponse.json()) as { mediaAssetId?: string; error?: string };
      if (!uploadResponse.ok || !uploadResult.mediaAssetId) {
        setPending(false);
        setMessage(uploadResult.error ?? 'Photo upload failed.');
        return;
      }
      photoAssetIds = [uploadResult.mediaAssetId];
    }
    const response = await fetch('/api/clients/baseline', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tenantId, clientId, measurements, postureNotes: data.get('postureNotes'), photoAssetIds }),
    });
    const result = (await response.json()) as { error?: string };
    setPending(false);
    setMessage(
      response.ok ? 'Baseline recorded. Your progress dashboard is updated.' : (result.error ?? 'Baseline failed.'),
    );
    if (response.ok) router.refresh();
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
        <span>Posture notes</span>
        <textarea
          name="postureNotes"
          maxLength={4000}
          rows={5}
          placeholder="Energy, posture, mobility, or observations"
          required
        />
      </label>
      {photoConsent && (
        <label>
          <span>Progress photo</span>
          <input name="photo" type="file" accept="image/jpeg,image/png,image/webp" />
        </label>
      )}
      <button className="primary-button" type="submit" disabled={pending}>
        {pending ? 'Saving...' : 'Save baseline'}
      </button>
      {message ? (
        <p role="status" className={message.startsWith('Baseline recorded') ? 'success-message' : 'form-error'}>
          {message}
        </p>
      ) : null}
    </form>
  );
}
