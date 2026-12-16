import React, { useState } from 'react';
import { Plus, RefreshCw, CheckCircle2, AlertCircle, ScanSearch, Loader2 } from 'lucide-react';
import { getGoogleAuthUrl, scanDriveMedia } from '../lib/api.js';

export default function StorageHub({
  accounts,
  mode,
  onSetActive,
  onRefreshQuotas,
  onScanComplete,
}) {
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState(null);

  const totalUsed = accounts.reduce((sum, a) => sum + Number(a.used_bytes || 0), 0);
  const totalCap = accounts.reduce((sum, a) => sum + Number(a.total_bytes || 16106127360), 0);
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

  return (
    <div className="space-y-6">
      {/* Combined 60GB Overview Card */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-wider text-zinc-400">Combined Drive Vault Pool</p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-3xl font-bold text-white">
                {(totalUsed / 1024 ** 3).toFixed(2)} GB
              </span>
              <span className="text-sm text-zinc-400">
                of {(totalCap / 1024 ** 3).toFixed(0)} GB total ({pct.toFixed(1)}%)
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleRefresh}
              disabled={refreshing || scanning}
              className="flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-zinc-500 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Sync Quotas
            </button>
            <button
              onClick={handleScanDrive}
              disabled={scanning || refreshing || accounts.length === 0}
              className="flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-zinc-500 disabled:opacity-50"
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
              className="flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-zinc-200"
            >
              <Plus className="h-4 w-4" />
              Link Google Account (+15 GB)
            </button>
          </div>
        </div>

        <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-zinc-800">
          <div
            className="h-full rounded-full bg-white transition-all duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>

        <p className="mt-3 text-xs text-zinc-400">
          Sequential Rollover Rule: Uploads go to the active backup target below. Once it hits 14.5 GB, new uploads automatically roll over to the next account with free space.
        </p>

        {scanResult && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              Drive scan complete ({scanResult.totalScanned ?? 0} found):{' '}
              <strong>{scanResult.newlyIndexed ?? 0}</strong> existing photos/videos indexed •{' '}
              <strong>{scanResult.duplicatesSkipped ?? 0}</strong> cross-account duplicates skipped.
            </span>
          </div>
        )}

        {error && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Individual Gmail Vault Cards */}
      <div className="grid gap-4 md:grid-cols-2">
        {accounts.map((ac) => {
          const usedGb = Number(ac.used_bytes || 0) / 1024 ** 3;
          const capGb = Number(ac.total_bytes || 16106127360) / 1024 ** 3;
          const acPct = Math.min(100, (usedGb / capGb) * 100);

          return (
            <div
              key={ac.id}
              className={`rounded-2xl border p-5 transition ${
                ac.is_active_target
                  ? 'border-emerald-500/50 bg-zinc-900'
                  : 'border-zinc-800 bg-zinc-900/50'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-white">Account #{ac.id}</span>
                    {ac.is_active_target && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" /> Active Backup Target
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-zinc-400">{ac.email}</p>
                </div>

                {!ac.is_active_target && (
                  <button
                    onClick={() => handleSetActive(ac.id)}
                    className="rounded-lg border border-zinc-700 px-2.5 py-1 text-xs font-medium text-zinc-300 hover:border-white hover:text-white"
                  >
                    Set Target
                  </button>
                )}
              </div>

              <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className={`h-full rounded-full ${
                    acPct > 90 ? 'bg-rose-400' : 'bg-zinc-200'
                  }`}
                  style={{ width: `${acPct}%` }}
                />
              </div>

              <div className="mt-2 flex justify-between text-xs text-zinc-400">
                <span>{usedGb.toFixed(2)} GB / {capGb.toFixed(0)} GB</span>
                <span>{(capGb - usedGb).toFixed(2)} GB free</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
