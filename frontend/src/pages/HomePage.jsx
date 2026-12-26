import HealthCheck from '../components/HealthCheck.jsx';
import ScheduleExample from '../components/ScheduleExample.jsx';

export default function HomePage() {
  return (
    <div className="home">
      <main>
        <header className="brand">
          <img src="/mark.svg" alt="" width="28" height="28" />
          ConflictFree
        </header>
        <div className="intro">
          <h1>ConflictFree Scheduler</h1>
          <p>Find a meeting time that works for everyone, with a room available when you need it.</p>
          <HealthCheck />
        </div>
      </main>
      <ScheduleExample />
    </div>
  );
}
