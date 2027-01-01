import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../services/apiClient.js';

const AuthContext = createContext(null);
const sessionTimeoutMs = 10000;

export function notifyAccountChange() {
  if (!window.BroadcastChannel) return;
  const channel = new BroadcastChannel('cf-account');
  channel.postMessage('refresh');
  channel.close();
}

function readSession(data) {
  if (!data?.user?.id) throw new Error('Could not confirm your account. Try again.');
  return { user: data.user, verification: data.verification };
}

async function checkSession({ signal = AbortSignal.timeout(sessionTimeoutMs), recovery } = {}) {
  try {
    const data = await apiRequest('/auth/me', { signal });
    const session = readSession(data);
    const accountMismatch = Boolean(recovery?.email && session.user.email !== recovery.email);
    return { ...session, accountMismatch };
  } catch (error) {
    if (error.status === 401) return { user: null, googleEnabled: error.googleEnabled };
    return { error: error.message, recovery };
  }
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState({ isChecking: true });
  const { isChecking, recovery } = session;

  useEffect(() => {
    if (!isChecking) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(sessionTimeoutMs)]);

    checkSession({ signal, recovery }).then(result => {
      if (controller.signal.aborted) return;
      // A newer sign-in or logout wins over a late startup check.
      setSession(current => current.isChecking ? result : current);
    });
    return () => controller.abort();
  }, [isChecking, recovery]);

  const refreshSession = useCallback(async () => {
    const result = await checkSession();
    if (!result.error) {
      setSession(current => current === session && !current.pendingAction ? result : current);
    }
    return result;
  }, [session]);

  useEffect(() => {
    if (!session.user || session.pendingAction) return;
    // Tabs only signal a change. The cookie and /me still determine the active account.
    const channel = window.BroadcastChannel && new BroadcastChannel('cf-account');
    if (channel) channel.onmessage = refreshSession;
    window.addEventListener('focus', refreshSession);
    return () => {
      channel?.close();
      window.removeEventListener('focus', refreshSession);
    };
  }, [session.user, session.pendingAction, refreshSession]);

  function clearSession(googleEnabled) {
    setSession({ user: null, googleEnabled: googleEnabled === true });
    notifyAccountChange();
  }

  async function changeSession(action, fields) {
    if (session.pendingAction || recovery) return;
    setSession({ user: session.user, googleEnabled: session.googleEnabled, pendingAction: action });
    try {
      const data = await apiRequest('/auth/' + action, {
        method: 'POST', body: fields, signal: AbortSignal.timeout(15000),
      });
      if (action === 'logout') {
        clearSession(data?.googleEnabled);
      } else {
        setSession({ ...readSession(data), justRegistered: action === 'register' });
      }
    } catch (error) {
      const email = fields?.email?.trim().toLowerCase();
      if (error.status >= 400 && error.status < 500 && error.status !== 408) {
        // Restart an interrupted startup check only when the previous session was unknown.
        setSession(isChecking ? { isChecking: true, recovery: { email } } : session);
        throw error;
      }

      // The server may already have changed the cookie. Only repeat the read.
      const current = await checkSession({ recovery: { email } });
      setSession(current);
      if (current.error) return;
      if (action === 'logout' && !current.user) return;
      if (action !== 'logout' && current.user) return;
      if (action === 'register') {
        throw new Error('Signup couldn’t be confirmed. Try signing in with this email first.');
      }
      throw error;
    }
  }

  const retry = () => setSession({ isChecking: true, recovery });
  return (
    <AuthContext.Provider value={{ ...session, changeSession, clearSession, refreshSession, retry }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
