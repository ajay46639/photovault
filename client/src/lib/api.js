export const API_ORIGIN = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const BASE = `${API_ORIGIN}/api`;

export const ACCESS_CONTROL_URL = (
  import.meta.env.VITE_ACCESS_CONTROL_URL ||
  import.meta.env.NEXT_PUBLIC_ACCESS_CONTROL_URL ||
  'https://project-admin-ashen.vercel.app'
)
  .trim()
  .replace(/\/+$/, '');

export const ACCESS_APP_ID = (
  import.meta.env.VITE_APP_ID ||
  import.meta.env.NEXT_PUBLIC_APP_ID ||
  'photovault'
).trim();

const TOKEN_KEY = 'pv_token';
const USER_CACHE_KEY = 'pv_user';
const CLOUD_CACHE_KEY = 'pv_cloud_cache_v1';
const ACCESS_PIN_KEY = 'pv_access_pin';
const LEGACY_PIN_TOKEN_KEY = 'pv_pin_token';
const PRESERVED_PV_KEYS = new Set(['pv_theme']);

let inMemoryAccessPin = '';

let unauthorizedHandler = null;
let pinRequiredHandler = null;

export function getAuthToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setAuthToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function getCachedUser() {
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed.id && parsed.email ? parsed : null;
  } catch {
    return null;
  }
}

export function setCachedUser(user) {
  try {
    if (user && user.id) {
      localStorage.setItem(
        USER_CACHE_KEY,
        JSON.stringify({ id: user.id, email: user.email, created_at: user.created_at || null })
      );
    } else {
      localStorage.removeItem(USER_CACHE_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function getCachedCloudData(userId) {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(CLOUD_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || Number(parsed.userId) !== Number(userId)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function setCachedCloudData(userId, { mode, accounts, media, stats }) {
  if (!userId) return;
  try {
    localStorage.setItem(
      CLOUD_CACHE_KEY,
      JSON.stringify({
        userId,
        mode: mode || 'live',
        accounts: Array.isArray(accounts) ? accounts : [],
        media: Array.isArray(media) ? media.slice(0, 500) : [],
        stats: stats || null,
        cachedAt: Date.now(),
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function clearUserSessionData({ keepToken = false } = {}) {
  localStorage.removeItem(USER_CACHE_KEY);
  localStorage.removeItem(CLOUD_CACHE_KEY);
  localStorage.removeItem('pv_local_sha_cache');
  localStorage.removeItem(LEGACY_PIN_TOKEN_KEY);
  if (!keepToken) {
    localStorage.removeItem(TOKEN_KEY);
  }
  for (let i = localStorage.length - 1; i >= 0; i -= 1) {
    const key = localStorage.key(i);
    if (!key || !key.startsWith('pv_') || PRESERVED_PV_KEYS.has(key)) continue;
    if (keepToken && key === TOKEN_KEY) continue;
    localStorage.removeItem(key);
  }
}

export function clearAuthToken() {
  clearUserSessionData();
}

export function getAccessPin() {
  if (inMemoryAccessPin) return inMemoryAccessPin;
  try {
    return sessionStorage.getItem(ACCESS_PIN_KEY) || '';
  } catch {
    return '';
  }
}

export function setAccessPin(pin) {
  const clean = typeof pin === 'string' ? pin.trim() : '';
  inMemoryAccessPin = clean;
  try {
    if (clean) {
      sessionStorage.setItem(ACCESS_PIN_KEY, clean);
    } else {
      sessionStorage.removeItem(ACCESS_PIN_KEY);
    }
  } catch {
    // Ignore sessionStorage errors
  }
}

export function clearAccessPin() {
  inMemoryAccessPin = '';
  try {
    sessionStorage.removeItem(ACCESS_PIN_KEY);
  } catch {
    // Ignore sessionStorage errors
  }
}

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

export function setPinRequiredHandler(fn) {
  pinRequiredHandler = fn;
}

async function requestJson(path, options = {}, fallbackError = 'Request failed') {
  const { skipAuth = false, timeoutMs = 0, headers: customHeaders, ...fetchOptions } = options;
  const headers = new Headers(customHeaders || {});

  const accessPin = getAccessPin();
  if (accessPin && !headers.has('x-access-pin')) {
    headers.set('x-access-pin', accessPin);
  }

  const token = !skipAuth ? getAuthToken() : '';
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let controller = null;
  let timerId = null;
  let signal = fetchOptions.signal;
  if (timeoutMs > 0 && !signal && typeof AbortController !== 'undefined') {
    controller = new AbortController();
    signal = controller.signal;
    timerId = setTimeout(() => controller.abort(), timeoutMs);
  }

  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      ...fetchOptions,
      signal,
      headers,
    });
  } finally {
    if (timerId) clearTimeout(timerId);
  }

  const text = await res.text();
  let data = null;

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      if (!res.ok) {
        if (res.status === 401 && !skipAuth) {
          clearAuthToken();
          unauthorizedHandler?.();
        }
        const snippet = text.trim().startsWith('<') ? '' : `: ${text.trim().slice(0, 120)}`;
        const err = new Error(`${fallbackError} (HTTP ${res.status})${snippet}`);
        err.status = res.status;
        throw err;
      }
      throw new Error(
        `API returned non-JSON response (HTTP ${res.status}). Verify VITE_API_URL points to your backend.`
      );
    }
  }

  if (!res.ok) {
    if (res.status === 401 && !skipAuth) {
      clearAuthToken();
      unauthorizedHandler?.();
    }
    if (res.status === 403 && (data?.code === 'PIN_REQUIRED' || data?.code === 'ACCESS_LOCKED')) {
      clearAccessPin();
      pinRequiredHandler?.();
    }
    const err = new Error(data?.error || data?.message || `${fallbackError} (HTTP ${res.status})`);
    err.status = res.status;
    err.code = data?.code;
    throw err;
  }

  return data ?? {};
}

// AP Master Vault access-control endpoints (fail closed)
export async function checkRemoteAccess() {
  try {
    const res = await fetch(
      `${ACCESS_CONTROL_URL}/api/check-access?app=${encodeURIComponent(ACCESS_APP_ID)}`,
      {
        method: 'GET',
        cache: 'no-store',
      }
    );
    if (!res.ok) {
      return { isLocked: true, failed: true };
    }
    const data = await res.json().catch(() => null);
    if (!data || typeof data.isLocked !== 'boolean') {
      return { isLocked: true, failed: true };
    }
    return { isLocked: data.isLocked, failed: false };
  } catch {
    return { isLocked: true, failed: true };
  }
}

export async function verifyRemotePin(pin) {
  const cleanPin = typeof pin === 'string' ? pin.trim() : '';
  const res = await fetch(`${ACCESS_CONTROL_URL}/api/verify-pin`, {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      appId: ACCESS_APP_ID,
      pin: cleanPin,
    }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.valid !== true) {
    throw new Error(data?.error || 'Invalid access PIN.');
  }
  return { valid: true };
}

// Auth endpoints
export async function registerUser(email, password) {
  return requestJson(
    '/auth/register',
    {
      method: 'POST',
      skipAuth: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    },
    'Registration failed'
  );
}

export async function loginUser(email, password) {
  return requestJson(
    '/auth/login',
    {
      method: 'POST',
      skipAuth: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    },
    'Login failed'
  );
}

export async function fetchCurrentUser() {
  return requestJson('/auth/me', {}, 'Failed to verify session');
}

export async function requestPasswordReset(email) {
  return requestJson(
    '/auth/forgot-password',
    {
      method: 'POST',
      skipAuth: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    },
    'Failed to send reset code'
  );
}

export async function confirmPasswordReset({ email, otp, newPassword }) {
  return requestJson(
    '/auth/reset-password',
    {
      method: 'POST',
      skipAuth: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, otp, newPassword }),
    },
    'Failed to reset password'
  );
}

export async function fetchHealth() {
  return requestJson('/health', { skipAuth: true }, 'Failed to fetch health');
}

export async function fetchAccounts() {
  return requestJson('/accounts', {}, 'Failed to fetch accounts');
}

export async function getGoogleAuthUrl() {
  const data = await requestJson('/accounts/oauth/url', {}, 'Failed to get OAuth URL');
  return data.url;
}

export async function setActiveAccount(id) {
  return requestJson(`/accounts/${id}/set-active`, { method: 'POST' }, 'Failed to set active account');
}

export async function refreshAccountQuotas() {
  return requestJson('/accounts/refresh-quotas', { method: 'POST' }, 'Failed to refresh quotas');
}

export async function scanDriveMedia() {
  return requestJson('/accounts/scan-drive', { method: 'POST' }, 'Failed to scan Google Drive media');
}

export async function fetchMedia(accountId = 0) {
  const qs = accountId ? `?accountId=${accountId}` : '';
  return requestJson(`/media${qs}`, {}, 'Failed to fetch media');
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

export async function initDirectUpload(payload, signal) {
  return requestJson(
    '/media/direct/init',
    {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    'Failed to initialize direct upload'
  );
}

export async function completeDirectUpload(payload, signal) {
  return requestJson(
    '/media/direct/complete',
    {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    'Failed to finalize direct upload'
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

export async function renameMediaItem(mediaId, filename) {
  return requestJson(
    `/media/${mediaId}/rename`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename }),
    },
    'Rename failed'
  );
}

export async function fetchSyncStats() {
  return requestJson('/sync/stats', {}, 'Failed to fetch sync stats');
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
    {},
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
