/**
 * Frontend client for authentication, session management, and Admin User Management.
 * Uses httpOnly session cookies exclusively (never localStorage tokens).
 */

async function jsonRequest(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    }
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(body.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return body;
}

export async function fetchAuthConfig() {
  return jsonRequest('/api/auth/config');
}

export async function fetchSessionState() {
  const res = await fetch('/api/auth/me', {
    credentials: 'same-origin',
    cache: 'no-store'
  });
  const body = await res.json().catch(() => ({}));
  return {
    status: res.status,
    authenticated: Boolean(body.authenticated),
    user: body.user || null,
    error: body.error || null
  };
}

export async function loginWithPassword(email, password) {
  return jsonRequest('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password })
  });
}

export async function logoutSession() {
  return jsonRequest('/api/auth/logout', { method: 'POST' });
}

export async function requestPasswordReset(email) {
  return jsonRequest('/api/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email })
  });
}

export async function inspectAuthToken(token, type) {
  const qs = new URLSearchParams({ token: token || '', ...(type ? { type } : {}) }).toString();
  return jsonRequest(`/api/auth/token-info?${qs}`);
}

export async function submitPasswordToken(token, password) {
  return jsonRequest('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token, password })
  });
}

export function getMicrosoftLoginUrl() {
  return '/api/auth/microsoft/login';
}

// Admin User Management API
export async function fetchAdminUsers() {
  return jsonRequest('/api/admin/users');
}

export async function createAdminUser(payload) {
  return jsonRequest('/api/admin/users', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function updateAdminUser(userId, patch) {
  return jsonRequest(`/api/admin/users/${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch)
  });
}

export async function triggerAdminResetPassword(userId) {
  return jsonRequest(`/api/admin/users/${encodeURIComponent(userId)}/reset-password`, {
    method: 'POST'
  });
}

export async function generateAdminResetLink(userId) {
  return jsonRequest(`/api/admin/users/${encodeURIComponent(userId)}/reset-link`, {
    method: 'POST'
  });
}

export async function deleteAdminUser(userId) {
  return jsonRequest(`/api/admin/users/${encodeURIComponent(userId)}`, {
    method: 'DELETE'
  });
}
