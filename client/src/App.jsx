import React, { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import Navbar from './components/Navbar.jsx';
import AuthScreen from './components/AuthScreen.jsx';
import GalleryView from './components/GalleryView.jsx';
import StorageHub from './components/StorageHub.jsx';
import SmartSyncView from './components/SmartSyncView.jsx';
import {
  clearAuthToken,
  deleteMediaItem,
  fetchAccounts,
  fetchCurrentUser,
  fetchHealth,
  fetchMedia,
  fetchSyncStats,
  getAuthToken,
  moveMediaItem,
  refreshAccountQuotas,
  renameMediaItem,
  setActiveAccount,
  setAuthToken,
  setUnauthorizedHandler,
} from './lib/api.js';

export default function App() {
  const [token, setToken] = useState(() => getAuthToken());
  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(() => Boolean(getAuthToken()));

  const [activeTab, setActiveTab] = useState('gallery');
  const [health, setHealth] = useState(null);
  const [mode, setMode] = useState('demo');
  const [accounts, setAccounts] = useState([]);
  const [media, setMedia] = useState([]);
  const [stats, setStats] = useState(null);
  const [loadError, setLoadError] = useState('');

  const handleLogout = useCallback(() => {
    clearAuthToken();
    setToken('');
    setUser(null);
    setAccounts([]);
    setMedia([]);
    setStats(null);
    setLoadError('');
    setAuthChecking(false);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(handleLogout);
    return () => setUnauthorizedHandler(null);
  }, [handleLogout]);

  const loadAll = useCallback(async () => {
    setLoadError('');
    try {
      const [h, acData, mediaData, statData] = await Promise.all([
        fetchHealth(),
        fetchAccounts(),
        fetchMedia(),
        fetchSyncStats(),
      ]);
      setHealth(h);
      setMode(acData.mode || 'demo');
      setAccounts(acData.accounts || []);
      setMedia(mediaData.items || []);
      setStats(statData);
    } catch (err) {
      if (err.status === 401) return;
      console.error('Failed to load initial data:', err);
      setLoadError(err.message || 'Failed to connect to PhotoVault API');
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function initSession() {
      const storedToken = getAuthToken();
      if (!storedToken) {
        setAuthChecking(false);
        return;
      }
      try {
        const meRes = await fetchCurrentUser();
        if (cancelled) return;
        setUser(meRes.user);
        await loadAll();
      } catch (err) {
        if (cancelled) return;
        if (err.status !== 401) {
          setLoadError(err.message || 'Failed to verify session');
        }
      } finally {
        if (!cancelled) setAuthChecking(false);
      }
    }
    initSession();
    return () => {
      cancelled = true;
    };
  }, [loadAll]);

  function handleAuthSuccess({ token: nextToken, user: nextUser }) {
    setAuthToken(nextToken);
    setToken(nextToken);
    setUser(nextUser);
    setAuthChecking(false);
    loadAll();
  }

  async function handleSetActive(id) {
    const res = await setActiveAccount(id);
    if (res.mode === 'demo') {
      setAccounts((prev) =>
        prev.map((a) => ({ ...a, is_active_target: Number(a.id) === Number(id) }))
      );
    } else {
      await loadAll();
    }
  }

  async function handleRefreshQuotas() {
    const res = await refreshAccountQuotas();
    if (res.accounts) setAccounts(res.accounts);
  }

  async function handleMoveItem(mediaId, targetAccountId) {
    const res = await moveMediaItem(mediaId, targetAccountId);
    if (res.mode === 'demo') {
      let updatedItem = null;
      setMedia((prev) =>
        prev.map((m) => {
          if (Number(m.id) === Number(mediaId)) {
            updatedItem = { ...m, account_id: targetAccountId };
            return updatedItem;
          }
          return m;
        })
      );
      return updatedItem;
    } else {
      await loadAll();
      return res.item;
    }
  }

  async function handleDeleteItem(mediaId) {
    await deleteMediaItem(mediaId);
    setMedia((prev) => prev.filter((m) => Number(m.id) !== Number(mediaId)));
    if (mode === 'live') await loadAll();
  }

  async function handleRenameItem(mediaId, filename) {
    const res = await renameMediaItem(mediaId, filename);
    if (res.mode === 'demo') {
      let updatedItem = null;
      setMedia((prev) =>
        prev.map((m) => {
          if (Number(m.id) === Number(mediaId)) {
            updatedItem = { ...m, filename };
            return updatedItem;
          }
          return m;
        })
      );
      return updatedItem;
    }
    setMedia((prev) =>
      prev.map((m) => (Number(m.id) === Number(mediaId) ? res.item : m))
    );
    return res.item;
  }

  if (authChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-950 text-zinc-300">
        <div className="flex items-center gap-2 text-xs">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Verifying session...</span>
        </div>
      </div>
    );
  }

  if (!token || !user) {
    return <AuthScreen onAuthSuccess={handleAuthSuccess} />;
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        accounts={accounts}
        mode={mode}
        health={health}
        user={user}
        onLogout={handleLogout}
      />

      <main className="mx-auto max-w-6xl px-4 py-6">
        {loadError && (
          <div className="mb-6 flex items-center justify-between gap-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
            <span>{loadError}</span>
            <button
              onClick={loadAll}
              className="shrink-0 rounded-lg border border-red-400/40 px-2.5 py-1 font-medium text-red-200 hover:bg-red-500/20"
            >
              Retry
            </button>
          </div>
        )}
        {activeTab === 'gallery' && (
          <GalleryView
            media={media}
            accounts={accounts}
            mode={mode}
            onMoveItem={handleMoveItem}
            onDeleteItem={handleDeleteItem}
            onRenameItem={handleRenameItem}
          />
        )}
        {activeTab === 'storage' && (
          <StorageHub
            accounts={accounts}
            mode={mode}
            onSetActive={handleSetActive}
            onRefreshQuotas={handleRefreshQuotas}
            onScanComplete={loadAll}
          />
        )}
        {activeTab === 'sync' && (
          <SmartSyncView
            accounts={accounts}
            stats={stats}
            onUploadComplete={loadAll}
          />
        )}
      </main>
    </div>
  );
}
