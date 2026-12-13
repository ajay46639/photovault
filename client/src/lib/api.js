export const API_ORIGIN = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const BASE = `${API_ORIGIN}/api`;

async function requestJson(path, options, fallbackError) {
  const res = await fetch(`${BASE}${path}`, options);
  const text = await res.text();
  let data = null;

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      if (!res.ok) {
        const snippet = text.trim().startsWith('<') ? '' : `: ${text.trim().slice(0, 120)}`;
        throw new Error(`${fallbackError} (HTTP ${res.status})${snippet}`);
      }
      throw new Error(
        `API returned non-JSON response (HTTP ${res.status}). Verify VITE_API_URL points to your backend.`
      );
    }
  }

  if (!res.ok) {
    throw new Error(data?.error || data?.message || `${fallbackError} (HTTP ${res.status})`);
  }
  return data ?? {};
}

export async function fetchHealth() {
  return requestJson('/health', undefined, 'Failed to fetch health');
}

export async function fetchAccounts() {
  return requestJson('/accounts', undefined, 'Failed to fetch accounts');
}

export async function getGoogleAuthUrl() {
  const data = await requestJson('/accounts/oauth/url', undefined, 'Failed to get OAuth URL');
  return data.url;
}

export async function setActiveAccount(id) {
  return requestJson(`/accounts/${id}/set-active`, { method: 'POST' }, 'Failed to set active account');
}

export async function refreshAccountQuotas() {
  return requestJson('/accounts/refresh-quotas', { method: 'POST' }, 'Failed to refresh quotas');
}

export async function fetchMedia(accountId = 0) {
  const qs = accountId ? `?accountId=${accountId}` : '';
  return requestJson(`/media${qs}`, undefined, 'Failed to fetch media');
}

export async function uploadMediaFiles(fileList) {
  const formData = new FormData();
  for (const file of fileList) {
    formData.append('files', file);
  }
  return requestJson(
    '/media/upload',
    { method: 'POST', body: formData },
    'Upload failed'
  );
}

export async function moveMediaItem(mediaId, targetAccountId) {
  return requestJson(
    `/media/${mediaId}/move`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetAccountId }),
    },
    'Move failed'
  );
}

export async function deleteMediaItem(mediaId) {
  return requestJson(`/media/${mediaId}`, { method: 'DELETE' }, 'Delete failed');
}

export async function fetchSyncStats() {
  return requestJson('/sync/stats', undefined, 'Failed to fetch sync stats');
}

// Google Photos Picker API helpers
export async function createPickerSession(accountId) {
  return requestJson(
    '/picker/session',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountId }),
    },
    'Failed to start Photos Picker session'
  );
}

export async function pollPickerSession(accountId, sessionId) {
  return requestJson(
    `/picker/session/${encodeURIComponent(sessionId)}?accountId=${accountId}`,
    undefined,
    'Failed to poll Photos Picker session'
  );
}

export async function importPickerSession(accountId, sessionId) {
  return requestJson(
    '/picker/import',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountId, sessionId }),
    },
    'Failed to import picked photos'
  );
}
