import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from '../services/apiClient.js';

export default function VerifyEmailPage() {
  const { user, retry } = useAuth();
  const { hash, search } = useLocation();
  const navigate = useNavigate();
  const token = new URLSearchParams(hash.slice(1) || search).get('token');
  const [isSaving, setSaving] = useState(false);
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState('');

  // Opening a link in an email preview must not consume it.
  async function verify() {
    setSaving(true);
    try {
      const data = await apiRequest('/auth/verify-email', {
        method: 'POST', body: { token }, signal: AbortSignal.timeout(15000),
      });
      setVerified(true);
      if (data.user.id === user?.id) retry();
      if (window.BroadcastChannel) {
        const channel = new BroadcastChannel('cf-email-verified');
        channel.postMessage('verified');
        channel.close();
      }
    } catch (error) {
      if (error.status === 400 || error.status === 429) {
        setError(error.message);
      } else {
        retry();
        setError('We couldn’t confirm the result. Check your email status on the dashboard before opening the link again.');
      }
    } finally {
      setSaving(false);
      navigate('/verify-email', { replace: true });
    }
  }

  if (token && !error && !verified) {
    return (
      <>
        <h1>Verify your email</h1>
        <p>Confirm this address for ConflictFree. Only your most recent link works, and it expires after 24 hours.</p>
        <button type="button" className="button" disabled={isSaving} onClick={verify}>
          {isSaving ? 'Verifying…' : 'Verify email'}
        </button>
      </>
    );
  }

  return (
    <>
      <h1>{verified ? 'Email verified' : 'Email verification'}</h1>
      {verified
        ? <p role="status">Your email address is confirmed.</p>
        : <div role="alert" className="warning">{error || 'This link is incomplete. Request a new one from your dashboard.'}</div>}
      <Link className="button" to={user ? '/dashboard' : '/login'} replace>
        {user ? 'Open dashboard' : 'Sign in'}
      </Link>
    </>
  );
}
