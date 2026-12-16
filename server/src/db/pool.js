import pg from 'pg';
import { env, isDbConfigured } from '../config/env.js';

const { Pool } = pg;

export const pool = isDbConfigured()
  ? new Pool({
      connectionString: env.databaseUrl,
      ssl: { rejectUnauthorized: false },
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 15000,
    })
  : null;

if (pool) {
  // Prevent Neon idle connection drops from crashing the Node process
  pool.on('error', (err) => {
    console.error('Unexpected PostgreSQL pool error:', err.message);
  });
}

const TRANSIENT_CODES = new Set(['ENOTFOUND', 'ECONNRESET', 'ETIMEDOUT']);
const QUERY_RETRY_DELAYS_MS = [1000, 2000];

function isTransientDbError(err) {
  if (!err) return false;
  if (TRANSIENT_CODES.has(err.code)) return true;
  if (Array.isArray(err.errors) && err.errors.some((e) => TRANSIENT_CODES.has(e?.code))) {
    return true;
  }
  const msg = String(err.message || '').toUpperCase();
  return msg.includes('ENOTFOUND') || msg.includes('ECONNRESET') || msg.includes('ETIMEDOUT');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function query(text, params) {
  if (!pool) {
    throw new Error('DATABASE_URL is not configured in server/.env yet.');
  }
  let attempt = 0;
  while (true) {
    try {
      return await pool.query(text, params);
    } catch (err) {
      if (attempt >= QUERY_RETRY_DELAYS_MS.length || !isTransientDbError(err)) {
        throw err;
      }
      const delay = QUERY_RETRY_DELAYS_MS[attempt];
      attempt += 1;
      await sleep(delay);
    }
  }
}
