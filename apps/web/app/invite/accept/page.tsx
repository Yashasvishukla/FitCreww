import Link from 'next/link';
import { AuthShell } from '../../auth-shell';
import { InviteAcceptForm } from './form';

export default function InviteAcceptPage({
  searchParams,
}: {
  searchParams: { tenantId?: string; token?: string };
}) {
  const hasInvite = Boolean(searchParams.tenantId && searchParams.token);

  return (
    <AuthShell
      title={hasInvite ? 'Join FitCrew' : 'Invitation needed'}
      description={hasInvite
        ? 'Set a password to open your workspace.'
        : 'Open the invitation in your email or ask your workspace owner for a new link.'}
    >
      {hasInvite
        ? <InviteAcceptForm tenantId={searchParams.tenantId!} token={searchParams.token!} />
        : <Link href="/sign-in" className="secondary-button">Back to sign in</Link>}
    </AuthShell>
  );
}
