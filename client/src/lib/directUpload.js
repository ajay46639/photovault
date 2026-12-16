import { completeDirectUpload, initDirectUpload } from './api.js';

// 8 MB chunk size (exact multiple of 256 KB required by Google Drive resumable upload API)
const CHUNK_SIZE = 8 * 1024 * 1024;

/**
 * Computes lowercase SHA-256 hex digest of a browser File object.
 */
export async function computeBrowserSha256(file) {
  if (!globalThis.crypto?.subtle) {
    throw new Error(
      'Web Crypto API (crypto.subtle) is unavailable in this browser context. Use HTTPS or localhost.'
    );
  }
  const buffer = await file.arrayBuffer();
  const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', buffer);
  const bytes = new Uint8Array(hashBuffer);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function parseDriveJson(text, status) {
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Unexpected non-JSON response from Google Drive (HTTP ${status})`);
  }
}

/**
 * Uploads a single File directly to Google Drive using a backend-issued resumable upload session.
 * Second argument can be a callback `(pct, loadedBytes, totalBytes) => void` or `{ onProgress, signal }`.
 */
export async function uploadFileDirectToDrive(file, progressOrOptions) {
  const options =
    typeof progressOrOptions === 'function'
      ? { onProgress: progressOrOptions }
      : progressOrOptions || {};
  const { onProgress, signal } = options;

  if (signal?.aborted) {
    throw new DOMException('Upload cancelled', 'AbortError');
  }

  const mimeType = file.type || 'application/octet-stream';
  const sha256 = await computeBrowserSha256(file);

  if (signal?.aborted) {
    throw new DOMException('Upload cancelled', 'AbortError');
  }

  const initRes = await initDirectUpload(
    {
      filename: file.name,
      mimeType,
      size: file.size,
      sha256,
    },
    signal
  );

  if (initRes.duplicate) {
    return {
      status: 'duplicate',
      existingAccountId: initRes.existingAccountId,
      sha256,
    };
  }

  const { uploadUrl, accountId } = initRes;
  let driveFile = null;

  if (file.size <= CHUNK_SIZE) {
    // Single-PUT upload (do NOT send Authorization header; uploadUrl is self-authenticated)
    const resp = await fetch(uploadUrl, {
      method: 'PUT',
      signal,
      headers: {
        'Content-Type': mimeType,
      },
      body: file,
    });
    const text = await resp.text();
    if (!resp.ok) {
      throw new Error(`Google Drive upload failed (HTTP ${resp.status}): ${text.slice(0, 160)}`);
    }
    driveFile = parseDriveJson(text, resp.status);
    onProgress?.(100, file.size, file.size);
  } else {
    // Chunked resumable upload in 8 MB slices
    let offset = 0;
    while (offset < file.size) {
      if (signal?.aborted) {
        throw new DOMException('Upload cancelled', 'AbortError');
      }
      const end = Math.min(offset + CHUNK_SIZE, file.size);
      const chunk = file.slice(offset, end);

      const resp = await fetch(uploadUrl, {
        method: 'PUT',
        signal,
        headers: {
          'Content-Type': mimeType,
          'Content-Range': `bytes ${offset}-${end - 1}/${file.size}`,
        },
        body: chunk,
      });

      if (resp.status === 308) {
        const rangeHeader = resp.headers.get('Range');
        if (rangeHeader) {
          const match = /bytes=0-(\d+)/i.exec(rangeHeader);
          offset = match ? Number(match[1]) + 1 : end;
        } else {
          offset = end;
        }
        const pct = Math.min(99, Math.round((offset / file.size) * 100));
        onProgress?.(pct, offset, file.size);
        continue;
      }

      const text = await resp.text();
      if (resp.ok) {
        driveFile = parseDriveJson(text, resp.status);
        onProgress?.(100, file.size, file.size);
        break;
      }

      throw new Error(`Google Drive chunk upload failed (HTTP ${resp.status}): ${text.slice(0, 160)}`);
    }
  }

  if (!driveFile?.id) {
    throw new Error('Google Drive did not return a file ID after upload.');
  }

  const completeRes = await completeDirectUpload(
    {
      accountId,
      sha256,
      filename: file.name,
      mimeType,
      size: file.size,
      driveFileId: driveFile.id,
      thumbnailLink: driveFile.thumbnailLink || null,
      webContentLink: driveFile.webContentLink || driveFile.webViewLink || null,
    },
    signal
  );

  return {
    status: 'uploaded',
    item: completeRes.item,
    sha256,
  };
}

