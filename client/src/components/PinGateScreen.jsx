import React, { useEffect, useRef, useState } from 'react';
import { ShieldCheck, AlertCircle, Loader2, Sun, Moon, KeyRound } from 'lucide-react';
import { verifySitePin } from '../lib/api.js';
import Footer from './Footer.jsx';

const PIN_LENGTH = 6;

export default function PinGateScreen({ onUnlock, theme, onToggleTheme, embedded = false }) {
  const [digits, setDigits] = useState(Array(PIN_LENGTH).fill(''));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inputRefs = useRef([]);

  useEffect(() => {
    inputRefs.current[0]?.focus();
  }, []);

  async function submitPin(pinString) {
    if (pinString.length !== PIN_LENGTH || busy) return;
    setError('');
    setBusy(true);
    try {
      const data = await verifySitePin(pinString);
      onUnlock(data.pinToken);
    } catch (err) {
      setError(err.message || 'Invalid 6-digit access PIN');
      setDigits(Array(PIN_LENGTH).fill(''));
      setTimeout(() => inputRefs.current[0]?.focus(), 20);
    } finally {
      setBusy(false);
    }
  }

  function handleChange(index, rawValue) {
    const cleaned = rawValue.replace(/\D/g, '');
    if (!cleaned) {
      const next = [...digits];
      next[index] = '';
      setDigits(next);
      return;
    }

    // Handle multi-digit paste or mobile autofill
    if (cleaned.length > 1) {
      const sliced = cleaned.slice(0, PIN_LENGTH).split('');
      const next = Array(PIN_LENGTH).fill('');
      sliced.forEach((d, idx) => {
        next[idx] = d;
      });
      setDigits(next);
      setError('');
      const focusIdx = Math.min(sliced.length, PIN_LENGTH - 1);
      inputRefs.current[focusIdx]?.focus();
      if (sliced.length === PIN_LENGTH) {
        submitPin(next.join(''));
      }
      return;
    }

    const next = [...digits];
    next[index] = cleaned;
    setDigits(next);
    setError('');

    if (index < PIN_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    } else if (next.every((d) => d !== '')) {
      submitPin(next.join(''));
    }
  }

  function handleKeyDown(index, e) {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      const next = [...digits];
      next[index - 1] = '';
      setDigits(next);
      inputRefs.current[index - 1]?.focus();
    }
  }

  function handlePaste(e) {
    const pasted = (e.clipboardData?.getData('text') || '').replace(/\D/g, '');
    if (!pasted) return;
    e.preventDefault();
    const sliced = pasted.slice(0, PIN_LENGTH).split('');
    const next = Array(PIN_LENGTH).fill('');
    sliced.forEach((d, idx) => {
      next[idx] = d;
    });
    setDigits(next);
    setError('');
    if (sliced.length === PIN_LENGTH) {
      submitPin(next.join(''));
    } else {
      inputRefs.current[Math.min(sliced.length, PIN_LENGTH - 1)]?.focus();
    }
  }

  function handleFormSubmit(e) {
    e.preventDefault();
    const pin = digits.join('');
    if (pin.length < PIN_LENGTH) {
      setError('Please enter all 6 digits.');
      return;
    }
    submitPin(pin);
  }

  return (
    <div
      className={`relative flex flex-col items-center justify-center overflow-hidden px-4 text-slate-900 transition-colors duration-200 dark:text-slate-100 ${
        embedded
          ? 'py-6'
          : 'min-h-screen bg-slate-50 py-10 dark:bg-slate-950'
      }`}
    >
      {!embedded && (
        <>
          <div className="pointer-events-none absolute -top-32 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-indigo-500/15 blur-3xl dark:bg-indigo-500/20" />
          <div className="pointer-events-none absolute -bottom-32 right-1/4 h-80 w-80 rounded-full bg-violet-500/15 blur-3xl dark:bg-violet-500/15" />
        </>
      )}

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
        <div className="flex flex-col items-center text-center">
          <div className="relative">
            <img
              src="/logo.png"
              alt="PhotoVault"
              className="h-16 w-16 rounded-full object-cover shadow-lg shadow-indigo-500/20 ring-1 ring-slate-200 dark:ring-white/15"
            />
            <span className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full bg-indigo-600 text-white shadow-md">
              <KeyRound className="h-3.5 w-3.5" />
            </span>
          </div>
          <h1 className="mt-4 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Site Access Protected
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Enter the 6-digit security PIN to unlock PhotoVault
          </p>
        </div>

        <form onSubmit={handleFormSubmit} className="mt-6 space-y-5">
          <div className="flex justify-center gap-2 sm:gap-2.5" onPaste={handlePaste}>
            {digits.map((digit, idx) => (
              <input
                key={idx}
                ref={(el) => {
                  inputRefs.current[idx] = el;
                }}
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={digit}
                disabled={busy}
                aria-label={`PIN digit ${idx + 1}`}
                onChange={(e) => handleChange(idx, e.target.value)}
                onKeyDown={(e) => handleKeyDown(idx, e)}
                className="h-12 w-11 rounded-xl border border-slate-200 bg-slate-50 text-center text-lg font-bold text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-50 sm:h-14 sm:w-12 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:focus:border-indigo-500"
              />
            ))}
          </div>

          {error && (
            <div className="animate-fade-in flex items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={busy || digits.some((d) => d === '')}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 py-2.5 text-xs font-semibold text-white shadow-md shadow-indigo-500/20 transition hover:from-indigo-500 hover:to-violet-500 active:scale-95 disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ShieldCheck className="h-4 w-4" />
            )}
            {busy ? 'Verifying PIN...' : 'Unlock PhotoVault'}
          </button>
        </form>
      </div>

      {!embedded && <Footer className="mt-6" />}
    </div>
  );
}

