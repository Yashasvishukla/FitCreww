import { AuthShell } from '../auth-shell';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { safeRedirectPath } from '@/lib/safe-redirect';
import { SignInForm } from './sign-in-form';

export default async function SignInPage({ searchParams }: { searchParams: { callbackUrl?: string } }) {
  const session = await auth();
  const redirectTo = safeRedirectPath(searchParams.callbackUrl);
  if (session?.user?.id) redirect(redirectTo);

  return (
    <AuthShell title="Welcome back" description="Sign in to your FitCrew workspace.">
      <SignInForm redirectTo={redirectTo} />
      <details className="entry-help">
        <summary>Need help signing in?</summary>
        <p>New to FitCrew? Use the invitation sent to your email to set a password. If the link expired or you forgot your password, contact your workspace owner.</p>
      </details>
    </AuthShell>
  );
}
