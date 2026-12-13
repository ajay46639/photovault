import React from 'react';
import { Cloud, Image, HardDrive, ShieldCheck, LogOut } from 'lucide-react';

export default function Navbar({
  activeTab,
  setActiveTab,
  accounts,
  mode,
  health,
  user,
  onLogout,
}) {
  const totalUsedBytes = accounts.reduce((acc, a) => acc + Number(a.used_bytes || 0), 0);
  const totalCapBytes = accounts.reduce((acc, a) => acc + Number(a.total_bytes || 16106127360), 0);
  const usedGb = (totalUsedBytes / (1024 ** 3)).toFixed(1);
  const capGb = Math.round(totalCapBytes / (1024 ** 3)) || 60;
  const activeAc = accounts.find((a) => a.is_active_target) || accounts[0];

  const tabs = [
    { id: 'gallery', label: 'Unified Gallery', icon: Image },
    { id: 'storage', label: '60 GB Hub', icon: HardDrive },
    { id: 'sync', label: 'Smart Sync & Dedup', icon: ShieldCheck },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800 bg-zinc-950/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3.5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900">
            <Cloud className="h-5 w-5 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-semibold tracking-tight text-white">PhotoVault</h1>
              <span className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[11px] font-medium text-zinc-300">
                {mode === 'live' ? 'LIVE VAULT' : 'UI PREVIEW'}
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              {usedGb} GB / {capGb} GB Unified • DB: {health?.database === 'connected' ? 'Connected' : 'Pending Setup'}
            </p>
          </div>
        </div>

        <nav className="flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/80 p-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-white text-zinc-950 shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5">
          {activeAc && (
            <div className="hidden items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs text-emerald-300 md:flex">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              Target: Ac #{activeAc.id}
            </div>
          )}

          {user && (
            <div className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/80 px-2.5 py-1.5 text-xs">
              <span className="max-w-[160px] truncate text-zinc-300" title={user.email}>
                {user.email}
              </span>
              <button
                type="button"
                onClick={onLogout}
                title="Sign out"
                className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] font-medium text-zinc-300 transition hover:border-zinc-500 hover:text-white"
              >
                <LogOut className="h-3 w-3" />
                Logout
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
