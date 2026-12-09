import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { getSessionSecret } from './authConfig.js';

const BCRYPT_ROUNDS = 12;

export async function hashPassword(plaintext) {
  return bcrypt.hash(String(plaintext), BCRYPT_ROUNDS);
}

export async function verifyPassword(plaintext, passwordHash) {
  if (!plaintext || !passwordHash) return false;
  return bcrypt.compare(String(plaintext), String(passwordHash));
}

export function validatePasswordStrength(password) {
  const pw = String(password || '');
  if (pw.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (pw.length > 128) {
    return 'Password must be 128 characters or fewer.';
  }
  return null;
}

export function generateOpaqueToken() {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashOpaqueToken(rawToken);
  return { rawToken, tokenHash };
}

export function hashOpaqueToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
}

function toBase64Url(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str) {
  const norm = String(str).replace(/-/g, '+').replace(/_/g, '/');
  const pad = norm.length % 4 === 0 ? '' : '='.repeat(4 - (norm.length % 4));
  return Buffer.from(norm + pad, 'base64');
}

export function signTokenPayload(payloadObj, ttlSeconds) {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = toBase64Url(JSON.stringify({
    ...payloadObj,
    iat: nowSec,
    exp: nowSec + ttlSeconds
  }));
  const signingInput = `${header}.${payload}`;
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(signingInput)
    .digest();
  return `${signingInput}.${toBase64Url(sig)}`;
}

export function verifyTokenPayload(tokenStr) {
  if (!tokenStr || typeof tokenStr !== 'string') return null;
  const parts = tokenStr.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, sigPart] = parts;
  if (!header || !payload || !sigPart) return null;

  try {
    const signingInput = `${header}.${payload}`;
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(signingInput)
      .digest();
    const providedSig = fromBase64Url(sigPart);
    if (providedSig.length !== expectedSig.length) return null;
    if (!crypto.timingSafeEqual(providedSig, expectedSig)) return null;

    const decoded = JSON.parse(fromBase64Url(payload).toString('utf8'));
    if (!decoded || typeof decoded !== 'object') return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof decoded.exp !== 'number' || decoded.exp <= nowSec) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function parseCookies(req) {
  const raw = req?.headers?.cookie;
  const result = {};
  if (!raw || typeof raw !== 'string') return result;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (!k) continue;
    try {
      result[k] = decodeURIComponent(v);
    } catch {
      result[k] = v;
    }
  }
  return result;
}

export function serializeCookie(name, value, { maxAgeSeconds, httpOnly = true, sameSite = 'Lax', path = '/', secure = false } = {}) {
  const parts = [`${name}=${encodeURIComponent(value || '')}`];
  parts.push(`Path=${path}`);
  if (typeof maxAgeSeconds === 'number') {
    parts.push(`Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`);
  }
  if (httpOnly) parts.push('HttpOnly');
  if (sameSite) parts.push(`SameSite=${sameSite}`);
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export function appendSetCookie(res, cookieStr) {
  const prev = res.getHeader('Set-Cookie');
  if (!prev) {
    res.setHeader('Set-Cookie', cookieStr);
  } else if (Array.isArray(prev)) {
    res.setHeader('Set-Cookie', [...prev, cookieStr]);
  } else {
    res.setHeader('Set-Cookie', [prev, cookieStr]);
  }
}
