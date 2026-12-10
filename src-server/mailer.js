import crypto from 'crypto';
import nodemailer from 'nodemailer';
import { getAuthConfig } from './authConfig.js';

let _transporter = null;
let _transporterSig = '';

function hashSecretForSig(val) {
  return crypto.createHash('sha256').update(String(val || '')).digest('hex').slice(0, 12);
}

function getTransporter(cfg) {
  if (!cfg.smtpHost) return null;
  const sig = [
    cfg.smtpHost,
    cfg.smtpPort,
    cfg.smtpSecure,
    cfg.smtpUser,
    hashSecretForSig(cfg.smtpPassword),
    cfg.smtpRejectUnauthorized
  ].join(':');
  if (_transporter && _transporterSig === sig) return _transporter;

  const opts = {
    host: cfg.smtpHost,
    port: cfg.smtpPort,
    secure: Boolean(cfg.smtpSecure),
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    tls: {
      rejectUnauthorized: cfg.smtpRejectUnauthorized !== false
    }
  };
  // Only include SMTP auth when SMTP_USER is provided (many internal relays need no login)
  if (cfg.smtpUser) {
    opts.auth = {
      user: cfg.smtpUser,
      pass: cfg.smtpPassword
    };
  }
  _transporter = nodemailer.createTransport(opts);
  _transporterSig = sig;
  return _transporter;
}

export function resetMailerCache() {
  _transporter = null;
  _transporterSig = '';
}

export function buildAuthActionUrl({ kind, token, baseUrl = '' }) {
  const cfg = getAuthConfig();
  const rootUrl = (cfg.appBaseUrl || baseUrl || '').replace(/\/+$/, '');
  const path = kind === 'invite' ? '/set-password' : '/reset-password';
  return `${rootUrl}${path}?token=${encodeURIComponent(token)}`;
}

export function classifySmtpError(err, cfg) {
  if (!cfg?.smtpHost) {
    return {
      code: 'SMTP_NOT_CONFIGURED',
      friendlyMessage: 'SMTP_HOST is empty'
    };
  }

  const code = String(err?.code || '').toUpperCase();
  const errnoCode = String(err?.errno || '').toUpperCase();
  const responseCode = Number(err?.responseCode || 0);
  const rawMsg = String(err?.message || err || '');
  const lower = rawMsg.toLowerCase();

  if (
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === 'EAI_AGAIN' ||
    code === 'EHOSTUNREACH' ||
    code === 'ENETUNREACH' ||
    code === 'ECONNRESET' ||
    errnoCode === 'ECONNREFUSED' ||
    errnoCode === 'ENOTFOUND' ||
    errnoCode === 'EHOSTUNREACH' ||
    lower.includes('econnrefused') ||
    lower.includes('enotfound') ||
    lower.includes('eai_again') ||
    lower.includes('ehostunreach') ||
    lower.includes('enetunreach')
  ) {
    const detailCode = errnoCode || (code !== 'ESOCKET' ? code : '') || 'connection failed';
    return {
      code: detailCode === 'connection failed' ? 'CONNECTION_FAILED' : detailCode,
      friendlyMessage: `Cannot reach mail server at ${cfg.smtpHost}:${cfg.smtpPort} (${detailCode})`
    };
  }

  if (code === 'ETIMEDOUT' || code === 'ESOCKETTIMEDOUT' || lower.includes('timed out') || lower.includes('timeout')) {
    return {
      code: 'TIMEOUT',
      friendlyMessage: `Timed out connecting to mail server at ${cfg.smtpHost}:${cfg.smtpPort}`
    };
  }

  if (
    code === 'EAUTH' ||
    responseCode === 535 ||
    responseCode === 534 ||
    responseCode === 530 ||
    lower.includes('authentication') ||
    lower.includes('invalid login') ||
    lower.includes('auth')
  ) {
    return {
      code: 'AUTH_FAILED',
      friendlyMessage: cfg.smtpUser
        ? 'Login rejected by mail server (check SMTP_USER and SMTP_PASSWORD)'
        : 'Mail server requires login (set SMTP_USER and SMTP_PASSWORD)'
    };
  }

  if (
    lower.includes('wrong version number') ||
    lower.includes('packet length too long') ||
    lower.includes('ssl routines')
  ) {
    return {
      code: 'TLS_PORT_MISMATCH',
      friendlyMessage: `Wrong port/TLS setting at ${cfg.smtpHost}:${cfg.smtpPort} (use SMTP_SECURE=true for port 465, false for 587 or 25)`
    };
  }

  if (
    code === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
    code === 'SELF_SIGNED_CERT_IN_CHAIN' ||
    code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
    code === 'ERR_TLS_CERT_ALTNAME_INVALID' ||
    code === 'CERT_HAS_EXPIRED' ||
    lower.includes('certificate') ||
    lower.includes('self-signed') ||
    lower.includes('self signed')
  ) {
    return {
      code: 'CERTIFICATE_ERROR',
      friendlyMessage: `Certificate problem for ${cfg.smtpHost}:${cfg.smtpPort} (${code || 'TLS verification failed'}). Set SMTP_REJECT_UNAUTHORIZED=false if using an internal self-signed cert.`
    };
  }

  if (
    responseCode === 550 ||
    responseCode === 551 ||
    responseCode === 553 ||
    responseCode === 554 ||
    responseCode === 501 ||
    code === 'EENVELOPE'
  ) {
    return {
      code: 'SENDER_OR_RELAY_REJECTED',
      friendlyMessage: `Sender or recipient blocked by mail relay (${responseCode || code}): check SMTP_FROM (${cfg.smtpFrom})`
    };
  }

  return {
    code: code || 'SMTP_SEND_FAILED',
    friendlyMessage: `Mail server error at ${cfg.smtpHost}:${cfg.smtpPort}: ${rawMsg || 'unknown error'}`
  };
}

function logSmtpFailure(context, recipient, classified, rawErr) {
  const safeRecipient = String(recipient || '').trim() || '(unknown)';
  const safeDetail = String(rawErr?.response || rawErr?.message || '').replace(/[\r\n]+/g, ' ').slice(0, 240);
  console.error(
    `[mailer] ${new Date().toISOString()} ${context} FAILED for ${safeRecipient} [${classified.code}]: ${classified.friendlyMessage}${safeDetail ? ` | detail=${safeDetail}` : ''}`
  );
}

export async function sendInviteEmail({ to, name, token, baseUrl, expiresHours = 48 }) {
  const cfg = getAuthConfig();
  const setupUrl = buildAuthActionUrl({ kind: 'invite', token, baseUrl });
  const transporter = getTransporter(cfg);

  if (!transporter) {
    const classified = classifySmtpError(null, cfg);
    logSmtpFailure('INVITE_EMAIL', to, classified);
    return { sent: false, reason: classified.code, errorMessage: classified.friendlyMessage, setupUrl };
  }

  const displayName = name || to;
  const subject = 'You have been invited to Mobileum Intelligence Portal';
  const text = [
    `Hello ${displayName},`,
    '',
    'An administrator has created an account for you on the Mobileum Intelligence Portal.',
    `Please set your password within ${expiresHours} hours using this link:`,
    '',
    setupUrl,
    '',
    'If you did not expect this email, you can ignore it.'
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 10px;">
      <div style="font-size: 12px; font-weight: 700; color: #2563eb; letter-spacing: 0.06em; text-transform: uppercase;">Mobileum Intelligence Portal</div>
      <h2 style="margin: 10px 0 12px; font-size: 20px; color: #0f172a;">Set up your account password</h2>
      <p style="font-size: 14px; line-height: 1.5; color: #334155;">Hello ${escapeHtml(displayName)},</p>
      <p style="font-size: 14px; line-height: 1.5; color: #334155;">
        An administrator has created your account on the Mobileum Global Telecom Intelligence Portal.
        Click the button below to choose your initial password (this link expires in ${expiresHours} hours):
      </p>
      <p style="margin: 24px 0;">
        <a href="${escapeHtml(setupUrl)}" style="display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; padding: 11px 20px; border-radius: 8px; font-weight: 600; font-size: 14px;">Set Initial Password</a>
      </p>
      <p style="font-size: 12px; color: #64748b; word-break: break-all;">Or copy and paste this URL into your browser:<br>${escapeHtml(setupUrl)}</p>
    </div>
  `;

  try {
    await transporter.sendMail({
      from: cfg.smtpFrom,
      to,
      subject,
      text,
      html
    });
    console.info(`[mailer] ${new Date().toISOString()} INVITE_EMAIL SENT to ${to}`);
    return { sent: true, setupUrl };
  } catch (err) {
    const classified = classifySmtpError(err, cfg);
    logSmtpFailure('INVITE_EMAIL', to, classified, err);
    return {
      sent: false,
      reason: classified.code,
      errorMessage: classified.friendlyMessage,
      setupUrl
    };
  }
}

export async function sendPasswordResetEmail({ to, name, token, baseUrl, expiresMinutes = 60 }) {
  const cfg = getAuthConfig();
  const resetUrl = buildAuthActionUrl({ kind: 'reset', token, baseUrl });
  const transporter = getTransporter(cfg);

  if (!transporter) {
    const classified = classifySmtpError(null, cfg);
    logSmtpFailure('RESET_EMAIL', to, classified);
    return { sent: false, reason: classified.code, errorMessage: classified.friendlyMessage, resetUrl };
  }

  const displayName = name || to;
  const subject = 'Reset your Mobileum Intelligence Portal password';
  const text = [
    `Hello ${displayName},`,
    '',
    'We received a request to reset your Intelligence Portal password.',
    `Use the link below within ${expiresMinutes} minutes to set a new password:`,
    '',
    resetUrl,
    '',
    'If you did not request a password reset, you can safely ignore this email.'
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 10px;">
      <div style="font-size: 12px; font-weight: 700; color: #2563eb; letter-spacing: 0.06em; text-transform: uppercase;">Mobileum Intelligence Portal</div>
      <h2 style="margin: 10px 0 12px; font-size: 20px; color: #0f172a;">Reset your password</h2>
      <p style="font-size: 14px; line-height: 1.5; color: #334155;">Hello ${escapeHtml(displayName)},</p>
      <p style="font-size: 14px; line-height: 1.5; color: #334155;">
        We received a request to reset your password. Click below to choose a new password (expires in ${expiresMinutes} minutes):
      </p>
      <p style="margin: 24px 0;">
        <a href="${escapeHtml(resetUrl)}" style="display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; padding: 11px 20px; border-radius: 8px; font-weight: 600; font-size: 14px;">Reset Password</a>
      </p>
      <p style="font-size: 12px; color: #64748b; word-break: break-all;">Or copy and paste this URL into your browser:<br>${escapeHtml(resetUrl)}</p>
    </div>
  `;

  try {
    await transporter.sendMail({
      from: cfg.smtpFrom,
      to,
      subject,
      text,
      html
    });
    console.info(`[mailer] ${new Date().toISOString()} RESET_EMAIL SENT to ${to}`);
    return { sent: true, resetUrl };
  } catch (err) {
    const classified = classifySmtpError(err, cfg);
    logSmtpFailure('RESET_EMAIL', to, classified, err);
    return {
      sent: false,
      reason: classified.code,
      errorMessage: classified.friendlyMessage,
      resetUrl
    };
  }
}

export async function sendTestEmail({ to }) {
  const cfg = getAuthConfig();
  const transporter = getTransporter(cfg);

  if (!transporter) {
    const classified = classifySmtpError(null, cfg);
    return {
      ok: false,
      reason: classified.code,
      errorMessage: classified.friendlyMessage
    };
  }

  try {
    await transporter.verify();
    const info = await transporter.sendMail({
      from: cfg.smtpFrom,
      to,
      subject: 'Intelligence Portal — SMTP Test Email',
      text: [
        'This is a test email from Mobileum Intelligence Portal.',
        `Sent at: ${new Date().toISOString()}`,
        `From: ${cfg.smtpFrom}`,
        `Portal URL: ${cfg.appBaseUrl || '(not set)'}`
      ].join('\n')
    });
    return {
      ok: true,
      messageId: info?.messageId || '',
      accepted: info?.accepted || [],
      response: info?.response || ''
    };
  } catch (err) {
    const classified = classifySmtpError(err, cfg);
    return {
      ok: false,
      reason: classified.code,
      errorMessage: classified.friendlyMessage,
      rawError: String(err?.response || err?.message || '')
    };
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
