'use client';

import Link from 'next/link';
import { nutritionDayKey } from '@fitcrew/domain';
import { useId, useRef, useState } from 'react';
import { Icon } from '../design';
import { MealForm } from './clients/[id]/meal-form';

export function QuickMeal({ tenantId, clientId }: { tenantId: string; clientId: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [date, setDate] = useState('');
  const [saving, setSaving] = useState(false);
  const journalUrl = '/nutrition?' + new URLSearchParams({ tenantId, clientId });

  function open() {
    setDate(nutritionDayKey());
    dialog.current?.showModal();
  }

  return <>
    <button className="primary-button" aria-haspopup="dialog" type="button" onClick={open}>Scan food</button>
    <dialog className="editor quick-meal" ref={dialog} aria-labelledby={titleId} onClose={() => setDate('')}
      onCancel={(event) => { if (saving) event.preventDefault(); }}>
      <div className="editor-heading">
        <h2 id={titleId}>Log food</h2>
        <button type="button" aria-label="Close" disabled={saving} onClick={() => dialog.current?.close()}><Icon name="close" /></button>
      </div>
      {date && <MealForm tenantId={tenantId} clientId={clientId} date={date} onSavingChange={setSaving} />}
      {!saving && <Link href={journalUrl} className="text-link quick-meal-journal" onClick={() => dialog.current?.close()}>
        Open nutrition journal<Icon name="right" size={16} />
      </Link>}
    </dialog>
  </>;
}
