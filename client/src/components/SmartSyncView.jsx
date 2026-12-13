import React, { useState } from 'react';
import { UploadCloud, ShieldCheck, CheckCircle2, AlertTriangle } from 'lucide-react';
import { uploadMediaFiles } from '../lib/api.js';

export default function SmartSyncView({ accounts, stats, onUploadComplete }) {
  const [uploading, setUploading] = useState(false);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');

  const activeAc = accounts.find((a) => a.is_active_target) || accounts[0];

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

      {/* Deduplicated Upload Zone */}
      <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-zinc-700 bg-zinc-900/40 p-10 text-center transition hover:border-white hover:bg-zinc-900/80">
        <UploadCloud className="h-10 w-10 text-zinc-300" />
        <h3 className="mt-3 text-sm font-semibold text-white">
          {uploading
            ? 'Hashing with SHA-256 & Syncing to Google Drive...'
            : 'Select Photos or Videos to Sync & Deduplicate'}
        </h3>
        <p className="mt-1 max-w-md text-xs text-zinc-400">
          Every file is hashed before upload. If its SHA-256 already exists in Account #1–#{accounts.length}, it is skipped automatically so you never waste storage.
        </p>
        <input
          type="file"
          multiple
          accept="image/*,video/*"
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
            <strong className="text-amber-300">{report.skippedDuplicates?.length || 0}</strong> duplicates.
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
        </div>
      )}
    </div>
  );
}
