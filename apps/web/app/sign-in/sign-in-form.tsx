'use client';

import { Icon } from '../design';
import { PendingButton } from '../loading-ui';
import { PasswordField } from '../password-field';
import { useFormState, useFormStatus } from 'react-dom';
import { signInWithCredentials, type SignInState } from './actions';

const initialState: SignInState = {};

function SubmitButton() {
  const { pending } = useFormStatus();

  return (
    <PendingButton className="primary-button" type="submit" pending={pending} pendingLabel="Signing in…">
      Sign in <Icon name="arrow" />
    </PendingButton>
  );
}

export function SignInForm({ redirectTo }: { redirectTo: string }) {
  const [state, formAction] = useFormState(signInWithCredentials, initialState);

  return (
    <form action={formAction} className="auth-form">
      <input name="redirectTo" type="hidden" value={redirectTo} />
      <label>
        <span>Email address</span>
        <input autoComplete="email" placeholder="you@example.com" autoCapitalize="none" name="email" type="email" required maxLength={320} />
      </label>
      <PasswordField />
      {state.error ? <p className="form-error" role="alert">{state.error}</p> : null}
      <SubmitButton />
    </form>
  );
}
