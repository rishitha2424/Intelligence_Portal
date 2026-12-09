import { resolveSessionUser } from '../../src-server/authMiddleware.js';

/**
 * Ensures req.user is populated for standalone Vercel-style api/*.js handlers.
 * Returns null and sends 401/503 if unauthenticated or DB unavailable.
 */
export async function requireApiSession(req, res) {
  if (req.user) return req.user;
  const result = await resolveSessionUser(req);
  if (result.dbError) {
    res.status(503).json({
      error: 'Authentication database unavailable. Verify PostgreSQL is running and migrated.'
    });
    return null;
  }
  if (!result.user) {
    res.status(401).json({ error: 'Authentication required' });
    return null;
  }
  req.user = result.user;
  return req.user;
}
