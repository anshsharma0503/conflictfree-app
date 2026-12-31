import { Link } from 'react-router';
import HealthCheck from '../components/HealthCheck.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export default function HomePage() {
  const { user, isChecking } = useAuth();
  return (
    <>
      <h1>ConflictFree Scheduler</h1>
      <p>Find a meeting time that works for everyone, with a room available when you need it.</p>
      {isChecking && <p>Checking your session…</p>}
      {user && <Link className="button" to="/dashboard">Open dashboard</Link>}
      {!isChecking && !user && (
        <>
          <Link className="button" to="/login">Sign in</Link>
          <p className="account-switch">New to ConflictFree? <Link to="/register">Create account</Link></p>
        </>
      )}
      <HealthCheck />
    </>
  );
}
