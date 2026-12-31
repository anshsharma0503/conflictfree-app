import { useEffect, useState } from 'react';
import { NavLink } from 'react-router';
import Brand from '../components/Brand.jsx';
import EmailVerificationBanner from '../components/EmailVerificationBanner.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import './dashboard.css';

function LocalTime({ timezone }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const date = now.toLocaleDateString('en-GB', { timeZone: timezone, dateStyle: 'full' });
  const time = now.toLocaleTimeString('en-GB', { timeZone: timezone });

  return (
    <section className="local-time" aria-label="Local time">
      <p>{date}</p>
      <time dateTime={now.toISOString()}>{time}</time>
      <p className="zone-label">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <ellipse cx="12" cy="12" rx="4" ry="9" />
          <path d="M3 12h18" />
        </svg>
        {timezone}
      </p>
    </section>
  );
}

export default function Dashboard() {
  const { user, justRegistered, pendingAction, changeSession } = useAuth();
  const [error, setError] = useState('');

  async function handleLogout() {
    setError('');
    try {
      await changeSession('logout');
    } catch (error) {
      setError(error.message);
    }
  }

  return (
    <div className="dashboard">
      <aside className="sidebar">
        <Brand />
        <nav aria-label="Dashboard">
          <NavLink end to="/dashboard">
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3" y="3" width="7" height="7" rx="1" />
              <rect x="14" y="3" width="7" height="7" rx="1" />
              <rect x="3" y="14" width="7" height="7" rx="1" />
              <rect x="14" y="14" width="7" height="7" rx="1" />
            </svg>
            Overview
          </NavLink>
        </nav>
        <button className="logout" type="button" disabled={Boolean(pendingAction)} onClick={handleLogout}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M10 4H4v16h6M9 12h12m-5-5 5 5-5 5" />
          </svg>
          {pendingAction ? 'Logging out…' : 'Log out'}
        </button>
      </aside>
      <main>
        <div className="overview">
          {error && <p className="session-warning" role="alert">Couldn’t log out. {error}</p>}
          {justRegistered && <p className="signup-success" role="status">Account created</p>}
          <h1>Welcome, {user.name.split(' ')[0]}</h1>
          {user.emailVerified === false && <EmailVerificationBanner key={user.id} />}
          <LocalTime timezone={user.timezone} />
          <section className="profile" aria-labelledby="profile-title">
            <h2 id="profile-title">Your account</h2>
            <dl>
              <div><dt>Name</dt><dd>{user.name}</dd></div>
              <div><dt>Email</dt><dd>{user.email}</dd></div>
              <div><dt>Email verification</dt><dd>{user.emailVerified ? 'Verified' : 'Pending'}</dd></div>
            </dl>
          </section>
        </div>
      </main>
    </div>
  );
}
