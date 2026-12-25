import React, { useState } from 'react';
import {
  Lock,
  Mail,
  AlertCircle,
  Loader2,
  Sun,
  Moon,
  Sparkles,
  Eye,
  EyeOff,
  CheckCircle2,
  ArrowLeft,
  KeyRound,
} from 'lucide-react';
import {
  confirmPasswordReset,
  loginUser,
  registerUser,
  requestPasswordReset,
} from '../lib/api.js';
import Footer from './Footer.jsx';

function PasswordInput({
  value,
  onChange,
  placeholder = 'At least 6 characters',
  autoComplete = 'current-password',
  minLength = 6,
  required = true,
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
      <input
        type={visible ? 'text' : 'password'}
        required={required}
        minLength={minLength}
        autoComplete={autoComplete}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-11 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15 dark:border-slate-800 dark:bg-slate-950/70 dark:text-white dark:placeholder-slate-500 dark:focus:border-indigo-500 dark:focus:bg-slate-950"
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label="Toggle password visibility"
        className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-200/60 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

export default function AuthScreen({ onAuthSuccess, theme, onToggleTheme, embedded = false }) {
  const [viewMode, setViewMode] = useState('auth'); // 'auth' | 'forgot-step1' | 'forgot-step2'
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'register'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Reset password state
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const data =
        authMode === 'login'
          ? await loginUser(email, password)
          : await registerUser(email, password);
      onAuthSuccess(data);
    } catch (err) {
      setError(err.message || 'Authentication failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleSendOtp(e) {
    e?.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await requestPasswordReset(email);
      setNotice(res.message || 'If an account exists, a reset code has been sent.');
      setViewMode('forgot-step2');
    } catch (err) {
      setError(err.message || 'Failed to send reset code');
    } finally {
      setBusy(false);
    }
  }

  async function handleResetSubmit(e) {
    e.preventDefault();
    setError('');
    setNotice('');

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      const res = await confirmPasswordReset({
        email,
        otp: otp.trim(),
        newPassword,
      });
      setOtp('');
      setNewPassword('');
      setConfirmPassword('');
      setPassword('');
      setAuthMode('login');
      setViewMode('auth');
      setNotice(res.message || 'Password reset successful. You can now log in.');
    } catch (err) {
      setError(err.message || 'Failed to reset password');
    } finally {
      setBusy(false);
    }
  }

  function switchAuthMode(nextMode) {
    setAuthMode(nextMode);
    setError('');
    setNotice('');
  }

  function openForgotFlow() {
    setError('');
    setNotice('');
    setOtp('');
    setNewPassword('');
    setConfirmPassword('');
    setViewMode('forgot-step1');
  }

  function backToLogin() {
    setError('');
    setNotice('');
    setAuthMode('login');
    setViewMode('auth');
  }

  return (
    <div
      className={`relative flex flex-col items-center justify-center overflow-hidden px-4 text-slate-900 transition-colors duration-200 dark:text-slate-100 ${
        embedded
          ? 'py-6'
          : 'min-h-screen bg-slate-50 py-10 dark:bg-slate-950'
      }`}
    >
      {/* Ambient gradient glow */}
      {!embedded && (
        <>
          <div className="pointer-events-none absolute -top-32 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-indigo-500/15 blur-3xl dark:bg-indigo-500/20" />
          <div className="pointer-events-none absolute -bottom-32 right-1/4 h-80 w-80 rounded-full bg-violet-500/15 blur-3xl dark:bg-violet-500/15" />
        </>
      )}

      {/* Theme Toggle */}
      {!embedded && onToggleTheme && (
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label="Toggle theme"
          className="absolute right-4 top-4 z-20 flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white/80 text-slate-700 shadow-sm backdrop-blur-md transition hover:border-indigo-300 hover:text-indigo-600 active:scale-95 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-300 dark:hover:border-indigo-500/50 dark:hover:text-indigo-400"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      )}

      <div className="animate-modal-pop relative w-full max-w-md rounded-3xl border border-slate-200/90 bg-white/95 p-7 shadow-xl shadow-slate-200/60 backdrop-blur-xl dark:border-slate-800 dark:bg-slate-900/85 dark:shadow-2xl dark:shadow-black/40">
        <div className="mb-6 flex items-center gap-3.5">
          <img
            src="/logo.png"
            alt="PhotoVault"
            className="h-12 w-12 shrink-0 rounded-full object-cover shadow-md shadow-indigo-500/20 ring-1 ring-slate-200 dark:ring-white/15"
          />
          <div>
            <div className="flex items-center gap-1.5">
              <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                PhotoVault
              </h1>
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                <Sparkles className="h-2.5 w-2.5" /> Cloud
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Your unified personal gallery &amp; multi-drive vault
            </p>
          </div>
        </div>

        {notice && (
          <div className="animate-fade-in mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {viewMode === 'auth' && (
          <>
            {/* Mode Toggle */}
            <div className="mb-6 grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-950/70">
              <button
                type="button"
                onClick={() => switchAuthMode('login')}
                className={`min-h-[40px] rounded-xl py-2 text-xs font-semibold transition active:scale-95 ${
                  authMode === 'login'
                    ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-800 dark:text-white'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchAuthMode('register')}
                className={`min-h-[40px] rounded-xl py-2 text-xs font-semibold transition active:scale-95 ${
                  authMode === 'register'
                    ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-800 dark:text-white'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                Create Account
              </button>
            </div>

            <form onSubmit={handleAuthSubmit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Email
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15 dark:border-slate-800 dark:bg-slate-950/70 dark:text-white dark:placeholder-slate-500 dark:focus:border-indigo-500 dark:focus:bg-slate-950"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Password
                  </label>
                  {authMode === 'login' && (
                    <button
                      type="button"
                      onClick={openForgotFlow}
                      className="text-xs font-semibold text-indigo-600 transition hover:text-indigo-500 hover:underline dark:text-indigo-400 dark:hover:text-indigo-300"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <PasswordInput
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                />
              </div>

              {error && (
                <div className="animate-fade-in flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 py-2.5 text-xs font-semibold text-white shadow-md shadow-indigo-500/20 transition hover:from-indigo-500 hover:to-violet-500 active:scale-95 disabled:opacity-50"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {authMode === 'login' ? 'Sign In to Vault' : 'Create Vault Account'}
              </button>
            </form>
          </>
        )}

        {viewMode === 'forgot-step1' && (
          <form onSubmit={handleSendOtp} className="space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Forgot your password?
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Enter your account email and we&apos;ll send you a 6-digit reset code.
              </p>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15 dark:border-slate-800 dark:bg-slate-950/70 dark:text-white dark:placeholder-slate-500 dark:focus:border-indigo-500 dark:focus:bg-slate-950"
                />
              </div>
            </div>

            {error && (
              <div className="animate-fade-in flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 py-2.5 text-xs font-semibold text-white shadow-md shadow-indigo-500/20 transition hover:from-indigo-500 hover:to-violet-500 active:scale-95 disabled:opacity-50"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Send Reset Code
            </button>

            <button
              type="button"
              onClick={backToLogin}
              className="flex w-full items-center justify-center gap-1.5 pt-1 text-xs font-semibold text-slate-500 transition hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Login
            </button>
          </form>
        )}

        {viewMode === 'forgot-step2' && (
          <form onSubmit={handleResetSubmit} className="space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Enter Reset Code
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Enter the 6-digit code sent to <strong className="text-slate-700 dark:text-slate-200">{email}</strong> and choose a new password.
              </p>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                6-Digit Reset Code
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Enter 6-digit code"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-3.5 font-mono text-sm tracking-[0.35em] text-slate-900 placeholder-slate-400 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15 dark:border-slate-800 dark:bg-slate-950/70 dark:text-white dark:placeholder-slate-500 dark:focus:border-indigo-500 dark:focus:bg-slate-950"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                New Password
              </label>
              <PasswordInput
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Confirm New Password
              </label>
              <PasswordInput
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                autoComplete="new-password"
              />
            </div>

            {error && (
              <div className="animate-fade-in flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 py-2.5 text-xs font-semibold text-white shadow-md shadow-indigo-500/20 transition hover:from-indigo-500 hover:to-violet-500 active:scale-95 disabled:opacity-50"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Reset Password
            </button>

            <div className="flex items-center justify-between pt-1 text-xs">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleSendOtp()}
                className="font-semibold text-indigo-600 transition hover:text-indigo-500 hover:underline disabled:opacity-50 dark:text-indigo-400"
              >
                Resend code
              </button>
              <button
                type="button"
                onClick={backToLogin}
                className="inline-flex items-center gap-1 font-semibold text-slate-500 transition hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Login
              </button>
            </div>
          </form>
        )}
      </div>

      {!embedded && <Footer className="mt-6" />}
    </div>
  );
}
