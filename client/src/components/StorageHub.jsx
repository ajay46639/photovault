import React, { useState } from 'react';
import {
  Plus,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ScanSearch,
  Loader2,
  HardDrive,
} from 'lucide-react';
import { getGoogleAuthUrl, scanDriveMedia } from '../lib/api.js';
import { formatStorageBytes, getEffectiveLimitBytes } from '../lib/vaults.js';

export default function StorageHub({
  vaults,
  loading,
  onSetActive,
  onRefreshQuotas,
  onScanComplete,
}) {
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState(null);

  const totalUsed = vaults.reduce((sum, a) => sum + Number(a.used_bytes || 0), 0);
  const totalCap = vaults.reduce((sum, a) => sum + Number(a.total_bytes || 16106127360), 0);
  const pct = totalCap > 0 ? Math.min(100, (totalUsed / totalCap) * 100) : 0;

  async function handleLinkAccount() {
    setError('');
    try {
      const url = await getGoogleAuthUrl();
      window.location.href = url;
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleRefresh() {
    setError('');
    setRefreshing(true);
    try {
      await onRefreshQuotas();
    } catch (err) {
      setError(err.message || 'Failed to sync quotas');
    } finally {
      setRefreshing(false);
    }
  }

  async function handleScanDrive() {
    setError('');
    setScanResult(null);
    setScanning(true);
    try {
      const summary = await scanDriveMedia();
      setScanResult(summary);
      if (onScanComplete) {
        await onScanComplete();
      }
    } catch (err) {
      setError(err.message || 'Failed to scan Google Drive media');
    } finally {
      setScanning(false);
    }
  }

  async function handleSetActive(id) {
    setError('');
    try {
      await onSetActive(id);
    } catch (err) {
      setError(err.message || 'Failed to set active target');
    }
  }

  if (loading && vaults.length === 0) {
    return (
      <div className="space-y-6">
        <div className="h-44 rounded-3xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="pv-skeleton h-4 w-40 rounded-lg" />
          <div className="pv-skeleton mt-3 h-8 w-64 rounded-lg" />
          <div className="pv-skeleton mt-6 h-3 w-full rounded-full" />
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2].map((idx) => (
            <div
              key={idx}
              className="h-36 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="pv-skeleton h-4 w-32 rounded-lg" />
              <div className="pv-skeleton mt-2 h-3 w-48 rounded-lg" />
              <div className="pv-skeleton mt-6 h-2.5 w-full rounded-full" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="animate-fade-in space-y-6">
      {/* Pooled Storage Overview Card */}
      <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900/80">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                <HardDrive className="h-4 w-4" />
              </span>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Storage Hub • Pooled Cloud Drive
              </p>
            </div>
            <div className="mt-2 flex flex-wrap items-baseline gap-2">
              <span className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                {formatStorageBytes(totalUsed, 2)}
              </span>
              <span className="text-sm text-slate-500 dark:text-slate-400">
                of {formatStorageBytes(totalCap, 1)} across {vaults.length}{' '}
                {vaults.length === 1 ? 'vault' : 'vaults'} ({pct.toFixed(1)}%)
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleRefresh}
              disabled={refreshing || scanning}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-white active:scale-95 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:border-slate-600"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Sync Quotas
            </button>

            <button
              onClick={handleScanDrive}
              disabled={scanning || refreshing || vaults.length === 0}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 active:scale-95 disabled:opacity-50 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
            >
              {scanning ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ScanSearch className="h-3.5 w-3.5" />
              )}
              {scanning ? 'Scanning Drive...' : 'Scan Existing Drive Media'}
            </button>

            <button
              onClick={handleLinkAccount}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-indigo-500/20 transition hover:from-indigo-500 hover:to-violet-500 active:scale-95"
            >
              <Plus className="h-4 w-4" />
              Link Google Account (+15 GB)
            </button>
          </div>
        </div>

        <div className="mt-5 h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-violet-500 to-emerald-500 transition-all duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>

        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
          Dynamic Rollover Rule: Uploads go to your active backup target below. When an account reaches its dynamic safety threshold (5% buffer, capped at 500 MB), new uploads automatically roll over to the next vault with free space.
        </p>

        {scanResult && (
          <div className="animate-fade-in mt-4 flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              Drive scan complete ({scanResult.totalScanned ?? 0} found):{' '}
              <strong>{scanResult.newlyIndexed ?? 0}</strong> existing files indexed •{' '}
              <strong>{scanResult.duplicatesSkipped ?? 0}</strong> cross-vault duplicates skipped.
            </span>
          </div>
        )}

        {error && (
          <div className="animate-fade-in mt-4 flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Individual Linked Vault Cards */}
      {vaults.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white/70 p-10 text-center dark:border-slate-800 dark:bg-slate-900/40">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No Google Drive vaults linked yet.
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Click <strong>Link Google Account (+15 GB)</strong> above to connect your first Drive account.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {vaults.map((vault) => {
            const usedBytes = Number(vault.used_bytes || 0);
            const totalBytes = Number(vault.total_bytes || 15 * 1024 ** 3);
            const freeBytes = Math.max(0, totalBytes - usedBytes);
            const effectiveLimitBytes = getEffectiveLimitBytes(vault);
            const acPct = totalBytes > 0 ? Math.min(100, (usedBytes / totalBytes) * 100) : 0;

            return (
              <div
                key={vault.id}
                className={`rounded-2xl border bg-white p-5 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md dark:bg-slate-900/80 ${
                  vault.is_active_target
                    ? `${vault.color.cardAccent} ring-1 ring-indigo-500/15`
                    : 'border-slate-200/90 dark:border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${vault.color.badge}`}
                      >
                        <span className={`h-2 w-2 rounded-full ${vault.color.dot}`} />
                        {vault.label}
                      </span>
                      <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {vault.shortEmail}
                      </span>
                      {vault.is_active_target && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30">
                          <CheckCircle2 className="h-3 w-3" /> Active Target
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 truncate text-xs text-slate-500 dark:text-slate-400">
                      {vault.email}
                    </p>
                  </div>

                  {!vault.is_active_target && (
                    <button
                      onClick={() => handleSetActive(vault.id)}
                      className="min-h-[38px] shrink-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-indigo-300 hover:bg-white hover:text-indigo-600 active:scale-95 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:border-indigo-500/50 dark:hover:text-indigo-300"
                    >
                      Set Target
                    </button>
                  )}
                </div>

                <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      acPct > 90 ? 'bg-rose-500' : vault.color.bar
                    }`}
                    style={{ width: `${acPct}%` }}
                  />
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span>
                    {formatStorageBytes(usedBytes, 1)} / {formatStorageBytes(totalBytes, 1)}
                  </span>
                  <span>
                    {formatStorageBytes(freeBytes, 1)} free • Rollover at{' '}
                    {formatStorageBytes(effectiveLimitBytes, 1)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
