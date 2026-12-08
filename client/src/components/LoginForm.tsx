import { useState, type FormEvent } from 'react';

import { login, resolveApiErrorMessage, type Identity } from '../api/campushubApi';
import styles from './LoginForm.module.css';

export interface LoginFormProps {
  onSignedIn: (identity: Identity) => void;
}

function LoginForm({ onSignedIn }: LoginFormProps): React.JSX.Element {
  const [tenantId, setTenantId] = useState<string>('tenant-a');
  const [username, setUsername] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (tenantId.trim() === '' || username.trim() === '' || password === '') {
      setError('Tenant ID, username and password are all required.');
      return;
    }

    setError(undefined);
    setIsSubmitting(true);
    try {
      const identity = await login({
        tenantId: tenantId.trim(),
        username: username.trim(),
        password,
      });
      onSignedIn(identity);
    } catch (signInError) {
      setError(resolveApiErrorMessage(signInError, 'Could not sign in. Try again.'));
    } finally {
      // Never leave a password in the page, even after a failed attempt.
      setPassword('');
      setIsSubmitting(false);
    }
  }

  return (
    <form
      className={styles.form}
      aria-labelledby="login-form-title"
      onSubmit={(event) => void handleSubmit(event)}
    >
      <h2 id="login-form-title" className={styles.title}>
        Sign in
      </h2>

      <div className={styles.field}>
        <label htmlFor="login-tenant-id">Tenant ID</label>
        <input
          id="login-tenant-id"
          autoComplete="organization"
          value={tenantId}
          onChange={(event) => setTenantId(event.target.value)}
        />
      </div>

      <div className={styles.field}>
        <label htmlFor="login-username">Username</label>
        <input
          id="login-username"
          autoComplete="username"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
        />
      </div>

      <div className={styles.field}>
        <label htmlFor="login-password">Password</label>
        <input
          id="login-password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </div>

      {error !== undefined && (
        <p role="alert" className={styles.errorText}>
          {error}
        </p>
      )}

      <button type="submit" className={styles.submitButton} disabled={isSubmitting}>
        {isSubmitting ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  );
}

export { LoginForm };
