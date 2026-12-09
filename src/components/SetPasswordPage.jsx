import { useState, useEffect } from 'react';
import { inspectAuthToken, submitPasswordToken } from '../services/authStore';

export default function SetPasswordPage({ token, modeKind = 'invite', onDone }) {
  const [status, setStatus] = useState('loading'); // 'loading' | 'ready' | 'invalid' | 'success'
  const [tokenInfo, setTokenInfo] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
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
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-brand">
          <div className="auth-brand-badge">
            <span className="logo-dot" />
            <span>MOBILEUM</span>
          </div>
          <h1 className="auth-title">{title}</h1>
          <p className="auth-subtitle">Intelligence Portal Account Security</p>
        </div>

        {status === 'loading' && (
          <div className="auth-help-text" style={{ textAlign: 'center', padding: '18px 0' }}>
            Verifying your secure link...
          </div>
        )}

        {status === 'invalid' && (
          <div className="auth-body">
            <div className="auth-alert auth-alert-error" role="alert">
              {errorMsg}
            </div>
            <button type="button" className="auth-btn auth-btn-primary" onClick={onDone}>
              Return to Sign In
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
              <input
                id="new-pw"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="Minimum 8 characters"
                value={password}
                onChange={e => setPassword(e.target.value)}
                disabled={isSubmitting}
              />
            </div>

            <div className="auth-field">
              <label htmlFor="confirm-pw">Confirm Password</label>
              <input
                id="confirm-pw"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="Re-enter your password"
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                disabled={isSubmitting}
              />
            </div>

            <button type="submit" className="auth-btn auth-btn-primary" disabled={isSubmitting}>
              {isSubmitting ? 'Saving password...' : 'Save Password'}
            </button>
          </form>
        )}

        {status === 'success' && (
          <div className="auth-body">
            <div className="auth-alert auth-alert-success" role="status">
              Your password has been saved. You can now sign in to the Intelligence Portal.
            </div>
            <button type="button" className="auth-btn auth-btn-primary" onClick={onDone}>
              Continue to Sign In
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
