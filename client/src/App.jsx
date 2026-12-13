import React, { useEffect, useState } from 'react';
import Navbar from './components/Navbar.jsx';
import GalleryView from './components/GalleryView.jsx';
import StorageHub from './components/StorageHub.jsx';
import SmartSyncView from './components/SmartSyncView.jsx';
import {
  deleteMediaItem,
  fetchAccounts,
  fetchHealth,
  fetchMedia,
  fetchSyncStats,
  moveMediaItem,
  refreshAccountQuotas,
  setActiveAccount,
} from './lib/api.js';

export default function App() {
  const [activeTab, setActiveTab] = useState('gallery');
  const [health, setHealth] = useState(null);
  const [mode, setMode] = useState('demo');
  const [accounts, setAccounts] = useState([]);
  const [media, setMedia] = useState([]);
  const [stats, setStats] = useState(null);

  async function loadAll() {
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
      console.error('Failed to load initial data:', err);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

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

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        accounts={accounts}
        mode={mode}
        health={health}
      />

      <main className="mx-auto max-w-6xl px-4 py-6">
        {activeTab === 'gallery' && (
          <GalleryView
            media={media}
            accounts={accounts}
            mode={mode}
            onMoveItem={handleMoveItem}
            onDeleteItem={handleDeleteItem}
          />
        )}
        {activeTab === 'storage' && (
          <StorageHub
            accounts={accounts}
            mode={mode}
            onSetActive={handleSetActive}
            onRefreshQuotas={handleRefreshQuotas}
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
