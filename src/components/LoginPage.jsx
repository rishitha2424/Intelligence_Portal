import { useState, useEffect } from 'react';
import {
  getMicrosoftLoginUrl,
  loginWithPassword,
  requestPasswordReset
} from '../services/authStore';
import AuthBackdrop, {
  AuthLogoHeader,
  MailIcon,
  LockIcon,
  EyeIcon
} from './AuthBackdrop';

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
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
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
    <AuthBackdrop>
      <div className="auth-card">
        <AuthLogoHeader
          title="Intelligence Portal"
          subtitle="Global Telecom Market & Account Planning Platform"
        />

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
              <div className="auth-input-wrap">
                <span className="auth-input-icon-left"><MailIcon /></span>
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
            </div>
            <button type="submit" className="auth-btn auth-btn-primary" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <span className="auth-spinner" aria-hidden="true" />
                  <span>Sending reset link...</span>
                </>
              ) : 'Send Reset Link'}
            </button>
            <button
              type="button"
              className="auth-link-btn auth-back-link"
              onClick={() => {
                setMode('login');
                setErrorMsg('');
                setInfoMsg('');
              }}
            >
              ← Back to Log in
            </button>
          </form>
        ) : (
          <div className="auth-body">
            {localEnabled && (
              <form onSubmit={handleLocalLogin} className="auth-form">
                <div className="auth-field">
                  <label htmlFor="login-email">Email</label>
                  <div className="auth-input-wrap">
                    <span className="auth-input-icon-left"><MailIcon /></span>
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
                  <div className="auth-input-wrap">
                    <span className="auth-input-icon-left"><LockIcon /></span>
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      disabled={isSubmitting}
                      className="auth-input-has-right"
                    />
                    <button
                      type="button"
                      className="auth-eye-btn"
                      onClick={() => setShowPassword(p => !p)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      title={showPassword ? 'Hide password' : 'Show password'}
                    >
                      <EyeIcon open={showPassword} />
                    </button>
                  </div>
                </div>

                <button type="submit" className="auth-btn auth-btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? (
                    <>
                      <span className="auth-spinner" aria-hidden="true" />
                      <span>Logging in...</span>
                    </>
                  ) : 'Log in'}
                </button>
              </form>
            )}

            {ssoEnabled && (
              <div className="auth-sso-block">
                {localEnabled && (
                  <div className="auth-divider">
                    <span>or</span>
                  </div>
                )}
                <a href={getMicrosoftLoginUrl()} className="auth-btn auth-btn-microsoft">
                  <MicrosoftLogo />
                  <span>Sign in with Microsoft</span>
                </a>
              </div>
            )}
          </div>
        )}

        <div className="auth-footer">
          Authorized Mobileum personnel only. Access is provisioned by administrators.
        </div>
      </div>
    </AuthBackdrop>
  );
}
