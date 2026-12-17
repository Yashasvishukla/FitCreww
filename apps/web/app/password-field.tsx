'use client';

import { useState } from 'react';
import { Icon } from './design';

export function PasswordField({ creating = false, disabled = false }: { creating?: boolean; disabled?: boolean }) {
  const [visible, setVisible] = useState(false);
  return <div className="password-field">
    <label htmlFor="password">{creating ? 'Create password' : 'Password'}</label>
    <div>
      <input id="password" name="password" type={visible ? 'text' : 'password'} disabled={disabled}
        placeholder={creating ? 'At least 12 characters' : 'Enter your password'}
        autoComplete={creating ? 'new-password' : 'current-password'} minLength={creating ? 12 : undefined} maxLength={1024} required />
      <button type="button" aria-label={visible ? 'Hide password' : 'Show password'}
        disabled={disabled} onClick={() => setVisible(!visible)}>
        <Icon name={visible ? 'hidden' : 'eye'} size={21} />
      </button>
    </div>
  </div>;
}
