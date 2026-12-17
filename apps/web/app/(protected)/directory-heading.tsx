'use client';

import { useEffect, useRef } from 'react';
import { Icon } from '../design';

export function DirectoryHeading({ title, count, action, open, description, children }: {
  title: string; count: number; action: string; open: boolean; description?: string; children: React.ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);

  return <header className="page-title directory-heading">
    <h1>{title} <span>{count}</span></h1>
    <button className="primary-button" type="button" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
      <Icon name="plus" size={18} />{action}
    </button>
    <dialog className="editor" ref={dialog} aria-labelledby="editor-title" onClose={() => {
      if (open) {
        const url = new URL(window.location.href);
        url.searchParams.delete('add');
        window.history.replaceState(null, '', url);
      }
    }}>
      <div className="editor-heading">
        <h2 id="editor-title">{action}</h2>
        <button type="button" onClick={() => dialog.current?.close()} aria-label="Close"><Icon name="close" /></button>
      </div>
      {description && <p className="muted">{description}</p>}
      {children}
    </dialog>
  </header>;
}
