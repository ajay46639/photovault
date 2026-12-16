import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRightLeft,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  File,
  FileArchive,
  FileText,
  Film,
  Hash,
  Image as ImageIcon,
  Loader2,
  MoreVertical,
  Pencil,
  Search,
  Share2,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { API_ORIGIN, getAuthToken } from '../lib/api.js';
import { shareCloudFile } from '../lib/nativeBridge.js';

const CATEGORY_TABS = [
  { id: 'all', label: 'All', dot: 'bg-indigo-500' },
  { id: 'photos', label: 'Photos', dot: 'bg-sky-500' },
  { id: 'videos', label: 'Videos', dot: 'bg-violet-500' },
  { id: 'documents', label: 'Documents', dot: 'bg-emerald-500' },
  { id: 'archives', label: 'Archives & Apps', dot: 'bg-amber-500' },
  { id: 'other', label: 'Other', dot: 'bg-rose-500' },
];

const CATEGORY_STYLES = {
  photos: {
    iconBg: 'bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400',
    badge: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30',
  },
  videos: {
    iconBg: 'bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400',
    badge: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30',
  },
  documents: {
    iconBg: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
  },
  archives: {
    iconBg: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400',
    badge: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
  },
  other: {
    iconBg: 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400',
    badge: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
  },
};

const DOC_EXTENSIONS = new Set([
  'pdf', 'doc', 'docx', 'txt', 'md', 'rtf', 'odt',
  'xls', 'xlsx', 'ods', 'csv', 'ppt', 'pptx', 'odp',
]);

const ARCHIVE_APP_EXTENSIONS = new Set([
  'zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz',
  'apk', 'aab', 'exe', 'msi', 'dmg', 'pkg', 'deb', 'rpm', 'iso',
]);

function getExtension(filename = '') {
  const parts = String(filename).toLowerCase().split('.');
  return parts.length > 1 ? parts.pop() : '';
}

function isGoogleWorkspaceDoc(item) {
  return Boolean(item?.mime_type?.startsWith('application/vnd.google-apps.'));
}

function getFileCategory(item) {
  const mime = (item?.mime_type || '').toLowerCase();
  const ext = getExtension(item?.filename);

  if (mime.startsWith('image/')) return 'photos';
  if (mime.startsWith('video/')) return 'videos';

  if (
    mime.startsWith('application/vnd.google-apps.') ||
    mime === 'application/pdf' ||
    mime.startsWith('text/') ||
    mime.includes('word') ||
    mime.includes('document') ||
    mime.includes('spreadsheet') ||
    mime.includes('excel') ||
    mime.includes('presentation') ||
    mime.includes('powerpoint') ||
    DOC_EXTENSIONS.has(ext)
  ) {
    return 'documents';
  }

  if (
    mime.includes('zip') ||
    mime.includes('rar') ||
    mime.includes('7z') ||
    mime.includes('tar') ||
    mime.includes('gzip') ||
    mime.includes('compressed') ||
    mime.includes('android.package-archive') ||
    mime.includes('msdownload') ||
    ARCHIVE_APP_EXTENSIONS.has(ext)
  ) {
    return 'archives';
  }

  return 'other';
}

function getFileBadge(item) {
  const mime = (item?.mime_type || '').toLowerCase();
  if (mime === 'application/vnd.google-apps.document') return 'GDOC';
  if (mime === 'application/vnd.google-apps.spreadsheet') return 'GSHEET';
  if (mime === 'application/vnd.google-apps.presentation') return 'GSLIDE';
  if (mime.startsWith('application/vnd.google-apps.')) return 'GDRIVE';

  const ext = getExtension(item?.filename);
  if (ext) return ext.toUpperCase().slice(0, 6);
  return 'FILE';
}

function renderFileIcon(item, className = 'h-8 w-8') {
  const category = getFileCategory(item);
  const ext = getExtension(item?.filename);
  const mime = (item?.mime_type || '').toLowerCase();

  if (category === 'photos') return <ImageIcon className={className} />;
  if (category === 'videos') return <Film className={className} />;
  if (category === 'documents') return <FileText className={className} />;
  if (ext === 'apk' || ext === 'aab' || mime.includes('android.package-archive')) {
    return <Smartphone className={className} />;
  }
  if (category === 'archives') return <FileArchive className={className} />;
  return <File className={className} />;
}

function formatBytes(bytes, isWorkspace = false) {
  const num = Number(bytes || 0);
  if (isWorkspace && num === 0) return 'Google Doc';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  if (num < 1024 ** 3) return `${(num / (1024 * 1024)).toFixed(1)} MB`;
  return `${(num / 1024 ** 3).toFixed(2)} GB`;
}

export default function GalleryView({
  media,
  vaults,
  vaultById,
  mode,
  loading,
  onMoveItem,
  onDeleteItem,
  onRenameItem,
  onRefreshData,
}) {
  const [filterAccountId, setFilterAccountId] = useState(0);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('newest');

  // Card 3-dot popover & quick modals
  const [openMenuId, setOpenMenuId] = useState(null);
  const [moveModalItems, setMoveModalItems] = useState(null); // array of items or null
  const [deleteConfirmItems, setDeleteConfirmItems] = useState(null); // array of items or null

  // Bulk Select state
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [bulkProgress, setBulkProgress] = useState(null); // { action, current, total, filename, succeeded, failed }

  // Lightbox state
  const [selectedItem, setSelectedItem] = useState(null);
  const [showInspector, setShowInspector] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [toastMessage, setToastMessage] = useState('');
  const [failedThumbIds, setFailedThumbIds] = useState(() => new Set());

  const touchStartRef = useRef(null);
  const bulkAbortRef = useRef(false);

  const authToken = getAuthToken();
  const tokenQuery = authToken ? `?token=${encodeURIComponent(authToken)}` : '';
  const showVaultBadge = filterAccountId === 0;

  function showToast(msg) {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 2800);
  }

  // Close 3-dot menu on outside click or Escape
  useEffect(() => {
    if (!openMenuId) return;
    function handleClose() {
      setOpenMenuId(null);
    }
    function handleKey(e) {
      if (e.key === 'Escape') setOpenMenuId(null);
    }
    document.addEventListener('click', handleClose);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('click', handleClose);
      window.removeEventListener('keydown', handleKey);
    };
  }, [openMenuId]);

  const accountFiltered = useMemo(() => {
    if (filterAccountId === 0) return media;
    return media.filter((m) => Number(m.account_id) === Number(filterAccountId));
  }, [media, filterAccountId]);

  const categoryCounts = useMemo(() => {
    const counts = { all: accountFiltered.length, photos: 0, videos: 0, documents: 0, archives: 0, other: 0 };
    for (const item of accountFiltered) {
      counts[getFileCategory(item)] += 1;
    }
    return counts;
  }, [accountFiltered]);

  const displayedItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = accountFiltered.filter((item) => {
      if (categoryFilter !== 'all' && getFileCategory(item) !== categoryFilter) {
        return false;
      }
      if (q && !(item.filename || '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === 'largest') {
      sorted.sort((a, b) => Number(b.size_bytes || 0) - Number(a.size_bytes || 0));
    } else if (sortBy === 'name') {
      sorted.sort((a, b) =>
        (a.filename || '').localeCompare(b.filename || '', undefined, { sensitivity: 'base' })
      );
    } else {
      sorted.sort((a, b) => {
        const tA = new Date(a.taken_at || a.created_at || 0).getTime();
        const tB = new Date(b.taken_at || b.created_at || 0).getTime();
        return tB - tA || Number(b.id) - Number(a.id);
      });
    }
    return sorted;
  }, [accountFiltered, categoryFilter, searchQuery, sortBy]);

  const selectedIndex = useMemo(() => {
    if (!selectedItem) return -1;
    return displayedItems.findIndex((i) => Number(i.id) === Number(selectedItem.id));
  }, [displayedItems, selectedItem]);

  const allDisplayedSelected =
    displayedItems.length > 0 && displayedItems.every((item) => selectedIds.has(item.id));

  const selectedObjects = useMemo(
    () => media.filter((m) => selectedIds.has(m.id)),
    [media, selectedIds]
  );

  const openLightbox = useCallback((item, openDrawer = false) => {
    setActionError('');
    setZoomed(false);
    setShowInspector(openDrawer);
    setRenameValue(item.filename || '');
    setSelectedItem(item);
  }, []);

  const closeLightbox = useCallback(() => {
    setActionError('');
    setZoomed(false);
    setShowInspector(false);
    setSelectedItem(null);
  }, []);

  const goToRelative = useCallback(
    (delta) => {
      if (displayedItems.length <= 1 || selectedIndex < 0) return;
      const nextIdx = (selectedIndex + delta + displayedItems.length) % displayedItems.length;
      const nextItem = displayedItems[nextIdx];
      setZoomed(false);
      setActionError('');
      setRenameValue(nextItem.filename || '');
      setSelectedItem(nextItem);
    },
    [displayedItems, selectedIndex]
  );

  // Keyboard navigation for ALL modals and Lightbox
  useEffect(() => {
    if (!selectedItem && !moveModalItems && !deleteConfirmItems && !showInspector) return;
    function onKeyDown(e) {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        if (e.key === 'Escape') {
          setShowInspector(false);
        }
        return;
      }
      if (e.key === 'Escape') {
        if (deleteConfirmItems) setDeleteConfirmItems(null);
        else if (moveModalItems) setMoveModalItems(null);
        else if (showInspector) setShowInspector(false);
        else if (selectedItem) closeLightbox();
      } else if (selectedItem && !moveModalItems && !deleteConfirmItems && !showInspector) {
        if (e.key === 'ArrowLeft') goToRelative(-1);
        else if (e.key === 'ArrowRight') goToRelative(1);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedItem, showInspector, moveModalItems, deleteConfirmItems, closeLightbox, goToRelative]);

  function handleTouchStart(e) {
    if (zoomed || e.touches.length !== 1) return;
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  }

  function handleTouchEnd(e) {
    if (!touchStartRef.current || zoomed || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
    touchStartRef.current = null;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      goToRelative(dx < 0 ? 1 : -1);
    }
  }

  function markThumbFailed(itemId) {
    setFailedThumbIds((prev) => {
      if (prev.has(itemId)) return prev;
      const next = new Set(prev);
      next.add(itemId);
      return next;
    });
  }

  function toggleCardSelection(itemId) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  }

  function toggleSelectAllDisplayed() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allDisplayedSelected) {
        for (const item of displayedItems) next.delete(item.id);
      } else {
        for (const item of displayedItems) next.add(item.id);
      }
      return next;
    });
  }

  function exitSelectMode() {
    setSelectMode(false);
    setSelectedIds(new Set());
  }

  async function handleShareItem(e, item) {
    e?.stopPropagation();
    if (!item) return;
    setActionError('');
    try {
      const downloadUrl = isGoogleWorkspaceDoc(item)
        ? item.web_content_link
        : `${API_ORIGIN ? API_ORIGIN : window.location.origin}/api/media/${item.id}/download${tokenQuery}`;
      if (!downloadUrl) {
        throw new Error('No shareable link available for this file.');
      }
      const res = await shareCloudFile({
        filename: item.filename,
        downloadUrl,
      });
      if (res?.method === 'copied') {
        showToast(`Download link copied for ${item.filename}`);
      }
    } catch (err) {
      setActionError(err.message || 'Failed to share file');
      showToast(err.message || 'Failed to share file');
    }
  }

  async function handleRename(e) {
    e.preventDefault();
    const trimmed = renameValue.trim();
    if (!selectedItem || !trimmed || trimmed === selectedItem.filename) return;
    setBusy(true);
    setActionError('');
    try {
      const updated = await onRenameItem(selectedItem.id, trimmed);
      if (updated) {
        setSelectedItem(updated);
        setRenameValue(updated.filename || trimmed);
      }
    } catch (err) {
      setActionError(err.message || 'Failed to rename file');
    } finally {
      setBusy(false);
    }
  }

  async function handleMove(targetAcId) {
    if (!selectedItem || Number(selectedItem.account_id) === Number(targetAcId)) return;
    setBusy(true);
    setActionError('');
    try {
      const updated = await onMoveItem(selectedItem.id, targetAcId);
      if (updated) setSelectedItem(updated);
    } catch (err) {
      setActionError(err.message || 'Failed to move item');
    } finally {
      setBusy(false);
    }
  }

  async function executeBatchMove(itemsToMove, targetVaultId) {
    if (!itemsToMove?.length) return;
    const eligible = itemsToMove.filter(
      (it) => Number(it.account_id) !== Number(targetVaultId) && !isGoogleWorkspaceDoc(it)
    );
    const skippedCount = itemsToMove.length - eligible.length;

    // Immediately close vault-picker modal before starting async loop
    setMoveModalItems(null);

    if (eligible.length === 0) {
      showToast('Selected items are already in that vault or are native Google Docs.');
      return;
    }

    bulkAbortRef.current = false;
    setBusy(true);
    let movedCount = 0;
    let failedCount = 0;
    let wasCancelled = false;

    try {
      for (let i = 0; i < eligible.length; i += 1) {
        if (bulkAbortRef.current) {
          wasCancelled = true;
          break;
        }
        const currentItem = eligible[i];
        setBulkProgress({
          action: 'Moving',
          current: i + 1,
          total: eligible.length,
          filename: currentItem.filename,
          succeeded: movedCount,
          failed: failedCount,
        });
        try {
          await onMoveItem(currentItem.id, targetVaultId, { skipReload: true });
          movedCount += 1;
        } catch {
          failedCount += 1;
        }
      }
      if (selectMode) exitSelectMode();
      if (onRefreshData) {
        await onRefreshData().catch(() => {});
      }
    } finally {
      setBulkProgress(null);
      setBusy(false);
    }

    const targetLabel = vaultById.get(Number(targetVaultId))?.label || 'target vault';
    const parts = [
      wasCancelled
        ? `Stopped: moved ${movedCount} of ${eligible.length} to ${targetLabel}`
        : `Moved ${movedCount} to ${targetLabel}`,
    ];
    if (skippedCount > 0) parts.push(`${skippedCount} skipped`);
    if (failedCount > 0) parts.push(`${failedCount} failed`);
    showToast(parts.join(' • '));
  }

  async function executeBatchDelete(itemsToDelete) {
    if (!itemsToDelete?.length) return;
    const queue = [...itemsToDelete];

    // Immediately close confirmation modal before starting async loop
    setDeleteConfirmItems(null);
    if (selectedItem && queue.some((it) => Number(it.id) === Number(selectedItem.id))) {
      closeLightbox();
    }

    bulkAbortRef.current = false;
    setBusy(true);
    let deletedCount = 0;
    let failedCount = 0;
    let wasCancelled = false;

    try {
      for (let i = 0; i < queue.length; i += 1) {
        if (bulkAbortRef.current) {
          wasCancelled = true;
          break;
        }
        const currentItem = queue[i];
        setBulkProgress({
          action: 'Deleting',
          current: i + 1,
          total: queue.length,
          filename: currentItem.filename,
          succeeded: deletedCount,
          failed: failedCount,
        });
        try {
          await onDeleteItem(currentItem.id, { skipReload: true });
          deletedCount += 1;
        } catch {
          failedCount += 1;
        }
      }
      if (selectMode) exitSelectMode();
      if (onRefreshData) {
        await onRefreshData().catch(() => {});
      }
    } finally {
      setBulkProgress(null);
      setBusy(false);
    }

    if (wasCancelled) {
      showToast(`Stopped: deleted ${deletedCount} of ${queue.length} files`);
    } else {
      showToast(
        failedCount > 0
          ? `Deleted ${deletedCount} • ${failedCount} failed`
          : `Deleted ${deletedCount} ${deletedCount === 1 ? 'file' : 'files'}`
      );
    }
  }

  const selectedVault = selectedItem ? vaultById.get(Number(selectedItem.account_id)) : null;
  const selectedIsWorkspace = isGoogleWorkspaceDoc(selectedItem);
  const selectedCategory = selectedItem ? getFileCategory(selectedItem) : 'other';
  const selectedCatStyle = CATEGORY_STYLES[selectedCategory] || CATEGORY_STYLES.other;

  return (
    <div className="animate-fade-in space-y-4">
      {/* Feedback Toast */}
      {toastMessage && (
        <div className="animate-fade-in fixed bottom-24 left-1/2 z-[70] -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-xl md:bottom-8 dark:bg-white dark:text-slate-950">
          {toastMessage}
        </div>
      )}

      {/* Unobstructed Floating Bulk Progress Banner (above all overlays) */}
      {bulkProgress && (
        <div className="animate-modal-pop fixed left-1/2 top-4 z-[70] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-2xl border border-indigo-400/40 bg-slate-900/95 p-3.5 text-white shadow-2xl backdrop-blur-xl">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-indigo-400" />
              <div className="min-w-0">
                <p className="text-xs font-bold">
                  {bulkProgress.action} {bulkProgress.current} of {bulkProgress.total} files...
                </p>
                <p className="truncate text-[11px] text-slate-300">{bulkProgress.filename}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                bulkAbortRef.current = true;
              }}
              className="shrink-0 rounded-xl border border-rose-400/40 bg-rose-500/20 px-3 py-1.5 text-[11px] font-semibold text-rose-200 transition hover:bg-rose-500/35 active:scale-95"
            >
              Cancel
            </button>
          </div>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-400 transition-all duration-300"
              style={{
                width: `${
                  bulkProgress.total > 0
                    ? Math.round((bulkProgress.current / bulkProgress.total) * 100)
                    : 0
                }%`,
              }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
            <span className="text-emerald-300">Succeeded: {bulkProgress.succeeded}</span>
            {bulkProgress.failed > 0 && (
              <span className="text-rose-300">Failed: {bulkProgress.failed}</span>
            )}
          </div>
        </div>
      )}

      {/* Horizontally Scrollable Vault Filter Pills */}
      <div className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-0.5 sm:mx-0 sm:flex-wrap sm:px-0">
        <button
          onClick={() => setFilterAccountId(0)}
          className={`min-h-[40px] shrink-0 rounded-full border px-4 py-1.5 text-xs font-semibold transition active:scale-95 ${
            filterAccountId === 0
              ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm shadow-indigo-500/25 dark:border-indigo-500 dark:bg-indigo-500'
              : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-700'
          }`}
        >
          All Vaults ({media.length})
        </button>

        {vaults.map((vault) => {
          const count = media.filter((m) => Number(m.account_id) === Number(vault.id)).length;
          const active = Number(filterAccountId) === Number(vault.id);
          return (
            <button
              key={vault.id}
              onClick={() => setFilterAccountId(vault.id)}
              className={`flex min-h-[40px] shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition active:scale-95 ${
                active
                  ? vault.color.pillActive
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${active ? 'bg-white' : vault.color.dot}`}
              />
              <span>{vault.label}</span>
              <span className={active ? 'text-white/80' : 'text-slate-400 dark:text-slate-500'}>
                {vault.shortEmail} ({count})
              </span>
            </button>
          );
        })}
      </div>

      {/* Category Filter Tabs + Search, Sort & Select Toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white p-3 shadow-sm lg:flex-row lg:items-center lg:justify-between dark:border-slate-800 dark:bg-slate-900/80">
        <div className="no-scrollbar -mx-1 flex items-center gap-1.5 overflow-x-auto px-1 sm:flex-wrap">
          {CATEGORY_TABS.map((tab) => {
            const active = categoryFilter === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setCategoryFilter(tab.id)}
                className={`flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${
                  active
                    ? 'bg-slate-900 text-white shadow-sm dark:bg-white dark:text-slate-950'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${tab.dot}`} />
                <span>{tab.label}</span>
                <span className={active ? 'opacity-75' : 'text-slate-400 dark:text-slate-500'}>
                  ({categoryCounts[tab.id]})
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[140px] flex-1 sm:w-48 sm:flex-none">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search files..."
              className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder-slate-400 outline-none transition focus:border-indigo-500 focus:bg-white dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 dark:placeholder-slate-500 dark:focus:border-indigo-500"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="newest">Sort: Newest</option>
            <option value="largest">Sort: Largest First</option>
            <option value="name">Sort: Name A-Z</option>
          </select>

          {selectMode && displayedItems.length > 0 && (
            <button
              type="button"
              onClick={toggleSelectAllDisplayed}
              className="min-h-[40px] rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 active:scale-95 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
            >
              {allDisplayedSelected ? 'Deselect All' : 'Select All'}
            </button>
          )}

          <button
            type="button"
            onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))}
            disabled={displayedItems.length === 0 && !selectMode}
            className={`flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition active:scale-95 disabled:opacity-40 ${
              selectMode
                ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
            }`}
          >
            <CheckSquare className="h-3.5 w-3.5" />
            <span>{selectMode ? 'Cancel' : 'Select'}</span>
          </button>
        </div>
      </div>

      {/* Skeleton Shimmer Grid OR File Grid */}
      {loading && media.length === 0 ? (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5 md:grid-cols-4 lg:grid-cols-5">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div
              key={idx}
              className="pv-skeleton aspect-square rounded-2xl border border-slate-200/60 dark:border-slate-800/60"
            />
          ))}
        </div>
      ) : displayedItems.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white/80 p-12 text-center dark:border-slate-800 dark:bg-slate-900/40">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No files match this filter yet.
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Upload any file in Smart Sync or scan your linked vaults in Storage Hub.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5 md:grid-cols-4 lg:grid-cols-5">
          {displayedItems.map((item) => {
            const category = getFileCategory(item);
            const catStyle = CATEGORY_STYLES[category] || CATEGORY_STYLES.other;
            const isVisualMedia = category === 'photos' || category === 'videos';
            const isVideo = category === 'videos';
            const showThumb = mode === 'live' && isVisualMedia && !failedThumbIds.has(item.id);
            const grad = item.gradient || ['#4f46e5', '#1e1b4b'];
            const itemVault = vaultById.get(Number(item.account_id));
            const isWorkspace = isGoogleWorkspaceDoc(item);
            const isSelected = selectedIds.has(item.id);
            const menuOpen = openMenuId === item.id;

            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => {
                  if (selectMode) {
                    toggleCardSelection(item.id);
                  } else {
                    setOpenMenuId(null);
                    openLightbox(item);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (selectMode) toggleCardSelection(item.id);
                    else openLightbox(item);
                  }
                }}
                className={`group relative aspect-square cursor-pointer rounded-2xl border bg-white text-left shadow-sm transition duration-200 focus:outline-none dark:bg-slate-900 ${
                  menuOpen ? 'z-30' : 'z-0'
                } ${
                  isSelected
                    ? 'border-indigo-500 ring-2 ring-indigo-500'
                    : 'border-slate-200/90 hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-lg dark:border-slate-800 dark:hover:border-indigo-500/50'
                }`}
              >
                {/* Inner Clipped Visual Layer */}
                <div className="relative h-full w-full overflow-hidden rounded-2xl">
                  {showThumb ? (
                    <img
                      src={`${API_ORIGIN}/api/media/${item.id}/thumbnail${tokenQuery}`}
                      alt={item.filename}
                      loading="lazy"
                      onError={() => markThumbFailed(item.id)}
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                    />
                  ) : mode === 'demo' && isVisualMedia ? (
                    <div
                      className="h-full w-full transition duration-300 group-hover:scale-[1.03]"
                      style={{
                        background: `linear-gradient(135deg, ${grad[0]}, ${grad[1]})`,
                      }}
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-slate-50 pb-9 transition duration-300 group-hover:bg-slate-100/80 dark:bg-slate-950/90 dark:group-hover:bg-slate-900">
                      <div
                        className={`flex h-14 w-14 items-center justify-center rounded-2xl transition duration-300 group-hover:scale-105 ${catStyle.iconBg}`}
                      >
                        {renderFileIcon(item, 'h-7 w-7')}
                      </div>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold tracking-wider ${catStyle.badge}`}
                      >
                        {getFileBadge(item)}
                      </span>
                    </div>
                  )}

                  {isVideo && showThumb && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <div className="rounded-full bg-slate-950/65 p-3 shadow-lg backdrop-blur-md transition group-hover:scale-110">
                        <Film className="h-5 w-5 text-white" />
                      </div>
                    </div>
                  )}

                  <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-transparent p-2.5 pt-6">
                    <p className="truncate text-xs font-semibold text-white">{item.filename}</p>
                    <p className="text-[11px] text-slate-300">
                      {formatBytes(item.size_bytes, isWorkspace)}
                    </p>
                  </div>
                </div>

                {/* Selection Mode Checkbox (Top-Left) */}
                {selectMode && (
                  <span
                    className={`absolute left-2 top-2 z-20 flex h-6 w-6 items-center justify-center rounded-full border shadow-sm transition ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : 'border-white/85 bg-black/45 text-transparent backdrop-blur-sm'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" />
                  </span>
                )}

                {/* Top-Right: Conditional Compact Vault Badge + 3-Dot Action Menu */}
                <div className="absolute right-1.5 top-1.5 z-20 flex items-center gap-1">
                  {showVaultBadge && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/45 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white/95 backdrop-blur-md">
                      {itemVault && (
                        <span className={`h-1.5 w-1.5 rounded-full ${itemVault.color.dot}`} />
                      )}
                      <span>{itemVault ? itemVault.label : 'Vault'}</span>
                    </span>
                  )}

                  {!selectMode && (
                    <div className="relative">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenMenuId((prev) => (prev === item.id ? null : item.id));
                        }}
                        aria-label={`Actions for ${item.filename}`}
                        className="flex h-7 w-7 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition hover:bg-black/75 active:scale-95"
                      >
                        <MoreVertical className="h-3.5 w-3.5" />
                      </button>

                      {menuOpen && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="animate-modal-pop absolute right-0 top-8 z-40 w-44 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 text-slate-800 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        >
                          {mode === 'live' && !isWorkspace ? (
                            <a
                              href={`${API_ORIGIN}/api/media/${item.id}/download${tokenQuery}`}
                              download={item.filename}
                              onClick={() => setOpenMenuId(null)}
                              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium transition hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Download className="h-3.5 w-3.5 text-indigo-500" />
                              <span>Download</span>
                            </a>
                          ) : item.web_content_link ? (
                            <a
                              href={item.web_content_link}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => setOpenMenuId(null)}
                              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium transition hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <ExternalLink className="h-3.5 w-3.5 text-indigo-500" />
                              <span>Open in Drive</span>
                            </a>
                          ) : null}

                          {mode === 'live' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                setOpenMenuId(null);
                                handleShareItem(e, item);
                              }}
                              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium transition hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Share2 className="h-3.5 w-3.5 text-sky-500" />
                              <span>Share</span>
                            </button>
                          )}

                          {!isWorkspace && (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                setMoveModalItems([item]);
                              }}
                              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium transition hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <ArrowRightLeft className="h-3.5 w-3.5 text-emerald-500" />
                              <span>Move to Vault</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setDeleteConfirmItems([item]);
                            }}
                            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-rose-600 transition hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Floating Bulk Action Bar (above mobile bottom nav) */}
      {selectMode && selectedIds.size > 0 && (
        <div className="animate-sheet-up fixed inset-x-3 bottom-20 z-40 mx-auto flex max-w-lg items-center justify-between gap-2 rounded-2xl border border-indigo-500/30 bg-slate-900/95 px-3.5 py-2.5 text-white shadow-2xl backdrop-blur-xl md:bottom-6">
          <span className="text-xs font-semibold">
            {selectedIds.size} selected
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => setMoveModalItems(selectedObjects)}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-xs font-semibold text-white transition hover:bg-indigo-500 active:scale-95 disabled:opacity-50"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              <span>Move</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => setDeleteConfirmItems(selectedObjects)}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-rose-600 px-3 text-xs font-semibold text-white transition hover:bg-rose-500 active:scale-95 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={exitSelectMode}
              aria-label="Exit selection mode"
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white transition hover:bg-white/20 active:scale-95 disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Quick Vault Picker Modal (Single 3-Dot Move OR Bulk Move) */}
      {moveModalItems && (
        <div
          className="animate-fade-in fixed inset-0 z-[60] flex items-end justify-center bg-black/65 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setMoveModalItems(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-sheet-up sm:animate-modal-pop w-full max-w-md rounded-t-3xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl sm:rounded-3xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
          >
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <h4 className="text-sm font-bold">
                  Move {moveModalItems.length === 1 ? 'File' : `${moveModalItems.length} Files`} to Vault
                </h4>
                <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                  {moveModalItems.length === 1
                    ? moveModalItems[0].filename
                    : 'Choose destination Google Drive vault'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMoveModalItems(null)}
                aria-label="Close move modal"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-2">
              {vaults.map((vault) => {
                const isSameSingle =
                  moveModalItems.length === 1 &&
                  Number(moveModalItems[0].account_id) === Number(vault.id);
                return (
                  <button
                    key={vault.id}
                    type="button"
                    disabled={isSameSingle}
                    onClick={() => executeBatchMove(moveModalItems, vault.id)}
                    className={`flex min-h-[46px] items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs transition active:scale-95 ${
                      isSameSingle
                        ? `${vault.color.badge} font-semibold opacity-70`
                        : 'border-slate-200 bg-slate-50 font-medium text-slate-800 hover:border-indigo-400 hover:bg-indigo-50/50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200 dark:hover:border-indigo-500/50'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <span className={`h-2.5 w-2.5 rounded-full ${vault.color.dot}`} />
                      <span>
                        {vault.label} · {vault.shortEmail}
                      </span>
                    </span>
                    {isSameSingle && <span className="text-[10px] font-bold uppercase">Current</span>}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal (Single 3-Dot Delete OR Bulk Delete) */}
      {deleteConfirmItems && (
        <div
          className="animate-fade-in fixed inset-0 z-[60] flex items-end justify-center bg-black/65 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setDeleteConfirmItems(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-sheet-up sm:animate-modal-pop w-full max-w-sm rounded-t-3xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl sm:rounded-3xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400">
                  <Trash2 className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    Delete{' '}
                    {deleteConfirmItems.length === 1
                      ? 'file'
                      : `${deleteConfirmItems.length} items`}{' '}
                    permanently?
                  </h4>
                  <p className="mt-1 break-words text-xs text-slate-500 dark:text-slate-400">
                    {deleteConfirmItems.length === 1
                      ? `"${deleteConfirmItems[0].filename}" will be permanently deleted from Google Drive and your vault index.`
                      : `All ${deleteConfirmItems.length} selected files will be permanently deleted from Google Drive and your vault index.`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeleteConfirmItems(null)}
                aria-label="Close delete modal"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmItems(null)}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-95 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => executeBatchDelete(deleteConfirmItems)}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-600 text-xs font-semibold text-white transition hover:bg-rose-500 active:scale-95"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Lightbox Viewer + Responsive File Actions Drawer */}
      {selectedItem && (
        <div className="animate-fade-in fixed inset-0 z-50 flex flex-col bg-slate-950/95 text-white backdrop-blur-md">
          {/* Top Floating Bar */}
          <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-slate-950/70 px-3 py-2.5 sm:px-5 sm:py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={closeLightbox}
                aria-label="Close lightbox"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white transition hover:bg-white/20 active:scale-95"
              >
                <X className="h-5 w-5" />
              </button>

              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  {selectedVault && (
                    <span
                      className={`hidden shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold sm:inline-flex ${selectedVault.color.solidBadge}`}
                    >
                      {selectedVault.label} · {selectedVault.shortEmail}
                    </span>
                  )}
                  <h3 className="truncate text-sm font-semibold text-white">
                    {selectedItem.filename}
                  </h3>
                </div>
                <p className="truncate text-xs text-slate-400">
                  {selectedVault ? `${selectedVault.label} • ` : ''}
                  {formatBytes(selectedItem.size_bytes, selectedIsWorkspace)} •{' '}
                  {selectedIndex >= 0 ? `${selectedIndex + 1} of ${displayedItems.length}` : ''}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {selectedCategory === 'photos' && mode === 'live' && (
                <button
                  type="button"
                  onClick={() => setZoomed((z) => !z)}
                  aria-label={zoomed ? 'Zoom out' : 'Zoom in'}
                  title={zoomed ? 'Zoom out' : 'Zoom in'}
                  className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-white transition hover:bg-white/20 active:scale-95"
                >
                  {zoomed ? <ZoomOut className="h-4 w-4" /> : <ZoomIn className="h-4 w-4" />}
                </button>
              )}

              {mode === 'live' && (
                <button
                  type="button"
                  onClick={(e) => handleShareItem(e, selectedItem)}
                  aria-label="Share file"
                  title="Share file"
                  className="flex h-11 items-center gap-1.5 rounded-xl bg-white/10 px-3 text-xs font-semibold text-white transition hover:bg-white/20 active:scale-95"
                >
                  <Share2 className="h-4 w-4" />
                  <span className="hidden sm:inline">Share</span>
                </button>
              )}

              {mode === 'live' && !selectedIsWorkspace && (
                <a
                  href={`${API_ORIGIN}/api/media/${selectedItem.id}/download${tokenQuery}`}
                  download={selectedItem.filename}
                  className="flex h-11 items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500 active:scale-95"
                >
                  <Download className="h-4 w-4" />
                  <span className="hidden sm:inline">Download</span>
                </a>
              )}

              {selectedItem.web_content_link && (
                <a
                  href={selectedItem.web_content_link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex h-11 items-center gap-1.5 rounded-xl bg-white/10 px-3 text-xs font-semibold text-white transition hover:bg-white/20 active:scale-95"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span className="hidden sm:inline">Open in Drive</span>
                </a>
              )}

              <button
                type="button"
                onClick={() => setShowInspector((v) => !v)}
                className={`flex h-11 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition active:scale-95 ${
                  showInspector
                    ? 'bg-white text-slate-950'
                    : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                <SlidersHorizontal className="h-4 w-4" />
                <span className="hidden sm:inline">Manage</span>
              </button>
            </div>
          </div>

          {/* Center Media Stage */}
          <div
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            className="relative flex flex-1 items-center justify-center overflow-hidden p-3 sm:p-8"
          >
            {displayedItems.length > 1 && (
              <button
                type="button"
                onClick={() => goToRelative(-1)}
                aria-label="Previous file"
                className="absolute left-3 top-1/2 z-20 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur-md transition hover:bg-white/25 active:scale-95 md:flex"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
            )}

            {mode === 'live' && selectedCategory === 'photos' ? (
              <div className="flex max-h-full max-w-full items-center justify-center overflow-auto">
                <img
                  key={selectedItem.id}
                  src={`${API_ORIGIN}/api/media/${selectedItem.id}/stream${tokenQuery}`}
                  alt={selectedItem.filename}
                  onClick={() => setZoomed((z) => !z)}
                  className={`animate-modal-pop max-h-[75vh] max-w-full cursor-zoom-in rounded-xl object-contain transition-transform duration-300 ${
                    zoomed ? 'scale-150 cursor-zoom-out sm:scale-[1.85]' : 'scale-100'
                  }`}
                />
              </div>
            ) : mode === 'live' && selectedCategory === 'videos' ? (
              <video
                key={selectedItem.id}
                src={`${API_ORIGIN}/api/media/${selectedItem.id}/stream${tokenQuery}`}
                controls
                autoPlay
                playsInline
                className="animate-modal-pop max-h-[75vh] max-w-full rounded-2xl bg-black shadow-2xl"
              />
            ) : (
              <div className="animate-modal-pop flex w-full max-w-md flex-col items-center rounded-3xl border border-white/10 bg-slate-900/90 p-7 text-center shadow-2xl">
                <div
                  className={`flex h-20 w-20 items-center justify-center rounded-3xl ${selectedCatStyle.iconBg}`}
                >
                  {renderFileIcon(selectedItem, 'h-10 w-10')}
                </div>
                <span
                  className={`mt-4 rounded-full border px-3 py-0.5 text-xs font-bold tracking-wider ${selectedCatStyle.badge}`}
                >
                  {getFileBadge(selectedItem)}
                </span>
                <h4 className="mt-3 break-all text-base font-bold text-white">
                  {selectedItem.filename}
                </h4>
                <p className="mt-1 text-xs text-slate-400">
                  {formatBytes(selectedItem.size_bytes, selectedIsWorkspace)} •{' '}
                  {selectedItem.mime_type}
                </p>

                <div className="mt-5 flex w-full flex-wrap gap-2">
                  {mode === 'live' && !selectedIsWorkspace && (
                    <a
                      href={`${API_ORIGIN}/api/media/${selectedItem.id}/download${tokenQuery}`}
                      download={selectedItem.filename}
                      className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white transition hover:bg-indigo-500 active:scale-95"
                    >
                      <Download className="h-4 w-4" />
                      Download File
                    </a>
                  )}
                  {selectedItem.web_content_link && (
                    <a
                      href={selectedItem.web_content_link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-white/10 px-4 text-xs font-semibold text-white transition hover:bg-white/20 active:scale-95"
                    >
                      <ExternalLink className="h-4 w-4" />
                      Open in Drive
                    </a>
                  )}
                </div>
              </div>
            )}

            {displayedItems.length > 1 && (
              <button
                type="button"
                onClick={() => goToRelative(1)}
                aria-label="Next file"
                className="absolute right-3 top-1/2 z-20 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur-md transition hover:bg-white/25 active:scale-95 md:flex"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            )}
          </div>

          {/* Bottom Floating Bar */}
          <div className="flex items-center justify-between gap-2 border-t border-white/10 bg-slate-950/75 px-3 py-2.5 sm:px-5">
            <div className="flex items-center gap-1.5 md:hidden">
              {displayedItems.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => goToRelative(-1)}
                    aria-label="Previous file"
                    className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-white active:scale-95"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => goToRelative(1)}
                    aria-label="Next file"
                    className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-white active:scale-95"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              )}
            </div>

            <div className="hidden text-xs text-slate-400 md:block">
              Use <kbd className="rounded bg-white/10 px-1.5 py-0.5 text-[10px]">←</kbd>{' '}
              <kbd className="rounded bg-white/10 px-1.5 py-0.5 text-[10px]">→</kbd> to navigate •{' '}
              <kbd className="rounded bg-white/10 px-1.5 py-0.5 text-[10px]">Esc</kbd> to close
            </div>

            <div className="flex flex-1 items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowInspector(true)}
                className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-white/10 px-3.5 text-xs font-semibold text-white transition hover:bg-white/20 active:scale-95"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Rename</span>
              </button>
              <button
                type="button"
                onClick={() => setShowInspector(true)}
                className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-white/10 px-3.5 text-xs font-semibold text-white transition hover:bg-white/20 active:scale-95"
              >
                <ArrowRightLeft className="h-3.5 w-3.5" />
                <span>Move Vault</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setDeleteConfirmItems([selectedItem])}
                className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-rose-500/20 px-3.5 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/35 active:scale-95 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Delete</span>
              </button>
            </div>
          </div>

          {/* Responsive Inspector / Rename / Move Sheet */}
          {showInspector && (
            <div
              className="animate-fade-in fixed inset-0 z-[55] flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
              onClick={() => setShowInspector(false)}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="animate-sheet-up sm:animate-modal-pop max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl sm:rounded-3xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
              >
                <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      Manage File
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {formatBytes(selectedItem.size_bytes, selectedIsWorkspace)} •{' '}
                      {selectedItem.mime_type}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowInspector(false)}
                    className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-5">
                  {/* Rename Form */}
                  <form onSubmit={handleRename} className="space-y-1.5">
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                      <Pencil className="h-3.5 w-3.5" />
                      Rename File
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        disabled={busy}
                        className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                      />
                      <button
                        type="submit"
                        disabled={
                          busy || !renameValue.trim() || renameValue.trim() === selectedItem.filename
                        }
                        className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white transition hover:bg-indigo-500 active:scale-95 disabled:opacity-40"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Save
                      </button>
                    </div>
                  </form>

                  {/* Move Across Vaults */}
                  <div>
                    <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                      <ArrowRightLeft className="h-3.5 w-3.5" />
                      <span>
                        Currently in {selectedVault ? selectedVault.label : 'Vault'} — Transfer to:
                      </span>
                    </div>
                    {selectedIsWorkspace ? (
                      <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                        Native Google Workspace files (Docs, Sheets, Slides) cannot be moved across vaults as raw binary files.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {vaults.map((vault) => {
                          const isCurrent = Number(vault.id) === Number(selectedItem.account_id);
                          return (
                            <button
                              key={vault.id}
                              type="button"
                              disabled={isCurrent || busy}
                              onClick={() => handleMove(vault.id)}
                              className={`flex min-h-[44px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition active:scale-95 ${
                                isCurrent
                                  ? `${vault.color.badge} font-semibold`
                                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-white disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:border-indigo-500/50'
                              }`}
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <span className={`h-2 w-2 shrink-0 rounded-full ${vault.color.dot}`} />
                                <span className="truncate">
                                  {vault.label} · {vault.shortEmail}
                                </span>
                              </span>
                              {isCurrent && (
                                <span className="shrink-0 text-[10px] font-bold uppercase">
                                  Here
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                    <Hash className="h-4 w-4 shrink-0 text-slate-400" />
                    <span className="truncate font-mono">{selectedItem.sha256_hash}</span>
                  </div>

                  {actionError && (
                    <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      <span>{actionError}</span>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setDeleteConfirmItems([selectedItem])}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 py-2.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-100 active:scale-95 disabled:opacity-50 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-4 w-4" />
                    {busy ? 'Processing...' : 'Delete Permanently from Drive & Index'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
