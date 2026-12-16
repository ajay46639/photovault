import React, { useEffect, useRef, useState } from 'react';
import {
  UploadCloud,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Images,
  Loader2,
} from 'lucide-react';
import {
  createPickerSession,
  importPickerSession,
  pollPickerSession,
  uploadMediaFiles,
} from '../lib/api.js';

export default function SmartSyncView({ accounts, stats, onUploadComplete }) {
  const [uploading, setUploading] = useState(false);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');

  // Google Photos Picker state
  const [pickerAccountId, setPickerAccountId] = useState('');
  const [pickerStatus, setPickerStatus] = useState(''); // '', 'waiting', 'importing'
  const pollTimerRef = useRef(null);

  const activeAc = accounts.find((a) => a.is_active_target) || accounts[0];

  useEffect(() => {
    if (!pickerAccountId && accounts.length > 0) {
      setPickerAccountId(String(accounts[0].id));
    }
  }, [accounts, pickerAccountId]);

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
      setError('Link at least one Google account in 60 GB Hub first.');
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
    <div className="space-y-6">
      {/* Stats Strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
          <p className="text-xs text-zinc-400">Core Unique Files Indexed</p>
          <p className="mt-1 text-2xl font-bold text-white">{stats?.totalUniqueFiles ?? 0}</p>
        </div>
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
          <p className="text-xs text-zinc-400">SHA-256 Guard Status</p>
          <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-emerald-400">
            <ShieldCheck className="h-4 w-4" /> Active Across {accounts.length} Accounts
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
          <p className="text-xs text-zinc-400">Current Upload Destination</p>
          <p className="mt-1 truncate text-sm font-semibold text-white">
            {activeAc ? `Ac #${activeAc.id} (${activeAc.email})` : 'None linked'}
          </p>
        </div>
      </div>

      {/* Upgrade 2: Google Photos Picker Card */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-xl">
            <div className="flex items-center gap-2">
              <Images className="h-4 w-4 text-white" />
              <h3 className="text-sm font-semibold text-white">
                Import Directly from Google Photos (Picker API)
              </h3>
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              Pick photos or videos directly from any linked Gmail account&apos;s Google Photos library. Selected items are downloaded, SHA-256 deduplicated, and saved to your active Google Drive Vault.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={pickerAccountId}
              onChange={(e) => setPickerAccountId(e.target.value)}
              disabled={pickerStatus !== '' || accounts.length === 0}
              className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-200 outline-none focus:border-white"
            >
              {accounts.map((ac) => (
                <option key={ac.id} value={ac.id}>
                  Ac #{ac.id}: {ac.email}
                </option>
              ))}
            </select>

            {pickerStatus === '' ? (
              <button
                onClick={handleOpenGooglePhotosPicker}
                disabled={accounts.length === 0}
                className="flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-zinc-200 disabled:opacity-50"
              >
                <Images className="h-3.5 w-3.5" />
                Open Google Photos Picker
              </button>
            ) : (
              <button
                onClick={handleCancelPicker}
                className="flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2 text-xs font-medium text-zinc-200 hover:border-zinc-500"
              >
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {pickerStatus === 'waiting'
                  ? 'Waiting for selection in popup... (Cancel)'
                  : 'Downloading & Deduplicating...'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Local Batch Upload Zone */}
      <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-zinc-700 bg-zinc-900/40 p-10 text-center transition hover:border-white hover:bg-zinc-900/80">
        <UploadCloud className="h-10 w-10 text-zinc-300" />
        <h3 className="mt-3 text-sm font-semibold text-white">
          {uploading
            ? 'Hashing with SHA-256 & Syncing to Google Drive...'
            : 'Select Any Local Files to Sync & Deduplicate'}
        </h3>
        <p className="mt-1 max-w-md text-xs text-zinc-400">
          Supports photos, videos, PDFs, ZIPs, APKs, documents, and any other file type. For bulk Takeout folders, run{' '}
          <code className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-200">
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
        <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {report && (
        <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            <span>Sync Batch Complete</span>
          </div>
          <p className="text-xs text-zinc-300">
            Uploaded <strong>{report.uploaded?.length || 0}</strong> new unique files • Skipped{' '}
            <strong className="text-amber-300">{report.skippedDuplicates?.length || 0}</strong> duplicates
            {report.errors?.length ? ` • ${report.errors.length} failed` : ''}.
          </p>
          {report.skippedDuplicates?.length > 0 && (
            <ul className="space-y-1 rounded-xl bg-zinc-950 p-3 text-xs text-zinc-400">
              {report.skippedDuplicates.map((d, idx) => (
                <li key={idx}>
                  Skipped <span className="text-zinc-200">{d.filename}</span> — already backed up in Account #{d.existingAccountId}
                </li>
              ))}
            </ul>
          )}
          {report.errors?.length > 0 && (
            <ul className="space-y-1 rounded-xl bg-red-950/40 p-3 text-xs text-red-300">
              {report.errors.map((e, idx) => (
                <li key={idx}>
                  Failed <span className="font-medium">{e.filename}</span>: {e.error}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
