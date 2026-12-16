import { completeDirectUpload, initDirectUpload } from './api.js';

// 8 MB chunk size (exact multiple of 256 KB required by Google Drive resumable upload API)
const CHUNK_SIZE = 8 * 1024 * 1024;
const RETRY_DELAYS_MS = [2000, 5000, 10000];

function sleepWithAbort(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Upload cancelled', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(new DOMException('Upload cancelled', 'AbortError'));
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function isTransientUploadError(err, signal) {
  if (signal?.aborted || err?.name === 'AbortError') return false;
  if (err?.status >= 500 && err.status < 600) return true;
  if (err instanceof TypeError) return true;
  const msg = String(err?.message || '').toLowerCase();
  return msg.includes('failed to fetch') || msg.includes('networkerror') || msg.includes('load failed');
}

async function withRetry(fn, signal) {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= RETRY_DELAYS_MS.length || !isTransientUploadError(err, signal)) {
        throw err;
      }
      const delay = RETRY_DELAYS_MS[attempt];
      attempt += 1;
      await sleepWithAbort(delay, signal);
    }
  }
}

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
    const err = new Error(`Unexpected non-JSON response from Google Drive (HTTP ${status})`);
    err.status = status;
    throw err;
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

  const initRes = await withRetry(
    () =>
      initDirectUpload(
        {
          filename: file.name,
          mimeType,
          size: file.size,
          sha256,
        },
        signal
      ),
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
    driveFile = await withRetry(async () => {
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
        const err = new Error(`Google Drive upload failed (HTTP ${resp.status}): ${text.slice(0, 160)}`);
        err.status = resp.status;
        throw err;
      }
      return parseDriveJson(text, resp.status);
    }, signal);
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

      const chunkResult = await withRetry(async () => {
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
          let nextOffset = end;
          if (rangeHeader) {
            const match = /bytes=0-(\d+)/i.exec(rangeHeader);
            if (match) nextOffset = Number(match[1]) + 1;
          }
          return { done: false, nextOffset };
        }

        const text = await resp.text();
        if (resp.ok) {
          return { done: true, driveFile: parseDriveJson(text, resp.status) };
        }

        const err = new Error(`Google Drive chunk upload failed (HTTP ${resp.status}): ${text.slice(0, 160)}`);
        err.status = resp.status;
        throw err;
      }, signal);

      if (chunkResult.done) {
        driveFile = chunkResult.driveFile;
        onProgress?.(100, file.size, file.size);
        break;
      }

      offset = chunkResult.nextOffset;
      const pct = Math.min(99, Math.round((offset / file.size) * 100));
      onProgress?.(pct, offset, file.size);
    }
  }

  if (!driveFile?.id) {
    throw new Error('Google Drive did not return a file ID after upload.');
  }

  const completeRes = await withRetry(
    () =>
      completeDirectUpload(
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
      ),
    signal
  );

  return {
    status: 'uploaded',
    item: completeRes.item,
    sha256,
  };
}
