import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  CloudUpload,
  Download,
  Film,
  Loader2,
  RefreshCw,
  Share2,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import {
  fetchOnDeviceMedia,
  isNativePlatform,
  localMediaToFile,
  shareLocalMedia,
  toWebViewSrc,
} from '../lib/nativeBridge.js';
import { uploadFileDirectToDrive } from '../lib/directUpload.js';

const LOCAL_SHA_CACHE_KEY = 'pv_local_sha_cache';
const BACKUP_CONCURRENCY = 2;

function loadShaCache() {
  try {
    const raw = localStorage.getItem(LOCAL_SHA_CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveShaCache(cache) {
  try {
    localStorage.setItem(LOCAL_SHA_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore storage quota errors
  }
}

function getCacheKey(item) {
  return `${(item.displayName || '').toLowerCase()}::${Number(item.size || 0)}::${Number(
    item.dateModified || item.dateAdded || 0
  )}`;
}

function formatBytes(bytes) {
  const num = Number(bytes || 0);
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  if (num < 1024 ** 3) return `${(num / (1024 * 1024)).toFixed(1)} MB`;
  return `${(num / 1024 ** 3).toFixed(2)} GB`;
}

export default function DeviceGalleryView({ cloudMedia, vaults, onBackupComplete }) {
  const isNative = isNativePlatform();

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(isNative);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  const [filter, setFilter] = useState('all'); // 'all' | 'unbacked' | 'backed'
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [shaCache, setShaCache] = useState(() => loadShaCache());
  const [previewItem, setPreviewItem] = useState(null);

  // Backup progress state
  const [backingUp, setBackingUp] = useState(false);
  const [backupProgress, setBackupProgress] = useState({
    total: 0,
    processed: 0,
    uploaded: 0,
    duplicates: 0,
    failed: 0,
    currentFile: '',
  });
  const cancelledRef = useRef(false);

  const loadDevicePhotos = useCallback(async () => {
    if (!isNative) return;
    setLoading(true);
    setError('');
    setPermissionDenied(false);
    try {
      const res = await fetchOnDeviceMedia(200);
      if (!res.granted) {
        setPermissionDenied(true);
        setItems([]);
      } else {
        setItems(res.items || []);
      }
    } catch (err) {
      setError(err.message || 'Failed to load on-device photos and videos.');
    } finally {
      setLoading(false);
    }
  }, [isNative]);

  useEffect(() => {
    if (isNative) {
      loadDevicePhotos();
    }
  }, [isNative, loadDevicePhotos]);

  useEffect(() => {
    if (!previewItem) return;
    function onKey(e) {
      if (e.key === 'Escape') setPreviewItem(null);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewItem]);

  const cloudIndex = useMemo(() => {
    const hashes = new Set();
    const nameSize = new Set();
    for (const m of cloudMedia || []) {
      if (m.sha256_hash) hashes.add(String(m.sha256_hash).toLowerCase());
      nameSize.add(`${(m.filename || '').toLowerCase()}::${Number(m.size_bytes || 0)}`);
    }
    return { hashes, nameSize };
  }, [cloudMedia]);

  const enrichedItems = useMemo(() => {
    return items.map((item) => {
      const cachedSha = shaCache[getCacheKey(item)];
      const nameSizeKey = `${(item.displayName || '').toLowerCase()}::${Number(item.size || 0)}`;
      const isBackedUp =
        (cachedSha && cloudIndex.hashes.has(cachedSha)) || cloudIndex.nameSize.has(nameSizeKey);
      return {
        ...item,
        isBackedUp,
      };
    });
  }, [items, shaCache, cloudIndex]);

  const counts = useMemo(() => {
    let backed = 0;
    for (const item of enrichedItems) {
      if (item.isBackedUp) backed += 1;
    }
    return {
      all: enrichedItems.length,
      backed,
      unbacked: enrichedItems.length - backed,
    };
  }, [enrichedItems]);

  const displayed = useMemo(() => {
    if (filter === 'backed') return enrichedItems.filter((i) => i.isBackedUp);
    if (filter === 'unbacked') return enrichedItems.filter((i) => !i.isBackedUp);
    return enrichedItems;
  }, [enrichedItems, filter]);

  function toggleSelection(itemId) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  }

  function handleSelectAllUnbacked() {
    setSelectMode(true);
    const unbackedIds = enrichedItems.filter((i) => !i.isBackedUp).map((i) => i.id);
    setSelectedIds(new Set(unbackedIds));
  }

  async function handleShare(e, item) {
    e?.stopPropagation();
    setError('');
    try {
      await shareLocalMedia(item);
    } catch (err) {
      setError(err.message || 'Failed to share file');
    }
  }

  async function handleBackupSelected() {
    if (vaults.length === 0) {
      setError('Link at least one Google Drive vault in Storage Hub first.');
      return;
    }
    const queue = enrichedItems.filter((i) => selectedIds.has(i.id));
    if (queue.length === 0) return;

    cancelledRef.current = false;
    setBackingUp(true);
    setError('');
    setStatusMessage('');
    setBackupProgress({
      total: queue.length,
      processed: 0,
      uploaded: 0,
      duplicates: 0,
      failed: 0,
      currentFile: queue[0]?.displayName || '',
    });

    const nextShaCache = { ...shaCache };
    let idx = 0;

    async function worker() {
      while (!cancelledRef.current) {
        const currentIdx = idx;
        idx += 1;
        if (currentIdx >= queue.length) break;

        const localItem = queue[currentIdx];
        setBackupProgress((prev) => ({
          ...prev,
          currentFile: localItem.displayName,
        }));

        try {
          const file = await localMediaToFile(localItem);
          const res = await uploadFileDirectToDrive(file);
          if (res.sha256) {
            nextShaCache[getCacheKey(localItem)] = res.sha256;
          }
          setBackupProgress((prev) => ({
            ...prev,
            processed: prev.processed + 1,
            uploaded: prev.uploaded + (res.status === 'uploaded' ? 1 : 0),
            duplicates: prev.duplicates + (res.status === 'duplicate' ? 1 : 0),
          }));
        } catch (err) {
          setBackupProgress((prev) => ({
            ...prev,
            processed: prev.processed + 1,
            failed: prev.failed + 1,
          }));
          setError((prev) => prev || err.message || `Failed to back up ${localItem.displayName}`);
        }
      }
    }

    try {
      await Promise.all(
        Array.from({ length: Math.min(BACKUP_CONCURRENCY, queue.length) }, () => worker())
      );

      setShaCache(nextShaCache);
      saveShaCache(nextShaCache);
      setStatusMessage('Backup finished! Cloud status updated.');
      if (onBackupComplete) {
        await onBackupComplete();
      }
    } finally {
      setBackingUp(false);
      setSelectedIds(new Set());
      setSelectMode(false);
    }
  }

  // Desktop / Web browser fallback prompt
  if (!isNative) {
    return (
      <div className="animate-fade-in mx-auto max-w-2xl rounded-3xl border border-slate-200/90 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-500/25">
          <Smartphone className="h-8 w-8" />
        </div>
        <div className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
          <Sparkles className="h-3.5 w-3.5" /> Android App Feature
        </div>
        <h2 className="mt-3 text-xl font-bold text-slate-900 dark:text-white">
          On-Device Local Gallery & Auto-Dedup Backup
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          Install the PhotoVault Android APK to browse your phone&apos;s camera roll directly inside PhotoVault, see which photos aren&apos;t backed up yet, and back up thousands of photos with one tap directly to your pooled Google Drive vaults.
        </p>

        <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-left text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
          <p className="font-semibold text-slate-800 dark:text-slate-200">
            How to build or open the Android APK:
          </p>
          <ol className="mt-2 list-inside list-decimal space-y-1">
            <li>
              In <code className="rounded bg-slate-200 px-1.5 py-0.5 dark:bg-slate-800">client/</code>, run{' '}
              <code className="rounded bg-slate-200 px-1.5 py-0.5 dark:bg-slate-800">npx cap open android</code>.
            </li>
            <li>Build &amp; install the APK on your Android phone via Android Studio.</li>
            <li>The app connects live to Vercel while unlocking MediaStore &amp; Native Share.</li>
          </ol>
        </div>

        <div className="mt-6 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-2.5 text-xs font-semibold text-white shadow-md shadow-indigo-500/20">
          <Download className="h-4 w-4" />
          <span>Ready in client/android</span>
        </div>
      </div>
    );
  }

  return (
    <div className="animate-fade-in space-y-4">
      {/* Top Controls & Filter Pills */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-sm sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900/80">
        <div className="no-scrollbar -mx-1 flex items-center gap-1.5 overflow-x-auto px-1">
          {[
            { id: 'all', label: `All (${counts.all})`, dot: 'bg-indigo-500' },
            { id: 'unbacked', label: `Not Backed Up (${counts.unbacked})`, dot: 'bg-amber-500' },
            { id: 'backed', label: `Backed Up (${counts.backed})`, dot: 'bg-emerald-500' },
          ].map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setFilter(tab.id)}
                className={`flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${tab.dot}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadDevicePhotos}
            disabled={loading || backingUp}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 active:scale-95 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <button
            type="button"
            onClick={handleSelectAllUnbacked}
            disabled={counts.unbacked === 0 || backingUp}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-amber-50 px-3 text-xs font-semibold text-amber-700 ring-1 ring-amber-200 active:scale-95 disabled:opacity-50 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Select All Not Backed Up
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectMode((s) => !s);
              if (selectMode) setSelectedIds(new Set());
            }}
            disabled={backingUp}
            className={`flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold active:scale-95 ${
              selectMode
                ? 'border-indigo-600 bg-indigo-600 text-white'
                : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
            }`}
          >
            {selectMode ? 'Cancel Select' : 'Select'}
          </button>
        </div>
      </div>

      {/* Backup Live Progress Bar */}
      {(backingUp || backupProgress.total > 0) && (
        <div className="space-y-2 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 dark:border-indigo-500/30 dark:bg-indigo-500/10">
          <div className="flex items-center justify-between text-xs font-semibold text-indigo-900 dark:text-indigo-200">
            <span className="flex items-center gap-2 truncate">
              {backingUp && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span className="truncate">
                {backingUp
                  ? `Backing up: ${backupProgress.currentFile}`
                  : statusMessage || 'Backup complete'}
              </span>
            </span>
            <span className="shrink-0">
              {backupProgress.processed} / {backupProgress.total}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-indigo-200/70 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-emerald-500 transition-all duration-300"
              style={{
                width: `${
                  backupProgress.total > 0
                    ? Math.round((backupProgress.processed / backupProgress.total) * 100)
                    : 0
                }%`,
              }}
            />
          </div>
          <div className="flex flex-wrap gap-3 text-[11px] font-semibold">
            <span className="text-emerald-700 dark:text-emerald-300">
              Uploaded: {backupProgress.uploaded}
            </span>
            <span className="text-amber-700 dark:text-amber-300">
              Duplicates Skipped: {backupProgress.duplicates}
            </span>
            <span className="text-rose-700 dark:text-rose-300">
              Failed: {backupProgress.failed}
            </span>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {permissionDenied ? (
        <div className="rounded-3xl border border-amber-200 bg-amber-50 p-8 text-center dark:border-amber-500/30 dark:bg-amber-500/10">
          <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
            Media permission is required to view on-device photos &amp; videos.
          </p>
          <button
            type="button"
            onClick={loadDevicePhotos}
            className="mt-4 min-h-[44px] rounded-xl bg-amber-600 px-5 text-xs font-semibold text-white active:scale-95"
          >
            Grant Media Permission
          </button>
        </div>
      ) : loading ? (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
          {Array.from({ length: 12 }).map((_, idx) => (
            <div key={idx} className="pv-skeleton aspect-square rounded-2xl" />
          ))}
        </div>
      ) : displayed.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white/70 p-10 text-center dark:border-slate-800 dark:bg-slate-900/40">
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
            No local photos or videos in this view.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 md:grid-cols-5">
          {displayed.map((item) => {
            const isSelected = selectedIds.has(item.id);
            const isVideo = item.mediaType === 'video' || item.mimeType?.startsWith('video/');

            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => {
                  if (selectMode) toggleSelection(item.id);
                  else setPreviewItem(item);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (selectMode) toggleSelection(item.id);
                    else setPreviewItem(item);
                  }
                }}
                className={`group relative aspect-square cursor-pointer overflow-hidden rounded-2xl border bg-slate-100 transition active:scale-[0.98] dark:bg-slate-900 ${
                  isSelected
                    ? 'border-indigo-500 ring-2 ring-indigo-500'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <img
                  src={toWebViewSrc(item.uri)}
                  alt={item.displayName}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />

                {/* Top-Left: Select Checkbox or Native Share */}
                {selectMode ? (
                  <span
                    className={`absolute left-2 top-2 flex h-7 w-7 items-center justify-center rounded-full border shadow-sm ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : 'border-white/80 bg-black/45 text-transparent'
                    }`}
                  >
                    <Check className="h-4 w-4" />
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => handleShare(e, item)}
                    aria-label={`Share ${item.displayName}`}
                    className="absolute left-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-xl bg-slate-950/65 text-white backdrop-blur-md active:scale-95"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                  </button>
                )}

                {/* Top-Right: Backed Up Green Cloud Check vs Orange Unbacked Dot */}
                {item.isBackedUp ? (
                  <span
                    title="Backed up in cloud"
                    className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-emerald-600/90 text-white shadow-sm backdrop-blur-sm"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                  </span>
                ) : (
                  <span
                    title="Not backed up yet"
                    className="absolute right-2 top-2 h-3.5 w-3.5 rounded-full border-2 border-white bg-amber-500 shadow-sm"
                  />
                )}

                {isVideo && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="rounded-full bg-black/55 p-2 backdrop-blur-sm">
                      <Film className="h-4 w-4 text-white" />
                    </div>
                  </div>
                )}

                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-2">
                  <p className="truncate text-[11px] font-medium text-white">{item.displayName}</p>
                  <p className="text-[10px] text-slate-300">{formatBytes(item.size)}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Sticky Bottom Backup Bar */}
      {selectedIds.size > 0 && (
        <div className="fixed inset-x-4 bottom-20 z-30 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-indigo-500/40 bg-slate-900/95 p-3 text-white shadow-2xl backdrop-blur-xl md:bottom-6">
          <span className="text-xs font-semibold">
            {selectedIds.size} {selectedIds.size === 1 ? 'item' : 'items'} selected
          </span>
          <button
            type="button"
            disabled={backingUp}
            onClick={handleBackupSelected}
            className="flex min-h-[42px] items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 text-xs font-semibold text-white shadow-md active:scale-95 disabled:opacity-50"
          >
            {backingUp ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CloudUpload className="h-4 w-4" />
            )}
            Backup Selected ({selectedIds.size})
          </button>
        </div>
      )}

      {/* Local Lightbox Preview */}
      {previewItem && (
        <div
          className="animate-fade-in fixed inset-0 z-[60] flex flex-col bg-slate-950/95 text-white backdrop-blur-md"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="flex items-center justify-between border-b border-white/10 px-4 py-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <h4 className="truncate text-sm font-semibold">{previewItem.displayName}</h4>
              <p className="text-xs text-slate-400">
                {formatBytes(previewItem.size)} •{' '}
                {previewItem.isBackedUp ? 'Backed Up in Cloud' : 'On Device Only'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={(e) => handleShare(e, previewItem)}
                className="flex h-11 items-center gap-1.5 rounded-xl bg-white/10 px-3.5 text-xs font-semibold text-white active:scale-95"
              >
                <Share2 className="h-4 w-4" />
                Share
              </button>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-white active:scale-95"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
          <div
            className="flex flex-1 items-center justify-center p-4"
            onClick={(e) => e.stopPropagation()}
          >
            {previewItem.mediaType === 'video' || previewItem.mimeType?.startsWith('video/') ? (
              <video
                src={toWebViewSrc(previewItem.uri)}
                controls
                autoPlay
                playsInline
                className="max-h-[80vh] max-w-full rounded-2xl bg-black"
              />
            ) : (
              <img
                src={toWebViewSrc(previewItem.uri)}
                alt={previewItem.displayName}
                className="max-h-[80vh] max-w-full rounded-xl object-contain"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

