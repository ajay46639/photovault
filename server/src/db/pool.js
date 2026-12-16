import pg from 'pg';
import { env, isDbConfigured } from '../config/env.js';

const { Pool } = pg;

export const pool = isDbConfigured()
  ? new Pool({
      connectionString: env.databaseUrl,
      ssl: { rejectUnauthorized: false },
    })
  : null;

if (pool) {
  // Prevent Neon idle connection drops from crashing the Node process
  pool.on('error', (err) => {
    console.error('Unexpected PostgreSQL pool error:', err.message);
  });
}

export async function query(text, params) {
  if (!pool) {
    throw new Error('DATABASE_URL is not configured in server/.env yet.');
  }
  return pool.query(text, params);
}
