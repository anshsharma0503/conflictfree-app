import { useState } from 'react';
import { Link, Navigate } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';

function browserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export default function AuthPage({ registering = false }) {
  const { user, pending, changeSession } = useAuth();
  const [timezone] = useState(browserTimezone);
  const [error, setError] = useState('');

  if (user) return <Navigate to="/dashboard" replace />;

  async function handleSubmit(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    if (registering) fields.timezone = timezone;
    setError('');

    try {
      await changeSession(registering ? 'register' : 'login', fields);
    } catch (error) {
      setError(error.message);
    }
  }

  const submitLabel = registering ? 'Create account' : 'Sign in';
  const savingLabel = pending === 'register' ? 'Creating account…' : 'Signing in…';

  return (
    <>
      <h1>{registering ? 'Create your account' : 'Sign in to ConflictFree'}</h1>
      <p>{registering ? 'Sign up for ConflictFree with your email.' : 'Enter your email and password to open your dashboard.'}</p>
      <form className="account-form" method="post" onSubmit={handleSubmit}>
        {registering && (
          <label>
            Name
            <input name="name" autoComplete="name" placeholder="Your name" maxLength={100} required />
          </label>
        )}
        <label>
          Email
          <input type="email" name="email" autoComplete="email" placeholder="you@example.com" required />
        </label>
        <label>
          Password
          <input type="password" name="password" minLength={8} required
            autoComplete={registering ? 'new-password' : 'current-password'}
            placeholder={registering ? 'Create a password' : 'Your password'}
            aria-describedby={registering ? 'password-hint' : undefined} />
        </label>
        {registering && (
          <>
            <p id="password-hint">At least 8 characters and at most 72 UTF-8 bytes.</p>
            <p className="timezone">
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <ellipse cx="12" cy="12" rx="4" ry="9" />
                <path d="M3 12h18" />
              </svg>
              Time zone <strong>{timezone}</strong>
            </p>
          </>
        )}
        {error && <p className="warning" role="alert">{error}</p>}
        <button className="button" type="submit" disabled={Boolean(pending)}>
          {pending ? savingLabel : submitLabel}
        </button>
      </form>
      <p className="account-switch">
        {registering
          ? <>Already have an account? <Link to="/login">Sign in</Link></>
          : <>New to ConflictFree? <Link to="/register">Create account</Link></>}
      </p>
    </>
  );
}
