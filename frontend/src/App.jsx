import { useEffect, useState } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import Navbar from './components/Navbar';
import LoginPage from './pages/LoginPage';
import TeacherPage from './pages/TeacherPage';
import PrincipalPage from './pages/PrincipalPage';
import StudentPage from './pages/StudentPage';
import { getCurrentUser } from './service/api';

function App() {
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [toasts, setToasts] = useState([]);

  const showToast = (text, type = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, text, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3500);
  };

  useEffect(() => {
    const token = localStorage.getItem('erp_token');
    if (!token) {
      setCheckingAuth(false);
      return;
    }

    getCurrentUser()
      .then((loadedUser) => {
        setUser(loadedUser);
      })
      .catch(() => {
        localStorage.removeItem('erp_token');
        setUser(null);
      })
      .finally(() => {
        setCheckingAuth(false);
      });
  }, []);

  const handleLogin = (token, loggedInUser) => {
    localStorage.setItem('erp_token', token);
    setUser(loggedInUser);
  };

  const handleLogout = () => {
    localStorage.removeItem('erp_token');
    setUser(null);
    showToast('Signed out.', 'info');
  };

  if (checkingAuth) {
    return (
      <div className="app-loading">
        <p>Checking session...</p>
      </div>
    );
  }

  const getHomePath = (currentUser) => {
    if (!currentUser) return '/login';
    if (currentUser.role === 'teacher') return '/teacher';
    if (currentUser.role === 'principal') return '/principal';
    return '/student';
  };

  return (
    <BrowserRouter>
      <div className="app-container">
        <Navbar user={user} onLogout={handleLogout} />

        {toasts.length > 0 && (
          <div className="toast-stack" aria-live="polite">
            {toasts.map((t) => (
              <div key={t.id} className={`toast toast-${t.type}`} role="status">
                <span>{t.text}</span>
                <button
                  type="button"
                  className="toast-close"
                  aria-label="Close notification"
                  onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                >
                  &times;
                </button>
              </div>
            ))}
          </div>
        )}

        <Routes>
          <Route
            path="/login"
            element={<LoginPage user={user} onLogin={handleLogin} showToast={showToast} />}
          />

          <Route
            path="/teacher"
            element={
              !user ? (
                <Navigate to="/login" replace />
              ) : user.role !== 'teacher' ? (
                <main className="page-shell">
                  <section className="card denied-card" role="alert">
                    <h1>Permission Denied (403)</h1>
                    <p>
                      You are signed in as <strong>{user.role}</strong> ({user.schoolName}). Only
                      teachers can access the teacher workspace.
                    </p>
                    <Link to={getHomePath(user)} className="btn btn-primary">
                      Go to Your Workspace
                    </Link>
                  </section>
                </main>
              ) : (
                <TeacherPage user={user} showToast={showToast} />
              )
            }
          />

          <Route
            path="/principal"
            element={
              !user ? (
                <Navigate to="/login" replace />
              ) : user.role !== 'principal' ? (
                <main className="page-shell">
                  <section className="card denied-card" role="alert">
                    <h1>Permission Denied (403)</h1>
                    <p>
                      You are signed in as <strong>{user.role}</strong> ({user.schoolName}). Only
                      principals can review and decide correction requests.
                    </p>
                    <Link to={getHomePath(user)} className="btn btn-primary">
                      Go to Your Workspace
                    </Link>
                  </section>
                </main>
              ) : (
                <PrincipalPage user={user} showToast={showToast} />
              )
            }
          />

          <Route
            path="/student"
            element={
              !user ? (
                <Navigate to="/login" replace />
              ) : user.role !== 'student' ? (
                <main className="page-shell">
                  <section className="card denied-card" role="alert">
                    <h1>Permission Denied (403)</h1>
                    <p>
                      You are signed in as <strong>{user.role}</strong> ({user.schoolName}). Only
                      students can access the student class portal.
                    </p>
                    <Link to={getHomePath(user)} className="btn btn-primary">
                      Go to Your Workspace
                    </Link>
                  </section>
                </main>
              ) : (
                <StudentPage user={user} showToast={showToast} />
              )
            }
          />

          <Route
            path="/"
            element={<Navigate to={getHomePath(user)} replace />}
          />

          <Route
            path="*"
            element={
              <main className="page-shell">
                <section className="card">
                  <h1>Page Not Found</h1>
                  <p className="muted-text">The requested page does not exist.</p>
                  <Link to="/" className="btn btn-primary">
                    Return Home
                  </Link>
                </section>
              </main>
            }
          />
        </Routes>
      </div>
    </BrowserRouter>
  );
}

export default App;
