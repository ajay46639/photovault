import React, { useEffect, useRef, useState } from 'react';
import {
  UploadCloud,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Images,
  Loader2,
  Sparkles,
} from 'lucide-react';
import {
  createPickerSession,
  importPickerSession,
  pollPickerSession,
  uploadMediaFiles,
} from '../lib/api.js';

export default function SmartSyncView({ vaults, vaultById, stats, onUploadComplete }) {
  const [uploading, setUploading] = useState(false);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');

  // Google Photos Picker state
  const [pickerAccountId, setPickerAccountId] = useState('');
  const [pickerStatus, setPickerStatus] = useState(''); // '', 'waiting', 'importing'
  const pollTimerRef = useRef(null);

  const activeVault = vaults.find((a) => a.is_active_target) || vaults[0];

  useEffect(() => {
    if (!pickerAccountId && vaults.length > 0) {
      setPickerAccountId(String(vaults[0].id));
    }
  }, [vaults, pickerAccountId]);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, []);

  async function handleFileSelect(e) {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setUploading(true);
    setError('');
    setReport(null);
    try {
      const res = await uploadMediaFiles(files);
      setReport(res);
      await onUploadComplete();
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleOpenGooglePhotosPicker() {
    if (!pickerAccountId) {
      setError('Link at least one Google account in Storage Hub first.');
      return;
    }

    setError('');
    setReport(null);
    setPickerStatus('waiting');

    try {
      const session = await createPickerSession(Number(pickerAccountId));
      window.open(session.pickerUri, 'GooglePhotosPicker', 'width=960,height=720');

      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      pollTimerRef.current = setInterval(async () => {
        try {
          const status = await pollPickerSession(Number(pickerAccountId), session.sessionId);
          if (status.mediaItemsSet) {
            clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
            setPickerStatus('importing');

            const importRes = await importPickerSession(Number(pickerAccountId), session.sessionId);
            setReport(importRes);
            await onUploadComplete();
            setPickerStatus('');
          }
        } catch (pollErr) {
          clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
          setPickerStatus('');
          setError(pollErr.message);
        }
      }, 2500);
    } catch (err) {
      setPickerStatus('');
      setError(err.message);
    }
  }

  function handleCancelPicker() {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    setPickerStatus('');
  }

  return (
    <div className="animate-fade-in space-y-6">
      {/* Stats Strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Unique Files Indexed
          </p>
          <p className="mt-1.5 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {stats?.totalUniqueFiles ?? 0}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            SHA-256 Guard Status
          </p>
          <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            Active Across {vaults.length} {vaults.length === 1 ? 'Vault' : 'Vaults'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Current Upload Destination
          </p>
          {activeVault ? (
            <div className="mt-2 flex items-center gap-2">
              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${activeVault.color.badge}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${activeVault.color.dot}`} />
                {activeVault.label}
              </span>
              <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                {activeVault.shortEmail}
              </span>
            </div>
          ) : (
            <p className="mt-2 text-sm font-semibold text-slate-500 dark:text-slate-400">
              No vault linked yet
            </p>
          )}
        </div>
      </div>

      {/* Google Photos Picker Card */}
      <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900/80">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="max-w-xl">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400">
                <Images className="h-4 w-4" />
              </span>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Import Directly from Google Photos
              </h3>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Pick photos or videos directly from any linked Google Photos library. Selected items are downloaded, SHA-256 deduplicated, and saved into your active vault.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={pickerAccountId}
              onChange={(e) => setPickerAccountId(e.target.value)}
              disabled={pickerStatus !== '' || vaults.length === 0}
              className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              {vaults.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}: {v.shortEmail}
                </option>
              ))}
            </select>

            {pickerStatus === '' ? (
              <button
                onClick={handleOpenGooglePhotosPicker}
                disabled={vaults.length === 0}
                className="flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-indigo-500/20 transition hover:from-indigo-500 hover:to-violet-500 active:scale-95 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Open Google Photos Picker
              </button>
            ) : (
              <button
                onClick={handleCancelPicker}
                className="flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-slate-300 active:scale-95 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-500" />
                {pickerStatus === 'waiting'
                  ? 'Waiting for selection... (Cancel)'
                  : 'Downloading & Deduplicating...'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Local Batch Upload Zone */}
      <label className="group flex cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed border-slate-300 bg-white/80 p-8 text-center transition duration-200 hover:border-indigo-500 hover:bg-indigo-50/40 sm:p-12 dark:border-slate-700 dark:bg-slate-900/50 dark:hover:border-indigo-500 dark:hover:bg-indigo-500/5">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 transition duration-200 group-hover:scale-105 dark:bg-indigo-500/15 dark:text-indigo-400">
          {uploading ? (
            <Loader2 className="h-7 w-7 animate-spin" />
          ) : (
            <UploadCloud className="h-7 w-7" />
          )}
        </div>
        <h3 className="mt-4 text-sm font-bold text-slate-900 dark:text-white">
          {uploading
            ? 'Hashing with SHA-256 & Syncing to Google Drive...'
            : 'Select Any Local Files to Sync & Deduplicate'}
        </h3>
        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          Supports photos, videos, PDFs, ZIPs, APKs, documents, and any other file type. For bulk Takeout folders, run{' '}
          <code className="rounded-md bg-slate-100 px-1.5 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            node scripts/bulk-takeout-upload.mjs &quot;D:\Takeout\Google Photos&quot;
          </code>{' '}
          in your terminal.
        </p>
        <input
          type="file"
          multiple
          disabled={uploading}
          onChange={handleFileSelect}
          className="hidden"
        />
      </label>

      {error && (
        <div className="animate-fade-in flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {report && (
        <div className="animate-modal-pop space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            <span>Sync Batch Complete</span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Uploaded <strong>{report.uploaded?.length || 0}</strong> new unique files • Skipped{' '}
            <strong className="text-amber-600 dark:text-amber-300">
              {report.skippedDuplicates?.length || 0}
            </strong>{' '}
            duplicates
            {report.errors?.length ? ` • ${report.errors.length} failed` : ''}.
          </p>
          {report.skippedDuplicates?.length > 0 && (
            <ul className="space-y-1.5 rounded-2xl bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-950 dark:text-slate-400">
              {report.skippedDuplicates.map((d, idx) => {
                const dupVault = vaultById?.get(Number(d.existingAccountId));
                return (
                  <li key={idx}>
                    Skipped <span className="font-semibold text-slate-800 dark:text-slate-200">{d.filename}</span> — already backed up in{' '}
                    <span className="font-medium">{dupVault ? dupVault.label : 'another vault'}</span>
                  </li>
                );
              })}
            </ul>
          )}
          {report.errors?.length > 0 && (
            <ul className="space-y-1 rounded-2xl bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
              {report.errors.map((e, idx) => (
                <li key={idx}>
                  Failed <span className="font-semibold">{e.filename}</span>: {e.error}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
