import { useState } from 'react';
import { Link } from 'react-router';
import { apiRequest } from '../services/apiClient.js';
import './auth.css';

export default function ForgotPasswordPage() {
  const [isSending, setSending] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  async function requestLink(event) {
    event.preventDefault();
    const email = new FormData(event.currentTarget).get('email').trim();
    setSending(true);
    setError('');
    try {
      const data = await apiRequest('/auth/forgot-password', {
        method: 'POST', body: { email }, signal: AbortSignal.timeout(10000),
      });
      setNotice(data.message);
    } catch (error) {
      // A private reset request has no account-specific public status to query.
      if (!error.status || error.status === 408 || error.status < 400 || error.status >= 500) {
        setNotice('We couldn’t confirm your request. Check your inbox before requesting another link.');
      } else {
        setError(error.message);
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <h1>{notice ? 'Check your email' : 'Forgot your password?'}</h1>
      {notice ? (
        <>
          <p role="status">{notice}</p>
          <p>Check your spam folder too. Only the newest reset link works, and it expires in 30 minutes.</p>
          <button className="button" type="button" onClick={() => setNotice('')}>Use another email</button>
        </>
      ) : (
        <>
          <p>Enter the email address you use for ConflictFree.</p>
          <form className="account-form" method="post" onSubmit={requestLink}>
            <label>
              Email
              <input name="email" type="email" autoComplete="email" required placeholder="you@example.com" />
            </label>
            {error && <p className="warning" role="alert">{error}</p>}
            <button className="button" type="submit" disabled={isSending}>
              {isSending ? 'Requesting…' : 'Send reset link'}
            </button>
          </form>
        </>
      )}
      <p className="account-switch"><Link to="/login">Back to sign in</Link></p>
    </>
  );
}
