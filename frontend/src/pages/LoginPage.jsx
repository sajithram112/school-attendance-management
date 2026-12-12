import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { loginUser } from '../service/api';

const DEMO_ACCOUNTS = [
  { role: 'Teacher', school: 'Oakridge', email: 'teacher1.oak@school.test', password: 'password123' },
  { role: 'Principal', school: 'Oakridge', email: 'principal.oak@school.test', password: 'password123' },
  { role: 'Student', school: 'Oakridge', email: 'student1.oak@school.test', password: 'password123' }
];

function LoginPage({ user, onLogin, showToast }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user) {
      const target =
        user.role === 'teacher'
          ? '/teacher'
          : user.role === 'principal'
            ? '/principal'
            : '/student';
      navigate(target, { replace: true });
    }
  }, [user, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const data = await loginUser(email, password);
      onLogin(data.token, data.user);
      showToast(`Signed in as ${data.user.name} (${data.user.role}).`, 'success');
      const target =
        data.user.role === 'teacher'
          ? '/teacher'
          : data.user.role === 'principal'
            ? '/principal'
            : '/student';
      navigate(target, { replace: true });
    } catch (err) {
      const msg = err.response?.data?.error || 'Sign in failed. Please check your credentials.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="page-shell login-layout">
      <section className="card login-card">
        <div className="card-header">
          <h1>Sign in</h1>
          <p className="muted-text">School ERP Attendance Portal</p>
        </div>

        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="stack-form">
          <div className="field">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email"
              required
            />
          </div>

          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              required
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Signing in...' : 'Sign in'}
          </button>

          <div className="demo-box">
            <div className="demo-box-title">
              Demo accounts (password: <code>password123</code>)
            </div>
            <div className="demo-list">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  className="demo-row"
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword(acc.password);
                  }}
                >
                  <span>
                    <strong>{acc.role}</strong> ({acc.school})
                  </span>
                  <code>{acc.email}</code>
                </button>
              ))}
            </div>
          </div>
        </form>
      </section>
    </main>
  );
}

export default LoginPage;
