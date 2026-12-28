import { createContext, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../services/apiClient.js';

const AuthContext = createContext(null);

function profile(data) {
  if (!data?.user?.id) throw new Error('Could not confirm your account. Try again.');
  return data.user;
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState({ checking: true });
  const checking = session.checking === true;

  useEffect(() => {
    if (!checking) return;
    const controller = new AbortController();

    async function restore() {
      let result;
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
        const data = await apiRequest('/auth/me', { signal });
        result = { user: profile(data) };
      } catch (error) {
        result = error.status === 401 ? { user: null } : { error: error.message };
      }
      // A completed sign-in or logout takes priority over an older startup check.
      if (!controller.signal.aborted) {
        setSession(current => current.checking ? result : current);
      }
    }

    restore();
    return () => controller.abort();
  }, [checking]);

  async function changeSession(action, fields) {
    if (session.pending) return;
    // Keep one cookie-changing request in flight, even when switching pages.
    setSession({ user: session.user, pending: action });
    try {
      const data = await apiRequest('/auth/' + action, {
        method: 'POST', body: fields, signal: AbortSignal.timeout(15000),
      });
      const user = action === 'logout' ? null : profile(data);
      setSession({ user, registered: action === 'register' });
    } catch (error) {
      setSession({ user: session.user });
      throw error;
    }
  }

  const retry = () => setSession({ checking: true });
  return (
    <AuthContext.Provider value={{ ...session, changeSession, retry }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
