import { google } from 'googleapis';
import fs from 'fs';
import { env } from '../config/env.js';

export function createOAuthClient() {
  return new google.auth.OAuth2(
    env.googleClientId,
    env.googleClientSecret,
    env.googleRedirectUri
  );
}

export function getAuthUrl(state) {
  const oauth2Client = createOAuthClient();
  return oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    ...(state ? { state } : {}),
    scope: [
      'https://www.googleapis.com/auth/drive',
      'https://www.googleapis.com/auth/userinfo.email',
      'https://www.googleapis.com/auth/photospicker.mediaitems.readonly',
    ],
  });
}

export async function getAccessTokenForRefreshToken(refreshToken) {
  const auth = createOAuthClient();
  auth.setCredentials({ refresh_token: refreshToken });
  const { token } = await auth.getAccessToken();
  if (!token) throw new Error('Failed to refresh Google OAuth access token.');
  return token;
}

export function getDriveForRefreshToken(refreshToken) {
  const auth = createOAuthClient();
  auth.setCredentials({ refresh_token: refreshToken });
  return google.drive({ version: 'v3', auth });
}

export async function ensureVaultFolder(drive) {
  const res = await drive.files.list({
    q: "name = 'PhotoVault' and mimeType = 'application/vnd.google-apps.folder' and trashed = false",
    fields: 'files(id, name)',
    spaces: 'drive',
  });
  if (res.data.files && res.data.files.length > 0) {
    return res.data.files[0].id;
  }
  const created = await drive.files.create({
    requestBody: {
      name: 'PhotoVault',
      mimeType: 'application/vnd.google-apps.folder',
    },
    fields: 'id',
  });
  return created.data.id;
}

export async function getStorageQuota(drive) {
  const about = await drive.about.get({ fields: 'storageQuota, user' });
  const quota = about.data.storageQuota || {};
  const used = Number(quota.usage || 0);
  const limit = Number(quota.limit || 15 * 1024 ** 3);
  return {
    usedBytes: Number.isFinite(used) && used >= 0 ? Math.round(used) : 0,
    totalBytes: Number.isFinite(limit) && limit > 0 ? Math.round(limit) : 15 * 1024 ** 3,
    email: about.data.user?.emailAddress,
  };
}

export async function uploadFileToDrive(drive, { filePath, filename, mimeType, folderId }) {
  const res = await drive.files.create({
    requestBody: {
      name: filename,
      parents: folderId ? [folderId] : undefined,
    },
    media: {
      mimeType,
      body: fs.createReadStream(filePath),
    },
    fields: 'id, name, size, thumbnailLink, webContentLink',
  });
  return res.data;
}

export async function deleteFileFromDrive(drive, fileId) {
  await drive.files.delete({ fileId });
}

export async function streamDownloadFromDrive(drive, fileId) {
  const res = await drive.files.get(
    { fileId, alt: 'media' },
    { responseType: 'stream' }
  );
  return res.data;
}

export async function listAllDriveFiles(drive) {
  const files = [];
  let pageToken;
  do {
    const res = await drive.files.list({
      q: "trashed = false and mimeType != 'application/vnd.google-apps.folder'",
      pageSize: 1000,
      spaces: 'drive',
      pageToken,
      fields:
        'nextPageToken, files(id, name, mimeType, size, sha256Checksum, md5Checksum, thumbnailLink, webViewLink, webContentLink, createdTime, modifiedTime)',
    });
    if (Array.isArray(res.data.files)) {
      files.push(...res.data.files);
    }
    pageToken = res.data.nextPageToken || undefined;
  } while (pageToken);
  return files;
}

export async function renameFileInDrive(drive, fileId, newName) {
  const res = await drive.files.update({
    fileId,
    requestBody: { name: newName },
    fields: 'id, name',
  });
  return res.data;
}

export async function createResumableUploadSession({
  accessToken,
  filename,
  mimeType,
  size,
  folderId,
  origin,
}) {
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json; charset=UTF-8',
    'X-Upload-Content-Type': mimeType || 'application/octet-stream',
    'X-Upload-Content-Length': String(size),
  };
  if (origin) {
    headers.Origin = origin;
  }

  const resp = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,size,thumbnailLink,webContentLink,webViewLink',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: filename,
        parents: folderId ? [folderId] : undefined,
      }),
    }
  );

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(
      `Google Drive resumable upload init failed (HTTP ${resp.status}): ${errText.slice(0, 200)}`
    );
  }

  const uploadUrl = resp.headers.get('location');
  if (!uploadUrl) {
    throw new Error('Google Drive did not return a resumable upload session URL.');
  }
  return uploadUrl;
}
