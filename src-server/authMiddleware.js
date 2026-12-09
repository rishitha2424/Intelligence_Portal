import {
  SESSION_COOKIE_NAME,
  getAuthConfig,
  isHttpsRequest,
  isPermanentOwnerEmail
} from './authConfig.js';
import {
  appendSetCookie,
  parseCookies,
  serializeCookie,
  verifyTokenPayload
} from './authCrypto.js';
import { ensureAuthInitialized, findUserById } from './authDb.js';
import { serializeClientScope } from './kamScope.js';

export async function resolveSessionUser(req) {
  try {
    await ensureAuthInitialized();
  } catch (err) {
    console.error('[authMiddleware] Auth database unavailable:', err.message);
    return { dbError: true, error: err.message };
  }

  const cookies = parseCookies(req);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) return { user: null };

  const payload = verifyTokenPayload(rawToken);
  if (!payload || !payload.sub) return { user: null };

  try {
    const user = await findUserById(payload.sub);
    if (!user || !user.isActive) return { user: null };

    const scopes = user.role === 'kam' ? serializeClientScope(user) : null;
    return {
      user: {
        ...user,
        isOwnerLocked: user.role === 'owner' || isPermanentOwnerEmail(user.email),
        scopes
      }
    };
  } catch (err) {
    console.error('[authMiddleware] Failed to look up session user:', err.message);
    return { dbError: true, error: err.message };
  }
}

export function clearSessionCookie(req, res) {
  appendSetCookie(
    res,
    serializeCookie(SESSION_COOKIE_NAME, '', {
      maxAgeSeconds: 0,
      httpOnly: true,
      sameSite: 'Lax',
      path: '/',
      secure: isHttpsRequest(req)
    })
  );
}

export async function requireAuth(req, res, next) {
  if (req.user && req.user.isActive) {
    return next();
  }
  const result = await resolveSessionUser(req);
  if (result.dbError) {
    return res.status(503).json({
      error: 'Authentication database unavailable. Verify PostgreSQL is running and migrated.'
    });
  }
  if (!result.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  req.user = result.user;
  return next();
}

export function requireRoles(...allowedRoles) {
  const roleSet = new Set(allowedRoles);
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!roleSet.has(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden: insufficient role permissions' });
    }
    return next();
  };
}

/**
 * Global /api guard mounted BEFORE all API routers and handlers.
 * Leaves only public /api/auth/* routes unauthenticated; every other /api/* route requires a valid session.
 */
export function createGlobalApiAuthGuard() {
  return async (req, res, next) => {
    const reqPath = (req.path || '/').toLowerCase();
    // Allow public auth endpoints (/api/auth/... mounted under /api)
    if (reqPath === '/auth' || reqPath.startsWith('/auth/')) {
      return next();
    }

    const result = await resolveSessionUser(req);
    if (result.dbError) {
      return res.status(503).json({
        error: 'Authentication database unavailable. Verify PostgreSQL is running and migrated.'
      });
    }
    if (!result.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    req.user = result.user;

    if (reqPath.startsWith('/admin/') || reqPath === '/admin') {
      if (req.user.role !== 'owner' && req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Forbidden: Admin access required' });
      }
    }

    // Block disabled local password endpoints at runtime too when SSO_ENABLED
    const cfg = getAuthConfig();
    if (reqPath === '/auth/forgot-password' && cfg.ssoEnabled) {
      return res.status(403).json({ error: 'Password reset is disabled when SSO is active' });
    }

    return next();
  };
}
