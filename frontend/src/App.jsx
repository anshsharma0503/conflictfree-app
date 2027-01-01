import { Link, Outlet, Route, Routes } from 'react-router';
import Brand from './components/Brand.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import ScheduleExample from './components/ScheduleExample.jsx';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import AuthPage from './pages/AuthPage.jsx';
import Dashboard from './pages/Dashboard.jsx';
import ForgotPasswordPage from './pages/ForgotPasswordPage.jsx';
import GoogleCallback from './pages/GoogleCallback.jsx';
import HomePage from './pages/HomePage.jsx';
import ResetPasswordPage from './pages/ResetPasswordPage.jsx';
import VerifyEmailPage from './pages/VerifyEmailPage.jsx';

function PublicLayout() {
  const { error, retry } = useAuth();
  return (
    <div className="home">
      <main>
        <Brand />
        <div className="intro">
          {error && (
            <div className="session-warning" role="alert">
              Couldn’t check your session. <button type="button" onClick={retry}>Try again</button>
            </div>
          )}
          <Outlet />
        </div>
      </main>
      <ScheduleExample />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<AuthPage key="login" />} />
          <Route path="/register" element={<AuthPage key="register" isRegistering />} />
          <Route path="/auth/callback" element={<GoogleCallback />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="*" element={
            <>
              <h1>Page not found</h1>
              <p><Link to="/">Return to ConflictFree</Link></p>
            </>
          } />
        </Route>
        <Route element={<ProtectedRoute />}>
          <Route path="/dashboard" element={<Dashboard />} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}
