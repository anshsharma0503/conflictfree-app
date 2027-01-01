import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { notifyAccountChange, useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from '../services/apiClient.js';
import './auth.css';

export default function ResetPasswordPage() {
  const { hash, search } = useLocation();
  const token = new URLSearchParams(hash.slice(1) || search).get('token');
  const navigate = useNavigate();
  const { clearSession, retry } = useAuth();
  const [status, setStatus] = useState('checking');
  const [error, setError] = useState('');
  const [uncertain, setUncertain] = useState(false);

  useEffect(() => {
    if (status !== 'checking' || !token) return;
    if (!/^[\w-]{43}$/.test(token)) {
      navigate('/reset-password', { replace: true });
      return;
    }
    const controller = new AbortController();
    // Keep the secret out of the request URL and proxy logs.
    apiRequest('/auth/reset-password/status', {
      headers: { 'X-Reset-Token': token },
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
    }).then(data => {
      if (controller.signal.aborted) return;
      if (!data.valid) {
        navigate('/reset-password', { replace: true });
        return;
      }
      setStatus('ready');
      if (uncertain) setError('The link is still active. Check your entries before submitting again.');
    }).catch(() => {
      if (!controller.signal.aborted) setStatus('offline');
    });
    return () => controller.abort();
  }, [token, status, navigate, uncertain]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (status !== 'ready') return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    if (fields.password !== fields.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setError('');
    setStatus('saving');
    try {
      const data = await apiRequest('/auth/reset-password', {
        method: 'POST', body: { token, ...fields }, signal: AbortSignal.timeout(15000),
      });
      clearSession(data.googleEnabled);
      navigate('/login', { replace: true, state: { passwordChanged: true } });
    } catch (error) {
      if (error.code === 'INVALID_RESET_LINK') {
        navigate('/reset-password', { replace: true });
      } else if (error.status >= 400 && error.status < 500 && error.status !== 408) {
        setError(error.message);
        setStatus('ready');
      } else {
        // The reset may have committed. Check the link and session without repeating the write.
        setUncertain(true);
        setStatus('checking');
        retry();
        notifyAccountChange();
      }
    }
  }

  if (!token) {
    return (
      <>
        <h1>{uncertain ? 'Check your sign-in' : 'Reset link unavailable'}</h1>
        <p role="alert">{uncertain
          ? 'This link is no longer active. Try signing in with your new password before requesting another link.'
          : 'This link is invalid, expired or already used. Open the latest email or request a new link.'}</p>
        <Link className="button" to="/forgot-password" replace>Request a new link</Link>
        <p className="account-switch"><Link to="/login" replace>Back to sign in</Link></p>
      </>
    );
  }

  return (
    <>
      <h1>Reset your password</h1>
      {status === 'checking' && <p role="status">Checking your reset link…</p>}
      {status === 'offline' && (
        <div className="session-warning" role="alert">
          Couldn’t check this link. <button type="button" onClick={() => setStatus('checking')}>Try again</button>
        </div>
      )}
      {(status === 'ready' || status === 'saving' || uncertain) && (
        <form className="account-form" method="post" onSubmit={handleSubmit}>
          <label>
            New password
            <input type="password" name="password" minLength={8} autoComplete="new-password"
              aria-describedby="password-hint" required />
          </label>
          <p id="password-hint">At least 8 characters and at most 72 UTF-8 bytes.</p>
          <label>
            Confirm new password
            <input type="password" name="confirmPassword" minLength={8} autoComplete="new-password" required />
          </label>
          {error && <p className="warning" role="alert">{error}</p>}
          <button type="submit" className="button" disabled={status !== 'ready'}>
            {status === 'saving' ? 'Saving…' : 'Reset password'}
          </button>
        </form>
      )}
      <p className="account-switch"><Link to="/login" replace>Back to sign in</Link></p>
    </>
  );
}
