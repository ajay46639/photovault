import { env } from '../config/env.js';

/**
 * Performs an uncached fetch that stays compatible with Node 18/20/22/24 undici versions
 * (some older Node/undici runtimes throw TypeError when `cache: 'no-store'` is passed).
 */
async function fetchUncached(url, options = {}) {
  const headers = {
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    Pragma: 'no-cache',
    ...(options.headers || {}),
  };

  try {
    return await fetch(url, {
      ...options,
      cache: 'no-store',
      headers,
    });
  } catch (err) {
    const msg = String(err?.message || '').toLowerCase();
    if (err instanceof TypeError && (msg.includes('cache') || msg.includes('not implemented'))) {
      return fetch(url, {
        ...options,
        headers,
      });
    }
    throw err;
  }
}

/**
 * Server-side AP Master Vault access guard middleware.
 * Calls GET <ACCESS_CONTROL_URL>/api/check-access?app=<APP_ID> uncached.
 * If data.isLocked === false, allows the request through immediately without requiring x-access-pin.
 * If data.isLocked === true or the check fails (fail closed), verifies the `x-access-pin`
 * header via POST <ACCESS_CONTROL_URL>/api/verify-pin and returns 403 if missing/invalid.
 */
export async function requireAccessGuard(req, res, next) {
  if (req.method === 'OPTIONS') {
    return next();
  }

  const checkUrl = `${env.accessControlUrl}/api/check-access?app=${encodeURIComponent(env.appId)}`;

  try {
    const checkResp = await fetchUncached(checkUrl, { method: 'GET' });
    const checkData = await checkResp.json().catch(() => null);

    if (checkResp.ok && checkData && checkData.isLocked === false) {
      return next();
    }

    if (!checkResp.ok || !checkData || typeof checkData.isLocked !== 'boolean') {
      console.warn(
        `[accessGuard] Unexpected check-access response from ${checkUrl}: HTTP ${checkResp.status}`
      );
    }
  } catch (err) {
    console.warn(
      `[accessGuard] Failed to reach ${checkUrl} (failing closed):`,
      err?.cause?.message || err?.message || err
    );
  }

  const rawHeaderPin = req.headers['x-access-pin'];
  let pin = typeof rawHeaderPin === 'string' ? rawHeaderPin.trim() : '';

  // Allow ?accessPin=<pin> ONLY on GET /api/media/:id/(stream|thumbnail|download) browser media tags
  if (
    !pin &&
    req.method === 'GET' &&
    req.baseUrl === '/api/media' &&
    /^\/[^/]+\/(stream|thumbnail|download)$/.test(req.path) &&
    typeof req.query.accessPin === 'string'
  ) {
    pin = req.query.accessPin.trim();
  }

  if (!pin) {
    return res.status(403).json({
      error: 'Access locked. Valid x-access-pin header is required.',
      code: 'PIN_REQUIRED',
    });
  }

  try {
    const verifyResp = await fetchUncached(`${env.accessControlUrl}/api/verify-pin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        appId: env.appId,
        pin,
      }),
    });

    const verifyData = await verifyResp.json().catch(() => null);
    if (verifyResp.ok && verifyData?.valid === true) {
      return next();
    }

    return res.status(403).json({
      error: 'Invalid access PIN.',
      code: 'PIN_REQUIRED',
    });
  } catch (err) {
    console.warn(
      '[accessGuard] PIN verification request failed:',
      err?.cause?.message || err?.message || err
    );
    return res.status(403).json({
      error: 'Failed to verify access PIN.',
      code: 'PIN_REQUIRED',
    });
  }
}
