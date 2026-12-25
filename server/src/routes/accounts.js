import express from 'express';
import jwt from 'jsonwebtoken';
import { google } from 'googleapis';
import { env, isDbConfigured, isGoogleConfigured } from '../config/env.js';
import { query } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAccessGuard } from '../middleware/accessGuard.js';
import {
  createOAuthClient,
  ensureVaultFolder,
  getAuthUrl,
  getDriveForRefreshToken,
  getStorageQuota,
  listAllDriveFiles,
} from '../services/googleDrive.js';

const router = express.Router();

function parseTakenAt(createdTime) {
  if (createdTime) {
    const parsed = new Date(createdTime);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }
  return new Date().toISOString();
}

async function scanDriveMediaForUser(userId, onlyAccountId = null) {
  const { rows: accountRows } = onlyAccountId
    ? await query('SELECT * FROM accounts WHERE user_id = $1 AND id = $2 ORDER BY id ASC', [userId, onlyAccountId])
    : await query('SELECT * FROM accounts WHERE user_id = $1 ORDER BY id ASC', [userId]);

  let newlyIndexed = 0;
  let duplicatesSkipped = 0;
  let totalScanned = 0;

  for (const ac of accountRows) {
    const drive = getDriveForRefreshToken(ac.refresh_token);
    const files = await listAllDriveFiles(drive);

    for (const file of files) {
      totalScanned += 1;
      const hash = (file.sha256Checksum || file.md5Checksum || `drive_${file.id}`).slice(0, 64);
      const filename = (file.name || `drive_file_${file.id}`).slice(0, 512);
      const mimeType = (file.mimeType || 'application/octet-stream').slice(0, 128);
      const sizeBytes = Number(file.size || 0);
      const webContentLink = file.webContentLink || file.webViewLink || null;
      const takenAt = parseTakenAt(file.modifiedTime || file.createdTime);

      const inserted = await query(
        `INSERT INTO media_items (
           user_id, sha256_hash, filename, mime_type, size_bytes,
           account_id, drive_file_id, thumbnail_link, web_content_link, taken_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (user_id, sha256_hash) DO NOTHING
         RETURNING id`,
        [
          userId,
          hash,
          filename,
          mimeType,
          sizeBytes,
          ac.id,
          file.id,
          file.thumbnailLink || null,
          webContentLink,
          takenAt,
        ]
      );

      if (inserted.rows.length > 0) {
        newlyIndexed += 1;
      } else {
        duplicatesSkipped += 1;
      }
    }
  }

  return { newlyIndexed, duplicatesSkipped, totalScanned };
}

// Demo accounts shown automatically before Neon DB is connected
const DEMO_ACCOUNTS = [
  { id: 1, email: 'ajay.primary@gmail.com', used_bytes: 15676630630, total_bytes: 16106127360, is_active_target: false },
  { id: 2, email: 'ajay.archive1@gmail.com', used_bytes: 15247133900, total_bytes: 16106127360, is_active_target: false },
  { id: 3, email: 'ajay.vault2@gmail.com', used_bytes: 10093173145, total_bytes: 16106127360, is_active_target: true },
  { id: 4, email: 'ajay.media3@gmail.com', used_bytes: 3865470566, total_bytes: 16106127360, is_active_target: false },
];

router.get('/', requireAccessGuard, requireAuth, async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.json({ mode: 'demo', accounts: DEMO_ACCOUNTS });
    }
    const result = await query(
      `SELECT id, email, vault_folder_id, used_bytes, total_bytes, is_active_target, updated_at
       FROM accounts
       WHERE user_id = $1
       ORDER BY id ASC`,
      [req.user.id]
    );
    res.json({ mode: 'live', accounts: result.rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/oauth/url', requireAccessGuard, requireAuth, (req, res) => {
  if (!isGoogleConfigured()) {
    return res.status(400).json({
      error: 'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not set in server/.env yet.',
    });
  }
  const state = jwt.sign(
    { userId: req.user.id, purpose: 'google_oauth' },
    env.jwtSecret,
    { expiresIn: '15m' }
  );
  res.json({ url: getAuthUrl(state) });
});

router.get('/oauth/callback', async (req, res) => {
  try {
    const { code, state, error: oauthError } = req.query;
    if (oauthError) return res.status(400).send(`Google OAuth error: ${oauthError}`);
    if (!code) return res.status(400).send('Missing OAuth code');
    if (!state || typeof state !== 'string') {
      return res.status(400).send('Missing OAuth state. Please restart linking from PhotoVault.');
    }

    let userId;
    try {
      const payload = jwt.verify(state, env.jwtSecret);
      if (payload.purpose !== 'google_oauth') throw new Error('Invalid OAuth state purpose');
      userId = Number(payload.userId);
      if (!Number.isInteger(userId) || userId <= 0) throw new Error('Invalid user ID in OAuth state');
    } catch {
      return res.status(400).send('Invalid or expired OAuth state. Please restart linking from PhotoVault.');
    }

    const userCheck = await query('SELECT id FROM users WHERE id = $1', [userId]);
    if (userCheck.rows.length === 0) {
      return res.status(404).send('User account not found.');
    }

    const oauth2Client = createOAuthClient();
    const { tokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(tokens);

    const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
    const userInfo = await oauth2.userinfo.get();
    const email = userInfo.data.email;

    if (!tokens.refresh_token) {
      return res.status(400).send(
        'Google did not return a refresh_token. Revoke app access at myaccount.google.com/permissions and link again.'
      );
    }

    const drive = getDriveForRefreshToken(tokens.refresh_token);
    const folderId = await ensureVaultFolder(drive);
    const quota = await getStorageQuota(drive);

    const existingCount = await query(
      'SELECT COUNT(*)::int AS count FROM accounts WHERE user_id = $1',
      [userId]
    );
    const makeActive = existingCount.rows[0].count === 0;

    const upserted = await query(
      `INSERT INTO accounts (user_id, email, refresh_token, vault_folder_id, used_bytes, total_bytes, is_active_target)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (user_id, email) DO UPDATE SET
         refresh_token = EXCLUDED.refresh_token,
         vault_folder_id = EXCLUDED.vault_folder_id,
         used_bytes = EXCLUDED.used_bytes,
         total_bytes = EXCLUDED.total_bytes,
         updated_at = NOW()
       RETURNING id`,
      [userId, email, tokens.refresh_token, folderId, quota.usedBytes, quota.totalBytes, makeActive]
    );

    const linkedAccountId = upserted.rows[0]?.id;
    scanDriveMediaForUser(userId, linkedAccountId).catch((scanErr) => {
      console.error(`Background Drive scan failed for user ${userId}:`, scanErr.message);
    });

    res.redirect(`${env.clientUrl}?linked=${encodeURIComponent(email)}`);
  } catch (err) {
    res.status(500).send(`OAuth callback failed: ${err.message}`);
  }
});

router.post('/:id/set-active', requireAccessGuard, requireAuth, async (req, res) => {
  try {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      return res.status(400).json({ error: 'Invalid account ID' });
    }
    if (!isDbConfigured()) {
      return res.json({ mode: 'demo', activeId: targetId });
    }
    const existing = await query(
      'SELECT id FROM accounts WHERE id = $1 AND user_id = $2',
      [targetId, req.user.id]
    );
    if (existing.rows.length === 0) {
      return res.status(404).json({ error: 'Account not found' });
    }
    await query(
      'UPDATE accounts SET is_active_target = (id = $1) WHERE user_id = $2',
      [targetId, req.user.id]
    );
    res.json({ success: true, activeId: targetId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/refresh-quotas', requireAccessGuard, requireAuth, async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.json({ mode: 'demo', accounts: DEMO_ACCOUNTS });
    }
    const { rows } = await query(
      'SELECT * FROM accounts WHERE user_id = $1 ORDER BY id ASC',
      [req.user.id]
    );
    for (const ac of rows) {
      const drive = getDriveForRefreshToken(ac.refresh_token);
      const quota = await getStorageQuota(drive);
      await query(
        'UPDATE accounts SET used_bytes = $1::bigint, total_bytes = $2::bigint, updated_at = NOW() WHERE id = $3 AND user_id = $4',
        [Math.round(quota.usedBytes), Math.round(quota.totalBytes), ac.id, req.user.id]
      );
    }
    const updated = await query(
      `SELECT id, email, vault_folder_id, used_bytes, total_bytes, is_active_target
       FROM accounts
       WHERE user_id = $1
       ORDER BY id ASC`,
      [req.user.id]
    );
    res.json({ accounts: updated.rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/scan-drive', requireAccessGuard, requireAuth, async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.json({ mode: 'demo', newlyIndexed: 0, duplicatesSkipped: 0, totalScanned: 0 });
    }
    const summary = await scanDriveMediaForUser(req.user.id);
    res.json(summary);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
