import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';
import './auth.css';

function browserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export default function AuthPage({ isRegistering = false }) {
  const { user, pendingAction, googleEnabled, changeSession, recovery, accountMismatch } = useAuth();
  const { state } = useLocation();
  const [timezone] = useState(browserTimezone);
  const [error, setError] = useState('');

  if (user && (state?.switchFailed || accountMismatch)) {
    return (
      <>
        <h1>Account unchanged</h1>
        <div className="warning" role="alert">{state?.notice ?? 'We couldn’t confirm the requested sign-in.'}</div>
        <p>You’re still signed in as <strong className="current-email">{user.email}</strong>. Log out from the dashboard to switch accounts.</p>
        <Link className="button" to="/dashboard" replace>Continue with current account</Link>
      </>
    );
  }
  if (user) return <Navigate to="/dashboard" replace />;

  async function handleSubmit(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    if (isRegistering) fields.timezone = timezone;
    setError('');

    try {
      await changeSession(isRegistering ? 'register' : 'login', fields);
    } catch (error) {
      setError(error.message);
    }
  }

  const submitLabel = isRegistering ? 'Create account' : 'Sign in';
  const savingLabel = pendingAction === 'register' ? 'Creating account…' : 'Signing in…';

  return (
    <>
      <h1>{isRegistering ? 'Create your account' : 'Sign in to ConflictFree'}</h1>
      <p>{isRegistering ? 'Sign up to start planning meetings.' : 'Open your dashboard and account details.'}</p>
      {state?.notice && !error && !pendingAction && <div className="warning" role="alert">{state.notice}</div>}
      {state?.passwordChanged && !error && !pendingAction && (
        <p className="reset-success" role="status">Password changed. Sign in with your new password.</p>
      )}
      {googleEnabled && (
        <div className="google-option">
          <a href={pendingAction ? undefined : '/api/auth/google?timezone=' + encodeURIComponent(timezone)}>
            <img src="/google-sign-in.png" alt="Sign in with Google" width="180" height="40" />
          </a>
          <span>or use email</span>
        </div>
      )}
      <form className="account-form" method="post" onSubmit={handleSubmit}>
        {isRegistering && (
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
            autoComplete={isRegistering ? 'new-password' : 'current-password'}
            placeholder={isRegistering ? 'Create a password' : 'Your password'}
            aria-describedby={isRegistering ? 'password-hint' : undefined} />
        </label>
        {!isRegistering && <Link className="forgot-password" to="/forgot-password">Forgot password?</Link>}
        {isRegistering && (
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
        <button className="button" type="submit" disabled={Boolean(pendingAction || recovery)}>
          {pendingAction ? savingLabel : submitLabel}
        </button>
      </form>
      <p className="account-switch">
        {isRegistering
          ? <>Already have an account? <Link to="/login">Sign in</Link></>
          : <>New to ConflictFree? <Link to="/register">Create account</Link></>}
      </p>
      {googleEnabled === false && <p className="google-unavailable">Google sign-in isn’t configured yet.</p>}
    </>
  );
}
