import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

function getPinVersion() {
  return crypto.createHash('sha256').update(env.sitePin).digest('hex').slice(0, 12);
}

export function signUserToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email },
    env.jwtSecret,
    { expiresIn: '7d' }
  );
}

export function signPinToken() {
  return jwt.sign(
    { purpose: 'site_pin', pinVersion: getPinVersion() },
    env.jwtSecret,
    { expiresIn: '7d' }
  );
}

export function isPinTokenValid(pinToken) {
  if (!env.sitePin) return true;
  if (!pinToken || typeof pinToken !== 'string') return false;
  try {
    const payload = jwt.verify(pinToken, env.jwtSecret);
    return payload.purpose === 'site_pin' && payload.pinVersion === getPinVersion();
  } catch {
    return false;
  }
}

export function requireSitePin(req, res, next) {
  if (!env.sitePin) return next();
  const pinToken = req.headers['x-site-pin-token'];
  if (!isPinTokenValid(typeof pinToken === 'string' ? pinToken.trim() : '')) {
    return res.status(403).json({
      error: 'Site access PIN required',
      code: 'PIN_REQUIRED',
    });
  }
  next();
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
