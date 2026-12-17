import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import Navbar from './components/Navbar.jsx';
import PinGateScreen from './components/PinGateScreen.jsx';
import AuthScreen from './components/AuthScreen.jsx';
import Footer from './components/Footer.jsx';
import GalleryView from './components/GalleryView.jsx';
import DeviceGalleryView from './components/DeviceGalleryView.jsx';
import StorageHub from './components/StorageHub.jsx';
import SmartSyncView from './components/SmartSyncView.jsx';
import {
  clearAuthToken,
  clearUserSessionData,
  deleteMediaItem,
  fetchAccounts,
  fetchCurrentUser,
  fetchHealth,
  fetchMedia,
  fetchPinStatus,
  fetchSyncStats,
  getAuthToken,
  moveMediaItem,
  refreshAccountQuotas,
  renameMediaItem,
  setActiveAccount,
  setAuthToken,
  setPinRequiredHandler,
  setPinToken,
  setUnauthorizedHandler,
} from './lib/api.js';
import { applyTheme, getInitialTheme } from './lib/theme.js';
import { buildVaultMap } from './lib/vaults.js';
import { getNameSizeKey } from './lib/mediaUtils.js';
import { useBackHandler, useBackNavigationRoot } from './lib/backNavigation.js';

const LOCAL_INDEX_STORAGE_KEY = 'pv_local_namesize_keys';
const DOWNLOADED_IDS_STORAGE_KEY = 'pv_downloaded_cloud_ids';

function loadStoredSet(key) {
  try {
    const raw = localStorage.getItem(key);
    return new Set(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set();
  }
}

function saveStoredSet(key, set) {
  try {
    localStorage.setItem(key, JSON.stringify(Array.from(set).slice(-1000)));
  } catch {
    // Ignore storage quota errors
  }
}

export default function App() {
  const [theme, setTheme] = useState(() => getInitialTheme());
  const [pinChecking, setPinChecking] = useState(true);
  const [pinUnlocked, setPinUnlocked] = useState(false);

  const [token, setToken] = useState(() => getAuthToken());
  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(() => Boolean(getAuthToken()));

  const [activeTab, setActiveTab] = useState('gallery');
  const [health, setHealth] = useState(null);
  const [mode, setMode] = useState('demo');
  const [accounts, setAccounts] = useState([]);
  const [media, setMedia] = useState([]);
  const [stats, setStats] = useState(null);
  const [loadingData, setLoadingData] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [localNameSizeKeys, setLocalNameSizeKeys] = useState(() =>
    loadStoredSet(LOCAL_INDEX_STORAGE_KEY)
  );
  const [downloadedCloudIds, setDownloadedCloudIds] = useState(() =>
    loadStoredSet(DOWNLOADED_IDS_STORAGE_KEY)
  );
  const [exitToast, setExitToast] = useState('');
  const exitToastTimerRef = useRef(null);

  const showExitToast = useCallback((msg) => {
    if (exitToastTimerRef.current) clearTimeout(exitToastTimerRef.current);
    setExitToast(msg);
    exitToastTimerRef.current = setTimeout(() => setExitToast(''), 2000);
  }, []);

  useEffect(() => {
    return () => {
      if (exitToastTimerRef.current) clearTimeout(exitToastTimerRef.current);
    };
  }, []);

  useBackNavigationRoot({ onShowExitToast: showExitToast });
  useBackHandler(Boolean(token && user) && activeTab !== 'gallery', 10, () =>
    setActiveTab('gallery')
  );

  const handleLocalItemsLoaded = useCallback((localItems) => {
    const next = new Set(
      (localItems || []).map((it) => getNameSizeKey(it.displayName, it.size))
    );
    setLocalNameSizeKeys(next);
    saveStoredSet(LOCAL_INDEX_STORAGE_KEY, next);
  }, []);

  const handleMarkDownloaded = useCallback((cloudItem) => {
    if (!cloudItem?.id) return;
    setDownloadedCloudIds((prev) => {
      const next = new Set(prev);
      next.add(Number(cloudItem.id));
      saveStoredSet(DOWNLOADED_IDS_STORAGE_KEY, next);
      return next;
    });
    if (cloudItem.filename) {
      setLocalNameSizeKeys((prev) => {
        const next = new Set(prev);
        next.add(getNameSizeKey(cloudItem.filename, cloudItem.size_bytes));
        saveStoredSet(LOCAL_INDEX_STORAGE_KEY, next);
        return next;
      });
    }
  }, []);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      return next;
    });
  }, []);

  const { vaults, vaultById } = useMemo(() => buildVaultMap(accounts), [accounts]);

  const resetSessionState = useCallback(() => {
    setAccounts([]);
    setMedia([]);
    setStats(null);
    setHealth(null);
    setMode('demo');
    setActiveTab('gallery');
    setLoadingData(false);
    setLoadError('');
  }, []);

  const handleLogout = useCallback(() => {
    clearAuthToken();
    setToken('');
    setUser(null);
    resetSessionState();
    setAuthChecking(false);
  }, [resetSessionState]);

  const handlePinRequired = useCallback(() => {
    setPinUnlocked(false);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(handleLogout);
    setPinRequiredHandler(handlePinRequired);
    return () => {
      setUnauthorizedHandler(null);
      setPinRequiredHandler(null);
    };
  }, [handleLogout, handlePinRequired]);

  const loadAll = useCallback(async () => {
    setLoadError('');
    setLoadingData(true);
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
    } finally {
      setLoadingData(false);
    }
  }, []);

  // Step 1: Check 6-digit site access PIN status on boot
  useEffect(() => {
    let cancelled = false;
    async function checkPin() {
      try {
        const status = await fetchPinStatus();
        if (cancelled) return;
        setPinUnlocked(!status.required || Boolean(status.unlocked));
      } catch {
        // If backend unreachable on boot, allow proceeding so error banner / AuthScreen shows clearly
        if (!cancelled) setPinUnlocked(true);
      } finally {
        if (!cancelled) setPinChecking(false);
      }
    }
    checkPin();
    return () => {
      cancelled = true;
    };
  }, []);

  // Step 2: Once PIN is unlocked, verify existing user JWT session
  useEffect(() => {
    if (pinChecking || !pinUnlocked) return;
    let cancelled = false;
    async function initSession() {
      const storedToken = getAuthToken();
      if (!storedToken) {
        setAuthChecking(false);
        return;
      }
      setAuthChecking(true);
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
  }, [pinChecking, pinUnlocked, loadAll]);

  // Keep multi-tab sessions isolated if JWT changes or clears in another tab
  useEffect(() => {
    function handleStorageChange(e) {
      if (e.key !== null && e.key !== 'pv_token') return;
      const latestToken = getAuthToken();
      if (!latestToken) {
        handleLogout();
        return;
      }
      if (latestToken !== token) {
        resetSessionState();
        setUser(null);
        setToken(latestToken);
        setAuthChecking(true);
        fetchCurrentUser()
          .then((meRes) => {
            setUser(meRes.user);
            return loadAll();
          })
          .catch(() => {})
          .finally(() => setAuthChecking(false));
      }
    }
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, [token, handleLogout, resetSessionState, loadAll]);

  function handlePinUnlocked(pinToken) {
    setPinToken(pinToken);
    setPinUnlocked(true);
  }

  function handleAuthSuccess({ token: nextToken, user: nextUser }) {
    clearUserSessionData();
    resetSessionState();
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

  async function handleMoveItem(mediaId, targetAccountId, { skipReload = false } = {}) {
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
      setMedia((prev) =>
        prev.map((m) => (Number(m.id) === Number(mediaId) ? res.item : m))
      );
      if (!skipReload) await loadAll();
      return res.item;
    }
  }

  async function handleDeleteItem(mediaId, { skipReload = false } = {}) {
    await deleteMediaItem(mediaId);
    setMedia((prev) => prev.filter((m) => Number(m.id) !== Number(mediaId)));
    if (mode === 'live' && !skipReload) await loadAll();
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

  if (pinChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-300">
        <div className="flex items-center gap-2.5 text-xs font-medium">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-600 dark:text-indigo-400" />
          <span>Checking site security...</span>
        </div>
      </div>
    );
  }

  if (!pinUnlocked) {
    return (
      <PinGateScreen
        onUnlock={handlePinUnlocked}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  if (authChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-300">
        <div className="flex items-center gap-2.5 text-xs font-medium">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-600 dark:text-indigo-400" />
          <span>Unlocking your PhotoVault...</span>
        </div>
      </div>
    );
  }

  if (!token || !user) {
    return (
      <AuthScreen
        onAuthSuccess={handleAuthSuccess}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 transition-colors duration-200 dark:bg-slate-950 dark:text-slate-100">
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        vaults={vaults}
        mode={mode}
        health={health}
        user={user}
        onLogout={handleLogout}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-5 sm:py-6">
        {loadError && (
          <div className="mb-5 flex items-center justify-between gap-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            <span>{loadError}</span>
            <button
              onClick={loadAll}
              className="shrink-0 rounded-xl border border-rose-300 bg-white px-3 py-1.5 font-semibold text-rose-700 transition hover:bg-rose-100 active:scale-95 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200"
            >
              Retry
            </button>
          </div>
        )}

        {activeTab === 'gallery' && (
          <GalleryView
            key={`gallery-${user.id}`}
            media={media}
            vaults={vaults}
            vaultById={vaultById}
            mode={mode}
            loading={loadingData}
            localNameSizeKeys={localNameSizeKeys}
            downloadedCloudIds={downloadedCloudIds}
            onMarkDownloaded={handleMarkDownloaded}
            onMoveItem={handleMoveItem}
            onDeleteItem={handleDeleteItem}
            onRenameItem={handleRenameItem}
            onRefreshData={loadAll}
          />
        )}

        {activeTab === 'device' && (
          <DeviceGalleryView
            key={`device-${user.id}`}
            cloudMedia={media}
            vaults={vaults}
            onBackupComplete={loadAll}
            onLocalItemsLoaded={handleLocalItemsLoaded}
          />
        )}

        {activeTab === 'storage' && (
          <StorageHub
            key={`storage-${user.id}`}
            vaults={vaults}
            loading={loadingData}
            onSetActive={handleSetActive}
            onRefreshQuotas={handleRefreshQuotas}
            onScanComplete={loadAll}
          />
        )}

        {activeTab === 'sync' && (
          <SmartSyncView
            key={`sync-${user.id}`}
            vaults={vaults}
            vaultById={vaultById}
            stats={stats}
            onUploadComplete={loadAll}
          />
        )}
      </main>

      <Footer className="border-t border-slate-200/70 py-5 pb-24 md:pb-6 dark:border-slate-800/70" />

      {exitToast && (
        <div className="animate-fade-in fixed bottom-24 left-1/2 z-[90] -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-xl md:bottom-8 dark:bg-white dark:text-slate-950">
          {exitToast}
        </div>
      )}
    </div>
  );
}
