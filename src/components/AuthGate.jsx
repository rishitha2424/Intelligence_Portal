import { useState, useEffect, useCallback } from 'react';
import App from '../App';
import LoginPage from './LoginPage';
import SetPasswordPage from './SetPasswordPage';
import AuthBackdrop from './AuthBackdrop';
import { fetchAuthConfig, fetchSessionState, logoutSession } from '../services/authStore';

export default function AuthGate() {
  const [authConfig, setAuthConfig] = useState(null);
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dbError, setDbError] = useState('');

  const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
  const searchParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const tokenParam = searchParams.get('token');
  const isTokenRoute = pathname === '/set-password' || pathname === '/reset-password';

  const reloadAuthState = useCallback(() => {
    setLoading(true);
    setDbError('');
    Promise.all([
      fetchAuthConfig().catch(() => ({
        ssoEnabled: false,
        localLoginEnabled: true,
        forgotPasswordEnabled: true
      })),
      fetchSessionState()
    ])
      .then(([cfg, sess]) => {
        setAuthConfig(cfg);
        if (sess.status === 503 && sess.error) {
          setDbError(sess.error);
          setCurrentUser(null);
        } else if (sess.authenticated && sess.user) {
          setCurrentUser(sess.user);
        } else {
          setCurrentUser(null);
        }
      })
      .catch(err => {
        setDbError(err.message || 'Unable to verify authentication state.');
        setCurrentUser(null);
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchAuthConfig().catch(() => ({
        ssoEnabled: false,
        localLoginEnabled: true,
        forgotPasswordEnabled: true
      })),
      fetchSessionState()
    ])
      .then(([cfg, sess]) => {
        if (!active) return;
        setAuthConfig(cfg);
        if (sess.status === 503 && sess.error) {
          setDbError(sess.error);
          setCurrentUser(null);
        } else if (sess.authenticated && sess.user) {
          setCurrentUser(sess.user);
        } else {
          setCurrentUser(null);
        }
      })
      .catch(err => {
        if (!active) return;
        setDbError(err.message || 'Unable to verify authentication state.');
        setCurrentUser(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const handleLogout = async () => {
    try {
      await logoutSession();
    } catch {
      // Clear local state regardless
    }
    setCurrentUser(null);
  };

  if (isTokenRoute && tokenParam && !authConfig?.ssoEnabled) {
    return (
      <SetPasswordPage
        token={tokenParam}
        modeKind={pathname === '/reset-password' ? 'reset' : 'invite'}
        onDone={() => {
          window.history.replaceState({}, '', '/');
          reloadAuthState();
        }}
      />
    );
  }

  if (loading) {
    return (
      <AuthBackdrop isCard={false}>
        <div className="auth-loading-card">
          <span className="auth-spinner" aria-hidden="true" />
          <span>Checking session...</span>
        </div>
      </AuthBackdrop>
    );
  }

  if (!currentUser) {
    return (
      <LoginPage
        authConfig={authConfig}
        dbError={dbError}
        onLoginSuccess={(user) => setCurrentUser(user)}
      />
    );
  }

  return (
    <App
      currentUser={currentUser}
      authConfig={authConfig}
      onLogout={handleLogout}
    />
  );
}
