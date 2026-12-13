export const API_ORIGIN = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const BASE = `${API_ORIGIN}/api`;

export async function fetchHealth() {
  const res = await fetch(`${BASE}/health`);
  return res.json();
}

export async function fetchAccounts() {
  const res = await fetch(`${BASE}/accounts`);
  return res.json();
}

export async function getGoogleAuthUrl() {
  const res = await fetch(`${BASE}/accounts/oauth/url`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to get OAuth URL');
  return data.url;
}

export async function setActiveAccount(id) {
  const res = await fetch(`${BASE}/accounts/${id}/set-active`, { method: 'POST' });
  return res.json();
}

export async function refreshAccountQuotas() {
  const res = await fetch(`${BASE}/accounts/refresh-quotas`, { method: 'POST' });
  return res.json();
}

export async function fetchMedia(accountId = 0) {
  const qs = accountId ? `?accountId=${accountId}` : '';
  const res = await fetch(`${BASE}/media${qs}`);
  return res.json();
}

export async function uploadMediaFiles(fileList) {
  const formData = new FormData();
  for (const file of fileList) {
    formData.append('files', file);
  }
  const res = await fetch(`${BASE}/media/upload`, {
    method: 'POST',
    body: formData,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Upload failed');
  return data;
}

export async function moveMediaItem(mediaId, targetAccountId) {
  const res = await fetch(`${BASE}/media/${mediaId}/move`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ targetAccountId }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Move failed');
  return data;
}

export async function deleteMediaItem(mediaId) {
  const res = await fetch(`${BASE}/media/${mediaId}`, { method: 'DELETE' });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Delete failed');
  return data;
}

export async function fetchSyncStats() {
  const res = await fetch(`${BASE}/sync/stats`);
  return res.json();
}

// Google Photos Picker API helpers
export async function createPickerSession(accountId) {
  const res = await fetch(`${BASE}/picker/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accountId }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to start Photos Picker session');
  return data;
}

export async function pollPickerSession(accountId, sessionId) {
  const res = await fetch(`${BASE}/picker/session/${encodeURIComponent(sessionId)}?accountId=${accountId}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to poll Photos Picker session');
  return data;
}

export async function importPickerSession(accountId, sessionId) {
  const res = await fetch(`${BASE}/picker/import`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accountId, sessionId }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to import picked photos');
  return data;
}
