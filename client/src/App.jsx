import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Cloud, CloudOff, Loader2 } from 'lucide-react';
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
  getCachedCloudData,
  getCachedUser,
  getPinToken,
  moveMediaItem,
  refreshAccountQuotas,
  renameMediaItem,
  setActiveAccount,
  setAuthToken,
  setCachedCloudData,
  setCachedUser,
  setPinRequiredHandler,
  setPinToken,
  setUnauthorizedHandler,
} from './lib/api.js';
import { applyTheme, getInitialTheme } from './lib/theme.js';
import { buildVaultMap } from './lib/vaults.js';
import { getNameSizeKey } from './lib/mediaUtils.js';
import { isNativePlatform } from './lib/nativeBridge.js';
import { useBackHandler, useBackNavigationRoot } from './lib/backNavigation.js';

const LOCAL_INDEX_STORAGE_KEY = 'pv_local_namesize_keys';
const DOWNLOADED_IDS_STORAGE_KEY = 'pv_downloaded_cloud_ids';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withWarmupRetry(fn, { retries = 2, delays = [2000, 4000] } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const status = err?.status;
      if (status && status < 500) {
        throw err;
      }
      if (attempt < retries) {
        await sleep(delays[attempt] ?? 3000);
      }
    }
  }
  throw lastError;
}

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
  const isNative = isNativePlatform();
  const defaultTab = isNative ? 'device' : 'gallery';

  const initialToken = useMemo(() => getAuthToken(), []);
  const initialCachedUser = useMemo(
    () => (initialToken ? getCachedUser() : null),
    [initialToken]
  );
  const initialCloudCache = useMemo(
    () => (initialCachedUser ? getCachedCloudData(initialCachedUser.id) : null),
    [initialCachedUser]
  );
  const hasCachedPin = useMemo(() => Boolean(getPinToken()), []);

  const [theme, setTheme] = useState(() => getInitialTheme());
  const [pinChecking, setPinChecking] = useState(() => !isNative && !hasCachedPin);
  const [pinUnlocked, setPinUnlocked] = useState(() => hasCachedPin);

  const [token, setToken] = useState(() => initialToken);
  const [user, setUser] = useState(() => initialCachedUser);
  const [authChecking, setAuthChecking] = useState(
    () => !isNative && Boolean(initialToken) && !initialCachedUser
  );

  const [activeTab, setActiveTab] = useState(defaultTab);
  const [health, setHealth] = useState(null);
  const [mode, setMode] = useState(() => initialCloudCache?.mode || 'demo');
  const [accounts, setAccounts] = useState(() => initialCloudCache?.accounts || []);
  const [media, setMedia] = useState(() => initialCloudCache?.media || []);
  const [stats, setStats] = useState(() => initialCloudCache?.stats || null);
  const [loadingData, setLoadingData] = useState(false);
  const [cloudStatus, setCloudStatus] = useState(() => (initialToken ? 'connecting' : 'idle'));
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
  useBackHandler(activeTab !== defaultTab, 10, () => setActiveTab(defaultTab));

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
    setActiveTab(defaultTab);
    setLoadingData(false);
    setCloudStatus('idle');
    setLoadError('');
  }, [defaultTab]);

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

  const loadAll = useCallback(async ({ targetUserId = null, silent = false } = {}) => {
    setLoadError('');
    if (!silent) setLoadingData(true);
    setCloudStatus('connecting');
    try {
      const [h, acData, mediaData, statData] = await withWarmupRetry(() =>
        Promise.all([
          fetchHealth(),
          fetchAccounts(),
          fetchMedia(),
          fetchSyncStats(),
        ])
      );
      const nextMode = acData.mode || 'demo';
      const nextAccounts = acData.accounts || [];
      const nextMedia = mediaData.items || [];
      setHealth(h);
      setMode(nextMode);
      setAccounts(nextAccounts);
      setMedia(nextMedia);
      setStats(statData);
      setCloudStatus('ready');

      const cacheOwnerId = targetUserId || getCachedUser()?.id;
      if (cacheOwnerId) {
        setCachedCloudData(cacheOwnerId, {
          mode: nextMode,
          accounts: nextAccounts,
          media: nextMedia,
          stats: statData,
        });
      }
      return true;
    } catch (err) {
      if (err.status === 401) return false;
      console.error('Failed to load cloud data:', err);
      setCloudStatus('offline');
      setLoadError(err.message || 'Cloud backend is waking up or unreachable.');
      return false;
    } finally {
      if (!silent) setLoadingData(false);
    }
  }, []);

  // Step 1: Check 6-digit site access PIN status in the background (non-blocking when cached or native)
  useEffect(() => {
    let cancelled = false;
    async function checkPin() {
      try {
        const status = await withWarmupRetry(() => fetchPinStatus(), {
          retries: 1,
          delays: [2000],
        });
        if (cancelled) return;
        setPinUnlocked(!status.required || Boolean(status.unlocked));
      } catch {
        // If backend is unreachable/waking up, never wipe PIN or block native local gallery
        if (!cancelled) {
          setPinUnlocked(true);
        }
      } finally {
        if (!cancelled) setPinChecking(false);
      }
    }
    checkPin();
    return () => {
      cancelled = true;
    };
  }, []);

  // Step 2: Verify existing user JWT session & warm up cloud data in the background
  useEffect(() => {
    if (pinChecking || !pinUnlocked) return;
    let cancelled = false;
    async function initSession() {
      const storedToken = getAuthToken();
      if (!storedToken) {
        setCloudStatus('idle');
        setAuthChecking(false);
        return;
      }
      const cached = getCachedUser();
      if (!isNative && !cached) {
        setAuthChecking(true);
      }
      setCloudStatus('connecting');
      try {
        const meRes = await withWarmupRetry(() => fetchCurrentUser());
        if (cancelled) return;
        setUser(meRes.user);
        setCachedUser(meRes.user);
        await loadAll({ targetUserId: meRes.user.id, silent: Boolean(cached || isNative) });
      } catch (err) {
        if (cancelled) return;
        if (err.status !== 401) {
          setCloudStatus('offline');
          setLoadError(err.message || 'Cloud backend is waking up or unreachable.');
        }
      } finally {
        if (!cancelled) setAuthChecking(false);
      }
    }
    initSession();
    return () => {
      cancelled = true;
    };
  }, [pinChecking, pinUnlocked, isNative, loadAll]);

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
        if (!isNative) setAuthChecking(true);
        setCloudStatus('connecting');
        fetchCurrentUser()
          .then((meRes) => {
            setUser(meRes.user);
            setCachedUser(meRes.user);
            return loadAll({ targetUserId: meRes.user.id });
          })
          .catch(() => setCloudStatus('offline'))
          .finally(() => setAuthChecking(false));
      }
    }
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, [token, isNative, handleLogout, resetSessionState, loadAll]);

  function handlePinUnlocked(pinToken) {
    setPinToken(pinToken);
    setPinUnlocked(true);
  }

  function handleAuthSuccess({ token: nextToken, user: nextUser }) {
    clearUserSessionData();
    resetSessionState();
    setAuthToken(nextToken);
    setCachedUser(nextUser);
    setToken(nextToken);
    setUser(nextUser);
    setAuthChecking(false);
    loadAll({ targetUserId: nextUser?.id });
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

  if (!isNative && pinChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-300">
        <div className="flex items-center gap-2.5 text-xs font-medium">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-600 dark:text-indigo-400" />
          <span>Checking site security...</span>
        </div>
      </div>
    );
  }

  if (!isNative && !pinUnlocked) {
    return (
      <PinGateScreen
        onUnlock={handlePinUnlocked}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  if (!isNative && authChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-300">
        <div className="flex items-center gap-2.5 text-xs font-medium">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-600 dark:text-indigo-400" />
          <span>Unlocking your PhotoVault...</span>
        </div>
      </div>
    );
  }

  if (!isNative && (!token || !user)) {
    return (
      <AuthScreen
        onAuthSuccess={handleAuthSuccess}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  const isCloudAuthenticated = Boolean(token && user && pinUnlocked);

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
        {token && cloudStatus === 'connecting' && (
          <div className="mb-4 flex items-center justify-between gap-2 rounded-2xl border border-indigo-200/80 bg-indigo-50/80 px-3.5 py-2 text-xs font-medium text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300">
            <span className="flex items-center gap-2">
              <Cloud className="h-3.5 w-3.5 shrink-0" />
              <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
              <span>Connecting to cloud…</span>
            </span>
            {accounts.length > 0 && (
              <span className="text-[11px] opacity-80">Showing cached vaults</span>
            )}
          </div>
        )}

        {(cloudStatus === 'offline' || loadError) && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <span className="flex min-w-0 items-center gap-2">
              <CloudOff className="h-4 w-4 shrink-0" />
              <span className="truncate">
                {isNative && activeTab === 'device'
                  ? 'Cloud waking up or offline — local phone photos are ready.'
                  : loadError || 'Cloud backend is waking up or offline.'}
              </span>
            </span>
            <button
              type="button"
              onClick={() => loadAll({ targetUserId: user?.id })}
              className="shrink-0 rounded-xl border border-amber-300 bg-white px-3 py-1 font-semibold text-amber-800 transition hover:bg-amber-100 active:scale-95 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200"
            >
              Retry
            </button>
          </div>
        )}

        {activeTab === 'device' && (
          <DeviceGalleryView
            key={`device-${user?.id || 'guest'}`}
            cloudMedia={media}
            vaults={vaults}
            isCloudAuthenticated={isCloudAuthenticated}
            onRequireCloudAuth={() => setActiveTab('storage')}
            onBackupComplete={() => loadAll({ targetUserId: user?.id })}
            onLocalItemsLoaded={handleLocalItemsLoaded}
          />
        )}

        {activeTab !== 'device' && !pinUnlocked && (
          <PinGateScreen
            embedded
            onUnlock={handlePinUnlocked}
            theme={theme}
            onToggleTheme={toggleTheme}
          />
        )}

        {activeTab !== 'device' && pinUnlocked && (!token || !user) && (
          <AuthScreen
            embedded
            onAuthSuccess={handleAuthSuccess}
            theme={theme}
            onToggleTheme={toggleTheme}
          />
        )}

        {activeTab === 'gallery' && isCloudAuthenticated && (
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
            onRefreshData={() => loadAll({ targetUserId: user.id })}
          />
        )}

        {activeTab === 'storage' && isCloudAuthenticated && (
          <StorageHub
            key={`storage-${user.id}`}
            vaults={vaults}
            loading={loadingData}
            onSetActive={handleSetActive}
            onRefreshQuotas={handleRefreshQuotas}
            onScanComplete={() => loadAll({ targetUserId: user.id })}
          />
        )}

        {activeTab === 'sync' && isCloudAuthenticated && (
          <SmartSyncView
            key={`sync-${user.id}`}
            vaults={vaults}
            vaultById={vaultById}
            stats={stats}
            onUploadComplete={() => loadAll({ targetUserId: user.id })}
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
