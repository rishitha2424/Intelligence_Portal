import express from 'express';
import {
  OIDC_TX_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  getAuthConfig,
  getPublicAuthConfig,
  getRequestBaseUrl,
  isHttpsRequest,
  isPermanentOwnerEmail,
  normalizeEmail
} from './authConfig.js';
import {
  appendSetCookie,
  generateOpaqueToken,
  hashPassword,
  parseCookies,
  serializeCookie,
  signTokenPayload,
  validatePasswordStrength,
  verifyPassword,
  verifyTokenPayload
} from './authCrypto.js';
import {
  consumeAuthTokenAndSetPassword,
  createInviteToken,
  createPasswordResetToken,
  createUser,
  deleteUserById,
  ensureAuthInitialized,
  findUserByEmail,
  findUserById,
  findUserForLogin,
  formatPublicUser,
  inspectAuthToken,
  listUsers,
  touchLastLogin,
  updateUser
} from './authDb.js';
import { buildAuthActionUrl, sendInviteEmail, sendPasswordResetEmail } from './mailer.js';
import { createMicrosoftAuthRequest, completeMicrosoftCallback } from './oidcMicrosoft.js';
import { clearSessionCookie, requireAuth, requireRoles, resolveSessionUser } from './authMiddleware.js';
import { serializeClientScope } from './kamScope.js';
import { getAllKams, getKamDetails } from '../src/data/kamData.js';

const ASSIGNABLE_ROLES = new Set(['admin', 'management', 'kam']);
const ALL_VALID_USER_ROLES = new Set(['owner', 'admin', 'management', 'kam']);

function issueSessionCookie(req, res, user) {
  const token = signTokenPayload(
    { sub: user.id, email: user.email, role: user.role },
    SESSION_TTL_SECONDS
  );
  appendSetCookie(
    res,
    serializeCookie(SESSION_COOKIE_NAME, token, {
      maxAgeSeconds: SESSION_TTL_SECONDS,
      httpOnly: true,
      sameSite: 'Lax',
      path: '/',
      secure: isHttpsRequest(req)
    })
  );
}

function maskEmail(email) {
  const [local, domain] = String(email || '').split('@');
  if (!local || !domain) return '';
  if (local.length <= 2) return `${local[0] || '*'}*@${domain}`;
  return `${local.slice(0, 2)}***@${domain}`;
}

function auditAdminLog(actorUser, action, targetUser, detail = '') {
  const actorEmail = actorUser?.email || '(unknown)';
  const actorRole = actorUser?.role || '?';
  const targetEmail = typeof targetUser === 'string'
    ? targetUser
    : `${targetUser?.email || '(unknown)'}#${targetUser?.id || '?'}`;
  const cleanDetail = String(detail || '').replace(/[\r\n]+/g, ' ').trim();
  console.info(
    `[admin-audit] ${new Date().toISOString()} actor=${actorEmail} role=${actorRole} action=${action} target=${targetEmail}${cleanDetail ? ` | ${cleanDetail}` : ''}`
  );
}

export function createAuthRouter() {
  const router = express.Router();
  router.use(express.json({ limit: '1mb' }));

  // Public auth feature flags (never exposes secrets)
  router.get('/auth/config', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(getPublicAuthConfig());
  });

  // Current authenticated session user + KAM scopes
  router.get('/auth/me', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const result = await resolveSessionUser(req);
    if (result.dbError) {
      return res.status(503).json({
        authenticated: false,
        user: null,
        error: 'Authentication database unavailable'
      });
    }
    if (!result.user) {
      return res.status(200).json({ authenticated: false, user: null });
    }
    return res.status(200).json({ authenticated: true, user: result.user });
  });

  // Local email/password login
  router.post('/auth/login', async (req, res) => {
    const cfg = getAuthConfig();
    if (!cfg.localLoginEnabled) {
      return res.status(403).json({ error: 'Local email/password sign-in is disabled. Use Microsoft Sign-In.' });
    }

    try {
      await ensureAuthInitialized();
    } catch (err) {
      return res.status(503).json({ error: 'Authentication database unavailable.' });
    }

    const email = normalizeEmail(req.body?.email);
    const password = String(req.body?.password || '');

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    try {
      const userRow = await findUserForLogin(email);
      if (!userRow || !userRow.password_hash) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      const validPw = await verifyPassword(password, userRow.password_hash);
      if (!validPw) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      if (!userRow.is_active) {
        return res.status(403).json({ error: 'Your account has been deactivated. Contact an administrator.' });
      }

      await touchLastLogin(userRow.id);
      const freshUser = await findUserById(userRow.id);
      const scopes = freshUser.role === 'kam' ? serializeClientScope(freshUser) : null;
      const clientUser = { ...freshUser, scopes };

      issueSessionCookie(req, res, freshUser);
      return res.json({ user: clientUser });
    } catch (err) {
      console.error('[POST /api/auth/login] Error:', err);
      return res.status(500).json({ error: 'Login failed due to a server error.' });
    }
  });

  router.post('/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // Forgot password (hidden & disabled whenever SSO_ENABLED=true)
  router.post('/auth/forgot-password', async (req, res) => {
    const cfg = getAuthConfig();
    if (cfg.ssoEnabled) {
      return res.status(403).json({ error: 'Password reset is disabled when Microsoft SSO is enabled.' });
    }

    const email = normalizeEmail(req.body?.email);
    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    try {
      await ensureAuthInitialized();
      const user = await findUserByEmail(email);
      if (user && user.isActive) {
        const { rawToken } = generateOpaqueToken();
        await createPasswordResetToken(user.id, rawToken, 60);
        const mailRes = await sendPasswordResetEmail({
          to: user.email,
          name: user.name,
          token: rawToken,
          baseUrl: getRequestBaseUrl(req),
          expiresMinutes: 60
        });
        if (!mailRes.sent) {
          console.error(
            `[POST /api/auth/forgot-password] Reset email not sent for ${maskEmail(email)}: ${mailRes.errorMessage || mailRes.reason}`
          );
        }
      }
      // Generic response prevents email enumeration
      return res.json({
        ok: true,
        message: 'If an active account exists for that email, a password reset link has been sent.'
      });
    } catch (err) {
      console.error('[POST /api/auth/forgot-password] Error:', err);
      return res.status(500).json({ error: 'Failed to process password reset request.' });
    }
  });

  // Inspect invite/reset token validity before rendering form
  router.get('/auth/token-info', async (req, res) => {
    const cfg = getAuthConfig();
    if (cfg.ssoEnabled) {
      return res.status(403).json({ valid: false, error: 'Password setup/reset is disabled when Microsoft SSO is enabled.' });
    }
    const rawToken = String(req.query.token || '').trim();
    const preferredType = req.query.type === 'invite' ? 'invite' : req.query.type === 'reset' ? 'reset' : null;
    if (!rawToken) {
      return res.status(400).json({ valid: false, error: 'Missing token.' });
    }

    try {
      await ensureAuthInitialized();
      const info = await inspectAuthToken(rawToken, preferredType);
      if (!info) {
        return res.json({ valid: false, error: 'Invalid or unknown token.' });
      }
      if (!info.valid) {
        return res.json({
          valid: false,
          expired: info.expired,
          used: info.used,
          error: info.used
            ? 'This link has already been used.'
            : info.expired
              ? 'This link has expired. Ask an administrator to issue a new one.'
              : 'Account is inactive.'
        });
      }
      return res.json({
        valid: true,
        kind: info.kind,
        name: info.name,
        emailMasked: maskEmail(info.email)
      });
    } catch (err) {
      console.error('[GET /api/auth/token-info] Error:', err);
      return res.status(500).json({ valid: false, error: 'Unable to validate token.' });
    }
  });

  // Consume invite or password-reset token and hash new password
  router.post('/auth/reset-password', async (req, res) => {
    const cfg = getAuthConfig();
    if (cfg.ssoEnabled) {
      return res.status(403).json({ error: 'Local password setup is disabled when Microsoft SSO is enabled.' });
    }

    const token = String(req.body?.token || '').trim();
    const password = String(req.body?.password || '');

    if (!token) {
      return res.status(400).json({ error: 'Missing setup/reset token.' });
    }
    const strengthErr = validatePasswordStrength(password);
    if (strengthErr) {
      return res.status(400).json({ error: strengthErr });
    }

    try {
      await ensureAuthInitialized();
      const passwordHash = await hashPassword(password);
      const outcome = await consumeAuthTokenAndSetPassword(token, passwordHash);
      if (!outcome.ok) {
        return res.status(400).json({
          error: outcome.reason === 'inactive_user'
            ? 'Your account is deactivated. Contact an administrator.'
            : 'This link is invalid, expired, or has already been used.'
        });
      }
      return res.json({
        ok: true,
        kind: outcome.kind,
        message: 'Your password has been saved. You can now sign in.'
      });
    } catch (err) {
      console.error('[POST /api/auth/reset-password] Error:', err);
      return res.status(500).json({ error: 'Failed to update password.' });
    }
  });

  // =========================================================================
  // MICROSOFT ENTRA ID (AZURE AD) OIDC ROUTES
  // =========================================================================

  router.get('/auth/microsoft/login', async (req, res) => {
    try {
      await ensureAuthInitialized();
      const { redirectUrl, tx } = await createMicrosoftAuthRequest();
      const txToken = signTokenPayload(tx, 600);
      appendSetCookie(
        res,
        serializeCookie(OIDC_TX_COOKIE_NAME, txToken, {
          maxAgeSeconds: 600,
          httpOnly: true,
          sameSite: 'Lax',
          path: '/',
          secure: isHttpsRequest(req)
        })
      );
      return res.redirect(302, redirectUrl);
    } catch (err) {
      console.error('[GET /api/auth/microsoft/login] Error:', err.message);
      return res.redirect(302, '/?authError=sso_unavailable');
    }
  });

  router.get('/auth/microsoft/callback', async (req, res) => {
    const clearTxCookie = () => {
      appendSetCookie(
        res,
        serializeCookie(OIDC_TX_COOKIE_NAME, '', {
          maxAgeSeconds: 0,
          httpOnly: true,
          sameSite: 'Lax',
          path: '/',
          secure: isHttpsRequest(req)
        })
      );
    };

    try {
      const cookies = parseCookies(req);
      const tx = verifyTokenPayload(cookies[OIDC_TX_COOKIE_NAME]);
      clearTxCookie();

      if (!tx || !tx.state || !tx.nonce || !tx.codeVerifier) {
        return res.redirect(302, '/?authError=sso_session_expired');
      }

      if (req.query?.error) {
        return res.redirect(302, '/?authError=sso_denied');
      }

      await ensureAuthInitialized();
      const oidcUser = await completeMicrosoftCallback(req, tx);
      const user = await findUserByEmail(oidcUser.email);

      if (!user) {
        return res.redirect(302, '/?authError=not_provisioned');
      }
      if (!user.isActive) {
        return res.redirect(302, '/?authError=account_disabled');
      }

      await touchLastLogin(user.id);
      issueSessionCookie(req, res, user);
      return res.redirect(302, '/');
    } catch (err) {
      clearTxCookie();
      console.error('[GET /api/auth/microsoft/callback] Error:', err.message);
      return res.redirect(302, '/?authError=sso_failed');
    }
  });

  // =========================================================================
  // ADMIN USER MANAGEMENT ROUTES (owner + admin only)
  // =========================================================================

  router.get('/admin/kams', requireAuth, requireRoles('owner', 'admin'), (req, res) => {
    const kams = getAllKams().map(kamName => {
      const d = getKamDetails(kamName);
      return {
        kamName,
        operatorCount: d?.operator_count || 0,
        countryCount: d?.country_count || 0,
        regions: d?.regions || []
      };
    });
    res.json({ kams });
  });

  router.get('/admin/users', requireAuth, requireRoles('owner', 'admin'), async (req, res) => {
    try {
      const users = await listUsers();
      res.setHeader('Cache-Control', 'no-store');
      res.json({ users });
    } catch (err) {
      console.error('[GET /api/admin/users] Error:', err);
      res.status(500).json({ error: 'Failed to load users.' });
    }
  });

  router.post('/admin/users', requireAuth, requireRoles('owner', 'admin'), async (req, res) => {
    try {
      const cfg = getAuthConfig();
      const email = normalizeEmail(req.body?.email);
      const name = String(req.body?.name || '').trim();
      const role = String(req.body?.role || '').trim().toLowerCase();
      const kamName = req.body?.kamName ? String(req.body.kamName).trim() : null;

      if (!email || !email.includes('@')) {
        return res.status(400).json({ error: 'A valid email address is required.' });
      }
      if (!name) {
        return res.status(400).json({ error: 'User name is required.' });
      }
      if (role === 'owner') {
        return res.status(403).json({ error: 'Forbidden: Owner accounts can only be configured via OWNER_EMAILS.' });
      }
      if (!ASSIGNABLE_ROLES.has(role)) {
        return res.status(400).json({ error: 'Role must be one of: admin, management, kam.' });
      }
      if (isPermanentOwnerEmail(email)) {
        return res.status(409).json({ error: 'This email is a permanent Owner account and cannot be overwritten.' });
      }

      if (role === 'kam') {
        if (!kamName || !getAllKams().includes(kamName)) {
          return res.status(400).json({ error: 'A valid KAM identity from the KAM list is required for KAM accounts.' });
        }
      }

      const existing = await findUserByEmail(email);
      if (existing) {
        return res.status(409).json({ error: 'A user with this email already exists.' });
      }

      const created = await createUser({ email, name, role, kamName });

      if (cfg.ssoEnabled) {
        auditAdminLog(req.user, 'INVITE_CREATE_SSO', created, `role=${created.role}${created.kamName ? `, kam=${created.kamName}` : ''}`);
        return res.status(201).json({
          user: created,
          ssoEnabled: true,
          inviteEmailSent: false,
          message: 'Account created and linked for Microsoft Entra ID Sign-In (no invite password email needed while SSO is enabled).'
        });
      }

      const { rawToken } = generateOpaqueToken();
      await createInviteToken(created.id, rawToken, 48);

      const fallbackSetupUrl = buildAuthActionUrl({
        kind: 'invite',
        token: rawToken,
        baseUrl: getRequestBaseUrl(req)
      });
      let emailRes = { sent: false, setupUrl: fallbackSetupUrl, errorMessage: 'Mail send failed.' };
      try {
        emailRes = await sendInviteEmail({
          to: created.email,
          name: created.name,
          token: rawToken,
          baseUrl: getRequestBaseUrl(req),
          expiresHours: 48
        });
      } catch (mailErr) {
        console.error('[POST /api/admin/users] Invite email failed:', mailErr.message);
      }

      auditAdminLog(
        req.user,
        'INVITE_CREATE',
        created,
        `role=${created.role}${created.kamName ? `, kam=${created.kamName}` : ''}, emailSent=${Boolean(emailRes.sent)}`
      );

      return res.status(201).json({
        user: created,
        ssoEnabled: false,
        inviteEmailSent: Boolean(emailRes.sent),
        setupUrl: emailRes.sent ? undefined : (emailRes.setupUrl || fallbackSetupUrl),
        linkKind: 'invite',
        mailError: emailRes.sent ? undefined : (emailRes.errorMessage || undefined),
        message: emailRes.sent
          ? `Email sent to ${created.email}`
          : 'Email could not be sent. Use Copy link instead.'
      });
    } catch (err) {
      console.error('[POST /api/admin/users] Error:', err);
      res.status(500).json({ error: err.message || 'Failed to create user.' });
    }
  });

  router.patch('/admin/users/:id', requireAuth, requireRoles('owner', 'admin'), async (req, res) => {
    const userId = parseInt(req.params.id, 10);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ error: 'Invalid user id.' });
    }

    try {
      const target = await findUserById(userId);
      if (!target) {
        return res.status(404).json({ error: 'User not found.' });
      }

      // Server-side owner immutability guard
      if (target.isOwnerLocked) {
        return res.status(403).json({
          error: 'Protected account: Owner accounts cannot be modified, demoted, or deactivated.'
        });
      }

      const { name, email, role, kamName, isActive } = req.body || {};

      if (name !== undefined && !String(name).trim()) {
        return res.status(400).json({ error: 'Full name is required.' });
      }

      if (email !== undefined) {
        const normEmail = normalizeEmail(email);
        if (!normEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normEmail)) {
          return res.status(400).json({ error: 'Please enter a valid email address.' });
        }
        if (isPermanentOwnerEmail(normEmail)) {
          return res.status(409).json({ error: 'This email is a permanent Owner account and cannot be used.' });
        }
        const existingByEmail = await findUserByEmail(normEmail);
        if (existingByEmail && existingByEmail.id !== userId) {
          return res.status(409).json({ error: 'Email already used.' });
        }
      }

      const nextRole = role !== undefined ? String(role).trim().toLowerCase() : target.role;
      if (role !== undefined) {
        if (nextRole === 'owner') {
          return res.status(403).json({ error: 'Forbidden: cannot promote users to owner via API.' });
        }
        if (!ASSIGNABLE_ROLES.has(nextRole)) {
          return res.status(400).json({ error: 'Invalid role.' });
        }
      }

      if (nextRole === 'kam') {
        const nextKam = kamName !== undefined ? String(kamName || '').trim() : target.kamName;
        if (!nextKam || !getAllKams().includes(nextKam)) {
          return res.status(400).json({ error: 'A valid KAM identity is required when assigning the KAM role.' });
        }
      }

      if (userId === req.user.id && isActive === false) {
        return res.status(400).json({ error: 'You cannot deactivate your own active account.' });
      }
      if (userId === req.user.id && role !== undefined && nextRole !== req.user.role) {
        return res.status(400).json({ error: 'You cannot change your own role.' });
      }

      const updated = await updateUser(userId, {
        ...(name !== undefined ? { name } : {}),
        ...(email !== undefined ? { email } : {}),
        ...(role !== undefined ? { role: nextRole } : {}),
        ...(kamName !== undefined ? { kamName } : {}),
        ...(isActive !== undefined ? { isActive: Boolean(isActive) } : {})
      });

      const changedParts = [];
      if (name !== undefined && updated.name !== target.name) changedParts.push(`name="${updated.name}"`);
      if (email !== undefined && updated.email !== target.email) changedParts.push(`email=${updated.email}`);
      if (role !== undefined && updated.role !== target.role) changedParts.push(`role=${target.role}->${updated.role}`);
      if (updated.kamName !== target.kamName) changedParts.push(`kam=${updated.kamName || 'none'}`);
      if (isActive !== undefined && updated.isActive !== target.isActive) changedParts.push(`active=${updated.isActive}`);
      auditAdminLog(req.user, 'USER_EDIT', updated, changedParts.join(', ') || 'updated');

      return res.json({ user: updated });
    } catch (err) {
      if (err.statusCode === 403 || err.statusCode === 409 || err.statusCode === 400) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      console.error('[PATCH /api/admin/users/:id] Error:', err);
      res.status(500).json({ error: err.message || 'Failed to update user.' });
    }
  });

  router.delete('/admin/users/:id', requireAuth, requireRoles('owner', 'admin'), async (req, res) => {
    const userId = parseInt(req.params.id, 10);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ error: 'Invalid user id.' });
    }
    try {
      const target = await findUserById(userId);
      if (!target) return res.status(404).json({ error: 'User not found.' });

      if (target.isOwnerLocked) {
        return res.status(403).json({ error: 'Protected account: Owner accounts cannot be removed.' });
      }
      if (userId === req.user.id) {
        return res.status(400).json({ error: 'You cannot remove your own account.' });
      }
      // Safety rule: Admin cannot remove another Admin (only Owner can)
      if (target.role === 'admin' && req.user.role !== 'owner') {
        return res.status(403).json({ error: 'Forbidden: Only an Owner can remove another Admin account.' });
      }

      const result = await deleteUserById(userId);
      if (!result.deleted) {
        return res.status(404).json({ error: 'User not found.' });
      }

      auditAdminLog(req.user, 'USER_REMOVE', target, `removedRole=${target.role}`);
      return res.json({ ok: true, removedUserId: userId, message: `Removed ${target.name || target.email}.` });
    } catch (err) {
      if (err.statusCode === 403) {
        return res.status(403).json({ error: err.message });
      }
      console.error('[DELETE /api/admin/users/:id] Error:', err);
      return res.status(500).json({ error: 'Failed to remove user.' });
    }
  });

  router.post('/admin/users/:id/reset-password', requireAuth, requireRoles('owner', 'admin'), async (req, res) => {
    const cfg = getAuthConfig();
    if (cfg.ssoEnabled) {
      return res.status(403).json({ error: 'Password reset emails are disabled when Microsoft SSO is enabled.' });
    }

    const userId = parseInt(req.params.id, 10);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ error: 'Invalid user id.' });
    }

    try {
      const target = await findUserById(userId);
      if (!target) {
        return res.status(404).json({ error: 'User not found.' });
      }
      if (target.isOwnerLocked && target.id !== req.user.id) {
        return res.status(403).json({ error: 'Protected account: Cannot reset password for another protected Owner account.' });
      }
      if (!target.isActive) {
        return res.status(400).json({ error: 'Reactivate the user before sending a password reset email.' });
      }

      const { rawToken } = generateOpaqueToken();
      await createPasswordResetToken(target.id, rawToken, 60);

      const fallbackResetUrl = buildAuthActionUrl({
        kind: 'reset',
        token: rawToken,
        baseUrl: getRequestBaseUrl(req)
      });
      let emailRes = { sent: false, resetUrl: fallbackResetUrl, errorMessage: 'Mail send failed.' };
      try {
        emailRes = await sendPasswordResetEmail({
          to: target.email,
          name: target.name,
          token: rawToken,
          baseUrl: getRequestBaseUrl(req),
          expiresMinutes: 60
        });
      } catch (mailErr) {
        console.error('[POST /api/admin/users/:id/reset-password] SMTP error:', mailErr.message);
      }

      auditAdminLog(
        req.user,
        'PASSWORD_RESET',
        target,
        `emailSent=${Boolean(emailRes.sent)}${emailRes.sent ? '' : `, reason=${emailRes.reason || 'failed'}`}`
      );

      return res.json({
        ok: true,
        emailSent: Boolean(emailRes.sent),
        resetUrl: emailRes.sent ? undefined : (emailRes.resetUrl || fallbackResetUrl),
        linkKind: 'reset',
        mailError: emailRes.sent ? undefined : (emailRes.errorMessage || undefined),
        message: emailRes.sent
          ? `Email sent to ${target.email}`
          : 'Email could not be sent. Use Copy link instead.'
      });
    } catch (err) {
      console.error('[POST /api/admin/users/:id/reset-password] Error:', err);
      res.status(500).json({ error: 'Failed to trigger password reset.' });
    }
  });

  // Generate a one-time reset link directly for Copy Link icon action (Admin / Owner only)
  router.post('/admin/users/:id/reset-link', requireAuth, requireRoles('owner', 'admin'), async (req, res) => {
    const cfg = getAuthConfig();
    if (cfg.ssoEnabled) {
      return res.status(403).json({ error: 'Local password reset links are disabled when Microsoft SSO is enabled.' });
    }

    const userId = parseInt(req.params.id, 10);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({ error: 'Invalid user id.' });
    }

    try {
      const target = await findUserById(userId);
      if (!target) {
        return res.status(404).json({ error: 'User not found.' });
      }
      if (target.isOwnerLocked && target.id !== req.user.id) {
        return res.status(403).json({ error: 'Protected account: Cannot generate reset link for another protected Owner account.' });
      }
      if (!target.isActive) {
        return res.status(400).json({ error: 'Reactivate the user before generating a reset link.' });
      }

      const { rawToken } = generateOpaqueToken();
      await createPasswordResetToken(target.id, rawToken, 60);
      const resetUrl = buildAuthActionUrl({
        kind: 'reset',
        token: rawToken,
        baseUrl: getRequestBaseUrl(req)
      });

      auditAdminLog(req.user, 'RESET_LINK_GENERATED', target, 'one-time 60m reset link');

      return res.json({
        ok: true,
        resetUrl,
        linkKind: 'reset',
        message: `One-time reset link ready for ${target.email}.`
      });
    } catch (err) {
      console.error('[POST /api/admin/users/:id/reset-link] Error:', err);
      return res.status(500).json({ error: 'Failed to generate reset link.' });
    }
  });

  // Expose helper check for unused import sanity
  void ALL_VALID_USER_ROLES;
  void formatPublicUser;

  return router;
}
