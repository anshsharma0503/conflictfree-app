import { Link } from 'react-router';
import HealthCheck from '../components/HealthCheck.jsx';

export default function HomePage() {
  return (
    <>
      <h1>ConflictFree Scheduler</h1>
      <p>Find a meeting time that works for everyone, with a room available when you need it.</p>
      <Link className="button" to="/register">Create account</Link>
      <HealthCheck />
    </>
  );
}
