import { useState } from 'react';
import { Link } from 'react-router';
import { apiRequest } from '../services/apiClient.js';

function browserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export default function RegisterPage() {
  const [timezone] = useState(browserTimezone);
  const [user, setUser] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setSaving(true);
    setError('');

    try {
      const data = await apiRequest('/auth/register', {
        method: 'POST',
        body: { ...fields, timezone },
        signal: AbortSignal.timeout(15000),
      });
      if (!data.user?.id) throw new Error('Could not confirm your account. Try again.');
      setUser(data.user);
    } catch (error) {
      setError(error.message);
    } finally {
      setSaving(false);
    }
  }

  if (user) {
    return (
      <section className="confirmation" role="status">
        <h1>Account created</h1>
        <p>Welcome, {user.name}. You’re signed in as {user.email}.</p>
        <p>Your time zone is <strong>{user.timezone}</strong>.</p>
        <Link className="button" to="/">Back to home</Link>
      </section>
    );
  }

  return (
    <>
      <h1>Create your account</h1>
      <p>Sign up for ConflictFree with your email.</p>
      <form className="signup" method="post" onSubmit={handleSubmit}>
        <label>
          Name
          <input name="name" autoComplete="name" placeholder="Your name" maxLength={100} required />
        </label>
        <label>
          Email
          <input type="email" name="email" autoComplete="email" placeholder="you@example.com" required />
        </label>
        <label>
          Password
          <input type="password" name="password" autoComplete="new-password"
            placeholder="Create a password" minLength={8} aria-describedby="password-hint" required />
        </label>
        <p id="password-hint">At least 8 characters and at most 72 UTF-8 bytes.</p>
        <p className="timezone">
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <ellipse cx="12" cy="12" rx="4" ry="9" />
            <path d="M3 12h18" />
          </svg>
          Time zone <strong>{timezone}</strong>
        </p>
        {error && <p className="warning" role="alert">{error}</p>}
        <button className="button" type="submit" disabled={saving}>
          {saving ? 'Creating account…' : 'Create account'}
        </button>
      </form>
    </>
  );
}
