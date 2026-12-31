import { Navigate, useSearchParams } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';

const messages = new Map([
  ['cancelled', 'Google sign-in was cancelled. You can try again or use your password.'],
  ['state', 'That sign-in link is invalid or expired. Try again in this browser.'],
  ['unverified', 'Verify your email with Google before signing in.'],
  ['conflict', 'We couldn’t link these accounts. Use your original sign-in method.'],
  ['unavailable', 'Google sign-in was interrupted. Start a new sign-in when the service is available.'],
]);

export default function GoogleCallback() {
  const { user, isChecking, error } = useAuth();
  const [params] = useSearchParams();

  // The startup session check is the only source of identity after the redirect.
  if (isChecking) return <p role="status">Checking your Google sign-in…</p>;
  if (error) return null; // The public layout offers a retry.
  if (user && !params.has('error')) return <Navigate to="/dashboard" replace />;

  const notice = messages.get(params.get('error')) ?? 'Google sign-in failed. Try again or use your password.';
  return <Navigate to="/login" replace state={{ notice, switchFailed: Boolean(user) }} />;
}
