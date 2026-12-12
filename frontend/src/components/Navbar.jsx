import { Link, useLocation } from 'react-router-dom';

function Navbar({ user, onLogout }) {
  const location = useLocation();

  const homePath =
    user?.role === 'teacher'
      ? '/teacher'
      : user?.role === 'principal'
        ? '/principal'
        : '/student';

  const navLabel =
    user?.role === 'teacher'
      ? 'Teacher Workspace'
      : user?.role === 'principal'
        ? 'Principal Queue'
        : 'My Classes';

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <div className="brand-group">
          <span className="brand-title">Shared School ERP</span>
          {user && (
            <span className="school-pill" title="Active school scope">
              {user.schoolName}
            </span>
          )}
        </div>

        {user && (
          <nav className="topbar-nav" aria-label="Primary navigation">
            <Link
              to={homePath}
              className={`nav-link ${location.pathname === homePath ? 'active' : ''}`}
            >
              {navLabel}
            </Link>

            <div className="user-meta">
              <span className="user-name">{user.name}</span>
              <span className={`role-badge role-${user.role}`}>
                {user.role.charAt(0).toUpperCase() + user.role.slice(1)}
              </span>
            </div>

            <button type="button" className="btn btn-secondary btn-sm" onClick={onLogout}>
              Sign out
            </button>
          </nav>
        )}
      </div>
    </header>
  );
}

export default Navbar;
