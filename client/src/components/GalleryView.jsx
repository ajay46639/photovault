import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRightLeft,
  Check,
  Download,
  ExternalLink,
  File,
  FileArchive,
  FileText,
  Film,
  Hash,
  Image as ImageIcon,
  Pencil,
  Search,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { API_ORIGIN, getAuthToken } from '../lib/api.js';

const CATEGORY_TABS = [
  { id: 'all', label: 'All' },
  { id: 'photos', label: 'Photos' },
  { id: 'videos', label: 'Videos' },
  { id: 'documents', label: 'Documents' },
  { id: 'archives', label: 'Archives & Apps' },
  { id: 'other', label: 'Other' },
];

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

function renderFileIcon(item, className = 'h-10 w-10 text-zinc-300') {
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
  accounts,
  mode,
  onMoveItem,
  onDeleteItem,
  onRenameItem,
}) {
  const [filterAccountId, setFilterAccountId] = useState(0);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('newest');

  const [selectedItem, setSelectedItem] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [failedThumbIds, setFailedThumbIds] = useState(() => new Set());

  const authToken = getAuthToken();
  const tokenQuery = authToken ? `?token=${encodeURIComponent(authToken)}` : '';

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

  function openModal(item) {
    setActionError('');
    setRenameValue(item.filename || '');
    setSelectedItem(item);
  }

  function closeModal() {
    setActionError('');
    setSelectedItem(null);
  }

  function markThumbFailed(itemId) {
    setFailedThumbIds((prev) => {
      if (prev.has(itemId)) return prev;
      const next = new Set(prev);
      next.add(itemId);
      return next;
    });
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

  async function handleDelete() {
    if (!selectedItem) return;
    setBusy(true);
    setActionError('');
    try {
      await onDeleteItem(selectedItem.id);
      setSelectedItem(null);
    } catch (err) {
      setActionError(err.message || 'Failed to delete item');
    } finally {
      setBusy(false);
    }
  }

  const selectedIsWorkspace = isGoogleWorkspaceDoc(selectedItem);
  const selectedCategory = selectedItem ? getFileCategory(selectedItem) : 'other';

  return (
    <div className="space-y-4">
      {/* Account Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setFilterAccountId(0)}
          className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
            filterAccountId === 0
              ? 'border-white bg-white text-zinc-950'
              : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
          }`}
        >
          All Vaults ({media.length})
        </button>
        {accounts.map((ac) => {
          const count = media.filter((m) => Number(m.account_id) === Number(ac.id)).length;
          return (
            <button
              key={ac.id}
              onClick={() => setFilterAccountId(ac.id)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                Number(filterAccountId) === Number(ac.id)
                  ? 'border-white bg-white text-zinc-950'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
              }`}
            >
              Ac #{ac.id} ({count})
            </button>
          );
        })}
      </div>

      {/* Category Filter Tabs + Search & Sort Controls */}
      <div className="flex flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORY_TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setCategoryFilter(tab.id)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                categoryFilter === tab.id
                  ? 'bg-zinc-100 text-zinc-950'
                  : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'
              }`}
            >
              {tab.label} ({categoryCounts[tab.id]})
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-56 sm:flex-none">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by filename..."
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-1.5 pl-8 pr-3 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-zinc-500"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-200 outline-none focus:border-zinc-500"
          >
            <option value="newest">Sort: Newest</option>
            <option value="largest">Sort: Largest First</option>
            <option value="name">Sort: Name A-Z</option>
          </select>
        </div>
      </div>

      {/* Unified File Grid */}
      {displayedItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-12 text-center">
          <p className="text-sm text-zinc-400">
            No files match this filter. Try uploading files or scanning your linked Google Drive accounts.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {displayedItems.map((item) => {
            const category = getFileCategory(item);
            const isVisualMedia = category === 'photos' || category === 'videos';
            const isVideo = category === 'videos';
            const showThumb = mode === 'live' && isVisualMedia && !failedThumbIds.has(item.id);
            const grad = item.gradient || ['#27272a', '#09090b'];

            return (
              <button
                key={item.id}
                onClick={() => openModal(item)}
                className="group relative aspect-square overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900 text-left transition hover:border-zinc-500"
              >
                {showThumb ? (
                  <img
                    src={`${API_ORIGIN}/api/media/${item.id}/thumbnail${tokenQuery}`}
                    alt={item.filename}
                    loading="lazy"
                    onError={() => markThumbFailed(item.id)}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                ) : mode === 'demo' && isVisualMedia ? (
                  <div
                    className="h-full w-full transition duration-300 group-hover:scale-105"
                    style={{
                      background: `linear-gradient(135deg, ${grad[0]}, ${grad[1]})`,
                    }}
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-zinc-950/90 pb-8 transition duration-300 group-hover:bg-zinc-900">
                    {renderFileIcon(item, 'h-10 w-10 text-zinc-300')}
                    <span className="rounded-md border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] font-semibold tracking-wider text-zinc-400">
                      {getFileBadge(item)}
                    </span>
                  </div>
                )}

                <span className="absolute right-2 top-2 rounded-md bg-black/75 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur-sm">
                  Ac #{item.account_id}
                </span>

                {isVideo && showThumb && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="rounded-full bg-black/60 p-2.5 backdrop-blur-sm">
                      <Film className="h-5 w-5 text-white" />
                    </div>
                  </div>
                )}

                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent p-2.5">
                  <p className="truncate text-xs font-medium text-white">{item.filename}</p>
                  <p className="text-[11px] text-zinc-400">
                    {formatBytes(item.size_bytes, isGoogleWorkspaceDoc(item))}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* File Inspector, Rename, Download, Move & Delete Modal */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
              <div className="min-w-0">
                <h3 className="truncate text-sm font-semibold text-white">{selectedItem.filename}</h3>
                <p className="text-xs text-zinc-400">
                  {formatBytes(selectedItem.size_bytes, selectedIsWorkspace)} • {selectedItem.mime_type}
                </p>
              </div>
              <button
                onClick={closeModal}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-5 p-5">
              {/* Preview */}
              {mode === 'live' && selectedCategory === 'photos' ? (
                <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
                  <img
                    src={`${API_ORIGIN}/api/media/${selectedItem.id}/stream${tokenQuery}`}
                    alt={selectedItem.filename}
                    className="max-h-72 w-full object-contain"
                  />
                </div>
              ) : mode === 'live' && selectedCategory === 'videos' ? (
                <div className="overflow-hidden rounded-xl border border-zinc-800 bg-black">
                  <video
                    src={`${API_ORIGIN}/api/media/${selectedItem.id}/stream${tokenQuery}`}
                    controls
                    playsInline
                    className="max-h-72 w-full object-contain"
                  />
                </div>
              ) : (
                <div className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-4">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900">
                    {renderFileIcon(selectedItem, 'h-6 w-6 text-zinc-200')}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-zinc-200">
                      {getFileBadge(selectedItem)} File
                    </p>
                    <p className="truncate text-xs text-zinc-400">{selectedItem.mime_type}</p>
                  </div>
                </div>
              )}

              {/* Quick Actions: Download & Open in Drive */}
              {(mode === 'live' && !selectedIsWorkspace) || selectedItem.web_content_link ? (
                <div className="flex flex-wrap gap-2">
                  {mode === 'live' && !selectedIsWorkspace && (
                    <a
                      href={`${API_ORIGIN}/api/media/${selectedItem.id}/download${tokenQuery}`}
                      download={selectedItem.filename}
                      className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-zinc-200"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </a>
                  )}
                  {selectedItem.web_content_link && (
                    <a
                      href={selectedItem.web_content_link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-2 text-xs font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open in Drive
                    </a>
                  )}
                </div>
              ) : null}

              {/* Rename Form */}
              <form onSubmit={handleRename} className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                  <Pencil className="h-3.5 w-3.5" />
                  Rename File
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    disabled={busy}
                    className="min-w-0 flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-zinc-500"
                  />
                  <button
                    type="submit"
                    disabled={busy || !renameValue.trim() || renameValue.trim() === selectedItem.filename}
                    className="flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:border-white hover:text-white disabled:opacity-40"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Save
                  </button>
                </div>
              </form>

              <div className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-xs text-zinc-400">
                <Hash className="h-4 w-4 shrink-0 text-zinc-500" />
                <span className="truncate font-mono">{selectedItem.sha256_hash}</span>
              </div>

              {/* Transfer Across Accounts */}
              <div>
                <div className="mb-2 flex items-center gap-2 text-xs font-medium text-zinc-300">
                  <ArrowRightLeft className="h-3.5 w-3.5" />
                  <span>Currently in Account #{selectedItem.account_id} — Transfer to:</span>
                </div>
                {selectedIsWorkspace ? (
                  <p className="rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-xs text-zinc-400">
                    Native Google Workspace files (Docs, Sheets, Slides) cannot be moved across accounts as raw binary files.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {accounts.map((ac) => {
                      const isCurrent = Number(ac.id) === Number(selectedItem.account_id);
                      return (
                        <button
                          key={ac.id}
                          disabled={isCurrent || busy}
                          onClick={() => handleMove(ac.id)}
                          className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                            isCurrent
                              ? 'border-white bg-white/10 font-semibold text-white'
                              : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-600 disabled:opacity-50'
                          }`}
                        >
                          <span className="truncate">
                            Ac #{ac.id} ({ac.email.split('@')[0]})
                          </span>
                          {isCurrent && <span className="text-[10px] text-emerald-400">HERE</span>}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {actionError && (
                <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{actionError}</span>
                </div>
              )}

              <button
                disabled={busy}
                onClick={handleDelete}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 py-2.5 text-xs font-semibold text-red-400 transition hover:bg-red-500/20 disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
                {busy ? 'Processing...' : 'Delete Permanently from Drive & Index'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
