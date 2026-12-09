import { useState, useEffect } from 'react';
import {
  getMicrosoftLoginUrl,
  loginWithPassword,
  requestPasswordReset
} from '../services/authStore';

const AUTH_ERROR_MESSAGES = {
  not_provisioned: 'Your Microsoft account is not provisioned for the Intelligence Portal. Contact an administrator to request access.',
  account_disabled: 'Your account has been deactivated. Contact an administrator.',
  sso_unavailable: 'Microsoft Entra ID SSO is not yet configured on the server.',
  sso_session_expired: 'Your Microsoft sign-in session expired. Please try again.',
  sso_denied: 'Microsoft sign-in was cancelled or denied.',
  sso_failed: 'Microsoft sign-in failed. Please try again or contact support.'
};

function MicrosoftLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 21 21" aria-hidden="true">
      <rect x="1" y="1" width="9" height="9" fill="#f25022" />
      <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
      <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
      <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
    </svg>
  );
}

export default function LoginPage({ authConfig, dbError, onLoginSuccess }) {
  const ssoEnabled = Boolean(authConfig?.ssoEnabled);
  const localEnabled = ssoEnabled ? Boolean(authConfig?.localLoginEnabled) : true;
  const forgotEnabled = !ssoEnabled && Boolean(authConfig?.forgotPasswordEnabled ?? true);

  const [mode, setMode] = useState('login'); // 'login' | 'forgot'
  const [localToggle, setLocalToggle] = useState(false);
  const showLocalFallback = !ssoEnabled || localToggle;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetEmail, setResetEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState(() => {
    if (typeof window === 'undefined') return '';
    const errCode = new URLSearchParams(window.location.search).get('authError');
    return (errCode && AUTH_ERROR_MESSAGES[errCode]) || '';
  });
  const [infoMsg, setInfoMsg] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('authError')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const handleLocalLogin = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setIsSubmitting(true);
    try {
      const res = await loginWithPassword(email.trim(), password);
      if (onLoginSuccess && res.user) {
        onLoginSuccess(res.user);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Sign-in failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setIsSubmitting(true);
    try {
      const res = await requestPasswordReset(resetEmail.trim());
      setInfoMsg(res.message || 'If an active account exists for that email, a password reset link has been sent.');
    } catch (err) {
      setErrorMsg(err.message || 'Unable to process reset request.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-brand">
          <div className="auth-brand-badge">
            <span className="logo-dot" />
            <span>MOBILEUM</span>
          </div>
          <h1 className="auth-title">Intelligence Portal</h1>
          <p className="auth-subtitle">Global Telecom Market &amp; Account Planning Platform</p>
        </div>

        {dbError && (
          <div className="auth-alert auth-alert-error" role="alert">
            Authentication service unavailable: {dbError}
          </div>
        )}

        {errorMsg && (
          <div className="auth-alert auth-alert-error" role="alert">
            {errorMsg}
          </div>
        )}

        {infoMsg && (
          <div className="auth-alert auth-alert-success" role="status">
            {infoMsg}
          </div>
        )}

        {mode === 'forgot' && forgotEnabled ? (
          <form onSubmit={handleForgotSubmit} className="auth-form">
            <div className="auth-section-heading">Reset your password</div>
            <p className="auth-help-text">
              Enter your work email and we will send a time-limited password reset link.
            </p>
            <div className="auth-field">
              <label htmlFor="reset-email">Work Email</label>
              <input
                id="reset-email"
                type="email"
                required
                autoComplete="email"
                placeholder="name@mobileum.com"
                value={resetEmail}
                onChange={e => setResetEmail(e.target.value)}
                disabled={isSubmitting}
              />
            </div>
            <button type="submit" className="auth-btn auth-btn-primary" disabled={isSubmitting}>
              {isSubmitting ? 'Sending reset link...' : 'Send Reset Link'}
            </button>
            <button
              type="button"
              className="auth-link-btn"
              onClick={() => {
                setMode('login');
                setErrorMsg('');
                setInfoMsg('');
              }}
            >
              ← Back to Sign In
            </button>
          </form>
        ) : (
          <div className="auth-body">
            {ssoEnabled && (
              <div className="auth-sso-block">
                <a href={getMicrosoftLoginUrl()} className="auth-btn auth-btn-microsoft">
                  <MicrosoftLogo />
                  <span>Sign in with Microsoft</span>
                </a>
                {localEnabled && !showLocalFallback && (
                  <button
                    type="button"
                    className="auth-link-btn auth-fallback-toggle"
                    onClick={() => {
                      setLocalToggle(true);
                      setErrorMsg('');
                    }}
                  >
                    or sign in with email/password
                  </button>
                )}
              </div>
            )}

            {localEnabled && showLocalFallback && (
              <form onSubmit={handleLocalLogin} className="auth-form">
                {ssoEnabled && (
                  <div className="auth-divider">
                    <span>or sign in with email/password</span>
                  </div>
                )}
                <div className="auth-field">
                  <label htmlFor="login-email">Email</label>
                  <input
                    id="login-email"
                    type="email"
                    required
                    autoComplete="username"
                    placeholder="name@mobileum.com"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    disabled={isSubmitting}
                  />
                </div>
                <div className="auth-field">
                  <div className="auth-field-row">
                    <label htmlFor="login-password">Password</label>
                    {forgotEnabled && (
                      <button
                        type="button"
                        className="auth-link-btn"
                        onClick={() => {
                          setResetEmail(email);
                          setMode('forgot');
                          setErrorMsg('');
                          setInfoMsg('');
                        }}
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <input
                    id="login-password"
                    type="password"
                    required
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    disabled={isSubmitting}
                  />
                </div>
                <button type="submit" className="auth-btn auth-btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? 'Signing in...' : 'Sign In'}
                </button>
              </form>
            )}
          </div>
        )}

        <div className="auth-footer">
          Authorized Mobileum personnel only. Access is provisioned by administrators.
        </div>
      </div>
    </div>
  );
}
