export const VAULT_PALETTE = [
  {
    name: 'indigo',
    dot: 'bg-indigo-500',
    bar: 'bg-gradient-to-r from-indigo-500 to-violet-500',
    badge: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30',
    solidBadge: 'bg-indigo-600/90 text-white border-indigo-400/40',
    pillActive: 'bg-indigo-600 text-white border-indigo-600 shadow-sm shadow-indigo-500/25 dark:bg-indigo-500 dark:border-indigo-500',
    cardAccent: 'border-indigo-300/80 dark:border-indigo-500/40',
    softBg: 'bg-indigo-50/70 dark:bg-indigo-500/10',
  },
  {
    name: 'emerald',
    dot: 'bg-emerald-500',
    bar: 'bg-gradient-to-r from-emerald-500 to-teal-500',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
    solidBadge: 'bg-emerald-600/90 text-white border-emerald-400/40',
    pillActive: 'bg-emerald-600 text-white border-emerald-600 shadow-sm shadow-emerald-500/25 dark:bg-emerald-500 dark:border-emerald-500',
    cardAccent: 'border-emerald-300/80 dark:border-emerald-500/40',
    softBg: 'bg-emerald-50/70 dark:bg-emerald-500/10',
  },
  {
    name: 'amber',
    dot: 'bg-amber-500',
    bar: 'bg-gradient-to-r from-amber-500 to-orange-500',
    badge: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
    solidBadge: 'bg-amber-600/90 text-white border-amber-400/40',
    pillActive: 'bg-amber-500 text-white border-amber-500 shadow-sm shadow-amber-500/25',
    cardAccent: 'border-amber-300/80 dark:border-amber-500/40',
    softBg: 'bg-amber-50/70 dark:bg-amber-500/10',
  },
  {
    name: 'rose',
    dot: 'bg-rose-500',
    bar: 'bg-gradient-to-r from-rose-500 to-pink-500',
    badge: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
    solidBadge: 'bg-rose-600/90 text-white border-rose-400/40',
    pillActive: 'bg-rose-600 text-white border-rose-600 shadow-sm shadow-rose-500/25 dark:bg-rose-500 dark:border-rose-500',
    cardAccent: 'border-rose-300/80 dark:border-rose-500/40',
    softBg: 'bg-rose-50/70 dark:bg-rose-500/10',
  },
  {
    name: 'cyan',
    dot: 'bg-cyan-500',
    bar: 'bg-gradient-to-r from-cyan-500 to-sky-500',
    badge: 'bg-cyan-50 text-cyan-800 border-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/30',
    solidBadge: 'bg-cyan-600/90 text-white border-cyan-400/40',
    pillActive: 'bg-cyan-600 text-white border-cyan-600 shadow-sm shadow-cyan-500/25 dark:bg-cyan-500 dark:border-cyan-500',
    cardAccent: 'border-cyan-300/80 dark:border-cyan-500/40',
    softBg: 'bg-cyan-50/70 dark:bg-cyan-500/10',
  },
  {
    name: 'violet',
    dot: 'bg-violet-500',
    bar: 'bg-gradient-to-r from-violet-500 to-fuchsia-500',
    badge: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30',
    solidBadge: 'bg-violet-600/90 text-white border-violet-400/40',
    pillActive: 'bg-violet-600 text-white border-violet-600 shadow-sm shadow-violet-500/25 dark:bg-violet-500 dark:border-violet-500',
    cardAccent: 'border-violet-300/80 dark:border-violet-500/40',
    softBg: 'bg-violet-50/70 dark:bg-violet-500/10',
  },
];

/**
 * Sorts a user's accounts by database id ASC and assigns per-user display indices
 * (Vault 1, Vault 2, ...) and consistent vibrant colors.
 */
export function buildVaultMap(accounts = []) {
  const sorted = [...accounts].sort((a, b) => Number(a.id) - Number(b.id));
  const vaultById = new Map();

  const vaults = sorted.map((ac, idx) => {
    const vaultNumber = idx + 1;
    const shortEmail = (ac.email || '').split('@')[0] || `account${vaultNumber}`;
    const label = `Vault ${vaultNumber}`;
    const color = VAULT_PALETTE[idx % VAULT_PALETTE.length];
    const entry = {
      ...ac,
      vaultNumber,
      label,
      shortEmail,
      displayName: `${label} · ${shortEmail}`,
      color,
    };
    vaultById.set(Number(ac.id), entry);
    return entry;
  });

  return { vaults, vaultById };
}

export function getEffectiveLimitBytes(account) {
  const rawTotal = Number(account?.total_bytes);
  const totalBytes = Number.isFinite(rawTotal) && rawTotal > 0 ? rawTotal : 15 * 1024 ** 3;
  const safetyBuffer = Math.min(500 * 1024 * 1024, Math.floor(totalBytes * 0.05));
  return Math.max(0, totalBytes - safetyBuffer);
}

export function formatStorageBytes(bytes, decimals = 1) {
  const num = Number(bytes || 0);
  if (num < 1024 ** 2) return `${(num / 1024).toFixed(0)} KB`;
  if (num < 1024 ** 3) return `${(num / 1024 ** 2).toFixed(decimals)} MB`;
  if (num < 1024 ** 4) return `${(num / 1024 ** 3).toFixed(decimals)} GB`;
  return `${(num / 1024 ** 4).toFixed(decimals)} TB`;
}

