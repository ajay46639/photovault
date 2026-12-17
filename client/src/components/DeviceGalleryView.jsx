import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  CheckSquare,
  CloudUpload,
  Download,
  Loader2,
  MoreVertical,
  Play,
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
  shareLocalMediaBatch,
  toWebViewSrc,
} from '../lib/nativeBridge.js';
import { uploadFileDirectToDrive } from '../lib/directUpload.js';
import {
  formatDuration,
  getItemTimestampMs,
  getNameSizeKey,
  groupItemsByDate,
  useLongPress,
} from '../lib/mediaUtils.js';
import { useBackHandler } from '../lib/backNavigation.js';
import CustomSelect from './CustomSelect.jsx';
import MediaViewerModal from './MediaViewerModal.jsx';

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

export default function DeviceGalleryView({
  cloudMedia,
  vaults,
  onBackupComplete,
  onLocalItemsLoaded,
  isCloudAuthenticated = true,
  onRequireCloudAuth,
}) {
  const isNative = isNativePlatform();

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(isNative);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  const [filter, setFilter] = useState('all'); // 'all' | 'unbacked' | 'backed'
  const [dateFilter, setDateFilter] = useState('all');
  const [selectMode, setSelectMode] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [shaCache, setShaCache] = useState(() => loadShaCache());
  const [viewerIndex, setViewerIndex] = useState(-1);
  const [sharingBatch, setSharingBatch] = useState(false);

  // Backup progress state
  const [backingUp, setBackingUp] = useState(false);
  const [backupProgress, setBackupProgress] = useState({
    total: 0,
    processed: 0,
    uploaded: 0,
    duplicates: 0,
    failed: 0,
    skippedBacked: 0,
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
        const fetched = res.items || [];
        setItems(fetched);
        onLocalItemsLoaded?.(fetched);
      }
    } catch (err) {
      setError(err.message || 'Failed to load on-device photos and videos.');
    } finally {
      setLoading(false);
    }
  }, [isNative, onLocalItemsLoaded]);

  useEffect(() => {
    if (isNative) {
      loadDevicePhotos();
    }
  }, [isNative, loadDevicePhotos]);

  const cloudIndex = useMemo(() => {
    const hashes = new Set();
    const nameSize = new Set();
    for (const m of cloudMedia || []) {
      if (m.sha256_hash) hashes.add(String(m.sha256_hash).toLowerCase());
      nameSize.add(getNameSizeKey(m.filename, m.size_bytes));
    }
    return { hashes, nameSize };
  }, [cloudMedia]);

  const enrichedItems = useMemo(() => {
    const list = items.map((item) => {
      const cachedSha = shaCache[getCacheKey(item)];
      const nameSizeKey = getNameSizeKey(item.displayName, item.size);
      const isBackedUp =
        (cachedSha && cloudIndex.hashes.has(cachedSha)) || cloudIndex.nameSize.has(nameSizeKey);
      return {
        ...item,
        isBackedUp,
      };
    });
    return list.sort((a, b) => getItemTimestampMs(b) - getItemTimestampMs(a));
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

  const statusFiltered = useMemo(() => {
    if (filter === 'backed') return enrichedItems.filter((i) => i.isBackedUp);
    if (filter === 'unbacked') return enrichedItems.filter((i) => !i.isBackedUp);
    return enrichedItems;
  }, [enrichedItems, filter]);

  const allDateSections = useMemo(() => groupItemsByDate(statusFiltered), [statusFiltered]);

  // Reset dateFilter if the active section no longer has items after filtering
  useEffect(() => {
    if (dateFilter !== 'all' && !allDateSections.some((s) => s.key === dateFilter)) {
      setDateFilter('all');
    }
  }, [allDateSections, dateFilter]);

  const visibleSections = useMemo(() => {
    if (dateFilter === 'all') return allDateSections;
    return allDateSections.filter((s) => s.key === dateFilter);
  }, [allDateSections, dateFilter]);

  const displayed = useMemo(
    () => visibleSections.flatMap((section) => section.items),
    [visibleSections]
  );

  // Clamp viewer index if displayed items shrink
  useEffect(() => {
    if (viewerIndex >= displayed.length) {
      setViewerIndex(displayed.length > 0 ? displayed.length - 1 : -1);
    }
  }, [displayed.length, viewerIndex]);

  const selectedItems = useMemo(
    () => enrichedItems.filter((i) => selectedIds.has(i.id)),
    [enrichedItems, selectedIds]
  );

  const unbackedSelectedItems = useMemo(
    () => selectedItems.filter((i) => !i.isBackedUp),
    [selectedItems]
  );

  const toggleSelection = useCallback((itemId) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  }, []);

  const toggleSectionSelection = useCallback((sectionItems) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const allSelected = sectionItems.every((it) => next.has(it.id));
      for (const it of sectionItems) {
        if (allSelected) next.delete(it.id);
        else next.add(it.id);
      }
      return next;
    });
  }, []);

  const exitSelectMode = useCallback(() => {
    setSelectMode(false);
    setSelectedIds(new Set());
  }, []);

  useBackHandler(selectMode, 20, exitSelectMode);
  useBackHandler(moreMenuOpen, 45, () => setMoreMenuOpen(false));

  useEffect(() => {
    if (!moreMenuOpen) return;
    function handleClose() {
      setMoreMenuOpen(false);
    }
    function handleKey(e) {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    }
    document.addEventListener('click', handleClose);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('click', handleClose);
      window.removeEventListener('keydown', handleKey);
    };
  }, [moreMenuOpen]);

  const handleLongPressItem = useCallback((itemId) => {
    setSelectMode(true);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.add(itemId);
      return next;
    });
  }, []);

  const { createHandlers: createLongPressHandlers, consumeLongPress } = useLongPress(
    handleLongPressItem,
    420
  );

  function handleSelectAllUnbacked() {
    setSelectMode(true);
    const unbackedIds = enrichedItems.filter((i) => !i.isBackedUp).map((i) => i.id);
    setSelectedIds(new Set(unbackedIds));
  }

  async function handleShareSingle(item) {
    setError('');
    try {
      await shareLocalMedia(item);
    } catch (err) {
      setError(err.message || 'Failed to share file');
    }
  }

  async function handleShareSelected() {
    if (selectedItems.length === 0 || sharingBatch) return;
    setError('');
    setSharingBatch(true);
    try {
      await shareLocalMediaBatch(selectedItems);
    } catch (err) {
      setError(err.message || 'Failed to share selected items');
    } finally {
      setSharingBatch(false);
    }
  }

  async function backupQueueItems(queue, skippedBacked = 0) {
    if (!isCloudAuthenticated) {
      setError('Sign in to PhotoVault Cloud to back up local photos.');
      onRequireCloudAuth?.();
      return;
    }
    if (vaults.length === 0) {
      setError('Link at least one Google Drive vault in Storage Hub first.');
      return;
    }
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
      skippedBacked,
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
      const skipNote =
        skippedBacked > 0 ? ` (${skippedBacked} already backed up skipped)` : '';
      setStatusMessage(`Backup finished! Cloud status updated.${skipNote}`);
      if (onBackupComplete) {
        await onBackupComplete();
      }
    } finally {
      setBackingUp(false);
    }
  }

  async function handleBackupSelected() {
    if (selectedItems.length === 0) return;
    if (unbackedSelectedItems.length === 0) {
      setStatusMessage('All selected items are already backed up in the cloud.');
      return;
    }
    const skippedBacked = selectedItems.length - unbackedSelectedItems.length;
    await backupQueueItems(unbackedSelectedItems, skippedBacked);
    exitSelectMode();
  }

  async function handleBackupSingleItem(localItem) {
    if (!localItem || localItem.isBackedUp) return;
    await backupQueueItems([localItem], 0);
  }

  const getViewerDescriptor = useCallback((item) => {
    const isVideo = item.mediaType === 'video' || item.mimeType?.startsWith('video/');
    return {
      key: `local-${item.id}`,
      kind: isVideo ? 'video' : 'image',
      src: toWebViewSrc(item.uri),
      filename: item.displayName || `media_${item.id}`,
      sizeBytes: item.size,
      mimeType: item.mimeType,
      timestampMs: getItemTimestampMs(item),
      subtitle: item.isBackedUp ? 'Backed Up' : 'On Device Only',
      isSavedOnDevice: true,
      canDownload: true,
      isBackedUp: Boolean(item.isBackedUp),
    };
  }, []);

  // Desktop / Web browser fallback prompt
  if (!isNative) {
    return (
      <div className="animate-fade-in mx-auto max-w-xl rounded-3xl border border-slate-200/90 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-500/25">
          <Smartphone className="h-8 w-8" />
        </div>
        <div className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
          <Sparkles className="h-3.5 w-3.5" /> Android App Feature
        </div>
        <h2 className="mt-3 text-xl font-bold text-slate-900 dark:text-white">
          On-Device Local Gallery &amp; Auto-Dedup Backup
        </h2>
        <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          Download and install the PhotoVault Android APK to browse your phone&apos;s camera roll directly inside PhotoVault, filter unbacked-up photos, and back up thousands of items with one tap directly to your pooled Google Drive vaults.
        </p>

        <div className="mt-6 flex flex-col items-center gap-2.5">
          <a
            href="/PhotoVault-v1.0.0.apk"
            download="PhotoVault-v1.0.0.apk"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-2.5 text-xs font-semibold text-white shadow-md shadow-indigo-500/25 transition hover:from-indigo-500 hover:to-violet-500 active:scale-95"
          >
            <Download className="h-4 w-4" />
            <span>Download Android APK (v1.0.0)</span>
          </a>
          <p className="text-[11px] text-slate-400 dark:text-slate-500">
            Android 8.0+ • Grant Photos &amp; Videos permission after opening
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="animate-fade-in space-y-3">
      {/* Single Compact Horizontal Row: Status Dropdown • Date Dropdown • More (⋮) Menu */}
      <div className="flex items-center gap-2 rounded-2xl border border-slate-200/90 bg-white p-2.5 shadow-sm sm:p-3 dark:border-slate-800 dark:bg-slate-900/80">
        <div className="min-w-0 flex-1">
          <CustomSelect
            ariaLabel="Filter by backup status"
            value={filter}
            onChange={(val) => setFilter(String(val))}
            menuAlign="left"
            menuClassName="min-w-[205px]"
            options={[
              { value: 'all', label: `All (${counts.all})`, dotClass: 'bg-indigo-500' },
              {
                value: 'unbacked',
                label: `Not Backed Up (${counts.unbacked})`,
                dotClass: 'bg-amber-500',
              },
              {
                value: 'backed',
                label: `Backed Up (${counts.backed})`,
                dotClass: 'bg-emerald-500',
              },
            ]}
          />
        </div>

        <div className="min-w-0 flex-1">
          <CustomSelect
            ariaLabel="Filter by date"
            value={dateFilter}
            onChange={(val) => setDateFilter(String(val))}
            disabled={allDateSections.length === 0}
            leftIcon={Calendar}
            menuAlign="right"
            menuClassName="min-w-[200px]"
            options={[
              { value: 'all', label: `All Dates (${statusFiltered.length})` },
              ...allDateSections.map((sec) => ({
                value: sec.key,
                label: `${sec.label} (${sec.items.length})`,
              })),
            ]}
          />
        </div>

        {selectMode && (
          <button
            type="button"
            onClick={exitSelectMode}
            disabled={backingUp}
            className="min-h-[38px] shrink-0 rounded-xl bg-indigo-600 px-3 text-xs font-semibold text-white transition active:scale-95 disabled:opacity-50"
          >
            Cancel
          </button>
        )}

        <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => setMoreMenuOpen((prev) => !prev)}
            disabled={backingUp}
            aria-label="More options"
            title="More options"
            className={`flex h-[38px] w-[38px] items-center justify-center rounded-xl border transition active:scale-95 disabled:opacity-50 ${
              moreMenuOpen
                ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-500/60 dark:bg-indigo-500/15 dark:text-indigo-300'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
            }`}
          >
            <MoreVertical className="h-4 w-4" />
          </button>

          {moreMenuOpen && (
            <div className="animate-modal-pop absolute right-0 top-11 z-40 w-48 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 text-slate-800 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  loadDevicePhotos();
                }}
                disabled={loading || backingUp}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium transition hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-800"
              >
                <RefreshCw className={`h-3.5 w-3.5 text-indigo-500 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh Media</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  handleSelectAllUnbacked();
                }}
                disabled={counts.unbacked === 0 || backingUp}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium transition hover:bg-slate-100 disabled:opacity-45 dark:hover:bg-slate-800"
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                <span>Select Unbacked ({counts.unbacked})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  if (selectMode) exitSelectMode();
                  else setSelectMode(true);
                }}
                disabled={backingUp || (displayed.length === 0 && !selectMode)}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium transition hover:bg-slate-100 disabled:opacity-45 dark:hover:bg-slate-800"
              >
                <CheckSquare className="h-3.5 w-3.5 text-emerald-500" />
                <span>{selectMode ? 'Cancel Select' : 'Select Items'}</span>
              </button>
            </div>
          )}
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
            {backupProgress.skippedBacked > 0 && (
              <span className="text-slate-600 dark:text-slate-300">
                Already Backed Up: {backupProgress.skippedBacked}
              </span>
            )}
            <span className="text-rose-700 dark:text-rose-300">
              Failed: {backupProgress.failed}
            </span>
          </div>
        </div>
      )}

      {!backingUp && backupProgress.total === 0 && statusMessage && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
          <span>{statusMessage}</span>
          <button type="button" onClick={() => setStatusMessage('')} aria-label="Dismiss status">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError('')} aria-label="Dismiss error">
            <X className="h-3.5 w-3.5" />
          </button>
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
        <div className="grid grid-cols-3 gap-1 sm:grid-cols-4 sm:gap-1.5 md:grid-cols-5 lg:grid-cols-6">
          {Array.from({ length: 18 }).map((_, idx) => (
            <div key={idx} className="pv-skeleton aspect-square rounded-lg sm:rounded-xl" />
          ))}
        </div>
      ) : displayed.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white/70 p-10 text-center dark:border-slate-800 dark:bg-slate-900/40">
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
            No local photos or videos in this view.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleSections.map((section) => {
            const allSectionSelected =
              section.items.length > 0 && section.items.every((it) => selectedIds.has(it.id));

            return (
              <section key={section.key} className="space-y-1.5">
                {/* Sticky Date Section Header */}
                <div className="sticky top-[65px] z-20 -mx-1 flex items-center justify-between gap-2 bg-slate-50/92 px-1 py-2 backdrop-blur-md dark:bg-slate-950/92">
                  <div className="flex items-baseline gap-2">
                    <h3 className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                      {section.label}
                    </h3>
                    <span className="text-xs font-medium text-slate-400 dark:text-slate-500">
                      {section.items.length}
                    </span>
                  </div>

                  {selectMode && (
                    <button
                      type="button"
                      onClick={() => toggleSectionSelection(section.items)}
                      className="rounded-lg px-2.5 py-1 text-xs font-semibold text-indigo-600 transition hover:bg-indigo-50 active:scale-95 dark:text-indigo-400 dark:hover:bg-indigo-500/15"
                    >
                      {allSectionSelected ? 'Deselect' : 'Select All'}
                    </button>
                  )}
                </div>

                {/* Tight Edge-to-Edge Thumbnail Grid */}
                <div className="grid grid-cols-3 gap-1 sm:grid-cols-4 sm:gap-1.5 md:grid-cols-5 lg:grid-cols-6">
                  {section.items.map((item) => {
                    const isSelected = selectedIds.has(item.id);
                    const isVideo =
                      item.mediaType === 'video' || item.mimeType?.startsWith('video/');
                    const durationLabel = isVideo ? formatDuration(item.duration) : '';
                    const lpHandlers = createLongPressHandlers(item.id);

                    return (
                      <div
                        key={item.id}
                        role="button"
                        tabIndex={0}
                        {...lpHandlers}
                        onClick={() => {
                          if (consumeLongPress()) return;
                          if (selectMode) {
                            toggleSelection(item.id);
                          } else {
                            const idx = displayed.findIndex((d) => d.id === item.id);
                            setViewerIndex(idx >= 0 ? idx : 0);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            if (selectMode) toggleSelection(item.id);
                            else {
                              const idx = displayed.findIndex((d) => d.id === item.id);
                              setViewerIndex(idx >= 0 ? idx : 0);
                            }
                          }
                        }}
                        className={`group relative aspect-square cursor-pointer select-none overflow-hidden rounded-lg bg-slate-200 transition active:scale-[0.98] sm:rounded-xl dark:bg-slate-900 ${
                          isSelected ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-950' : ''
                        }`}
                      >
                        <img
                          src={toWebViewSrc(item.uri)}
                          alt={item.displayName}
                          loading="lazy"
                          draggable={false}
                          className={`h-full w-full object-cover transition duration-200 ${
                            isSelected ? 'scale-95 rounded-md' : 'group-hover:scale-[1.02]'
                          }`}
                        />

                        {/* Top-Left: Multi-Select Checkbox Only (No Share button) */}
                        {selectMode && (
                          <span
                            className={`absolute left-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full border shadow-sm transition ${
                              isSelected
                                ? 'border-indigo-600 bg-indigo-600 text-white'
                                : 'border-white/85 bg-black/40 text-transparent backdrop-blur-sm'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" />
                          </span>
                        )}

                        {/* Bottom-Left: Subtle Video Play & Duration Badge */}
                        {isVideo && (
                          <span className="pointer-events-none absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-full bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
                            <Play className="h-2.5 w-2.5 fill-current" />
                            {durationLabel && <span>{durationLabel}</span>}
                          </span>
                        )}

                        {/* Bottom-Right: Minimal Unobtrusive Backup Indicator */}
                        {item.isBackedUp ? (
                          <span
                            title="Backed up in cloud"
                            className="pointer-events-none absolute bottom-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600/90 text-white shadow-sm backdrop-blur-sm"
                          >
                            <Check className="h-3 w-3 stroke-[2.5]" />
                          </span>
                        ) : (
                          <span
                            title="Not backed up yet"
                            className="pointer-events-none absolute bottom-2 right-2 h-2.5 w-2.5 rounded-full border border-white/90 bg-amber-400 shadow-sm"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Floating Multi-Select Action Bar */}
      {selectMode && selectedIds.size > 0 && (
        <div className="animate-sheet-up fixed inset-x-3 bottom-20 z-40 mx-auto flex max-w-lg items-center justify-between gap-2 rounded-2xl border border-indigo-500/30 bg-slate-900/95 px-3.5 py-2.5 text-white shadow-2xl backdrop-blur-xl md:bottom-6">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={backingUp || sharingBatch}
              onClick={exitSelectMode}
              aria-label="Clear selection"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white transition hover:bg-white/20 active:scale-95 disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </button>
            <span className="text-xs font-semibold">
              {selectedIds.size} selected
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={backingUp || sharingBatch}
              onClick={handleShareSelected}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white/10 px-3 text-xs font-semibold text-white transition hover:bg-white/20 active:scale-95 disabled:opacity-50"
            >
              {sharingBatch ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Share2 className="h-3.5 w-3.5" />
              )}
              <span>Share</span>
            </button>

            <button
              type="button"
              disabled={backingUp || sharingBatch || unbackedSelectedItems.length === 0}
              title={
                unbackedSelectedItems.length === 0
                  ? 'All selected items are already backed up'
                  : `Back up ${unbackedSelectedItems.length} item(s)`
              }
              onClick={handleBackupSelected}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 text-xs font-semibold text-white shadow-md transition hover:from-indigo-500 hover:to-violet-500 active:scale-95 disabled:opacity-45"
            >
              {backingUp ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CloudUpload className="h-3.5 w-3.5" />
              )}
              <span>
                {unbackedSelectedItems.length === 0
                  ? 'Backed Up'
                  : `Backup (${unbackedSelectedItems.length})`}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Enhanced Full-Screen Viewer */}
      <MediaViewerModal
        items={displayed}
        currentIndex={viewerIndex}
        onChangeIndex={setViewerIndex}
        onClose={() => setViewerIndex(-1)}
        getMediaDescriptor={getViewerDescriptor}
        onShare={handleShareSingle}
        onDownload={() => {}}
        onBackup={handleBackupSingleItem}
        renderDetailsExtra={(item) => (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Cloud Backup Status
            </p>
            <p className="mt-1 font-semibold text-slate-800 dark:text-slate-200">
              {item.isBackedUp
                ? 'Backed up in your PhotoVault cloud storage'
                : 'On device only (not backed up yet)'}
            </p>
          </div>
        )}
      />
    </div>
  );
}
