import { useState, useEffect, useMemo } from 'react';
import { getAllKams, getKamDetails } from '../data/kamData';
import {
  fetchAdminUsers,
  createAdminUser,
  updateAdminUser,
  deleteAdminUser,
  triggerAdminResetPassword,
  generateAdminResetLink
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

async function copyTextWithFallback(text) {
  if (!text) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // HTTP contexts (like http://10.10.51.71) can block navigator.clipboard; fall back below
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.top = '-9999px';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

function PencilIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

function DeactivateIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
    </svg>
  );
}

function ActivateIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function ResetMailIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect width="20" height="16" x="2" y="4" rx="2" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
    </svg>
  );
}

function CopyLinkIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <line x1="10" y1="11" x2="10" y2="17" />
      <line x1="14" y1="11" x2="14" y2="17" />
    </svg>
  );
}

export default function UserManagementModal({ isOpen, onClose, currentUser, authConfig }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusBanner, setStatusBanner] = useState(''); // { type: 'success' | 'warning', text }
  const [generatedLink, setGeneratedLink] = useState(null); // { url, kind: 'invite' | 'reset', email }
  const [copiedBanner, setCopiedBanner] = useState(false);

  // Create form state
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState('kam');
  const [newKamName, setNewKamName] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  // Edit form state
  const [editingUser, setEditingUser] = useState(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editRole, setEditRole] = useState('kam');
  const [editKamName, setEditKamName] = useState('');
  const [editIsActive, setEditIsActive] = useState(true);
  const [editError, setEditError] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Remove confirmation state
  const [confirmRemoveUser, setConfirmRemoveUser] = useState(null);
  const [isRemoving, setIsRemoving] = useState(false);

  // Per-row busy state
  const [busyUserId, setBusyUserId] = useState(null);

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
    setLoading(true);
    fetchAdminUsers()
      .then(res => {
        if (!active) return;
        setUsers(res.users || []);
        setErrorMsg('');
        setStatusBanner('');
        setGeneratedLink(null);
        setEditingUser(null);
        setConfirmRemoveUser(null);
        setEditError('');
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
  const actorIsOwner = currentUser?.role === 'owner';

  const handleCopyLink = async (url) => {
    const ok = await copyTextWithFallback(url);
    if (ok) {
      setCopiedBanner(true);
      setTimeout(() => setCopiedBanner(false), 2200);
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusBanner('');
    setGeneratedLink(null);
    setCopiedBanner(false);

    const trimmedEmail = newEmail.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMsg('Please enter a valid work email address.');
      return;
    }

    setIsCreating(true);
    try {
      const payload = {
        name: newName.trim(),
        email: trimmedEmail,
        role: newRole,
        ...(newRole === 'kam' ? { kamName: selectedKamName } : {})
      };
      const res = await createAdminUser(payload);
      if (res.ssoEnabled) {
        setStatusBanner({ type: 'success', text: res.message || `User ${trimmedEmail} created for Microsoft Sign-In.` });
      } else if (res.inviteEmailSent) {
        setStatusBanner({ type: 'success', text: `Email sent to ${res.user?.email || trimmedEmail}` });
      } else {
        setStatusBanner({
          type: 'warning',
          text: `Email could not be sent. Use Copy link instead.${res.mailError ? ` (${res.mailError})` : ''}`
        });
        if (res.setupUrl) {
          setGeneratedLink({ url: res.setupUrl, kind: 'invite', email: res.user?.email || trimmedEmail });
        }
      }
      setNewName('');
      setNewEmail('');
      await loadUsers();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to create user.');
    } finally {
      setIsCreating(false);
    }
  };

  const openEditForm = (u) => {
    if (u.isOwnerLocked) return;
    setConfirmRemoveUser(null);
    setEditError('');
    setEditingUser(u);
    setEditName(u.name || '');
    setEditEmail(u.email || '');
    const uiRole = getUiRoleValue(u);
    setEditRole(uiRole);
    setEditKamName(u.kamName || kamOptions[0]?.kamName || '');
    setEditIsActive(Boolean(u.isActive));
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingUser) return;
    setEditError('');
    setErrorMsg('');
    setStatusBanner('');

    const cleanName = editName.trim();
    const cleanEmail = editEmail.trim();
    if (!cleanName) {
      setEditError('Full name is required.');
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setEditError('Please enter a valid email address.');
      return;
    }
    if (editRole === 'kam' && !editKamName) {
      setEditError('Please select a linked KAM identity.');
      return;
    }

    setIsSavingEdit(true);
    try {
      const isSelf = currentUser?.id === editingUser.id;
      const patch = {
        name: cleanName,
        email: cleanEmail,
        ...(!isSelf ? { role: editRole, isActive: Boolean(editIsActive) } : {}),
        ...(editRole === 'kam' ? { kamName: editKamName } : { kamName: null })
      };
      const res = await updateAdminUser(editingUser.id, patch);
      setEditingUser(null);
      setStatusBanner({ type: 'success', text: `Updated ${res.user?.name || cleanName} (${res.user?.email || cleanEmail}).` });
      await loadUsers();
    } catch (err) {
      setEditError(err.message || 'Failed to save changes.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleToggleActive = async (user) => {
    if (user.isOwnerLocked) return;
    setBusyUserId(user.id);
    setErrorMsg('');
    setStatusBanner('');
    try {
      await updateAdminUser(user.id, { isActive: !user.isActive });
      setStatusBanner({
        type: 'success',
        text: `${user.email} is now ${user.isActive ? 'deactivated' : 'active'}.`
      });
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
    setGeneratedLink(null);
    setCopiedBanner(false);
    try {
      const res = await triggerAdminResetPassword(user.id);
      if (res.emailSent) {
        setStatusBanner({ type: 'success', text: `Email sent to ${user.email}` });
      } else {
        setStatusBanner({
          type: 'warning',
          text: `Email could not be sent. Use Copy link instead.${res.mailError ? ` (${res.mailError})` : ''}`
        });
        if (res.resetUrl) {
          setGeneratedLink({ url: res.resetUrl, kind: 'reset', email: user.email });
        }
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to trigger password reset.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleDirectCopyLink = async (user) => {
    setBusyUserId(user.id);
    setErrorMsg('');
    setStatusBanner('');
    setGeneratedLink(null);
    setCopiedBanner(false);
    try {
      const res = await generateAdminResetLink(user.id);
      if (res.resetUrl) {
        setGeneratedLink({ url: res.resetUrl, kind: 'reset', email: user.email });
        const copied = await copyTextWithFallback(res.resetUrl);
        if (copied) {
          setCopiedBanner(true);
          setTimeout(() => setCopiedBanner(false), 2200);
          setStatusBanner({ type: 'success', text: `One-time reset link copied for ${user.email}.` });
        } else {
          setStatusBanner({ type: 'success', text: `One-time reset link ready below for ${user.email}.` });
        }
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to generate reset link.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleConfirmRemove = async () => {
    if (!confirmRemoveUser) return;
    setIsRemoving(true);
    setErrorMsg('');
    setStatusBanner('');
    try {
      const res = await deleteAdminUser(confirmRemoveUser.id);
      setStatusBanner({
        type: 'success',
        text: res.message || `Removed ${confirmRemoveUser.name || confirmRemoveUser.email}.`
      });
      if (editingUser?.id === confirmRemoveUser.id) {
        setEditingUser(null);
      }
      setConfirmRemoveUser(null);
      await loadUsers();
    } catch (err) {
      setErrorMsg(err.message || 'Failed to remove user.');
    } finally {
      setIsRemoving(false);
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
              Create accounts, edit roles or KAM territories, manage active status, and send or copy password links.
            </div>
          </div>
          <button type="button" className="generic-modal-close-btn" onClick={onClose} aria-label="Close User Management">✕</button>
        </div>

        <div className="um-body">
          {errorMsg && <div className="auth-alert auth-alert-error" role="alert">{errorMsg}</div>}
          {statusBanner && (
            <div
              className={`auth-alert ${statusBanner.type === 'warning' ? 'auth-alert-warning' : 'auth-alert-success'}`}
              role="status"
            >
              {statusBanner.text}
            </div>
          )}

          {generatedLink && (
            <div className="um-copy-box">
              <div className="um-copy-label">
                One-time {generatedLink.kind === 'invite' ? 'invite' : 'password reset'} link for {generatedLink.email}:
              </div>
              <div className="um-copy-row">
                <input type="text" readOnly value={generatedLink.url} onFocus={e => e.target.select()} />
                <button
                  type="button"
                  className="p27-btn p27-btn-xs p27-btn-primary"
                  onClick={() => handleCopyLink(generatedLink.url)}
                >
                  {copiedBanner ? 'Copied!' : (generatedLink.kind === 'invite' ? 'Copy invite link' : 'Copy reset link')}
                </button>
              </div>
            </div>
          )}

          {/* Remove Confirmation Box */}
          {confirmRemoveUser && (
            <div className="um-confirm-card" role="alertdialog" aria-labelledby="um-remove-title">
              <div>
                <div id="um-remove-title" style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>
                  Remove {confirmRemoveUser.name || confirmRemoveUser.email}? This cannot be undone.
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '3px' }}>
                  {confirmRemoveUser.email} will no longer be able to sign in, active sessions will end immediately, and unused invite or reset links will be invalidated.
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="p27-btn p27-btn-ghost"
                  onClick={() => setConfirmRemoveUser(null)}
                  disabled={isRemoving}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="p27-btn um-btn-danger"
                  onClick={handleConfirmRemove}
                  disabled={isRemoving}
                >
                  {isRemoving ? 'Removing...' : 'Remove'}
                </button>
              </div>
            </div>
          )}

          {/* Edit User Form */}
          {editingUser && (
            <form onSubmit={handleSaveEdit} className="um-create-card um-edit-card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
                <div className="um-section-title" style={{ marginBottom: 0 }}>
                  Edit User — {editingUser.email}
                </div>
                <button
                  type="button"
                  className="p27-btn p27-btn-xs p27-btn-ghost"
                  onClick={() => { setEditingUser(null); setEditError(''); }}
                >
                  ✕
                </button>
              </div>
              {editError && (
                <div className="auth-alert auth-alert-error" style={{ marginBottom: '10px' }} role="alert">
                  {editError}
                </div>
              )}
              <div className="um-create-grid">
                <div className="um-field">
                  <label htmlFor="um-edit-name">Full Name</label>
                  <input
                    id="um-edit-name"
                    type="text"
                    required
                    value={editName}
                    onChange={e => setEditName(e.target.value)}
                    disabled={isSavingEdit}
                  />
                </div>
                <div className="um-field">
                  <label htmlFor="um-edit-email">Work Email</label>
                  <input
                    id="um-edit-email"
                    type="email"
                    required
                    value={editEmail}
                    onChange={e => setEditEmail(e.target.value)}
                    disabled={isSavingEdit}
                  />
                </div>
                <div className="um-field">
                  <label htmlFor="um-edit-role">Role</label>
                  <select
                    id="um-edit-role"
                    value={editRole}
                    onChange={e => setEditRole(e.target.value)}
                    disabled={isSavingEdit || currentUser?.id === editingUser.id}
                    title={currentUser?.id === editingUser.id ? 'You cannot change your own role' : ''}
                  >
                    <option value="kam">KAM</option>
                    <option value="management">Management</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
                <div className="um-field">
                  <label htmlFor="um-edit-status">Status</label>
                  <select
                    id="um-edit-status"
                    value={editIsActive ? 'active' : 'inactive'}
                    onChange={e => setEditIsActive(e.target.value === 'active')}
                    disabled={isSavingEdit || currentUser?.id === editingUser.id}
                    title={currentUser?.id === editingUser.id ? 'You cannot deactivate your own account' : ''}
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
                {editRole === 'kam' && (
                  <div className="um-field um-field-wide">
                    <label htmlFor="um-edit-kam">Linked KAM Identity</label>
                    <select
                      id="um-edit-kam"
                      value={editKamName}
                      onChange={e => setEditKamName(e.target.value)}
                      required
                      disabled={isSavingEdit}
                    >
                      {kamOptions.map(k => (
                        <option key={k.kamName} value={k.kamName}>{k.label}</option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="um-create-action">
                  <button
                    type="button"
                    className="p27-btn p27-btn-ghost"
                    onClick={() => { setEditingUser(null); setEditError(''); }}
                    disabled={isSavingEdit}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="p27-btn p27-btn-primary" disabled={isSavingEdit}>
                    {isSavingEdit ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </div>
            </form>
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
                    const canRemoveThisRow = !locked && !isSelf && (uiRole !== 'admin' || actorIsOwner);
                    const removeTooltip = locked
                      ? 'Protected account'
                      : isSelf
                        ? 'You cannot remove your own account'
                        : (uiRole === 'admin' && !actorIsOwner)
                          ? 'Only an Owner can remove another Admin'
                          : 'Remove user';

                    return (
                      <tr key={u.id} className={!u.isActive ? 'um-row-inactive' : ''}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', fontWeight: '600', color: 'var(--text-primary)' }}>
                            <span>{u.name}</span>
                            {isSelf && <span className="um-self-tag">You</span>}
                          </div>
                        </td>
                        <td style={{ fontSize: '11.5px', color: 'var(--text-secondary)' }}>{u.email}</td>
                        <td>
                          {locked ? (
                            <span className="um-role-badge um-role-admin" title="Protected account">
                              Admin - Protected
                            </span>
                          ) : (
                            <span className={`um-role-badge um-role-${uiRole}`}>
                              {uiRole === 'admin' ? 'Admin' : uiRole === 'management' ? 'Management' : 'KAM'}
                            </span>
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
                            <button
                              type="button"
                              className="um-icon-btn"
                              disabled={isBusy || locked}
                              onClick={() => openEditForm(u)}
                              title={locked ? 'Protected account' : 'Edit user'}
                              aria-label={locked ? 'Protected account' : `Edit ${u.name || u.email}`}
                            >
                              <PencilIcon />
                            </button>

                            <button
                              type="button"
                              className={`um-icon-btn ${u.isActive ? '' : 'um-icon-btn-success'}`}
                              disabled={isBusy || locked || isSelf}
                              onClick={() => handleToggleActive(u)}
                              title={
                                locked
                                  ? 'Protected account'
                                  : isSelf
                                    ? 'You cannot deactivate your own account'
                                    : u.isActive
                                      ? 'Deactivate user'
                                      : 'Reactivate user'
                              }
                              aria-label={u.isActive ? `Deactivate ${u.name || u.email}` : `Reactivate ${u.name || u.email}`}
                            >
                              {u.isActive ? <DeactivateIcon /> : <ActivateIcon />}
                            </button>

                            {!ssoEnabled && u.isActive && (!locked || isSelf) && (
                              <>
                                <button
                                  type="button"
                                  className="um-icon-btn"
                                  disabled={isBusy}
                                  onClick={() => handleResetPassword(u)}
                                  title="Reset password (send email)"
                                  aria-label={`Reset password for ${u.name || u.email}`}
                                >
                                  <ResetMailIcon />
                                </button>
                                <button
                                  type="button"
                                  className="um-icon-btn"
                                  disabled={isBusy}
                                  onClick={() => handleDirectCopyLink(u)}
                                  title="Copy reset link"
                                  aria-label={`Copy reset link for ${u.name || u.email}`}
                                >
                                  <CopyLinkIcon />
                                </button>
                              </>
                            )}

                            <button
                              type="button"
                              className="um-icon-btn um-icon-btn-danger"
                              disabled={isBusy || !canRemoveThisRow}
                              onClick={() => {
                                setEditingUser(null);
                                setConfirmRemoveUser(u);
                              }}
                              title={removeTooltip}
                              aria-label={removeTooltip}
                            >
                              <TrashIcon />
                            </button>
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
