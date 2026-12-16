import crypto from 'crypto';
import express from 'express';
import bcrypt from 'bcryptjs';
import { env, isDbConfigured } from '../config/env.js';
import { pool, query } from '../db/pool.js';
import { ensureSchema } from '../db/migrate.js';
import {
  isPinTokenValid,
  requireAuth,
  requireSitePin,
  signPinToken,
  signUserToken,
} from '../middleware/auth.js';

const router = express.Router();

function normalizeEmail(raw) {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

function safePinEquals(inputPin, expectedPin) {
  const a = Buffer.from(String(inputPin));
  const b = Buffer.from(String(expectedPin));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

router.get('/pin-status', (req, res) => {
  const required = Boolean(env.sitePin);
  const rawToken = req.headers['x-site-pin-token'];
  const unlocked = !required || isPinTokenValid(typeof rawToken === 'string' ? rawToken.trim() : '');
  res.json({ required, unlocked });
});

router.post('/verify-pin', (req, res) => {
  if (!env.sitePin) {
    return res.json({ valid: true, pinToken: signPinToken() });
  }
  const submitted = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
  if (!submitted || !safePinEquals(submitted, env.sitePin)) {
    return res.status(401).json({ error: 'Invalid 6-digit access PIN.' });
  }
  return res.json({ valid: true, pinToken: signPinToken() });
});

router.post('/register', requireSitePin, async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(400).json({ error: 'DATABASE_URL is not configured.' });
    }
    await ensureSchema();

    const email = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const client = await pool.connect();

    try {
      await client.query('BEGIN');
      // Prevent concurrent first-user race conditions
      await client.query('LOCK TABLE users IN EXCLUSIVE MODE');

      const existing = await client.query('SELECT id FROM users WHERE email = $1', [email]);
      if (existing.rows.length > 0) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'An account with this email already exists.' });
      }

      const countRes = await client.query('SELECT COUNT(*)::int AS count FROM users');
      const isFirstUser = countRes.rows[0].count === 0;

      const inserted = await client.query(
        'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email, created_at',
        [email, passwordHash]
      );
      const user = inserted.rows[0];

      // First registered user claims any legacy single-user records
      if (isFirstUser) {
        await client.query('UPDATE accounts SET user_id = $1 WHERE user_id IS NULL', [user.id]);
        await client.query('UPDATE media_items SET user_id = $1 WHERE user_id IS NULL', [user.id]);
      }

      await client.query('COMMIT');
      const token = signUserToken(user);
      return res.status(201).json({ token, user });
    } catch (txErr) {
      await client.query('ROLLBACK').catch(() => {});
      throw txErr;
    } finally {
      client.release();
    }
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/login', requireSitePin, async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(400).json({ error: 'DATABASE_URL is not configured.' });
    }
    await ensureSchema();

    const email = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const { rows } = await query(
      'SELECT id, email, password_hash, created_at FROM users WHERE email = $1',
      [email]
    );
    if (rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const row = rows[0];
    const valid = await bcrypt.compare(password, row.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = { id: row.id, email: row.email, created_at: row.created_at };
    const token = signUserToken(user);
    return res.json({ token, user });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.get('/me', requireAuth, async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(400).json({ error: 'DATABASE_URL is not configured.' });
    }
    await ensureSchema();

    const { rows } = await query(
      'SELECT id, email, created_at FROM users WHERE id = $1',
      [req.user.id]
    );
    if (rows.length === 0) {
      return res.status(401).json({ error: 'User account no longer exists.' });
    }
    return res.json({ user: rows[0] });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;

