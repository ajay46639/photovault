import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { env, isDbConfigured } from '../config/env.js';
import { query } from '../db/pool.js';
import { computeFileSha256 } from '../services/hasher.js';
import {
  ensureVaultFolder,
  getAccessTokenForRefreshToken,
  getDriveForRefreshToken,
  getStorageQuota,
  uploadFileToDrive,
} from '../services/googleDrive.js';

const router = express.Router();
const PICKER_BASE = 'https://photospicker.googleapis.com/v1';

async function parsePickerJson(resp, fallbackError) {
  const text = await resp.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      if (!resp.ok) {
        throw new Error(`${fallbackError} (HTTP ${resp.status})`);
      }
      throw new Error(`Invalid JSON response from Google Photos Picker (HTTP ${resp.status})`);
    }
  }
  if (!resp.ok) {
    throw new Error(data?.error?.message || `${fallbackError} (HTTP ${resp.status})`);
  }
  return data || {};
}

async function getAccountToken(accountId, userId) {
  const parsedId = Number(accountId);
  if (!Number.isInteger(parsedId) || parsedId <= 0) {
    throw new Error('Valid accountId is required.');
  }
  const { rows } = await query(
    'SELECT * FROM accounts WHERE id = $1 AND user_id = $2',
    [parsedId, userId]
  );
  if (rows.length === 0) throw new Error('Account not found in database.');
  const account = rows[0];
  const accessToken = await getAccessTokenForRefreshToken(account.refresh_token);
  return { account, accessToken };
}

// 1. Create a Google Photos Picker session
router.post('/session', async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(400).json({ error: 'Database not configured.' });
    }
    const { accountId } = req.body || {};
    if (!accountId) return res.status(400).json({ error: 'accountId is required' });

    const { accessToken } = await getAccountToken(accountId, req.user.id);
    const resp = await fetch(`${PICKER_BASE}/sessions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });

    const data = await parsePickerJson(
      resp,
      'Failed to create Picker session. Make sure Photos Picker API is enabled and re-link this account to grant Picker scope.'
    );

    res.json({
      sessionId: data.id,
      pickerUri: `${data.pickerUri}/autoclose`,
      pollingConfig: data.pollingConfig,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2. Poll session status to check when user taps "Done"
router.get('/session/:sessionId', async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(400).json({ error: 'Database not configured.' });
    }
    const { sessionId } = req.params;
    const { accountId } = req.query;
    if (!accountId) return res.status(400).json({ error: 'accountId is required' });
    const { accessToken } = await getAccountToken(accountId, req.user.id);

    const resp = await fetch(`${PICKER_BASE}/sessions/${encodeURIComponent(sessionId)}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const data = await parsePickerJson(resp, 'Failed to poll Picker session');

    res.json({
      id: data.id,
      mediaItemsSet: Boolean(data.mediaItemsSet),
      pollingConfig: data.pollingConfig,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 3. Download picked items, SHA-256 deduplicate, and upload to active Drive Vault
router.post('/import', async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(400).json({ error: 'Database not configured.' });
    }
    const { accountId, sessionId } = req.body || {};
    if (!accountId || !sessionId) {
      return res.status(400).json({ error: 'accountId and sessionId are required' });
    }

    const { accessToken } = await getAccountToken(accountId, req.user.id);

    // Fetch all picked items across pages
    const pickedItems = [];
    let pageToken = '';
    do {
      const url = new URL(`${PICKER_BASE}/mediaItems`);
      url.searchParams.set('sessionId', sessionId);
      url.searchParams.set('pageSize', '100');
      if (pageToken) url.searchParams.set('pageToken', pageToken);

      const listResp = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const listData = await parsePickerJson(listResp, 'Failed to list picked media items');
      if (Array.isArray(listData.mediaItems)) {
        pickedItems.push(...listData.mediaItems);
      }
      pageToken = listData.nextPageToken || '';
    } while (pageToken);

    const results = { uploaded: [], skippedDuplicates: [], errors: [] };

    for (const item of pickedItems) {
      const mediaFile = item.mediaFile || {};
      const mimeType = mediaFile.mimeType || 'image/jpeg';
      const isVideo = mimeType.startsWith('video/') || item.type === 'VIDEO';
      const defaultExt = isVideo ? 'mp4' : 'jpg';
      const filename = mediaFile.filename || `gphotos_${item.id}.${defaultExt}`;
      const tempPath = path.join(os.tmpdir(), `pv_pick_${Date.now()}_${Math.random().toString(36).slice(2)}`);

      try {
        if (!mediaFile.baseUrl) {
          throw new Error('Missing download URL for picked media item');
        }
        const downloadUrl = `${mediaFile.baseUrl}${isVideo ? '=dv' : '=d'}`;
        // Download bytes with required Bearer token header
        const dlResp = await fetch(downloadUrl, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!dlResp.ok || !dlResp.body) {
          throw new Error(`Download failed (${dlResp.status})`);
        }
        await pipeline(Readable.fromWeb(dlResp.body), fs.createWriteStream(tempPath));

        const stat = await fs.promises.stat(tempPath);
        const sha256 = await computeFileSha256(tempPath);

        // SHA-256 duplicate check across all linked accounts for this user
        const existing = await query(
          'SELECT id, filename, account_id FROM media_items WHERE user_id = $1 AND sha256_hash = $2',
          [req.user.id, sha256]
        );
        if (existing.rows.length > 0) {
          results.skippedDuplicates.push({
            filename,
            sha256,
            existingAccountId: existing.rows[0].account_id,
          });
          continue;
        }

        // Sequential account rollover check scoped to this user
        const thresholdBytes = env.autoSwitchThresholdGb * 1024 * 1024 * 1024;
        const { rows: acRows } = await query(
          'SELECT * FROM accounts WHERE user_id = $1 ORDER BY is_active_target DESC, id ASC',
          [req.user.id]
        );
        if (acRows.length === 0) throw new Error('No linked Google Drive accounts found.');

        let targetAc = acRows[0];
        if (Number(targetAc.used_bytes) + stat.size >= thresholdBytes) {
          const fallback = acRows.find((a) => Number(a.used_bytes) + stat.size < thresholdBytes);
          if (!fallback) throw new Error('All linked Google accounts have reached the storage threshold.');
          await query(
            'UPDATE accounts SET is_active_target = (id = $1) WHERE user_id = $2',
            [fallback.id, req.user.id]
          );
          targetAc = fallback;
        }

        // Upload to target Google Drive /PhotoVault
        const drive = getDriveForRefreshToken(targetAc.refresh_token);
        const folderId = targetAc.vault_folder_id || (await ensureVaultFolder(drive));
        const driveFile = await uploadFileToDrive(drive, {
          filePath: tempPath,
          filename,
          mimeType,
          folderId,
        });

        const inserted = await query(
          `INSERT INTO media_items (user_id, sha256_hash, filename, mime_type, size_bytes, account_id, drive_file_id, thumbnail_link, web_content_link)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
          [
            req.user.id,
            sha256,
            filename,
            mimeType,
            stat.size,
            targetAc.id,
            driveFile.id,
            driveFile.thumbnailLink || null,
            driveFile.webContentLink || null,
          ]
        );

        const quota = await getStorageQuota(drive);
        await query(
          'UPDATE accounts SET used_bytes = $1 WHERE id = $2 AND user_id = $3',
          [quota.usedBytes, targetAc.id, req.user.id]
        );

        results.uploaded.push(inserted.rows[0]);
      } catch (itemErr) {
        results.errors.push({ filename, error: itemErr.message });
      } finally {
        if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
      }
    }

    // Clean up Picker session (Google best practice)
    await fetch(`${PICKER_BASE}/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }).catch(() => {});

    res.json(results);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
