import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRightLeft,
  Calendar,
  Check,
  CheckSquare,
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
  Play,
  Search,
  Share2,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { API_ORIGIN, getAccessPin, getAuthToken } from '../lib/api.js';
import {
  downloadCloudFile,
  shareCloudFile,
  shareCloudFilesBatch,
} from '../lib/nativeBridge.js';
import {
  formatBytes,
  formatDuration,
  getDateSectionMeta,
  getItemTimestampMs,
  getNameSizeKey,
  groupItemsByDate,
  useLongPress,
} from '../lib/mediaUtils.js';
import { useBackHandler } from '../lib/backNavigation.js';
import CustomSelect from './CustomSelect.jsx';
import MediaViewerModal from './MediaViewerModal.jsx';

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
    badge:
      'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30',
  },
  videos: {
    iconBg: 'bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400',
    badge:
      'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30',
  },
  documents: {
    iconBg: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400',
    badge:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
  },
  archives: {
    iconBg: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400',
    badge:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
  },
  other: {
    iconBg: 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400',
    badge:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
  },
};

const DOC_EXTENSIONS = new Set([
  'pdf',
  'doc',
  'docx',
  'txt',
  'md',
  'rtf',
  'odt',
  'xls',
  'xlsx',
  'ods',
  'csv',
  'ppt',
  'pptx',
  'odp',
]);

const ARCHIVE_APP_EXTENSIONS = new Set([
  'zip',
  'rar',
  '7z',
  'tar',
  'gz',
  'bz2',
  'xz',
  'apk',
  'aab',
  'exe',
  'msi',
  'dmg',
  'pkg',
  'deb',
  'rpm',
  'iso',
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

export default function GalleryView({
  media,
  vaults,
  vaultById,
  mode,
  loading,
  localNameSizeKeys,
  downloadedCloudIds,
  onMarkDownloaded,
  onMoveItem,
  onDeleteItem,
  onRenameItem,
  onRefreshData,
}) {
  const [filterAccountId, setFilterAccountId] = useState(0);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('newest');

  // Card 3-dot popover, filter menu & quick modals
  const [openMenuId, setOpenMenuId] = useState(null);
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [moveModalItems, setMoveModalItems] = useState(null);
  const [deleteConfirmItems, setDeleteConfirmItems] = useState(null);

  // Bulk Select state
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [bulkProgress, setBulkProgress] = useState(null);
  const [sharingBatch, setSharingBatch] = useState(false);

  // Full-Screen Viewer state
  const [viewerIndex, setViewerIndex] = useState(-1);
  const [showInspector, setShowInspector] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [toastMessage, setToastMessage] = useState('');
  const [failedThumbIds, setFailedThumbIds] = useState(() => new Set());

  const bulkAbortRef = useRef(false);
  const toastTimerRef = useRef(null);

  const authToken = getAuthToken();
  const accessPin = getAccessPin();
  const queryParts = [];
  if (authToken) queryParts.push(`token=${encodeURIComponent(authToken)}`);
  if (accessPin) queryParts.push(`accessPin=${encodeURIComponent(accessPin)}`);
  const tokenQuery = queryParts.length > 0 ? `?${queryParts.join('&')}` : '';
  const showVaultBadge = filterAccountId === 0;

  const showToast = useCallback((msg) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastMessage(msg);
    toastTimerRef.current = setTimeout(() => setToastMessage(''), 2800);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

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

  useEffect(() => {
    if (!filterMenuOpen) return;
    function handleClose() {
      setFilterMenuOpen(false);
    }
    function handleKey(e) {
      if (e.key === 'Escape') setFilterMenuOpen(false);
    }
    document.addEventListener('click', handleClose);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('click', handleClose);
      window.removeEventListener('keydown', handleKey);
    };
  }, [filterMenuOpen]);

  useBackHandler(Boolean(deleteConfirmItems), 60, () => setDeleteConfirmItems(null));
  useBackHandler(Boolean(moveModalItems), 60, () => setMoveModalItems(null));
  useBackHandler(Boolean(openMenuId), 45, () => setOpenMenuId(null));
  useBackHandler(filterMenuOpen, 45, () => setFilterMenuOpen(false));
  useBackHandler(selectMode, 20, () => {
    setSelectMode(false);
    setSelectedIds(new Set());
  });

  const accountFiltered = useMemo(() => {
    if (filterAccountId === 0) return media;
    return media.filter((m) => Number(m.account_id) === Number(filterAccountId));
  }, [media, filterAccountId]);

  const categoryCounts = useMemo(() => {
    const counts = {
      all: accountFiltered.length,
      photos: 0,
      videos: 0,
      documents: 0,
      archives: 0,
      other: 0,
    };
    for (const item of accountFiltered) {
      counts[getFileCategory(item)] += 1;
    }
    return counts;
  }, [accountFiltered]);

  const preDateFiltered = useMemo(() => {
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
        const tA = getItemTimestampMs(a);
        const tB = getItemTimestampMs(b);
        return tB - tA || Number(b.id) - Number(a.id);
      });
    }
    return sorted;
  }, [accountFiltered, categoryFilter, searchQuery, sortBy]);

  const allDateSections = useMemo(() => groupItemsByDate(preDateFiltered), [preDateFiltered]);

  useEffect(() => {
    if (dateFilter !== 'all' && !allDateSections.some((s) => s.key === dateFilter)) {
      setDateFilter('all');
    }
  }, [allDateSections, dateFilter]);

  const visibleSections = useMemo(() => {
    if (sortBy !== 'newest') {
      const items =
        dateFilter === 'all'
          ? preDateFiltered
          : preDateFiltered.filter(
              (item) => getDateSectionMeta(getItemTimestampMs(item)).key === dateFilter
            );
      if (items.length === 0) return [];
      const activeSection = allDateSections.find((s) => s.key === dateFilter);
      return [
        {
          key: dateFilter === 'all' ? sortBy : dateFilter,
          label:
            dateFilter === 'all'
              ? sortBy === 'largest'
                ? 'Largest First'
                : 'Name A–Z'
              : activeSection?.label || 'Filtered',
          items,
        },
      ];
    }

    if (dateFilter === 'all') return allDateSections;
    return allDateSections.filter((s) => s.key === dateFilter);
  }, [allDateSections, dateFilter, preDateFiltered, sortBy]);

  const displayedItems = useMemo(
    () => visibleSections.flatMap((section) => section.items),
    [visibleSections]
  );

  // Keep viewer index in sync when list changes
  useEffect(() => {
    if (viewerIndex >= displayedItems.length) {
      setViewerIndex(displayedItems.length > 0 ? displayedItems.length - 1 : -1);
    }
  }, [displayedItems.length, viewerIndex]);

  const selectedItem = viewerIndex >= 0 ? displayedItems[viewerIndex] || null : null;

  useEffect(() => {
    if (selectedItem) {
      setRenameValue(selectedItem.filename || '');
      setActionError('');
    }
  }, [selectedItem]);

  // Escape key for Move & Delete modals
  useEffect(() => {
    if (!moveModalItems && !deleteConfirmItems) return;
    function onKeyDown(e) {
      if (e.key === 'Escape') {
        if (deleteConfirmItems) setDeleteConfirmItems(null);
        else if (moveModalItems) setMoveModalItems(null);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [moveModalItems, deleteConfirmItems]);

  const allDisplayedSelected =
    displayedItems.length > 0 && displayedItems.every((item) => selectedIds.has(item.id));

  const selectedObjects = useMemo(
    () => media.filter((m) => selectedIds.has(m.id)),
    [media, selectedIds]
  );

  const openViewerAtItem = useCallback(
    (item, openDetails = false) => {
      const idx = displayedItems.findIndex((i) => Number(i.id) === Number(item.id));
      setActionError('');
      setShowInspector(openDetails);
      setRenameValue(item.filename || '');
      setViewerIndex(idx >= 0 ? idx : 0);
    },
    [displayedItems]
  );

  const closeViewer = useCallback(() => {
    setActionError('');
    setShowInspector(false);
    setViewerIndex(-1);
  }, []);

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

  function toggleSectionSelection(sectionItems) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const allSelected = sectionItems.every((it) => next.has(it.id));
      for (const it of sectionItems) {
        if (allSelected) next.delete(it.id);
        else next.add(it.id);
      }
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

  const handleLongPressItem = useCallback((itemId) => {
    setOpenMenuId(null);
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

  function getDownloadUrl(item) {
    if (!item) return '';
    if (isGoogleWorkspaceDoc(item)) return item.web_content_link || '';
    if (mode !== 'live') return '';
    return `${API_ORIGIN ? API_ORIGIN : window.location.origin}/api/media/${item.id}/download${tokenQuery}`;
  }

  function isItemSavedOnDevice(item) {
    if (!item) return false;
    if (downloadedCloudIds?.has(Number(item.id))) return true;
    const key = getNameSizeKey(item.filename, item.size_bytes);
    return Boolean(localNameSizeKeys?.has(key));
  }

  async function handleShareItem(item) {
    if (!item) return;
    setActionError('');
    try {
      const downloadUrl = getDownloadUrl(item);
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

  async function handleShareSelected() {
    if (selectedObjects.length === 0 || sharingBatch) return;
    const shareable = selectedObjects
      .map((item) => ({ filename: item.filename, downloadUrl: getDownloadUrl(item) }))
      .filter((entry) => Boolean(entry.downloadUrl));

    if (shareable.length === 0) {
      showToast('Share is available in Live mode for files with download links.');
      return;
    }

    setSharingBatch(true);
    try {
      const res = await shareCloudFilesBatch(shareable);
      if (res?.method === 'copied') {
        showToast(`Copied links for ${shareable.length} files`);
      }
    } catch (err) {
      showToast(err.message || 'Failed to share selected files');
    } finally {
      setSharingBatch(false);
    }
  }

  async function handleDownloadItem(item) {
    if (!item) return;
    setActionError('');
    try {
      const downloadUrl = getDownloadUrl(item);
      if (!downloadUrl || isGoogleWorkspaceDoc(item)) {
        throw new Error('Direct device download is unavailable for this file.');
      }
      const res = await downloadCloudFile({
        filename: item.filename,
        downloadUrl,
        mimeType: item.mime_type,
      });
      onMarkDownloaded?.(item);
      showToast(
        res?.method === 'mediastore'
          ? `Saved ${item.filename} to device gallery`
          : `Downloaded ${item.filename}`
      );
    } catch (err) {
      setActionError(err.message || 'Failed to download file');
      showToast(err.message || 'Failed to download file');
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
        setRenameValue(updated.filename || trimmed);
        showToast('File renamed');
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
      await onMoveItem(selectedItem.id, targetAcId);
      const label = vaultById.get(Number(targetAcId))?.label || 'vault';
      showToast(`Moved to ${label}`);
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

    setDeleteConfirmItems(null);
    if (selectedItem && queue.some((it) => Number(it.id) === Number(selectedItem.id))) {
      closeViewer();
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

  const getViewerDescriptor = useCallback(
    (item) => {
      const category = getFileCategory(item);
      const isWorkspace = isGoogleWorkspaceDoc(item);
      const vault = vaultById.get(Number(item.account_id));
      const catStyle = CATEGORY_STYLES[category] || CATEGORY_STYLES.other;
      const grad = item.gradient || ['#4f46e5', '#1e1b4b'];
      const kind =
        mode === 'live' && category === 'photos'
          ? 'image'
          : mode === 'live' && category === 'videos'
          ? 'video'
          : 'custom';

      return {
        key: `cloud-${item.id}`,
        kind,
        src:
          kind === 'image' || kind === 'video'
            ? `${API_ORIGIN}/api/media/${item.id}/stream${tokenQuery}`
            : '',
        filename: item.filename,
        sizeBytes: item.size_bytes,
        isWorkspace,
        mimeType: item.mime_type,
        timestampMs: getItemTimestampMs(item),
        subtitle: vault ? vault.label : undefined,
        isSavedOnDevice: isItemSavedOnDevice(item),
        canDownload: mode === 'live' && !isWorkspace,
        isBackedUp: true,
        renderFallback: () => {
          if (mode === 'demo' && (category === 'photos' || category === 'videos')) {
            return (
              <div
                className="flex h-72 w-72 flex-col items-center justify-center rounded-3xl p-6 text-center shadow-2xl sm:h-96 sm:w-96"
                style={{ background: `linear-gradient(135deg, ${grad[0]}, ${grad[1]})` }}
              >
                {category === 'videos' ? (
                  <Film className="h-12 w-12 text-white/90" />
                ) : (
                  <ImageIcon className="h-12 w-12 text-white/90" />
                )}
                <p className="mt-3 break-all text-sm font-semibold text-white">{item.filename}</p>
                <p className="mt-1 text-xs text-white/75">Preview Mode</p>
              </div>
            );
          }

          return (
            <div className="animate-modal-pop flex w-full max-w-md flex-col items-center rounded-3xl border border-white/10 bg-slate-900/90 p-7 text-center shadow-2xl">
              <div
                className={`flex h-20 w-20 items-center justify-center rounded-3xl ${catStyle.iconBg}`}
              >
                {renderFileIcon(item, 'h-10 w-10')}
              </div>
              <span
                className={`mt-4 rounded-full border px-3 py-0.5 text-xs font-bold tracking-wider ${catStyle.badge}`}
              >
                {getFileBadge(item)}
              </span>
              <h4 className="mt-3 break-all text-base font-bold text-white">{item.filename}</h4>
              <p className="mt-1 text-xs text-slate-400">
                {formatBytes(item.size_bytes, isWorkspace)} • {item.mime_type}
              </p>
              {item.web_content_link && (
                <a
                  href={item.web_content_link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-5 inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-white/10 px-4 text-xs font-semibold text-white transition hover:bg-white/20 active:scale-95"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span>Open in Drive</span>
                </a>
              )}
            </div>
          );
        },
      };
    },
    [downloadedCloudIds, localNameSizeKeys, mode, tokenQuery, vaultById]
  );

  return (
    <div className="animate-fade-in space-y-3">
      {/* Feedback Toast */}
      {toastMessage && (
        <div className="animate-fade-in fixed bottom-24 left-1/2 z-[80] -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-xl md:bottom-8 dark:bg-white dark:text-slate-950">
          {toastMessage}
        </div>
      )}

      {/* Unobstructed Floating Bulk Progress Banner */}
      {bulkProgress && (
        <div className="animate-modal-pop fixed left-1/2 top-4 z-[80] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-2xl border border-indigo-400/40 bg-slate-900/95 p-3.5 text-white shadow-2xl backdrop-blur-xl">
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

      {/* Compact Mobile-First Toolbar (Row 1: Vault + Type Dropdowns; Row 2: Search + Filter + Select) */}
      <div className="space-y-2 rounded-2xl border border-slate-200/90 bg-white p-2.5 shadow-sm sm:p-3 dark:border-slate-800 dark:bg-slate-900/80">
        {/* Row 1: Vault & Type Dropdowns */}
        <div className="grid grid-cols-2 gap-2">
          <CustomSelect
            ariaLabel="Filter by vault"
            value={filterAccountId}
            onChange={(val) => setFilterAccountId(Number(val))}
            menuAlign="left"
            menuClassName="min-w-[235px]"
            options={[
              {
                value: 0,
                label: `All Vaults (${media.length})`,
                sublabel:
                  vaults.length > 0
                    ? `${vaults.length} linked vault${vaults.length === 1 ? '' : 's'}`
                    : undefined,
                dotClass: 'bg-gradient-to-tr from-indigo-500 via-violet-500 to-sky-500',
              },
              ...vaults.map((vault) => {
                const count = media.filter((m) => Number(m.account_id) === Number(vault.id)).length;
                return {
                  value: vault.id,
                  label: `${vault.label} (${count})`,
                  sublabel: (vault.email || '').toLowerCase(),
                  lowercaseSublabel: true,
                  dotClass: vault.color.dot,
                  softBgClass: `${vault.color.softBg} text-slate-900 dark:text-white`,
                };
              }),
            ]}
          />

          <CustomSelect
            ariaLabel="Filter by file type"
            value={categoryFilter}
            onChange={(val) => setCategoryFilter(String(val))}
            menuAlign="right"
            menuClassName="min-w-[195px]"
            options={CATEGORY_TABS.map((tab) => ({
              value: tab.id,
              label: `${tab.id === 'all' ? 'All Types' : tab.label} (${categoryCounts[tab.id]})`,
              dotClass: tab.dot,
            }))}
          />
        </div>

        {/* Row 2: Search, Date/Sort Filter Popover, and Select */}
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search files..."
              className="min-h-[38px] w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder-slate-400 outline-none transition focus:border-indigo-500 focus:bg-white dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 dark:placeholder-slate-500 dark:focus:border-indigo-500"
            />
          </div>

          <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setFilterMenuOpen((prev) => !prev)}
              aria-label="Date and sort filters"
              className={`relative flex min-h-[38px] items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition active:scale-95 ${
                filterMenuOpen || dateFilter !== 'all' || sortBy !== 'newest'
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-500/60 dark:bg-indigo-500/15 dark:text-indigo-300'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Filter</span>
              {(dateFilter !== 'all' || sortBy !== 'newest') && (
                <span className="h-1.5 w-1.5 rounded-full bg-indigo-600 dark:bg-indigo-400" />
              )}
            </button>

            {filterMenuOpen && (
              <div className="animate-modal-pop absolute right-0 top-11 z-40 w-64 space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 text-slate-800 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                {allDateSections.length > 0 && (
                  <div className="space-y-1">
                    <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      <Calendar className="h-3 w-3" />
                      Date
                    </label>
                    <CustomSelect
                      ariaLabel="Filter by date"
                      value={dateFilter}
                      onChange={(val) => setDateFilter(String(val))}
                      leftIcon={Calendar}
                      menuAlign="left"
                      options={[
                        { value: 'all', label: `All Dates (${preDateFiltered.length})` },
                        ...allDateSections.map((sec) => ({
                          value: sec.key,
                          label: `${sec.label} (${sec.items.length})`,
                        })),
                      ]}
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Sort Order
                  </label>
                  <CustomSelect
                    ariaLabel="Sort files"
                    value={sortBy}
                    onChange={(val) => setSortBy(String(val))}
                    menuAlign="left"
                    options={[
                      { value: 'newest', label: 'Sort: Newest' },
                      { value: 'largest', label: 'Sort: Largest First' },
                      { value: 'name', label: 'Sort: Name A-Z' },
                    ]}
                  />
                </div>

                {(dateFilter !== 'all' || sortBy !== 'newest') && (
                  <button
                    type="button"
                    onClick={() => {
                      setDateFilter('all');
                      setSortBy('newest');
                    }}
                    className="w-full rounded-xl border border-slate-200 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            )}
          </div>

          {selectMode && displayedItems.length > 0 && (
            <button
              type="button"
              onClick={toggleSelectAllDisplayed}
              className="min-h-[38px] shrink-0 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 active:scale-95 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
            >
              {allDisplayedSelected ? 'None' : 'All'}
            </button>
          )}

          <button
            type="button"
            onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))}
            disabled={displayedItems.length === 0 && !selectMode}
            className={`flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition active:scale-95 disabled:opacity-40 ${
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

      {/* Skeleton Shimmer Grid OR Date-Grouped Grid */}
      {loading && media.length === 0 ? (
        <div className="grid grid-cols-3 gap-1 sm:grid-cols-4 sm:gap-1.5 md:grid-cols-5 lg:grid-cols-6">
          {Array.from({ length: 18 }).map((_, idx) => (
            <div
              key={idx}
              className="pv-skeleton aspect-square rounded-lg border border-slate-200/40 sm:rounded-xl dark:border-slate-800/40"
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
                    const category = getFileCategory(item);
                    const catStyle = CATEGORY_STYLES[category] || CATEGORY_STYLES.other;
                    const isVisualMedia = category === 'photos' || category === 'videos';
                    const isVideo = category === 'videos';
                    const showThumb =
                      mode === 'live' && isVisualMedia && !failedThumbIds.has(item.id);
                    const grad = item.gradient || ['#4f46e5', '#1e1b4b'];
                    const itemVault = vaultById.get(Number(item.account_id));
                    const isWorkspace = isGoogleWorkspaceDoc(item);
                    const isSelected = selectedIds.has(item.id);
                    const menuOpen = openMenuId === item.id;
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
                            toggleCardSelection(item.id);
                          } else {
                            setOpenMenuId(null);
                            openViewerAtItem(item);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            if (selectMode) toggleCardSelection(item.id);
                            else openViewerAtItem(item);
                          }
                        }}
                        className={`group relative aspect-square cursor-pointer select-none rounded-lg bg-slate-200 text-left transition duration-150 focus:outline-none sm:rounded-xl dark:bg-slate-900 ${
                          menuOpen ? 'z-30' : 'z-0'
                        } ${
                          isSelected
                            ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-950'
                            : ''
                        }`}
                      >
                        {/* Inner Clipped Visual Layer */}
                        <div
                          className={`relative h-full w-full overflow-hidden rounded-lg transition duration-200 sm:rounded-xl ${
                            isSelected ? 'scale-95' : ''
                          }`}
                        >
                          {showThumb ? (
                            <img
                              src={`${API_ORIGIN}/api/media/${item.id}/thumbnail${tokenQuery}`}
                              alt={item.filename}
                              loading="lazy"
                              draggable={false}
                              onError={() => markThumbFailed(item.id)}
                              className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]"
                            />
                          ) : mode === 'demo' && isVisualMedia ? (
                            <div
                              className="h-full w-full transition duration-300 group-hover:scale-[1.02]"
                              style={{
                                background: `linear-gradient(135deg, ${grad[0]}, ${grad[1]})`,
                              }}
                            />
                          ) : (
                            <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-slate-50 pb-7 transition duration-200 group-hover:bg-slate-100/80 dark:bg-slate-950/90 dark:group-hover:bg-slate-900">
                              <div
                                className={`flex h-11 w-11 items-center justify-center rounded-xl transition duration-200 group-hover:scale-105 ${catStyle.iconBg}`}
                              >
                                {renderFileIcon(item, 'h-5 w-5')}
                              </div>
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[9px] font-bold tracking-wider ${catStyle.badge}`}
                              >
                                {getFileBadge(item)}
                              </span>
                            </div>
                          )}

                          {/* Bottom-Left: Subtle Video Play/Duration Badge */}
                          {isVideo && (
                            <span className="pointer-events-none absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-full bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
                              <Play className="h-2.5 w-2.5 fill-current" />
                              {durationLabel && <span>{durationLabel}</span>}
                            </span>
                          )}

                          {/* Filename label ONLY for non-visual documents/archives */}
                          {!isVisualMedia && (
                            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/45 to-transparent px-2 pb-1.5 pt-4">
                              <p className="truncate text-[10px] font-semibold text-white">
                                {item.filename}
                              </p>
                            </div>
                          )}
                        </div>

                        {/* Top-Left: Selection Checkbox OR Compact Vault Dot */}
                        {selectMode ? (
                          <span
                            className={`absolute left-1.5 top-1.5 z-20 flex h-6 w-6 items-center justify-center rounded-full border shadow-sm transition ${
                              isSelected
                                ? 'border-indigo-600 bg-indigo-600 text-white'
                                : 'border-white/85 bg-black/40 text-transparent backdrop-blur-sm'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" />
                          </span>
                        ) : (
                          showVaultBadge &&
                          itemVault && (
                            <span
                              title={itemVault.label}
                              className={`pointer-events-none absolute left-1.5 top-1.5 z-10 h-2.5 w-2.5 rounded-full border border-white/90 shadow-sm ${itemVault.color.dot}`}
                            />
                          )
                        )}

                        {/* Top-Right: Subtle 3-Dot Action Menu (hover/focus on visual tiles, always visible on docs) */}
                        {!selectMode && (
                          <div
                            className={`absolute right-1 top-1 z-20 transition ${
                              menuOpen || !isVisualMedia
                                ? 'opacity-100'
                                : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenMenuId((prev) => (prev === item.id ? null : item.id));
                              }}
                              aria-label={`Actions for ${item.filename}`}
                              className="flex h-6 w-6 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md transition hover:bg-black/75 active:scale-95"
                            >
                              <MoreVertical className="h-3.5 w-3.5" />
                            </button>

                            {menuOpen && (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="animate-modal-pop absolute right-0 top-7 z-40 w-44 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 text-slate-800 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                              >
                                {mode === 'live' && !isWorkspace ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      handleDownloadItem(item);
                                    }}
                                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-medium transition hover:bg-slate-100 dark:hover:bg-slate-800"
                                  >
                                    <Download className="h-3.5 w-3.5 text-indigo-500" />
                                    <span>Download</span>
                                  </button>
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
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      handleShareItem(item);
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
              disabled={busy || sharingBatch}
              onClick={exitSelectMode}
              aria-label="Clear selection"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white transition hover:bg-white/20 active:scale-95 disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </button>
            <span className="text-xs font-semibold">{selectedIds.size} selected</span>
          </div>

          <div className="flex items-center gap-1.5">
            {mode === 'live' && (
              <button
                type="button"
                disabled={busy || sharingBatch}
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
            )}

            <button
              type="button"
              disabled={busy || sharingBatch}
              onClick={() => setMoveModalItems(selectedObjects)}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-xs font-semibold text-white transition hover:bg-indigo-500 active:scale-95 disabled:opacity-50"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Move</span>
            </button>

            <button
              type="button"
              disabled={busy || sharingBatch}
              onClick={() => setDeleteConfirmItems(selectedObjects)}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-rose-600 px-3 text-xs font-semibold text-white transition hover:bg-rose-500 active:scale-95 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Delete</span>
            </button>
          </div>
        </div>
      )}

      {/* Quick Vault Picker Modal */}
      {moveModalItems && (
        <div
          className="animate-fade-in fixed inset-0 z-[75] flex items-end justify-center bg-black/65 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setMoveModalItems(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-sheet-up sm:animate-modal-pop w-full max-w-md rounded-t-3xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl sm:rounded-3xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
          >
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div>
                <h4 className="text-sm font-bold">
                  Move {moveModalItems.length === 1 ? 'File' : `${moveModalItems.length} Files`} to
                  Vault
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

      {/* Delete Confirmation Modal */}
      {deleteConfirmItems && (
        <div
          className="animate-fade-in fixed inset-0 z-[75] flex items-end justify-center bg-black/65 p-0 backdrop-blur-sm sm:items-center sm:p-4"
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

      {/* Enhanced Full-Screen Viewer */}
      <MediaViewerModal
        items={displayedItems}
        currentIndex={viewerIndex}
        onChangeIndex={setViewerIndex}
        onClose={closeViewer}
        getMediaDescriptor={getViewerDescriptor}
        onShare={handleShareItem}
        onDownload={handleDownloadItem}
        onBackup={() => {}}
        detailsOpenExternal={showInspector}
        onDetailsOpenChange={setShowInspector}
        renderDetailsExtra={(item) => {
          const vault = vaultById.get(Number(item.account_id));
          const isWorkspace = isGoogleWorkspaceDoc(item);

          return (
            <div className="space-y-4">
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
                    className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={
                      busy || !renameValue.trim() || renameValue.trim() === item.filename
                    }
                    className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white transition hover:bg-indigo-500 active:scale-95 disabled:opacity-40"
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
                    Currently in {vault ? vault.label : 'Vault'} — Transfer to:
                  </span>
                </div>
                {isWorkspace ? (
                  <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                    Native Google Workspace files (Docs, Sheets, Slides) cannot be moved across
                    vaults as raw binary files.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {vaults.map((v) => {
                      const isCurrent = Number(v.id) === Number(item.account_id);
                      return (
                        <button
                          key={v.id}
                          type="button"
                          disabled={isCurrent || busy}
                          onClick={() => handleMove(v.id)}
                          className={`flex min-h-[42px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition active:scale-95 ${
                            isCurrent
                              ? `${v.color.badge} font-semibold`
                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-white disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:border-indigo-500/50'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span className={`h-2 w-2 shrink-0 rounded-full ${v.color.dot}`} />
                            <span className="truncate">
                              {v.label} · {v.shortEmail}
                            </span>
                          </span>
                          {isCurrent && (
                            <span className="shrink-0 text-[10px] font-bold uppercase">Here</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {item.sha256_hash && (
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  <Hash className="h-4 w-4 shrink-0 text-slate-400" />
                  <span className="truncate font-mono">{item.sha256_hash}</span>
                </div>
              )}

              {item.web_content_link && (
                <a
                  href={item.web_content_link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-95 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span>Open in Google Drive</span>
                </a>
              )}

              {actionError && (
                <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{actionError}</span>
                </div>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={() => setDeleteConfirmItems([item])}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 py-2.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-100 active:scale-95 disabled:opacity-50 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
              >
                <Trash2 className="h-4 w-4" />
                {busy ? 'Processing...' : 'Delete Permanently from Drive & Index'}
              </button>
            </div>
          );
        }}
      />
    </div>
  );
}
