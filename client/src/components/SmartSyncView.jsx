import React, { useEffect, useRef, useState } from 'react';
import {
  UploadCloud,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Images,
  Loader2,
  Sparkles,
  FolderUp,
  Pause,
  Play,
  XCircle,
  RotateCcw,
} from 'lucide-react';
import {
  createPickerSession,
  importPickerSession,
  pollPickerSession,
} from '../lib/api.js';
import { uploadFileDirectToDrive } from '../lib/directUpload.js';
import CustomSelect from './CustomSelect.jsx';

const CONCURRENCY = 2;

export default function SmartSyncView({ vaults, vaultById, stats, onUploadComplete }) {
  const [error, setError] = useState('');
  const [pickerReport, setPickerReport] = useState(null);

  // Direct Bulk Queue State
  const [ignoreJson, setIgnoreJson] = useState(true);
  const [queueState, setQueueState] = useState('idle'); // 'idle' | 'running' | 'paused' | 'done' | 'cancelled'
  const [totalQueued, setTotalQueued] = useState(0);
  const [processedCount, setProcessedCount] = useState(0);
  const [uploadedItems, setUploadedItems] = useState([]);
  const [skippedDuplicates, setSkippedDuplicates] = useState([]);
  const [failedItems, setFailedItems] = useState([]);
  const [ignoredJsonCount, setIgnoredJsonCount] = useState(0);
  const [activeSlots, setActiveSlots] = useState({}); // { [workerId]: { filename, pct } }

  const queueRef = useRef([]);
  const pausedRef = useRef(false);
  const cancelledRef = useRef(false);
  const runningWorkersRef = useRef(0);
  const workerSeqRef = useRef(0);
  const abortControllersRef = useRef(new Set());
  const folderInputRef = useRef(null);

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
      cancelledRef.current = true;
      for (const ctrl of abortControllersRef.current) {
        ctrl.abort();
      }
    };
  }, []);

  async function finalizeQueueRun() {
    if (runningWorkersRef.current > 0) return;
    setActiveSlots({});
    setQueueState((prev) => {
      if (prev === 'cancelled') return 'cancelled';
      return 'done';
    });
    try {
      await onUploadComplete();
    } catch {
      // App.jsx surfaces connection errors
    }
  }

  async function runWorker(workerId) {
    runningWorkersRef.current += 1;
    try {
      while (!cancelledRef.current && !pausedRef.current) {
        const nextFile = queueRef.current.shift();
        if (!nextFile) break;

        const ctrl = new AbortController();
        abortControllersRef.current.add(ctrl);
        setActiveSlots((prev) => ({
          ...prev,
          [workerId]: { filename: nextFile.name, pct: 0 },
        }));

        try {
          const result = await uploadFileDirectToDrive(nextFile, {
            signal: ctrl.signal,
            onProgress: (pct) => {
              setActiveSlots((prev) => ({
                ...prev,
                [workerId]: { filename: nextFile.name, pct },
              }));
            },
          });

          if (result.status === 'duplicate') {
            setSkippedDuplicates((prev) => [
              ...prev,
              {
                filename: nextFile.name,
                sha256: result.sha256,
                existingAccountId: result.existingAccountId,
              },
            ]);
          } else if (result.status === 'uploaded') {
            setUploadedItems((prev) => [...prev, result.item]);
          }
          setProcessedCount((c) => c + 1);
        } catch (err) {
          if (err.name === 'AbortError' || cancelledRef.current) {
            break;
          }
          setFailedItems((prev) => [
            ...prev,
            {
              file: nextFile,
              filename: nextFile.name,
              error: err.message || 'Upload failed',
            },
          ]);
          setProcessedCount((c) => c + 1);
        } finally {
          abortControllersRef.current.delete(ctrl);
        }
      }
    } finally {
      runningWorkersRef.current -= 1;
      setActiveSlots((prev) => {
        const copy = { ...prev };
        delete copy[workerId];
        return copy;
      });
      if (!pausedRef.current && runningWorkersRef.current === 0) {
        if (queueRef.current.length === 0 || cancelledRef.current) {
          finalizeQueueRun();
        }
      }
    }
  }

  function startWorkers() {
    pausedRef.current = false;
    cancelledRef.current = false;
    setQueueState('running');
    const needed = Math.min(CONCURRENCY, Math.max(1, queueRef.current.length));
    for (let i = runningWorkersRef.current; i < needed; i += 1) {
      workerSeqRef.current += 1;
      runWorker(workerSeqRef.current);
    }
  }

  function enqueueFiles(fileList, { resetExisting = true } = {}) {
    const rawFiles = Array.from(fileList || []);
    if (rawFiles.length === 0) return;

    let filtered = rawFiles;
    let skippedJson = 0;
    if (ignoreJson) {
      filtered = rawFiles.filter((f) => {
        const isJson = f.name.toLowerCase().endsWith('.json');
        if (isJson) skippedJson += 1;
        return !isJson;
      });
    }

    setError('');
    setPickerReport(null);

    if (filtered.length === 0) {
      setError(
        skippedJson > 0
          ? `All ${skippedJson} selected files were .json metadata files and were ignored.`
          : 'No files selected.'
      );
      return;
    }

    if (resetExisting) {
      queueRef.current = [...filtered];
      setTotalQueued(filtered.length);
      setProcessedCount(0);
      setUploadedItems([]);
      setSkippedDuplicates([]);
      setFailedItems([]);
      setIgnoredJsonCount(skippedJson);
    } else {
      queueRef.current = [...queueRef.current, ...filtered];
      setTotalQueued((prev) => prev + filtered.length);
      setIgnoredJsonCount((prev) => prev + skippedJson);
    }

    startWorkers();
  }

  function handleFileInputChange(e) {
    const files = e.target.files;
    if (files && files.length > 0) {
      enqueueFiles(files, { resetExisting: queueState !== 'running' && queueState !== 'paused' });
    }
    e.target.value = '';
  }

  function handlePauseQueue() {
    pausedRef.current = true;
    setQueueState('paused');
  }

  function handleResumeQueue() {
    if (queueRef.current.length === 0) {
      finalizeQueueRun();
      return;
    }
    startWorkers();
  }

  function handleCancelQueue() {
    cancelledRef.current = true;
    pausedRef.current = false;
    queueRef.current = [];
    for (const ctrl of abortControllersRef.current) {
      ctrl.abort();
    }
    setQueueState('cancelled');
    setActiveSlots({});
    if (uploadedItems.length > 0) {
      onUploadComplete().catch(() => {});
    }
  }

  function handleRetryFailed() {
    if (failedItems.length === 0) return;
    const retryFiles = failedItems.map((f) => f.file).filter(Boolean);
    if (retryFiles.length === 0) return;
    setFailedItems([]);
    setProcessedCount((prev) => Math.max(0, prev - retryFiles.length));
    queueRef.current = [...retryFiles];
    startWorkers();
  }

  async function handleOpenGooglePhotosPicker() {
    if (!pickerAccountId) {
      setError('Link at least one Google account in Storage Hub first.');
      return;
    }

    setError('');
    setPickerReport(null);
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
            setPickerReport(importRes);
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

  const isQueueActive = queueState === 'running' || queueState === 'paused';
  const progressPct = totalQueued > 0 ? Math.min(100, Math.round((processedCount / totalQueued) * 100)) : 0;
  const activeList = Object.entries(activeSlots);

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
            Direct Browser Hash • {vaults.length} {vaults.length === 1 ? 'Vault' : 'Vaults'}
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
            <div className="min-w-[200px]">
              <CustomSelect
                ariaLabel="Select vault for Google Photos Picker"
                value={pickerAccountId}
                onChange={(val) => setPickerAccountId(String(val))}
                disabled={pickerStatus !== '' || vaults.length === 0}
                compact={false}
                placeholder="No vaults linked"
                menuAlign="left"
                menuClassName="min-w-[240px]"
                options={vaults.map((v) => ({
                  value: String(v.id),
                  label: v.label,
                  sublabel: (v.email || '').toLowerCase(),
                  lowercaseSublabel: true,
                  dotClass: v.color.dot,
                  softBgClass: `${v.color.softBg} text-slate-900 dark:text-white`,
                }))}
              />
            </div>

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

      {/* Direct-to-Drive File & Bulk Takeout Folder Uploader */}
      <div className="space-y-4 rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900/80">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Direct-to-Drive Resumable Uploader (20+ GB Ready)
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Files are hashed in your browser and streamed in 8 MB chunks directly to Google Drive — bypassing server RAM & bandwidth limits.
            </p>
          </div>

          <button
            type="button"
            disabled={vaults.length === 0}
            onClick={() => folderInputRef.current?.click()}
            className="flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 active:scale-95 disabled:opacity-50 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
          >
            <FolderUp className="h-4 w-4" />
            Upload Folder / Google Takeout
          </button>
          <input
            ref={folderInputRef}
            type="file"
            webkitdirectory=""
            directory=""
            multiple
            onChange={handleFileInputChange}
            className="hidden"
          />
        </div>

        {/* Takeout JSON Filter Checkbox */}
        <label className="inline-flex cursor-pointer items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={ignoreJson}
            onChange={(e) => setIgnoreJson(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-950"
          />
          <span>Ignore Google Takeout .json metadata files</span>
        </label>

        {/* Select Files Dropzone */}
        <label className="group flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-8 text-center transition duration-200 hover:border-indigo-500 hover:bg-indigo-50/40 sm:p-10 dark:border-slate-700 dark:bg-slate-950/60 dark:hover:border-indigo-500 dark:hover:bg-indigo-500/5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 transition duration-200 group-hover:scale-105 dark:bg-indigo-500/15 dark:text-indigo-400">
            {queueState === 'running' ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : (
              <UploadCloud className="h-6 w-6" />
            )}
          </div>
          <h4 className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
            {queueState === 'running'
              ? 'Uploading directly to Google Drive (2 concurrent workers)...'
              : 'Select Any Local Files to Upload & Deduplicate'}
          </h4>
          <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
            Supports photos, 4K videos, PDFs, ZIPs, APKs, and documents with automatic multi-vault rollover.
          </p>
          <input
            type="file"
            multiple
            onChange={handleFileInputChange}
            className="hidden"
          />
        </label>

        {/* Live Bulk Queue Progress & Controls */}
        {totalQueued > 0 && (
          <div className="animate-fade-in space-y-4 rounded-2xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-950/70">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Processed {processedCount} / {totalQueued} ({progressPct}%)
                {ignoredJsonCount > 0 && (
                  <span className="ml-2 font-normal text-slate-500 dark:text-slate-400">
                    • {ignoredJsonCount} .json files ignored
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {queueState === 'running' && (
                  <button
                    type="button"
                    onClick={handlePauseQueue}
                    className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-slate-300 active:scale-95 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <Pause className="h-3.5 w-3.5" />
                    Pause
                  </button>
                )}

                {queueState === 'paused' && (
                  <button
                    type="button"
                    onClick={handleResumeQueue}
                    className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 active:scale-95"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Resume
                  </button>
                )}

                {isQueueActive && (
                  <button
                    type="button"
                    onClick={handleCancelQueue}
                    className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-100 active:scale-95 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Cancel
                  </button>
                )}

                {!isQueueActive && failedItems.length > 0 && (
                  <button
                    type="button"
                    onClick={handleRetryFailed}
                    className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-400 active:scale-95"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Retry Failed ({failedItems.length})
                  </button>
                )}
              </div>
            </div>

            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-violet-500 to-emerald-500 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {/* Active Parallel Workers */}
            {activeList.length > 0 && (
              <div className="space-y-1.5">
                {activeList.map(([slotId, info]) => (
                  <div
                    key={slotId}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900"
                  >
                    <span className="flex min-w-0 items-center gap-2 text-slate-700 dark:text-slate-300">
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-indigo-500" />
                      <span className="truncate font-medium">{info.filename}</span>
                    </span>
                    <span className="shrink-0 font-semibold text-indigo-600 dark:text-indigo-400">
                      {info.pct}%
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Counters */}
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-2 py-2 dark:border-emerald-500/20 dark:bg-emerald-500/10">
                <p className="font-bold text-emerald-700 dark:text-emerald-300">
                  {uploadedItems.length}
                </p>
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
                  Uploaded (Unique)
                </p>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-2 py-2 dark:border-amber-500/20 dark:bg-amber-500/10">
                <p className="font-bold text-amber-700 dark:text-amber-300">
                  {skippedDuplicates.length}
                </p>
                <p className="text-[11px] text-amber-600 dark:text-amber-400">
                  Duplicates Skipped
                </p>
              </div>
              <div className="rounded-xl border border-rose-200 bg-rose-50/80 px-2 py-2 dark:border-rose-500/20 dark:bg-rose-500/10">
                <p className="font-bold text-rose-700 dark:text-rose-300">
                  {failedItems.length}
                </p>
                <p className="text-[11px] text-rose-600 dark:text-rose-400">Failed</p>
              </div>
            </div>

            {skippedDuplicates.length > 0 && (
              <ul className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                {skippedDuplicates.map((d, idx) => {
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

            {failedItems.length > 0 && (
              <ul className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300">
                {failedItems.map((f, idx) => (
                  <li key={idx}>
                    Failed <span className="font-semibold">{f.filename}</span>: {f.error}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="animate-fade-in flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {pickerReport && (
        <div className="animate-modal-pop space-y-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            <span>Google Photos Picker Import Complete</span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Uploaded <strong>{pickerReport.uploaded?.length || 0}</strong> new unique files • Skipped{' '}
            <strong className="text-amber-600 dark:text-amber-300">
              {pickerReport.skippedDuplicates?.length || 0}
            </strong>{' '}
            duplicates
            {pickerReport.errors?.length ? ` • ${pickerReport.errors.length} failed` : ''}.
          </p>
        </div>
      )}
    </div>
  );
}
