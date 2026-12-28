import type { ComponentPropsWithoutRef, ReactNode } from 'react';

export function ActivityIndicator() {
  return <span className="activity-indicator" aria-hidden="true" />;
}

export function LoadingStatus({ children, className }: { children?: ReactNode; className?: string }) {
  return <p className={className} role="status">
    {children && <span className="loading-label"><ActivityIndicator />{children}</span>}
  </p>;
}

type PendingButtonProps = ComponentPropsWithoutRef<'button'> & {
  pending: boolean;
  pendingLabel: string;
};

export function PendingButton({ pending, pendingLabel, children, disabled, ...props }: PendingButtonProps) {
  return <>
    <button {...props} disabled={disabled || pending} aria-busy={pending || undefined}>
      <span className="pending-button-content">
        <span className="loading-label" aria-hidden={pending || undefined}>{children}</span>
        <span className="loading-label pending-button-label" aria-hidden={!pending || undefined}>
          <ActivityIndicator />
          {pendingLabel}
        </span>
      </span>
    </button>
    <span className="sr-only" role="status">{pending ? pendingLabel : ''}</span>
  </>;
}
