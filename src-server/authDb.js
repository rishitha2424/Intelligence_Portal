import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getPool, query } from '../api/_lib/db.js';
import { isPermanentOwnerEmail, normalizeEmail, parseOwnerEmails } from './authConfig.js';
import { hashOpaqueToken } from './authCrypto.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MIGRATION_PATH = path.resolve(__dirname, '..', 'migrations', '001_auth_tables.sql');

const SAFE_USER_COLUMNS = `
  id, email, name, role, kam_name, is_active, created_at, last_login_at,
  (password_hash IS NOT NULL) AS has_password
`;

let _initPromise = null;
let _initializedOk = false;

function deriveNameFromEmail(email) {
  const local = String(email || '').split('@')[0] || 'Owner';
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map(part => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
}

export function formatPublicUser(row) {
  if (!row) return null;
  const ownerLocked = row.role === 'owner' || isPermanentOwnerEmail(row.email);
  const effectiveRole = ownerLocked ? 'owner' : row.role;
  const displayRole = effectiveRole === 'owner'
    ? 'Admin'
    : effectiveRole === 'admin'
      ? 'Admin'
      : effectiveRole === 'management'
        ? 'Management'
        : 'KAM';

  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: effectiveRole,
    displayRole,
    kamName: row.kam_name || null,
    isActive: Boolean(row.is_active),
    hasPassword: Boolean(row.has_password),
    isOwnerLocked: ownerLocked,
    createdAt: row.created_at || null,
    lastLoginAt: row.last_login_at || null
  };
}

export async function runAuthMigration() {
  const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');
  await query(sql);
}

export async function syncOwnerEmails() {
  const ownerEmails = parseOwnerEmails();
  for (const email of ownerEmails) {
    const existing = await query(
      `SELECT id, email, name, role, is_active FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
      [email]
    );
    if (existing.rows.length === 0) {
      await query(
        `INSERT INTO users (email, name, role, password_hash, kam_name, is_active)
         VALUES ($1, $2, 'owner', NULL, NULL, TRUE)
         ON CONFLICT (email) DO UPDATE SET role = 'owner', is_active = TRUE`,
        [email, deriveNameFromEmail(email)]
      );
    } else {
      const row = existing.rows[0];
      if (row.role !== 'owner' || !row.is_active || row.email !== email) {
        await query(
          `UPDATE users SET email = $1, role = 'owner', kam_name = NULL, is_active = TRUE WHERE id = $2`,
          [email, row.id]
        );
      }
    }
  }
}

export async function ensureAuthInitialized() {
  if (_initializedOk) return true;
  if (_initPromise) return _initPromise;

  _initPromise = (async () => {
    try {
      await runAuthMigration();
      await syncOwnerEmails();
      _initializedOk = true;
      return true;
    } catch (err) {
      _initPromise = null;
      throw err;
    }
  })();

  return _initPromise;
}

export async function findUserById(id) {
  const { rows } = await query(
    `SELECT ${SAFE_USER_COLUMNS} FROM users WHERE id = $1 LIMIT 1`,
    [id]
  );
  return formatPublicUser(rows[0] || null);
}

export async function findUserByEmail(email) {
  const norm = normalizeEmail(email);
  if (!norm) return null;
  const { rows } = await query(
    `SELECT ${SAFE_USER_COLUMNS} FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
    [norm]
  );
  return formatPublicUser(rows[0] || null);
}

export async function findUserForLogin(email) {
  const norm = normalizeEmail(email);
  if (!norm) return null;
  const { rows } = await query(
    `SELECT id, email, name, role, kam_name, is_active, password_hash
     FROM users
     WHERE LOWER(email) = LOWER($1)
     LIMIT 1`,
    [norm]
  );
  return rows[0] || null;
}

export async function listUsers() {
  const { rows } = await query(
    `SELECT ${SAFE_USER_COLUMNS}
     FROM users
     ORDER BY
       CASE WHEN role = 'owner' THEN 0
            WHEN role = 'admin' THEN 1
            WHEN role = 'management' THEN 2
            ELSE 3 END,
       LOWER(name) ASC,
       LOWER(email) ASC`
  );
  return rows.map(formatPublicUser);
}

export async function createUser({ email, name, role, kamName = null }) {
  const normEmail = normalizeEmail(email);
  const cleanName = String(name || '').trim() || deriveNameFromEmail(normEmail);
  const cleanKam = role === 'kam' ? String(kamName || '').trim() : null;

  const { rows } = await query(
    `INSERT INTO users (email, name, role, password_hash, kam_name, is_active)
     VALUES ($1, $2, $3::user_role, NULL, $4, TRUE)
     RETURNING ${SAFE_USER_COLUMNS}`,
    [normEmail, cleanName, role, cleanKam]
  );
  return formatPublicUser(rows[0]);
}

export async function updateUser(id, { name, email, role, kamName, isActive }) {
  const existing = await findUserById(id);
  if (!existing) return null;

  // Hard server-side invariant: owner accounts cannot be demoted, role-changed, or deactivated.
  if (existing.isOwnerLocked) {
    const err = new Error('Owner accounts cannot be modified, demoted, or deactivated.');
    err.statusCode = 403;
    throw err;
  }

  let nextEmail = existing.email;
  if (email !== undefined) {
    const norm = normalizeEmail(email);
    if (!norm || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(norm)) {
      const err = new Error('Please enter a valid email address.');
      err.statusCode = 400;
      throw err;
    }
    if (isPermanentOwnerEmail(norm)) {
      const err = new Error('That email belongs to a protected Owner account.');
      err.statusCode = 409;
      throw err;
    }
    const dupe = await query(
      `SELECT id FROM users WHERE LOWER(email) = LOWER($1) AND id <> $2 LIMIT 1`,
      [norm, id]
    );
    if (dupe.rows.length > 0) {
      const err = new Error('Email already used.');
      err.statusCode = 409;
      throw err;
    }
    nextEmail = norm;
  }

  const nextName = name !== undefined ? String(name).trim() : existing.name;
  if (!nextName) {
    const err = new Error('Full name is required.');
    err.statusCode = 400;
    throw err;
  }
  const nextRole = role !== undefined ? role : existing.role;
  const nextKam = nextRole === 'kam'
    ? (kamName !== undefined ? String(kamName || '').trim() : existing.kamName)
    : null;
  const nextActive = isActive !== undefined ? Boolean(isActive) : existing.isActive;

  const { rows } = await query(
    `UPDATE users
     SET name = $1,
         email = $2,
         role = $3::user_role,
         kam_name = $4,
         is_active = $5
     WHERE id = $6
     RETURNING ${SAFE_USER_COLUMNS}`,
    [nextName, nextEmail, nextRole, nextKam, nextActive, id]
  );

  // If user is deactivated, invalidate any unused invite or reset tokens
  if (!nextActive) {
    await query(`UPDATE invite_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL`, [id]);
    await query(`UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL`, [id]);
  }

  return formatPublicUser(rows[0] || null);
}

export async function deleteUserById(id) {
  const existing = await findUserById(id);
  if (!existing) return { deleted: false, reason: 'not_found' };

  if (existing.isOwnerLocked) {
    const err = new Error('Protected owner accounts cannot be removed.');
    err.statusCode = 403;
    throw err;
  }

  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`DELETE FROM invite_tokens WHERE user_id = $1`, [id]);
    await client.query(`DELETE FROM password_reset_tokens WHERE user_id = $1`, [id]);
    const delRes = await client.query(`DELETE FROM users WHERE id = $1 RETURNING id`, [id]);
    await client.query('COMMIT');
    return {
      deleted: delRes.rows.length > 0,
      user: existing
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function touchLastLogin(userId) {
  await query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [userId]);
}

export async function createInviteToken(userId, rawToken, ttlHours = 48) {
  const tokenHash = hashOpaqueToken(rawToken);
  const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);
  await query(
    `UPDATE invite_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL`,
    [userId]
  );
  await query(
    `INSERT INTO invite_tokens (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [userId, tokenHash, expiresAt]
  );
  return expiresAt;
}

export async function createPasswordResetToken(userId, rawToken, ttlMinutes = 60) {
  const tokenHash = hashOpaqueToken(rawToken);
  const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);
  await query(
    `UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL`,
    [userId]
  );
  await query(
    `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [userId, tokenHash, expiresAt]
  );
  return expiresAt;
}

export async function inspectAuthToken(rawToken, preferredType = null) {
  if (!rawToken) return null;
  const tokenHash = hashOpaqueToken(rawToken);
  const order = preferredType === 'invite'
    ? [{ table: 'invite_tokens', kind: 'invite' }, { table: 'password_reset_tokens', kind: 'reset' }]
    : [{ table: 'password_reset_tokens', kind: 'reset' }, { table: 'invite_tokens', kind: 'invite' }];

  for (const src of order) {
    const { rows } = await query(
      `SELECT t.id AS token_id, t.user_id, t.expires_at, t.used_at, u.email, u.name, u.is_active
       FROM ${src.table} t
       JOIN users u ON u.id = t.user_id
       WHERE t.token_hash = $1
       LIMIT 1`,
      [tokenHash]
    );
    if (rows.length > 0) {
      const r = rows[0];
      const expired = new Date(r.expires_at).getTime() <= Date.now();
      const valid = !r.used_at && !expired && Boolean(r.is_active);
      return {
        valid,
        kind: src.kind,
        expired,
        used: Boolean(r.used_at),
        active: Boolean(r.is_active),
        name: r.name,
        email: r.email
      };
    }
  }
  return null;
}

export async function consumeAuthTokenAndSetPassword(rawToken, passwordHash) {
  const tokenHash = hashOpaqueToken(rawToken);
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    let foundKind = null;
    let tokenRow = null;

    for (const [kind, table] of [['invite', 'invite_tokens'], ['reset', 'password_reset_tokens']]) {
      const res = await client.query(
        `UPDATE ${table}
         SET used_at = NOW()
         WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()
         RETURNING id, user_id`,
        [tokenHash]
      );
      if (res.rows.length > 0) {
        foundKind = kind;
        tokenRow = res.rows[0];
        break;
      }
    }

    if (!tokenRow) {
      await client.query('ROLLBACK');
      return { ok: false, reason: 'invalid_or_expired' };
    }

    const userRes = await client.query(
      `UPDATE users
       SET password_hash = $1
       WHERE id = $2 AND is_active = TRUE
       RETURNING ${SAFE_USER_COLUMNS}`,
      [passwordHash, tokenRow.user_id]
    );

    if (userRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return { ok: false, reason: 'inactive_user' };
    }

    // Invalidate all remaining unused invite/reset tokens for this user
    await client.query(`UPDATE invite_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL`, [tokenRow.user_id]);
    await client.query(`UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL`, [tokenRow.user_id]);

    await client.query('COMMIT');
    return {
      ok: true,
      kind: foundKind,
      user: formatPublicUser(userRes.rows[0])
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function setUserPasswordDirectly(userId, passwordHash) {
  const { rows } = await query(
    `UPDATE users SET password_hash = $1 WHERE id = $2 RETURNING ${SAFE_USER_COLUMNS}`,
    [passwordHash, userId]
  );
  return formatPublicUser(rows[0] || null);
}
