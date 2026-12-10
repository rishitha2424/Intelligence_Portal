import { useState, useEffect } from 'react';
import { inspectAuthToken, submitPasswordToken } from '../services/authStore';
import AuthBackdrop, {
  AuthLogoHeader,
  LockIcon,
  EyeIcon
} from './AuthBackdrop';

export default function SetPasswordPage({ token, modeKind = 'invite', onDone }) {
  const [status, setStatus] = useState('loading'); // 'loading' | 'ready' | 'invalid' | 'success'
  const [tokenInfo, setTokenInfo] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    inspectAuthToken(token, modeKind)
      .then(res => {
        if (!active) return;
        if (res.valid) {
          setTokenInfo(res);
          setStatus('ready');
        } else {
          setErrorMsg(res.error || 'This link is invalid or has expired.');
          setStatus('invalid');
        }
      })
      .catch(err => {
        if (!active) return;
        setErrorMsg(err.message || 'Unable to verify token.');
        setStatus('invalid');
      });
    return () => { active = false; };
  }, [token, modeKind]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (password.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      await submitPasswordToken(token, password);
      setStatus('success');
    } catch (err) {
      setErrorMsg(err.message || 'Failed to save password.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const title = modeKind === 'reset' || tokenInfo?.kind === 'reset'
    ? 'Reset Your Password'
    : 'Set Your Initial Password';

  return (
    <AuthBackdrop>
      <div className="auth-card">
        <AuthLogoHeader
          title={title}
          subtitle="Intelligence Portal Account Security"
        />

        {status === 'loading' && (
          <div className="auth-help-text" style={{ textAlign: 'center', padding: '18px 0' }}>
            <span className="auth-spinner" aria-hidden="true" style={{ marginRight: '8px', verticalAlign: 'middle' }} />
            Verifying your secure link...
          </div>
        )}

        {status === 'invalid' && (
          <div className="auth-body">
            <div className="auth-alert auth-alert-error" role="alert">
              {errorMsg}
            </div>
            <button type="button" className="auth-btn auth-btn-primary" onClick={onDone}>
              Return to Log in
            </button>
          </div>
        )}

        {status === 'ready' && (
          <form onSubmit={handleSubmit} className="auth-form">
            <div className="auth-account-pill">
              <strong>{tokenInfo?.name || 'User'}</strong>
              <span>{tokenInfo?.emailMasked || ''}</span>
            </div>

            {errorMsg && (
              <div className="auth-alert auth-alert-error" role="alert">
                {errorMsg}
              </div>
            )}

            <div className="auth-field">
              <label htmlFor="new-pw">New Password</label>
              <div className="auth-input-wrap">
                <span className="auth-input-icon-left"><LockIcon /></span>
                <input
                  id="new-pw"
                  type={showPw ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="Minimum 8 characters"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  disabled={isSubmitting}
                  className="auth-input-has-right"
                />
                <button
                  type="button"
                  className="auth-eye-btn"
                  onClick={() => setShowPw(p => !p)}
                  aria-label={showPw ? 'Hide new password' : 'Show new password'}
                  title={showPw ? 'Hide new password' : 'Show new password'}
                >
                  <EyeIcon open={showPw} />
                </button>
              </div>
            </div>

            <div className="auth-field">
              <label htmlFor="confirm-pw">Confirm Password</label>
              <div className="auth-input-wrap">
                <span className="auth-input-icon-left"><LockIcon /></span>
                <input
                  id="confirm-pw"
                  type={showConfirmPw ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  disabled={isSubmitting}
                  className="auth-input-has-right"
                />
                <button
                  type="button"
                  className="auth-eye-btn"
                  onClick={() => setShowConfirmPw(p => !p)}
                  aria-label={showConfirmPw ? 'Hide confirm password' : 'Show confirm password'}
                  title={showConfirmPw ? 'Hide confirm password' : 'Show confirm password'}
                >
                  <EyeIcon open={showConfirmPw} />
                </button>
              </div>
            </div>

            <button type="submit" className="auth-btn auth-btn-primary" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <span className="auth-spinner" aria-hidden="true" />
                  <span>Saving password...</span>
                </>
              ) : 'Save Password'}
            </button>
          </form>
        )}

        {status === 'success' && (
          <div className="auth-body">
            <div className="auth-alert auth-alert-success" role="status">
              Your password has been saved. You can now sign in to the Intelligence Portal.
            </div>
            <button type="button" className="auth-btn auth-btn-primary" onClick={onDone}>
              Continue to Log in
            </button>
          </div>
        )}
      </div>
    </AuthBackdrop>
  );
}
