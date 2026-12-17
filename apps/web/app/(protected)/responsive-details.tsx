'use client';

import { useEffect, useRef } from 'react';
import { Icon } from '../design';

export function ResponsiveDetails({ label, children }: { label: string; children: React.ReactNode }) {
  const detailsRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const details = detailsRef.current;
    if (!details) return;
    const compact = window.matchMedia('(max-width: 700px)');
    const linkedSection = () => {
      const target = document.getElementById(window.location.hash.slice(1));
      return target && details.contains(target) ? target : null;
    };
    const fitViewport = () => { details.open = !compact.matches || !!linkedSection(); };
    const revealAnchor = () => {
      const target = linkedSection();
      if (target && !details.open) {
        details.open = true;
        target.scrollIntoView({ block: 'start' });
      }
    };
    fitViewport();
    compact.addEventListener('change', fitViewport);
    window.addEventListener('hashchange', revealAnchor);
    return () => {
      compact.removeEventListener('change', fitViewport);
      window.removeEventListener('hashchange', revealAnchor);
    };
  }, []);

  return <details className="responsive-details" ref={detailsRef} open>
    <summary>{label}<Icon name="down" size={17} /></summary>
    <div className="responsive-details-body">{children}</div>
  </details>;
}
