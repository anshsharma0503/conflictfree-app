import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from '../services/apiClient.js';

const deliveryMessages = {
  local: 'Open the newest message in the local mailbox at backend/.data/mailbox.',
  accepted: 'Check your inbox and spam folder for the latest link.',
  unavailable: 'We couldn’t send a verification email. You can still use your account.',
};

export default function EmailVerificationBanner() {
  const { user, verification, refreshSession, pendingAction } = useAuth();
  const [message, setMessage] = useState(deliveryMessages[verification?.delivery]);
  const [cooldown, setCooldown] = useState(verification);
  const [seconds, setSeconds] = useState(verification?.retryAfterSeconds ?? 0);
  const [isSending, setSending] = useState(false);
  const [needsCheck, setNeedsCheck] = useState(false);

  useEffect(() => {
    async function refresh() {
      const current = await refreshSession();
      if (!current.error) setCooldown(current.verification);
    }
    const channel = window.BroadcastChannel && new BroadcastChannel('cf-email-verified');
    if (channel) channel.onmessage = refresh;
    window.addEventListener('focus', refresh);
    return () => {
      channel?.close();
      window.removeEventListener('focus', refresh);
    };
  }, [refreshSession]);

  useEffect(() => {
    const wait = cooldown?.retryAfterSeconds ?? 0;
    setSeconds(wait);
    if (!wait) return;
    const until = Date.now() + wait * 1000;
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setSeconds(remaining);
      if (!remaining) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  async function checkStatus() {
    const current = await refreshSession();
    setNeedsCheck(Boolean(current.error));
    if (current.error) {
      setMessage('Couldn’t check your email status. Check your connection and try again.');
      return;
    }
    setCooldown(current.verification);
    setMessage('Check your latest message before requesting a new link.');
  }

  async function resend() {
    setSending(true);
    try {
      if (needsCheck) return await checkStatus();
      const data = await apiRequest('/auth/verify-email/resend', {
        method: 'POST', signal: AbortSignal.timeout(15000),
      });
      setMessage(deliveryMessages[data.verification.delivery]);
      setCooldown(data.verification);
    } catch (error) {
      if (error.retryAfterSeconds) {
        setCooldown({ retryAfterSeconds: error.retryAfterSeconds });
        setMessage(error.message);
      } else if (error.status === 403 || error.status === 400) {
        setMessage(error.message);
      } else {
        // A lost response may still mean a new link was issued. Recheck before resending.
        await checkStatus();
      }
    } finally {
      setSending(false);
    }
  }

  let label = 'Resend email';
  if (needsCheck) label = 'Check status';
  else if (seconds > 60) label = 'Resend in ' + Math.ceil(seconds / 60) + ' min';
  else if (seconds) label = 'Resend in ' + seconds + 's';
  if (isSending) label = needsCheck ? 'Checking…' : 'Sending…';

  return (
    <section className="verification" aria-label="Email verification">
      <div>
        <h2>Verify your email</h2>
        <p>{user.email}</p>
        <p role="status">{message || 'Use your latest link or request a new one. Links expire after 24 hours.'}</p>
      </div>
      <button type="button" className="button" onClick={resend}
        disabled={Boolean(isSending || seconds || pendingAction)}>{label}</button>
    </section>
  );
}
