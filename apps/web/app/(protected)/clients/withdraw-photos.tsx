'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function WithdrawPhotos({ tenantId, clientId, granted }: { tenantId: string; clientId: string; granted: boolean }) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const router = useRouter();

  async function withdraw() {
    if (!window.confirm('Withdraw photo consent and permanently remove all progress photos for this client? Measurements will be kept.')) return;
    setPending(true);
    try {
      const response = await fetch('/api/media/consent', {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tenantId, clientId }),
      });
      if (!response.ok) throw new Error();
      setMessage(response.status === 202
        ? 'Photo access is off. Some files still need deletion. Retry or contact the workspace owner.'
        : 'Photo consent withdrawn. Progress photos removed.');
      router.refresh();
    } catch {
      setMessage('Could not confirm removal. Please try again.');
    } finally {
      setPending(false);
    }
  }

  return <section className="surface client-record-card">
    <h3>Progress photos</h3>
    <button type="button" className="secondary-button" disabled={pending} onClick={withdraw}>
      {pending ? 'Removing photos…' : granted ? 'Withdraw consent and delete photos' : 'Retry photo deletion'}
    </button>
    {message && <p role="status">{message}</p>}
  </section>;
}
