import { useState, useEffect } from 'react';
import { Login, UserProfile } from './components/Login.js';
import { Catalog } from './components/Catalog.js';
import { MyRequests } from './components/MyRequests.js';
import { CustodianDesk } from './components/CustodianDesk.js';

function isCustodianRoute(pathname: string): boolean {
  return pathname === '/custodian' || pathname.startsWith('/custodian/');
}

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('equipflow_token'));
  const [isValidating, setIsValidating] = useState<boolean>(Boolean(token));
  const [currentTab, setCurrentTab] = useState<'catalog' | 'my-requests'>('catalog');
  const [unauthorizedNotice, setUnauthorizedNotice] = useState<string | null>(null);

  useEffect(() => {
    const validateToken = async () => {
      if (!token) {
        setIsValidating(false);
        return;
      }

      try {
        const response = await fetch('/api/v1/auth/me', {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (response.ok) {
          const data = await response.json();
          setUser(data.data.user ?? data.data);
        } else {
          localStorage.removeItem('equipflow_token');
          setToken(null);
          setUser(null);
        }
      } catch (_err) {
        // Network error during validation
      } finally {
        setIsValidating(false);
      }
    };

    validateToken();
  }, [token]);

  useEffect(() => {
    if (!user || user.role !== 'BORROWER') {
      return;
    }

    const enforceBorrowerRouteGuard = () => {
      if (isCustodianRoute(window.location.pathname)) {
        const attemptedPath = window.location.pathname;
        window.history.replaceState(null, '', '/');
        setCurrentTab('catalog');
        setUnauthorizedNotice(
          `Unauthorized access: ${attemptedPath} is restricted to Custodian accounts. You have been redirected to the Borrower Catalog.`
        );
      }
    };

    enforceBorrowerRouteGuard();
    window.addEventListener('popstate', enforceBorrowerRouteGuard);
    return () => window.removeEventListener('popstate', enforceBorrowerRouteGuard);
  }, [user]);

  const handleLoginSuccess = (data: { token: string; user: UserProfile }) => {
    localStorage.setItem('equipflow_token', data.token);
    setToken(data.token);
    setUser(data.user);
    setCurrentTab('catalog');
  };

  const handleLogout = async () => {
    if (token) {
      try {
        await fetch('/api/v1/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch (_err) {
        // Ignore network errors on logout
      }
    }
    localStorage.removeItem('equipflow_token');
    setToken(null);
    setUser(null);
    setUnauthorizedNotice(null);
  };

  if (isValidating) {
    return (
      <div className="d-flex justify-content-center align-items-center vh-100" style={{ backgroundColor: 'var(--color-vanilla-milk)' }}>
        <div className="spinner-border spinner-deep-ocean" role="status">
          <span className="visually-hidden">Validating session...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <main className="container d-flex justify-content-center align-items-center min-vh-100 py-4">
        <Login onLoginSuccess={handleLoginSuccess} />
      </main>
    );
  }

  return (
    <div className="min-vh-100 d-flex flex-column" style={{ backgroundColor: 'var(--color-vanilla-milk)' }}>
      {/* Global Navbar */}
      <header className="navbar navbar-equipflow px-3 px-md-4 py-3 shadow-sm">
        <div className="container-fluid navbar-equipflow-content">
          <span className="navbar-brand fw-bold mb-0 h1">EquipFlow</span>
          <div className="navbar-equipflow-user ms-auto">
            {user.role === 'BORROWER' && (
              <nav className="nav-tab-group me-md-2" aria-label="Portal Navigation">
                <button
                  type="button"
                  className={`btn-nav-tab ${currentTab === 'catalog' ? 'active' : ''}`}
                  onClick={() => setCurrentTab('catalog')}
                >
                  Catalog
                </button>
                <button
                  type="button"
                  className={`btn-nav-tab ${currentTab === 'my-requests' ? 'active' : ''}`}
                  onClick={() => setCurrentTab('my-requests')}
                >
                  My Requests
                </button>
              </nav>
            )}
            <span className="text-white-50 small d-none d-sm-inline">Signed in as:</span>
            <span className="navbar-user-name fw-semibold text-white">{user.fullName}</span>
            <span className="badge-matcha">{user.role}</span>
            <button
              type="button"
              className="btn btn-sm btn-nav-signout ms-auto ms-sm-0"
              onClick={handleLogout}
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="container py-5 flex-grow-1">
        {unauthorizedNotice && (
          <div className="alert alert-danger d-flex align-items-center justify-content-between gap-3 mb-4" role="alert">
            <span>{unauthorizedNotice}</span>
            <button
              type="button"
              className="btn-close"
              aria-label="Close unauthorized notice"
              onClick={() => setUnauthorizedNotice(null)}
            />
          </div>
        )}
        {user.role === 'CUSTODIAN' ? (
          <CustodianDesk token={token!} />
        ) : currentTab === 'catalog' ? (
          <Catalog token={token!} onNavigateToRequests={() => setCurrentTab('my-requests')} />
        ) : (
          <MyRequests token={token!} onNavigateToCatalog={() => setCurrentTab('catalog')} />
        )}
      </main>
      <footer className="portal-footer py-3 px-3 px-md-4 text-center small">
        EquipFlow · Department of Computer Engineering, KMUTT · Up to 3 pending requests &amp; active loans combined · Category-based loan durations
      </footer>
    </div>
  );
}
