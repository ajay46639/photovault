import { isDbConfigured } from '../config/env.js';
import { query } from './pool.js';

let schemaPromise = null;

/**
 * Idempotently creates/upgrades PostgreSQL tables and multi-tenant constraints.
 */
export async function ensureSchema() {
  if (!isDbConfigured()) return;
  if (schemaPromise) return schemaPromise;

  schemaPromise = (async () => {
    await query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        email VARCHAR(255) UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        reset_otp_hash TEXT,
        reset_otp_expires_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS accounts (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        email VARCHAR(255) NOT NULL,
        refresh_token TEXT NOT NULL,
        vault_folder_id VARCHAR(255),
        used_bytes BIGINT DEFAULT 0,
        total_bytes BIGINT DEFAULT 16106127360,
        is_active_target BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    await query(`
      CREATE TABLE IF NOT EXISTS media_items (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        sha256_hash VARCHAR(64) NOT NULL,
        filename VARCHAR(512) NOT NULL,
        mime_type VARCHAR(128) NOT NULL,
        size_bytes BIGINT NOT NULL,
        account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        drive_file_id VARCHAR(255) NOT NULL,
        thumbnail_link TEXT,
        web_content_link TEXT,
        taken_at TIMESTAMPTZ DEFAULT NOW(),
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_otp_hash TEXT;');
    await query('ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_otp_expires_at TIMESTAMPTZ;');
    await query('ALTER TABLE accounts ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE CASCADE;');
    await query('ALTER TABLE media_items ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE CASCADE;');

    // Replace legacy single-tenant unique constraints with per-user unique constraints
    await query('ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_email_key;');
    await query('ALTER TABLE media_items DROP CONSTRAINT IF EXISTS media_items_sha256_hash_key;');

    await query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'accounts_user_id_email_key'
        ) THEN
          ALTER TABLE accounts ADD CONSTRAINT accounts_user_id_email_key UNIQUE (user_id, email);
        END IF;
      END $$;
    `);

    await query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'media_items_user_id_sha256_hash_key'
        ) THEN
          ALTER TABLE media_items ADD CONSTRAINT media_items_user_id_sha256_hash_key UNIQUE (user_id, sha256_hash);
        END IF;
      END $$;
    `);

    await query('CREATE INDEX IF NOT EXISTS idx_accounts_user ON accounts(user_id);');
    await query('CREATE INDEX IF NOT EXISTS idx_media_user ON media_items(user_id);');
    await query('CREATE INDEX IF NOT EXISTS idx_media_hash ON media_items(sha256_hash);');
    await query('CREATE INDEX IF NOT EXISTS idx_media_account ON media_items(account_id);');

    // Backfill legacy user_id IS NULL rows to primary owner only (never delete)
    const ownerEmail = (process.env.PRIMARY_OWNER_EMAIL || 'opajay46639@gmail.com')
      .trim()
      .toLowerCase();

    const { rows: nullCounts } = await query(`
      SELECT
        (SELECT COUNT(*)::int FROM accounts WHERE user_id IS NULL) AS null_accounts,
        (SELECT COUNT(*)::int FROM media_items WHERE user_id IS NULL) AS null_media
    `);
    const hasNullRows = nullCounts[0].null_accounts > 0 || nullCounts[0].null_media > 0;

    if (hasNullRows) {
      const { rows: ownerRows } = await query(
        'SELECT id FROM users WHERE LOWER(email) = $1 LIMIT 1',
        [ownerEmail]
      );

      if (ownerRows.length > 0) {
        const ownerId = ownerRows[0].id;
        await query(
          `UPDATE accounts a
           SET user_id = $1
           WHERE a.user_id IS NULL
             AND NOT EXISTS (
               SELECT 1 FROM accounts existing
               WHERE existing.user_id = $1 AND LOWER(existing.email) = LOWER(a.email)
             )`,
          [ownerId]
        );
        await query(
          `UPDATE media_items m
           SET user_id = $1
           WHERE m.user_id IS NULL
             AND NOT EXISTS (
               SELECT 1 FROM media_items existing
               WHERE existing.user_id = $1 AND existing.sha256_hash = m.sha256_hash
             )`,
          [ownerId]
        );
      } else {
        console.warn(
          `[migrate] Primary owner "${ownerEmail}" not found in users table; skipping reassignment of ${nullCounts[0].null_accounts} accounts and ${nullCounts[0].null_media} media_items (no rows deleted).`
        );
      }
    }

    const { rows: remCounts } = await query(`
      SELECT
        (SELECT COUNT(*)::int FROM accounts WHERE user_id IS NULL) AS rem_accounts,
        (SELECT COUNT(*)::int FROM media_items WHERE user_id IS NULL) AS rem_media
    `);

    if (remCounts[0].rem_accounts === 0) {
      await query('ALTER TABLE accounts ALTER COLUMN user_id SET NOT NULL;');
    } else {
      console.warn(
        `[migrate] Skipped NOT NULL on accounts.user_id because ${remCounts[0].rem_accounts} row(s) still have user_id IS NULL.`
      );
    }

    if (remCounts[0].rem_media === 0) {
      await query('ALTER TABLE media_items ALTER COLUMN user_id SET NOT NULL;');
    } else {
      console.warn(
        `[migrate] Skipped NOT NULL on media_items.user_id because ${remCounts[0].rem_media} row(s) still have user_id IS NULL.`
      );
    }
  })().catch((err) => {
    schemaPromise = null;
    throw err;
  });

  return schemaPromise;
}

