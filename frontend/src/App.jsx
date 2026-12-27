import { Link, Route, Routes } from 'react-router';
import ScheduleExample from './components/ScheduleExample.jsx';
import HomePage from './pages/HomePage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';

export default function App() {
  return (
    <div className="home">
      <main>
        <Link className="brand" to="/" aria-label="ConflictFree home">
          <img src="/mark.svg" alt="" width="28" height="28" />
          ConflictFree
        </Link>
        <div className="intro">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="*" element={
              <>
                <h1>Page not found</h1>
                <p><Link to="/">Return to ConflictFree</Link></p>
              </>
            } />
          </Routes>
        </div>
      </main>
      <ScheduleExample />
    </div>
  );
}
