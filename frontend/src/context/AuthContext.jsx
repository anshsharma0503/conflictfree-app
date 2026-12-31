import { createContext, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../services/apiClient.js';

const AuthContext = createContext(null);
const sessionTimeoutMs = 10000;

function readUser(data) {
  if (!data?.user?.id) throw new Error('Could not confirm your account. Try again.');
  return data.user;
}

async function checkSession({ signal = AbortSignal.timeout(sessionTimeoutMs), recovery } = {}) {
  try {
    const data = await apiRequest('/auth/me', { signal });
    const user = readUser(data);
    return { user, accountMismatch: Boolean(recovery?.email && user.email !== recovery.email) };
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

  async function changeSession(action, fields) {
    if (session.pendingAction || recovery) return;
    setSession({ user: session.user, googleEnabled: session.googleEnabled, pendingAction: action });
    try {
      const data = await apiRequest('/auth/' + action, {
        method: 'POST', body: fields, signal: AbortSignal.timeout(15000),
      });
      if (action === 'logout') {
        setSession({ user: null, googleEnabled: data?.googleEnabled === true });
      } else {
        setSession({ user: readUser(data), justRegistered: action === 'register' });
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
    <AuthContext.Provider value={{ ...session, changeSession, retry }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
