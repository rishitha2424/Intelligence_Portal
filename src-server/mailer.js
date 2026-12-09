import nodemailer from 'nodemailer';
import { getAuthConfig } from './authConfig.js';

let _transporter = null;
let _transporterSig = '';

function getTransporter(cfg) {
  if (!cfg.smtpHost) return null;
  const sig = `${cfg.smtpHost}:${cfg.smtpPort}:${cfg.smtpSecure}:${cfg.smtpUser}`;
  if (_transporter && _transporterSig === sig) return _transporter;

  const opts = {
    host: cfg.smtpHost,
    port: cfg.smtpPort,
    secure: cfg.smtpSecure
  };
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

export async function sendInviteEmail({ to, name, token, baseUrl, expiresHours = 48 }) {
  const cfg = getAuthConfig();
  const rootUrl = (cfg.appBaseUrl || baseUrl || '').replace(/\/+$/, '');
  const setupUrl = `${rootUrl}/set-password?token=${encodeURIComponent(token)}`;
  const transporter = getTransporter(cfg);

  if (!transporter) {
    return { sent: false, reason: 'SMTP_NOT_CONFIGURED', setupUrl };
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

  await transporter.sendMail({
    from: cfg.smtpFrom,
    to,
    subject,
    text,
    html
  });

  return { sent: true, setupUrl };
}

export async function sendPasswordResetEmail({ to, name, token, baseUrl, expiresMinutes = 60 }) {
  const cfg = getAuthConfig();
  const rootUrl = (cfg.appBaseUrl || baseUrl || '').replace(/\/+$/, '');
  const resetUrl = `${rootUrl}/reset-password?token=${encodeURIComponent(token)}`;
  const transporter = getTransporter(cfg);

  if (!transporter) {
    return { sent: false, reason: 'SMTP_NOT_CONFIGURED', resetUrl };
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

  await transporter.sendMail({
    from: cfg.smtpFrom,
    to,
    subject,
    text,
    html
  });

  return { sent: true, resetUrl };
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
