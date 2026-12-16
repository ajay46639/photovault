import express from 'express';
import multer from 'multer';
import fs from 'fs';
import os from 'os';
import { Readable } from 'stream';
import { env, isDbConfigured } from '../config/env.js';
import { query } from '../db/pool.js';
import { computeFileSha256 } from '../services/hasher.js';
import {
  createResumableUploadSession,
  deleteFileFromDrive,
  ensureVaultFolder,
  getAccessTokenForRefreshToken,
  getDriveForRefreshToken,
  getStorageQuota,
  renameFileInDrive,
  streamDownloadFromDrive,
  uploadFileToDrive,
} from '../services/googleDrive.js';

const router = express.Router();
const upload = multer({ dest: os.tmpdir() });

function parsePositiveIntId(value) {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : null;
}

async function selectTargetAccountForUpload(userId, fileSize) {
  const thresholdBytes = env.autoSwitchThresholdGb * 1024 * 1024 * 1024;
  const { rows: acRows } = await query(
    'SELECT * FROM accounts WHERE user_id = $1 ORDER BY is_active_target DESC, id ASC',
    [userId]
  );
  if (acRows.length === 0) {
    throw new Error('No Google accounts linked yet. Link at least one account in Storage Hub.');
  }

  let targetAc = acRows[0];
  if (Number(targetAc.used_bytes) + fileSize >= thresholdBytes) {
    const fallback = acRows.find((a) => Number(a.used_bytes) + fileSize < thresholdBytes);
    if (!fallback) {
      throw new Error('All linked Google accounts have reached the storage threshold!');
    }
    await query(
      'UPDATE accounts SET is_active_target = (id = $1) WHERE user_id = $2',
      [fallback.id, userId]
    );
    targetAc = fallback;
  }
  return targetAc;
}

const DEMO_MEDIA = [
  { id: 101, sha256_hash: '9f84c2e19a0b44f12c99d01a88f37c5d02b13e8a44c92d4f90e26a2c65b81fa1', filename: 'IMG_20261210_1742.jpg', mime_type: 'image/jpeg', size_bytes: 4404019, account_id: 3, taken_at: '2026-12-10T17:42:00Z', gradient: ['#0284c7', '#1e3a8a'] },
  { id: 102, sha256_hash: '3b71e9087c12d455e419a09b1a88f37c5d02b13e8a44c92d4f90e26a2c65b808', filename: 'VID_20261209_1910.mp4', mime_type: 'video/mp4', size_bytes: 50855936, account_id: 3, taken_at: '2026-12-09T19:10:00Z', gradient: ['#7c3aed', '#312e81'] },
  { id: 103, sha256_hash: '7c12d455e419a09b1a88f37c5d02b13e8a44c92d4f90e26a2c65b81f9f84c255', filename: 'College_Fest_Stage.jpg', mime_type: 'image/jpeg', size_bytes: 3984588, account_id: 3, taken_at: '2026-12-05T14:20:00Z', gradient: ['#059669', '#064e3b'] },
  { id: 104, sha256_hash: 'e419a09b1a88f37c5d02b13e8a44c92d4f90e26a2c65b81f9f84c2a13b71e99b', filename: 'Sunset_Indore.jpg', mime_type: 'image/jpeg', size_bytes: 5347737, account_id: 2, taken_at: '2026-11-28T18:05:00Z', gradient: ['#d97706', '#78350f'] },
  { id: 105, sha256_hash: '1a88f37c5d02b13e8a44c92d4f90e26a2c65b81f9f84c2a13b71e9087c12d47c', filename: 'Project_Setup_Desk.jpg', mime_type: 'image/jpeg', size_bytes: 3040870, account_id: 2, taken_at: '2026-11-21T11:15:00Z', gradient: ['#2563eb', '#172554'] },
  { id: 106, sha256_hash: '5d02b13e8a44c92d4f90e26a2c65b81f9f84c2a13b71e9087c12d455e419a03e', filename: 'Trip_Mandu_Fort.jpg', mime_type: 'image/jpeg', size_bytes: 6710886, account_id: 1, taken_at: '2026-11-14T16:40:00Z', gradient: ['#e11d48', '#881337'] },
  { id: 107, sha256_hash: '8a44c92d4f90e26a2c65b81f9f84c2a13b71e9087c12d455e419a09b1a88f32d', filename: 'Notes_Whiteboard.jpg', mime_type: 'image/jpeg', size_bytes: 1782579, account_id: 1, taken_at: '2026-11-08T10:00:00Z', gradient: ['#0d9488', '#134e4a'] },
  { id: 108, sha256_hash: '4f90e26a2c65b81f9f84c2a13b71e9087c12d455e419a09b1a88f37c5d02b16a', filename: 'Family_Diwali_2026.jpg', mime_type: 'image/jpeg', size_bytes: 4928307, account_id: 4, taken_at: '2026-11-01T20:30:00Z', gradient: ['#db2777', '#831843'] },
];

router.get('/', async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.json({ mode: 'demo', items: DEMO_MEDIA });
    }
    const { accountId } = req.query;
    if (accountId) {
      const parsedAccountId = parsePositiveIntId(accountId);
      if (!parsedAccountId) {
        return res.status(400).json({ error: 'Invalid accountId filter' });
      }
      const result = await query(
        'SELECT * FROM media_items WHERE user_id = $1 AND account_id = $2 ORDER BY taken_at DESC, id DESC',
        [req.user.id, parsedAccountId]
      );
      return res.json({ mode: 'live', items: result.rows });
    }
    const result = await query(
      'SELECT * FROM media_items WHERE user_id = $1 ORDER BY taken_at DESC, id DESC',
      [req.user.id]
    );
    res.json({ mode: 'live', items: result.rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Upload batch with SHA-256 deduplication + sequential auto-account rollover
router.post('/upload', upload.array('files', 50), async (req, res) => {
  const uploadedFiles = req.files || [];
  try {
    if (!isDbConfigured()) {
      for (const f of uploadedFiles) {
        if (fs.existsSync(f.path)) fs.unlinkSync(f.path);
      }
      return res.status(400).json({
        error: 'Connect Neon PostgreSQL in server/.env (Phase 1) before uploading real files.',
      });
    }

    const results = { uploaded: [], skippedDuplicates: [] };

    for (const file of uploadedFiles) {
      try {
        const sha256 = await computeFileSha256(file.path);

        // 1. Check if SHA-256 already exists in any of this user's linked accounts
        const existing = await query(
          'SELECT id, filename, account_id FROM media_items WHERE user_id = $1 AND sha256_hash = $2',
          [req.user.id, sha256]
        );
        if (existing.rows.length > 0) {
          results.skippedDuplicates.push({
            filename: file.originalname,
            sha256,
            existingAccountId: existing.rows[0].account_id,
          });
          continue;
        }

        // 2. Pick active account; if it exceeds threshold, auto-switch to next account with space
        const targetAc = await selectTargetAccountForUpload(req.user.id, file.size);

        // 3. Upload to Google Drive /PhotoVault folder (supports any file type)
        const mimeType = (file.mimetype || 'application/octet-stream').slice(0, 128);
        const filename = (file.originalname || 'untitled').slice(0, 512);
        const drive = getDriveForRefreshToken(targetAc.refresh_token);
        const folderId = targetAc.vault_folder_id || (await ensureVaultFolder(drive));
        const driveFile = await uploadFileToDrive(drive, {
          filePath: file.path,
          filename,
          mimeType,
          folderId,
        });

        // 4. Insert into Neon PostgreSQL & update account quota
        const inserted = await query(
          `INSERT INTO media_items (user_id, sha256_hash, filename, mime_type, size_bytes, account_id, drive_file_id, thumbnail_link, web_content_link)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
          [
            req.user.id,
            sha256,
            filename,
            mimeType,
            file.size,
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
      } finally {
        if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
      }
    }

    res.json(results);
  } catch (err) {
    for (const f of uploadedFiles) {
      if (fs.existsSync(f.path)) fs.unlinkSync(f.path);
    }
    res.status(500).json({ error: err.message });
  }
});

// Direct-to-Drive Resumable Upload Step 1: Dedup check, account rollover, & resumable session URL
router.post('/direct/init', async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(400).json({ error: 'Database not configured.' });
    }
    const { filename, mimeType, size, sha256 } = req.body || {};
    const cleanName = typeof filename === 'string' ? filename.trim().slice(0, 512) : '';
    const cleanMime = typeof mimeType === 'string' && mimeType.trim()
      ? mimeType.trim().slice(0, 128)
      : 'application/octet-stream';
    const cleanSha = typeof sha256 === 'string' ? sha256.trim().toLowerCase() : '';
    const fileSize = Number(size);

    if (!cleanName || !cleanSha || !Number.isFinite(fileSize) || fileSize < 0) {
      return res.status(400).json({ error: 'Valid filename, size, and sha256 are required.' });
    }

    const existing = await query(
      'SELECT id, account_id FROM media_items WHERE user_id = $1 AND sha256_hash = $2',
      [req.user.id, cleanSha]
    );
    if (existing.rows.length > 0) {
      return res.json({
        duplicate: true,
        existingAccountId: existing.rows[0].account_id,
      });
    }

    const targetAc = await selectTargetAccountForUpload(req.user.id, fileSize);
    let folderId = targetAc.vault_folder_id;
    if (!folderId) {
      const drive = getDriveForRefreshToken(targetAc.refresh_token);
      folderId = await ensureVaultFolder(drive);
      await query(
        'UPDATE accounts SET vault_folder_id = $1 WHERE id = $2 AND user_id = $3',
        [folderId, targetAc.id, req.user.id]
      );
    }

    const accessToken = await getAccessTokenForRefreshToken(targetAc.refresh_token);
    const origin = req.headers.origin || env.clientUrl;
    const uploadUrl = await createResumableUploadSession({
      accessToken,
      filename: cleanName,
      mimeType: cleanMime,
      size: fileSize,
      folderId,
      origin,
    });

    res.json({
      duplicate: false,
      uploadUrl,
      accountId: targetAc.id,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Direct-to-Drive Resumable Upload Step 2: Persist uploaded Drive file metadata into PostgreSQL
router.post('/direct/complete', async (req, res) => {
  try {
    if (!isDbConfigured()) {
      return res.status(400).json({ error: 'Database not configured.' });
    }
    const {
      accountId,
      sha256,
      filename,
      mimeType,
      size,
      driveFileId,
      thumbnailLink,
      webContentLink,
    } = req.body || {};

    const parsedAccountId = parsePositiveIntId(accountId);
    const cleanSha = typeof sha256 === 'string' ? sha256.trim().toLowerCase() : '';
    const cleanName = typeof filename === 'string' ? filename.trim().slice(0, 512) : '';
    const cleanMime = typeof mimeType === 'string' && mimeType.trim()
      ? mimeType.trim().slice(0, 128)
      : 'application/octet-stream';
    const fileSize = Number(size || 0);

    if (!parsedAccountId || !cleanSha || !cleanName || !driveFileId) {
      return res.status(400).json({ error: 'accountId, sha256, filename, and driveFileId are required.' });
    }

    const acCheck = await query(
      'SELECT id FROM accounts WHERE id = $1 AND user_id = $2',
      [parsedAccountId, req.user.id]
    );
    if (acCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Target account not found.' });
    }

    const inserted = await query(
      `INSERT INTO media_items (
         user_id, sha256_hash, filename, mime_type, size_bytes,
         account_id, drive_file_id, thumbnail_link, web_content_link
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (user_id, sha256_hash) DO NOTHING
       RETURNING *`,
      [
        req.user.id,
        cleanSha,
        cleanName,
        cleanMime,
        Number.isFinite(fileSize) && fileSize >= 0 ? fileSize : 0,
        parsedAccountId,
        String(driveFileId),
        thumbnailLink || null,
        webContentLink || null,
      ]
    );

    if (inserted.rows.length === 0) {
      const existing = await query(
        'SELECT * FROM media_items WHERE user_id = $1 AND sha256_hash = $2',
        [req.user.id, cleanSha]
      );
      return res.json({ item: existing.rows[0], duplicate: true });
    }

    await query(
      'UPDATE accounts SET used_bytes = COALESCE(used_bytes, 0) + $1, updated_at = NOW() WHERE id = $2 AND user_id = $3',
      [Number.isFinite(fileSize) && fileSize > 0 ? fileSize : 0, parsedAccountId, req.user.id]
    );

    res.json({ item: inserted.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

function pipeStreamWithCleanup(stream, contentType, res, cacheControl = '') {
  res.setHeader('Content-Type', contentType || 'application/octet-stream');
  if (cacheControl) res.setHeader('Cache-Control', cacheControl);

  stream.on('error', (streamErr) => {
    if (!res.headersSent) {
      res.status(500).json({ error: streamErr.message });
    } else {
      res.destroy(streamErr);
    }
  });
  res.on('close', () => {
    if (!stream.destroyed) stream.destroy();
  });
  stream.pipe(res);
}

async function getOwnedMediaItem(mediaId, userId) {
  const { rows } = await query(
    `SELECT m.*, a.refresh_token FROM media_items m
     JOIN accounts a ON m.account_id = a.id
     WHERE m.id = $1 AND m.user_id = $2 AND a.user_id = $2`,
    [mediaId, userId]
  );
  return rows[0] || null;
}

async function fetchDriveThumbnailResponse(thumbnailUrl, accessToken) {
  const resp = await fetch(thumbnailUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!resp.ok || !resp.body) return null;
  return resp;
}

// Fast thumbnail proxy for Gallery grid tiles (falls back to full Drive stream if unavailable)
router.get('/:id/thumbnail', async (req, res) => {
  try {
    if (!isDbConfigured()) return res.status(404).end();
    const mediaId = parsePositiveIntId(req.params.id);
    if (!mediaId) return res.status(400).json({ error: 'Invalid media ID' });

    const item = await getOwnedMediaItem(mediaId, req.user.id);
    if (!item) return res.status(404).end();

    const accessToken = await getAccessTokenForRefreshToken(item.refresh_token);
    let thumbResp = item.thumbnail_link
      ? await fetchDriveThumbnailResponse(item.thumbnail_link, accessToken).catch(() => null)
      : null;

    // Refresh expired/missing Drive thumbnailLink once before falling back to full download
    if (!thumbResp) {
      const drive = getDriveForRefreshToken(item.refresh_token);
      const meta = await drive.files
        .get({ fileId: item.drive_file_id, fields: 'thumbnailLink' })
        .catch(() => null);
      const freshLink = meta?.data?.thumbnailLink;
      if (freshLink) {
        await query(
          'UPDATE media_items SET thumbnail_link = $1 WHERE id = $2 AND user_id = $3',
          [freshLink, item.id, req.user.id]
        ).catch(() => {});
        thumbResp = await fetchDriveThumbnailResponse(freshLink, accessToken).catch(() => null);
      }
    }

    if (thumbResp) {
      const nodeStream = Readable.fromWeb(thumbResp.body);
      const contentType = thumbResp.headers.get('content-type') || 'image/jpeg';
      return pipeStreamWithCleanup(nodeStream, contentType, res, 'private, max-age=300');
    }

    const drive = getDriveForRefreshToken(item.refresh_token);
    const stream = await streamDownloadFromDrive(drive, item.drive_file_id);
    pipeStreamWithCleanup(stream, item.mime_type, res);
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({ error: err.message });
    }
  }
});

// Stream raw media preview through backend so private Drive files render smoothly in Gallery
router.get('/:id/stream', async (req, res) => {
  try {
    if (!isDbConfigured()) return res.status(404).end();
    const mediaId = parsePositiveIntId(req.params.id);
    if (!mediaId) return res.status(400).json({ error: 'Invalid media ID' });

    const item = await getOwnedMediaItem(mediaId, req.user.id);
    if (!item) return res.status(404).end();

    const drive = getDriveForRefreshToken(item.refresh_token);
    const stream = await streamDownloadFromDrive(drive, item.drive_file_id);
    pipeStreamWithCleanup(stream, item.mime_type, res);
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({ error: err.message });
    }
  }
});

// Download file as attachment from Google Drive (supports ?token=<jwt>)
router.get('/:id/download', async (req, res) => {
  try {
    if (!isDbConfigured()) return res.status(404).end();
    const mediaId = parsePositiveIntId(req.params.id);
    if (!mediaId) return res.status(400).json({ error: 'Invalid file ID' });

    const item = await getOwnedMediaItem(mediaId, req.user.id);
    if (!item) return res.status(404).json({ error: 'File not found' });

    if (item.mime_type?.startsWith('application/vnd.google-apps.')) {
      return res.status(400).json({
        error: 'Native Google Workspace files (Docs, Sheets, Slides) cannot be downloaded as raw binary bytes. Use Open in Drive instead.',
      });
    }

    const safeName = (item.filename || 'download').replace(/["\r\n\\]/g, '_');
    const encodedName = encodeURIComponent(item.filename || 'download');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${safeName}"; filename*=UTF-8''${encodedName}`
    );

    const drive = getDriveForRefreshToken(item.refresh_token);
    const stream = await streamDownloadFromDrive(drive, item.drive_file_id);
    pipeStreamWithCleanup(stream, item.mime_type, res);
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({ error: err.message });
    }
  }
});

// Rename file in Google Drive and PostgreSQL
router.patch('/:id/rename', async (req, res) => {
  try {
    const mediaId = parsePositiveIntId(req.params.id);
    const rawName = req.body?.filename ?? req.body?.name;
    const newName = typeof rawName === 'string' ? rawName.trim() : '';
    if (!mediaId) return res.status(400).json({ error: 'Invalid file ID' });
    if (!newName || newName.length > 512) {
      return res.status(400).json({ error: 'A valid filename (1-512 characters) is required' });
    }

    if (!isDbConfigured()) {
      return res.json({ mode: 'demo', id: mediaId, filename: newName });
    }

    const item = await getOwnedMediaItem(mediaId, req.user.id);
    if (!item) return res.status(404).json({ error: 'File not found' });

    const drive = getDriveForRefreshToken(item.refresh_token);
    await renameFileInDrive(drive, item.drive_file_id, newName);

    const updated = await query(
      'UPDATE media_items SET filename = $1 WHERE id = $2 AND user_id = $3 RETURNING *',
      [newName, item.id, req.user.id]
    );
    res.json({ item: updated.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Move media item from Source Account -> Target Account
router.post('/:id/move', async (req, res) => {
  try {
    const mediaId = parsePositiveIntId(req.params.id);
    const targetAccountId = parsePositiveIntId(req.body?.targetAccountId);
    if (!mediaId || !targetAccountId) {
      return res.status(400).json({ error: 'Valid media ID and targetAccountId are required' });
    }
    if (!isDbConfigured()) {
      return res.json({ mode: 'demo', id: mediaId, account_id: targetAccountId });
    }

    const { rows } = await query(
      `SELECT m.*, a.refresh_token AS source_token FROM media_items m
       JOIN accounts a ON m.account_id = a.id
       WHERE m.id = $1 AND m.user_id = $2 AND a.user_id = $2`,
      [mediaId, req.user.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Media item not found' });
    const item = rows[0];

    if (item.mime_type?.startsWith('application/vnd.google-apps.')) {
      return res.status(400).json({
        error: 'Native Google Workspace files (Docs, Sheets, Slides) cannot be moved between Drive accounts as raw binary bytes.',
      });
    }

    if (Number(item.account_id) === targetAccountId) {
      return res.json({ item });
    }

    const targetRes = await query(
      'SELECT * FROM accounts WHERE id = $1 AND user_id = $2',
      [targetAccountId, req.user.id]
    );
    if (targetRes.rows.length === 0) return res.status(404).json({ error: 'Target account not found' });
    const targetAc = targetRes.rows[0];

    const sourceDrive = getDriveForRefreshToken(item.source_token);
    const targetDrive = getDriveForRefreshToken(targetAc.refresh_token);
    const targetFolderId = targetAc.vault_folder_id || (await ensureVaultFolder(targetDrive));

    const downloadStream = await streamDownloadFromDrive(sourceDrive, item.drive_file_id);
    downloadStream.on('error', (streamErr) => {
      console.error('Drive move source stream error:', streamErr.message);
    });
    const uploaded = await targetDrive.files.create({
      requestBody: {
        name: item.filename,
        parents: [targetFolderId],
      },
      media: {
        mimeType: item.mime_type,
        body: downloadStream,
      },
      fields: 'id, thumbnailLink, webContentLink',
    });

    await deleteFileFromDrive(sourceDrive, item.drive_file_id);

    const updated = await query(
      `UPDATE media_items
       SET account_id = $1, drive_file_id = $2, thumbnail_link = $3, web_content_link = $4
       WHERE id = $5 AND user_id = $6 RETURNING *`,
      [
        targetAccountId,
        uploaded.data.id,
        uploaded.data.thumbnailLink || null,
        uploaded.data.webContentLink || null,
        item.id,
        req.user.id,
      ]
    );

    res.json({ item: updated.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Permanently delete from Google Drive & Neon DB
router.delete('/:id', async (req, res) => {
  try {
    const mediaId = parsePositiveIntId(req.params.id);
    if (!mediaId) return res.status(400).json({ error: 'Invalid media ID' });
    if (!isDbConfigured()) {
      return res.json({ mode: 'demo', deletedId: mediaId });
    }
    const { rows } = await query(
      `SELECT m.*, a.refresh_token FROM media_items m
       JOIN accounts a ON m.account_id = a.id
       WHERE m.id = $1 AND m.user_id = $2 AND a.user_id = $2`,
      [mediaId, req.user.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Not found' });

    const item = rows[0];
    const drive = getDriveForRefreshToken(item.refresh_token);
    await deleteFileFromDrive(drive, item.drive_file_id);
    await query('DELETE FROM media_items WHERE id = $1 AND user_id = $2', [item.id, req.user.id]);

    res.json({ deletedId: item.id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
