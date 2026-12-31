import { Navigate, Outlet } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';

export default function ProtectedRoute() {
  const { user, isChecking, error, retry } = useAuth();

  if (isChecking) return <main className="session-check" role="status">Checking your session…</main>;
  if (error) {
    return (
      <main className="session-check">
        <h1>Couldn’t check your session</h1>
        <p role="alert">{error}</p>
        <button type="button" className="button" onClick={retry}>Try again</button>
      </main>
    );
  }
  return user ? <Outlet /> : <Navigate to="/login" replace />;
}
