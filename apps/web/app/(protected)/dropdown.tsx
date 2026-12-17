'use client';

import { useEffect, useRef, useState } from 'react';

export function Dropdown({ trigger, label, children, buttonClassName = 'account-trigger' }: {
  trigger: React.ReactNode; label: string; children: React.ReactNode; buttonClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const dismiss = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  return <div className="dropdown" ref={root}
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
    onKeyDown={e => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } }}>
    <button ref={button} type="button" aria-expanded={open} aria-label={label} onClick={() => setOpen(!open)}
      className={buttonClassName}>{trigger}</button>
    {open && <div className="dropdown-items" onClick={e => {
      if ((e.target as Element).closest('a')) setOpen(false);
    }}>{children}</div>}
  </div>;
}
