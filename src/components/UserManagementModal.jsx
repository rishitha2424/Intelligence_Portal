import { useState, useEffect, useMemo } from 'react';
import { getAllKams, getKamDetails } from '../data/kamData';
import {
  fetchAdminUsers,
  createAdminUser,
  updateAdminUser,
  triggerAdminResetPassword
} from '../services/authStore';

function formatDateTime(iso) {
  if (!iso) return 'Never';
  try {
    return new Date(iso).toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return iso;
  }
}

function getUiRoleValue(user) {
  // Never expose 'owner' in the UI; display owner accounts as 'admin' (Admin)
  if (!user) return 'kam';
  return user.role === 'owner' ? 'admin' : user.role;
}

export default function UserManagementModal({ isOpen, onClose, currentUser, authConfig }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusBanner, setStatusBanner] = useState('');
  const [generatedLink, setGeneratedLink] = useState('');

  // Create form state
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState('kam');
  const [newKamName, setNewKamName] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  // Per-row busy state
  const [busyUserId, setBusyUserId] = useState(null);
  const [editingKamForId, setEditingKamForId] = useState(null);
  const [pendingKamValue, setPendingKamValue] = useState('');

  const kamOptions = useMemo(() => {
    return getAllKams().map(kName => {
      const d = getKamDetails(kName);
      return {
        kamName: kName,
        label: `${kName} (${d?.country_count || 0} countries · ${d?.operator_count || 0} ops)`
      };
    });
  }, []);

  const selectedKamName = newKamName || kamOptions[0]?.kamName || '';

  const loadUsers = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchAdminUsers();
      setUsers(res.users || []);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load users.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    fetchAdminUsers()
      .then(res => {
        if (!active) return;
        setUsers(res.users || []);
        setErrorMsg('');
        setStatusBanner('');
        setGeneratedLink('');
      })
      .catch(err => {
        if (!active) return;
        setErrorMsg(err.message || 'Failed to load users.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [isOpen]);

  if (!isOpen) return null;

  const ssoEnabled = Boolean(authConfig?.ssoEnabled);

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusBanner('');
    setGeneratedLink('');
    setIsCreating(true);
    try {
      const payload = {
        name: newName.trim(),
        email: newEmail.trim(),
        role: newRole,
        ...(newRole === 'kam' ? { kamName: selectedKamName } : {})
      };
      const res = await createAdminUser(payload);
      setStatusBanner(res.message || 'User created.');
      if (res.setupUrl) setGeneratedLink(res.setupUrl);
      setNewName('');
      setNewEmail('');
      await loadUsers();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to create user.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleRoleChange = async (user, nextRole) => {
    if (user.isOwnerLocked) return;
    if (nextRole === 'kam' && !user.kamName) {
      // Prompt inline KAM selection before saving role change
      setEditingKamForId(user.id);
      setPendingKamValue(kamOptions[0]?.kamName || '');
      return;
    }
    setBusyUserId(user.id);
    setErrorMsg('');
    setStatusBanner('');
    try {
      await updateAdminUser(user.id, { role: nextRole });
      setStatusBanner(`Updated role for ${user.email}.`);
      await loadUsers();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to update role.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleConfirmKamAssign = async (user) => {
    setBusyUserId(user.id);
    setErrorMsg('');
    try {
      await updateAdminUser(user.id, { role: 'kam', kamName: pendingKamValue });
      setEditingKamForId(null);
      setStatusBanner(`Assigned ${user.email} as KAM (${pendingKamValue}).`);
      await loadUsers();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to assign KAM scope.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleToggleActive = async (user) => {
    if (user.isOwnerLocked) return;
    setBusyUserId(user.id);
    setErrorMsg('');
    setStatusBanner('');
    try {
      await updateAdminUser(user.id, { isActive: !user.isActive });
      setStatusBanner(`${user.email} is now ${user.isActive ? 'deactivated' : 'active'}.`);
      await loadUsers();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to update user status.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleResetPassword = async (user) => {
    setBusyUserId(user.id);
    setErrorMsg('');
    setStatusBanner('');
    setGeneratedLink('');
    try {
      const res = await triggerAdminResetPassword(user.id);
      setStatusBanner(res.message || 'Password reset email triggered.');
      if (res.resetUrl) setGeneratedLink(res.resetUrl);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to trigger password reset.');
    } finally {
      setBusyUserId(null);
    }
  };

  return (
    <div
      className="generic-modal-overlay"
      style={{ zIndex: 10050 }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="generic-modal-card um-modal">
        <div className="generic-modal-header">
          <div>
            <h3 className="generic-modal-title">User Management</h3>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
              Provision accounts, assign roles or KAM territories, manage active status, and send password resets.
            </div>
          </div>
          <button type="button" className="generic-modal-close-btn" onClick={onClose}>✕</button>
        </div>

        <div className="um-body">
          {errorMsg && <div className="auth-alert auth-alert-error">{errorMsg}</div>}
          {statusBanner && <div className="auth-alert auth-alert-success">{statusBanner}</div>}

          {generatedLink && (
            <div className="um-copy-box">
              <div className="um-copy-label">One-time password setup link (SMTP not configured):</div>
              <div className="um-copy-row">
                <input type="text" readOnly value={generatedLink} onFocus={e => e.target.select()} />
                <button
                  type="button"
                  className="p27-btn p27-btn-xs p27-btn-primary"
                  onClick={() => navigator.clipboard?.writeText(generatedLink)}
                >
                  Copy Link
                </button>
              </div>
            </div>
          )}

          {/* Create User Form */}
          <form onSubmit={handleCreateUser} className="um-create-card">
            <div className="um-section-title">Create New User</div>
            <div className="um-create-grid">
              <div className="um-field">
                <label>Full Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Anabela Marques"
                  value={newName}
                  onChange={e => setNewName(e.target.value)}
                  disabled={isCreating}
                />
              </div>
              <div className="um-field">
                <label>Work Email</label>
                <input
                  type="email"
                  required
                  placeholder="name@mobileum.com"
                  value={newEmail}
                  onChange={e => setNewEmail(e.target.value)}
                  disabled={isCreating}
                />
              </div>
              <div className="um-field">
                <label>Role</label>
                <select value={newRole} onChange={e => setNewRole(e.target.value)} disabled={isCreating}>
                  <option value="kam">KAM (Territory Scoped)</option>
                  <option value="management">Management (All Markets Read &amp; Edit)</option>
                  <option value="admin">Admin (Full Access + Users)</option>
                </select>
              </div>
              {newRole === 'kam' && (
                <div className="um-field um-field-wide">
                  <label>Linked KAM Identity (auto-scopes countries &amp; accounts)</label>
                  <select
                    value={selectedKamName}
                    onChange={e => setNewKamName(e.target.value)}
                    required
                    disabled={isCreating}
                  >
                    {kamOptions.map(k => (
                      <option key={k.kamName} value={k.kamName}>{k.label}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="um-create-action">
                <button type="submit" className="p27-btn p27-btn-primary" disabled={isCreating}>
                  {isCreating
                    ? 'Creating...'
                    : ssoEnabled
                      ? 'Create User (SSO)'
                      : 'Create & Send Invite'}
                </button>
              </div>
            </div>
          </form>

          {/* Users Table */}
          <div className="um-table-wrap">
            <div className="um-section-title" style={{ marginBottom: '8px' }}>
              Users ({users.length})
            </div>
            {loading ? (
              <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
                Loading users...
              </div>
            ) : (
              <table className="um-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>KAM Scope</th>
                    <th>Status</th>
                    <th>Last Login</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map(u => {
                    const isSelf = currentUser?.id === u.id;
                    const locked = Boolean(u.isOwnerLocked);
                    const uiRole = getUiRoleValue(u);
                    const isBusy = busyUserId === u.id;
                    const kamMeta = u.kamName ? getKamDetails(u.kamName) : null;

                    return (
                      <tr key={u.id} className={!u.isActive ? 'um-row-inactive' : ''}>
                        <td>
                          <div style={{ fontWeight: '600', color: 'var(--text-primary)' }}>{u.name}</div>
                          {isSelf && <span className="um-self-tag">You</span>}
                        </td>
                        <td style={{ fontSize: '11.5px', color: 'var(--text-secondary)' }}>{u.email}</td>
                        <td>
                          {locked ? (
                            <span className="um-role-badge um-role-admin" title="Permanent Administrator">
                              Admin · Protected
                            </span>
                          ) : editingKamForId === u.id ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                              <select
                                className="um-inline-select"
                                value={pendingKamValue}
                                onChange={e => setPendingKamValue(e.target.value)}
                              >
                                {kamOptions.map(k => (
                                  <option key={k.kamName} value={k.kamName}>{k.kamName}</option>
                                ))}
                              </select>
                              <div style={{ display: 'flex', gap: '4px' }}>
                                <button
                                  type="button"
                                  className="p27-btn p27-btn-xs p27-btn-primary"
                                  onClick={() => handleConfirmKamAssign(u)}
                                  disabled={isBusy}
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  className="p27-btn p27-btn-xs p27-btn-ghost"
                                  onClick={() => setEditingKamForId(null)}
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <select
                              className="um-inline-select"
                              value={uiRole}
                              disabled={isBusy || isSelf}
                              onChange={e => handleRoleChange(u, e.target.value)}
                            >
                              <option value="admin">Admin</option>
                              <option value="management">Management</option>
                              <option value="kam">KAM</option>
                            </select>
                          )}
                        </td>
                        <td>
                          {u.role === 'kam' && u.kamName ? (
                            <div style={{ fontSize: '11px' }}>
                              <div style={{ fontWeight: '600', color: 'var(--blue)' }}>{u.kamName}</div>
                              <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                                {kamMeta ? `${kamMeta.country_count} countries · ${kamMeta.operator_count} ops` : 'Scoped'}
                              </div>
                            </div>
                          ) : (
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>All Markets</span>
                          )}
                        </td>
                        <td>
                          <span className={`um-status-pill ${u.isActive ? 'active' : 'inactive'}`}>
                            {u.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {formatDateTime(u.lastLoginAt)}
                        </td>
                        <td>
                          <div className="um-actions">
                            {!locked && !isSelf && (
                              <button
                                type="button"
                                className={`p27-btn p27-btn-xs ${u.isActive ? 'p27-btn-ghost' : 'p27-btn-success'}`}
                                disabled={isBusy}
                                onClick={() => handleToggleActive(u)}
                              >
                                {u.isActive ? 'Deactivate' : 'Reactivate'}
                              </button>
                            )}
                            {!ssoEnabled && u.isActive && (!locked || isSelf) && (
                              <button
                                type="button"
                                className="p27-btn p27-btn-xs p27-btn-ghost"
                                disabled={isBusy}
                                onClick={() => handleResetPassword(u)}
                              >
                                Reset Password
                              </button>
                            )}
                            {locked && !isSelf && ssoEnabled && (
                              <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Protected</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
