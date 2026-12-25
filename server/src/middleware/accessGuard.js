import { env } from '../config/env.js';

/**
 * Server-side AP Master Vault access guard middleware.
 * Calls GET <ACCESS_CONTROL_URL>/api/check-access?app=<APP_ID> uncached.
 * If { isLocked: false }, allows the request through.
 * If { isLocked: true } or the check fails (fail closed), verifies the `x-access-pin`
 * header via POST <ACCESS_CONTROL_URL>/api/verify-pin and returns 403 if missing/invalid.
 */
export async function requireAccessGuard(req, res, next) {
  try {
    const checkUrl = `${env.accessControlUrl}/api/check-access?app=${encodeURIComponent(env.appId)}`;
    const checkResp = await fetch(checkUrl, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    });

    if (checkResp.ok) {
      const checkData = await checkResp.json().catch(() => null);
      if (checkData && checkData.isLocked === false) {
        return next();
      }
    }
  } catch {
    // Fail closed on network/timeout errors and require PIN verification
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
    const verifyResp = await fetch(`${env.accessControlUrl}/api/verify-pin`, {
      method: 'POST',
      cache: 'no-store',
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
  } catch {
    return res.status(403).json({
      error: 'Failed to verify access PIN.',
      code: 'PIN_REQUIRED',
    });
  }
}

