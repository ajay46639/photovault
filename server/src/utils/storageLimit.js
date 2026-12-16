const DEFAULT_TOTAL_BYTES = 15 * 1024 ** 3; // 15 GB fallback when total_bytes is missing
const MAX_SAFETY_BUFFER_BYTES = 500 * 1024 * 1024; // 500 MB cap

/**
 * Returns the maximum usable byte threshold for an account:
 * total_bytes minus a 5% safety buffer (capped at 500 MB).
 */
export function getEffectiveLimitBytes(account) {
  const rawTotal = Number(account?.total_bytes);
  const totalBytes = Number.isFinite(rawTotal) && rawTotal > 0 ? rawTotal : DEFAULT_TOTAL_BYTES;
  const safetyBuffer = Math.min(MAX_SAFETY_BUFFER_BYTES, Math.floor(totalBytes * 0.05));
  return Math.max(0, totalBytes - safetyBuffer);
}

/**
 * Checks whether an account can hold an incoming file without crossing its effective limit.
 */
export function canFitFile(account, incomingFileSizeBytes) {
  const used = Number(account?.used_bytes || 0);
  const incoming = Number(incomingFileSizeBytes || 0);
  return used + incoming <= getEffectiveLimitBytes(account);
}

/**
 * Selects the user's active account if it can fit the file, otherwise rolls over
 * to the first account (ordered by id ASC) that has enough free space.
 */
export function selectTargetAccount(accounts, incomingFileSizeBytes) {
  if (!Array.isArray(accounts) || accounts.length === 0) {
    throw new Error('No Google accounts linked yet. Link at least one account in Storage Hub.');
  }

  const ordered = [...accounts].sort((a, b) => Number(a.id) - Number(b.id));
  const active = ordered.find((a) => Boolean(a.is_active_target ?? a.is_active)) || ordered[0];

  if (canFitFile(active, incomingFileSizeBytes)) {
    return active;
  }

  for (const candidate of ordered) {
    if (Number(candidate.id) === Number(active.id)) continue;
    if (canFitFile(candidate, incomingFileSizeBytes)) {
      return candidate;
    }
  }

  throw new Error('Not enough free space across your linked vaults for this file.');
}

