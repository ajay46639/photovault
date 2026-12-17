import React, { useEffect, useState } from 'react';
import {
  Image,
  HardDrive,
  ShieldCheck,
  LogOut,
  Sun,
  Moon,
  User,
  ChevronDown,
  Smartphone,
} from 'lucide-react';
import { formatStorageBytes } from '../lib/vaults.js';
import { useBackHandler } from '../lib/backNavigation.js';

export default function Navbar({
  activeTab,
  setActiveTab,
  vaults,
  mode,
  health,
  user,
  onLogout,
  theme,
  onToggleTheme,
}) {
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  useBackHandler(accountMenuOpen, 45, () => setAccountMenuOpen(false));

  useEffect(() => {
    if (!accountMenuOpen) return;
    function onKey(e) {
      if (e.key === 'Escape') setAccountMenuOpen(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [accountMenuOpen]);

  const totalUsedBytes = vaults.reduce((acc, a) => acc + Number(a.used_bytes || 0), 0);
  const totalCapBytes = vaults.reduce((acc, a) => acc + Number(a.total_bytes || 15 * 1024 ** 3), 0);
  const activeVault = vaults.find((a) => a.is_active_target) || vaults[0];

  const tabs = [
    { id: 'gallery', label: 'Gallery', mobileLabel: 'Gallery', icon: Image },
    { id: 'device', label: 'On Device', mobileLabel: 'On Device', icon: Smartphone },
    { id: 'storage', label: 'Storage Hub', mobileLabel: 'Storage', icon: HardDrive },
    { id: 'sync', label: 'Smart Sync', mobileLabel: 'Sync', icon: ShieldCheck },
  ];

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/80 backdrop-blur-xl transition-colors duration-200 dark:border-slate-800/80 dark:bg-slate-950/80">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
          {/* Brand + Live Pooled Storage */}
          <div className="flex min-w-0 items-center gap-3">
            <img
              src="/logo.png"
              alt="PhotoVault"
              className="h-10 w-10 shrink-0 rounded-full object-cover shadow-md shadow-indigo-500/15 ring-1 ring-slate-200 dark:ring-white/15"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-base font-bold tracking-tight text-slate-900 dark:text-white">
                  PhotoVault
                </h1>
                <span
                  className={`hidden rounded-full px-2 py-0.5 text-[10px] font-semibold sm:inline-flex ${
                    mode === 'live'
                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30'
                      : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30'
                  }`}
                >
                  {mode === 'live' ? 'LIVE' : 'PREVIEW'}
                </span>
              </div>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {vaults.length > 0
                  ? `${formatStorageBytes(totalUsedBytes, 1)} / ${formatStorageBytes(totalCapBytes, 1)} pooled`
                  : 'No vaults linked'}
                <span className="hidden sm:inline">
                  {' '}
                  • DB: {health?.database === 'connected' ? 'Connected' : 'Pending'}
                </span>
              </p>
            </div>
          </div>

          {/* Desktop Navigation Tabs */}
          <nav className="hidden items-center gap-1 rounded-2xl border border-slate-200 bg-slate-100/80 p-1 md:flex dark:border-slate-800 dark:bg-slate-900/90">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition active:scale-95 ${
                    active
                      ? 'bg-white text-indigo-600 shadow-sm dark:bg-indigo-600 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-2">
            {activeVault && (
              <div
                className={`hidden items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold lg:flex ${activeVault.color.badge}`}
              >
                <span className={`h-2 w-2 rounded-full ${activeVault.color.dot}`} />
                <span>{activeVault.label}</span>
              </div>
            )}

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:border-indigo-300 hover:text-indigo-600 active:scale-95 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-indigo-500/40 dark:hover:text-indigo-400"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Desktop User + Logout */}
            {user && (
              <div className="hidden items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-2.5 py-1.5 text-xs md:flex dark:border-slate-800 dark:bg-slate-900/90">
                <span
                  className="max-w-[140px] truncate font-medium text-slate-700 dark:text-slate-300"
                  title={user.email}
                >
                  {user.email}
                </span>
                <button
                  type="button"
                  onClick={onLogout}
                  title="Sign out"
                  className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-rose-300 hover:text-rose-600 active:scale-95 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:border-rose-500/40 dark:hover:text-rose-400"
                >
                  <LogOut className="h-3 w-3" />
                  Logout
                </button>
              </div>
            )}

            {/* Mobile Account / Logout Dropdown */}
            {user && (
              <div className="relative md:hidden">
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((prev) => !prev)}
                  aria-label="Account menu"
                  className="flex h-10 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-slate-700 transition active:scale-95 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                >
                  <User className="h-4 w-4" />
                  <ChevronDown className="h-3 w-3 text-slate-400" />
                </button>

                {accountMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setAccountMenuOpen(false)}
                    />
                    <div className="animate-modal-pop absolute right-0 z-50 mt-2 w-60 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl dark:border-slate-800 dark:bg-slate-900">
                      <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                        Signed in as
                      </p>
                      <p className="mt-0.5 truncate text-xs font-semibold text-slate-900 dark:text-white">
                        {user.email}
                      </p>
                      {activeVault && (
                        <div className="mt-2.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                          <span className={`h-2 w-2 rounded-full ${activeVault.color.dot}`} />
                          <span>
                            Active target: {activeVault.label} ({activeVault.shortEmail})
                          </span>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          onLogout();
                        }}
                        className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-rose-50 text-xs font-semibold text-rose-600 transition hover:bg-rose-100 active:scale-95 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Sign Out
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/90 bg-white/90 px-3 py-1.5 backdrop-blur-xl md:hidden dark:border-slate-800/90 dark:bg-slate-950/90"
      >
        <div className="mx-auto grid max-w-md grid-cols-4 gap-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold transition active:scale-95 ${
                  active
                    ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{tab.mobileLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
