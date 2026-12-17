'use client';

import Link from 'next/link';
import { useId, useRef, useState } from 'react';
import { Icon } from '../design';
import { MealForm } from './clients/[id]/meal-form';

export function QuickMeal({ tenantId, clientId }: { tenantId: string; clientId: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [date, setDate] = useState('');
  const journalUrl = '/nutrition?' + new URLSearchParams({ tenantId, clientId });

  function open() {
    setDate(new Date().toISOString().slice(0, 10));
    dialog.current?.showModal();
    dialog.current?.querySelector<HTMLInputElement>('[name=foodName]')?.focus();
  }

  return <>
    <button className="primary-button" aria-haspopup="dialog" type="button" onClick={open}>Log a meal</button>
    <dialog className="editor quick-meal" ref={dialog} aria-labelledby={titleId}>
      <div className="editor-heading">
        <h2 id={titleId}>Log a meal</h2>
        <button type="button" aria-label="Close" onClick={() => dialog.current?.close()}><Icon name="close" /></button>
      </div>
      <MealForm tenantId={tenantId} clientId={clientId} date={date} />
      <Link href={journalUrl} className="text-link quick-meal-journal" onClick={() => dialog.current?.close()}>
        Open nutrition journal<Icon name="right" size={16} />
      </Link>
    </dialog>
  </>;
}
