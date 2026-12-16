import React, { useState } from 'react';
import { Film, ArrowRightLeft, Trash2, X, Hash, AlertCircle } from 'lucide-react';
import { API_ORIGIN, getAuthToken } from '../lib/api.js';

function formatBytes(bytes) {
  const num = Number(bytes || 0);
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}

export default function GalleryView({
  media,
  accounts,
  mode,
  onMoveItem,
  onDeleteItem,
}) {
  const [filterAccountId, setFilterAccountId] = useState(0);
  const [selectedItem, setSelectedItem] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const authToken = getAuthToken();
  const tokenQuery = authToken ? `?token=${encodeURIComponent(authToken)}` : '';

  const filtered =
    filterAccountId === 0
      ? media
      : media.filter((m) => Number(m.account_id) === Number(filterAccountId));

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

  return (
    <div className="space-y-6">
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

      {/* Media Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-12 text-center">
          <p className="text-sm text-zinc-400">No photos or videos in this view yet.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {filtered.map((item) => {
            const isVideo = item.mime_type?.startsWith('video/');
            const grad = item.gradient || ['#27272a', '#09090b'];
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActionError('');
                  setSelectedItem(item);
                }}
                className="group relative aspect-square overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900 text-left transition hover:border-zinc-500"
              >
                {mode === 'live' ? (
                  <img
                    src={`${API_ORIGIN}/api/media/${item.id}/thumbnail${tokenQuery}`}
                    alt={item.filename}
                    loading="lazy"
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div
                    className="h-full w-full transition duration-300 group-hover:scale-105"
                    style={{
                      background: `linear-gradient(135deg, ${grad[0]}, ${grad[1]})`,
                    }}
                  />
                )}

                <span className="absolute right-2 top-2 rounded-md bg-black/75 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur-sm">
                  Ac #{item.account_id}
                </span>

                {isVideo && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="rounded-full bg-black/60 p-2.5 backdrop-blur-sm">
                      <Film className="h-5 w-5 text-white" />
                    </div>
                  </div>
                )}

                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent p-2.5">
                  <p className="truncate text-xs font-medium text-white">{item.filename}</p>
                  <p className="text-[11px] text-zinc-400">{formatBytes(item.size_bytes)}</p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Inspector & Cross-Account Move Modal */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
              <div className="min-w-0">
                <h3 className="truncate text-sm font-semibold text-white">{selectedItem.filename}</h3>
                <p className="text-xs text-zinc-400">
                  {formatBytes(selectedItem.size_bytes)} • {selectedItem.mime_type}
                </p>
              </div>
              <button
                onClick={() => {
                  setActionError('');
                  setSelectedItem(null);
                }}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-5 p-5">
              {mode === 'live' ? (
                <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
                  {selectedItem.mime_type?.startsWith('video/') ? (
                    <video
                      src={`${API_ORIGIN}/api/media/${selectedItem.id}/stream${tokenQuery}`}
                      controls
                      playsInline
                      className="max-h-72 w-full bg-black object-contain"
                    />
                  ) : (
                    <img
                      src={`${API_ORIGIN}/api/media/${selectedItem.id}/stream${tokenQuery}`}
                      alt={selectedItem.filename}
                      className="max-h-72 w-full object-contain"
                    />
                  )}
                </div>
              ) : (
                <div
                  className="h-48 w-full rounded-xl border border-zinc-800"
                  style={{
                    background: `linear-gradient(135deg, ${(selectedItem.gradient || ['#27272a', '#09090b'])[0]}, ${(selectedItem.gradient || ['#27272a', '#09090b'])[1]})`,
                  }}
                />
              )}

              <div className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-xs text-zinc-400">
                <Hash className="h-4 w-4 shrink-0 text-zinc-500" />
                <span className="truncate font-mono">{selectedItem.sha256_hash}</span>
              </div>

              <div>
                <div className="mb-2 flex items-center gap-2 text-xs font-medium text-zinc-300">
                  <ArrowRightLeft className="h-3.5 w-3.5" />
                  <span>Currently in Account #{selectedItem.account_id} — Transfer to:</span>
                </div>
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
