import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export function signUserToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email },
    env.jwtSecret,
    { expiresIn: '7d' }
  );
}

/**
 * Verifies JWT from Authorization: Bearer <token>, or from ?token=<jwt> on GET /api/media/:id/(stream|thumbnail|download).
 */
export function requireAuth(req, res, next) {
  let token = '';
  const authHeader = req.headers.authorization || '';

  if (authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else if (
    req.method === 'GET' &&
    req.baseUrl === '/api/media' &&
    /^\/[^/]+\/(stream|thumbnail|download)$/.test(req.path) &&
    typeof req.query.token === 'string'
  ) {
    token = req.query.token.trim();
  }

  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const payload = jwt.verify(token, env.jwtSecret);
    const userId = Number(payload.sub);
    if (!Number.isInteger(userId) || userId <= 0 || !payload.email) {
      return res.status(401).json({ error: 'Invalid authentication token' });
    }
    req.user = { id: userId, email: payload.email };
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

