import crypto from 'crypto';

let _ephemeralDevSecret = null;
let _warnedSessionSecret = false;

export const SESSION_COOKIE_NAME = 'ip_session';
export const OIDC_TX_COOKIE_NAME = 'ip_oidc_tx';
export const SESSION_TTL_SECONDS = 12 * 60 * 60; // 12 hours

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export function parseOwnerEmails() {
  const raw = String(process.env.OWNER_EMAILS || '');
  const list = raw
    .split(',')
    .map(e => normalizeEmail(e))
    .filter(e => e.includes('@'));
  return new Set(list);
}

export function isPermanentOwnerEmail(email) {
  const norm = normalizeEmail(email);
  if (!norm) return false;
  return parseOwnerEmails().has(norm);
}

function parseBool(val, defaultVal = false) {
  if (val === undefined || val === null || val === '') return defaultVal;
  const s = String(val).trim().toLowerCase();
  if (s === 'true' || s === '1' || s === 'yes') return true;
  if (s === 'false' || s === '0' || s === 'no') return false;
  return defaultVal;
}

export function getAuthConfig() {
  const ssoEnabled = parseBool(process.env.SSO_ENABLED, false);
  const localLoginEnabled = ssoEnabled ? parseBool(process.env.LOCAL_LOGIN_ENABLED, true) : true;
  const forgotPasswordEnabled = !ssoEnabled;

  const msClientId = String(process.env.MS_CLIENT_ID || '').trim();
  const msClientSecret = String(process.env.MS_CLIENT_SECRET || '').trim();
  const msTenantId = String(process.env.MS_TENANT_ID || '').trim();
  const msRedirectUri = String(process.env.MS_REDIRECT_URI || '').trim();

  const smtpHost = String(process.env.SMTP_HOST || '').trim();
  const smtpPort = parseInt(process.env.SMTP_PORT || '587', 10) || 587;
  const smtpSecure = parseBool(process.env.SMTP_SECURE, smtpPort === 465);
  const smtpUser = String(process.env.SMTP_USER || '').trim();
  const smtpPassword = String(process.env.SMTP_PASSWORD || '');
  const smtpFrom = String(process.env.SMTP_FROM || 'Intelligence Portal <Bhargow.N@mobileum.com>').trim();
  const smtpRejectUnauthorized = parseBool(process.env.SMTP_REJECT_UNAUTHORIZED, true);
  const appBaseUrl = String(process.env.APP_BASE_URL || '').trim().replace(/\/+$/, '');

  return {
    ssoEnabled,
    localLoginEnabled,
    forgotPasswordEnabled,
    ownerEmails: Array.from(parseOwnerEmails()),
    msClientId,
    msClientSecret,
    msTenantId,
    msRedirectUri,
    ssoConfigured: Boolean(msClientId && msClientSecret && msTenantId && msRedirectUri),
    smtpHost,
    smtpPort,
    smtpSecure,
    smtpUser,
    smtpPassword,
    smtpFrom,
    smtpRejectUnauthorized,
    smtpConfigured: Boolean(smtpHost),
    appBaseUrl
  };
}

export function getPublicAuthConfig() {
  const cfg = getAuthConfig();
  return {
    ssoEnabled: cfg.ssoEnabled,
    localLoginEnabled: cfg.localLoginEnabled,
    forgotPasswordEnabled: cfg.forgotPasswordEnabled,
    ssoConfigured: cfg.ssoConfigured,
    smtpConfigured: cfg.smtpConfigured
  };
}

export function getSessionSecret() {
  const raw = String(process.env.SESSION_SECRET || '').trim();
  if (raw && raw !== 'replace-with-a-long-random-string' && raw.length >= 16) {
    return raw;
  }
  if (!_ephemeralDevSecret) {
    _ephemeralDevSecret = crypto.randomBytes(48).toString('hex');
  }
  if (!_warnedSessionSecret) {
    _warnedSessionSecret = true;
    console.warn('[authConfig] SESSION_SECRET is missing or placeholder; using an ephemeral process secret (sessions will reset on server restart).');
  }
  return _ephemeralDevSecret;
}

export function getRequestBaseUrl(req) {
  const cfg = getAuthConfig();
  if (cfg.appBaseUrl) return cfg.appBaseUrl;
  const protoHeader = req?.headers?.['x-forwarded-proto'];
  const proto = protoHeader ? String(protoHeader).split(',')[0].trim() : (req?.protocol || 'http');
  const host = req?.headers?.['x-forwarded-host'] || req?.headers?.host || `localhost:${process.env.PORT || 80}`;
  return `${proto}://${host}`;
}

export function isHttpsRequest(req) {
  if (req?.secure) return true;
  const fwdProto = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (fwdProto === 'https') return true;
  const baseUrl = String(process.env.APP_BASE_URL || '').trim().toLowerCase();
  if (baseUrl.startsWith('https://') && process.env.NODE_ENV === 'production') return true;
  return false;
}
