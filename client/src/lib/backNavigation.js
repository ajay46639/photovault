import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';

const handlers = new Map();
let nextId = 1;
const subscribers = new Set();

function notifySubscribers() {
  for (const cb of subscribers) {
    cb(handlers.size);
  }
}

export function registerBackHandler(priority, onBack) {
  const id = nextId;
  nextId += 1;
  handlers.set(id, { id, priority, onBack });
  notifySubscribers();

  return () => {
    handlers.delete(id);
    notifySubscribers();
  };
}

export function updateBackHandler(id, priority, onBack) {
  const entry = handlers.get(id);
  if (entry) {
    entry.priority = priority;
    entry.onBack = onBack;
  }
}

export function hasActiveBackHandlers() {
  return handlers.size > 0;
}

export function dispatchTopBackHandler() {
  if (handlers.size === 0) return false;
  let top = null;
  for (const entry of handlers.values()) {
    if (!top || entry.priority > top.priority || (entry.priority === top.priority && entry.id > top.id)) {
      top = entry;
    }
  }
  if (!top) return false;
  top.onBack();
  return true;
}

/**
 * Registers a conditional back handler while `active` is true.
 * Higher `priority` closes first:
 *   60 = modal/dialog, 50 = details sheet, 45 = dropdown/menu, 30 = full-screen viewer, 20 = multi-select, 10 = secondary tab.
 */
export function useBackHandler(active, priority, onBack) {
  const callbackRef = useRef(onBack);
  callbackRef.current = onBack;

  useEffect(() => {
    if (!active) return undefined;
    return registerBackHandler(priority, () => {
      callbackRef.current?.();
    });
  }, [active, priority]);
}

/**
 * Coordinates Android Capacitor App `backButton` and WebView/browser `history.pushState` + `popstate`
 * for single-step back navigation with "Press back again to exit" at root.
 */
export function useBackNavigationRoot({ onShowExitToast }) {
  const toastFnRef = useRef(onShowExitToast);
  toastFnRef.current = onShowExitToast;

  useEffect(() => {
    const isNative = Capacitor.isNativePlatform();
    const hasAppPlugin = isNative && Capacitor.isPluginAvailable('App');
    let lastRootBackAt = 0;
    let exitTimer = null;

    function syncHistoryGuard() {
      if (hasAppPlugin) return;
      const shouldGuard = hasActiveBackHandlers() || (isNative && Date.now() - lastRootBackAt > 2000);
      if (shouldGuard && !window.history.state?.pvGuard) {
        window.history.pushState({ pvGuard: true }, '');
      }
    }

    function handleRootExitAttempt(canExitNative) {
      const now = Date.now();
      if (now - lastRootBackAt < 2000) {
        lastRootBackAt = 0;
        if (exitTimer) clearTimeout(exitTimer);
        if (canExitNative) {
          CapApp.exitApp().catch(() => {});
        }
        return true;
      }
      lastRootBackAt = now;
      toastFnRef.current?.('Press back again to exit');
      if (exitTimer) clearTimeout(exitTimer);
      exitTimer = setTimeout(() => {
        lastRootBackAt = 0;
        if (!hasAppPlugin && isNative) {
          syncHistoryGuard();
        }
      }, 2000);
      return false;
    }

    if (hasAppPlugin) {
      let listenerHandle = null;
      let disposed = false;

      CapApp.addListener('backButton', () => {
        if (dispatchTopBackHandler()) return;
        handleRootExitAttempt(true);
      })
        .then((handle) => {
          if (disposed) {
            handle.remove().catch(() => {});
          } else {
            listenerHandle = handle;
          }
        })
        .catch(() => {});

      return () => {
        disposed = true;
        if (exitTimer) clearTimeout(exitTimer);
        listenerHandle?.remove().catch(() => {});
      };
    }

    // Fallback for WebView without compiled @capacitor/app plugin & mobile browsers
    syncHistoryGuard();
    const onHandlersChanged = () => {
      syncHistoryGuard();
    };
    subscribers.add(onHandlersChanged);

    function onPopState() {
      if (dispatchTopBackHandler()) {
        // Re-arm guard after React processes state update if more handlers remain or native root
        setTimeout(syncHistoryGuard, 0);
        return;
      }
      handleRootExitAttempt(false);
    }

    window.addEventListener('popstate', onPopState);
    return () => {
      subscribers.delete(onHandlersChanged);
      window.removeEventListener('popstate', onPopState);
      if (exitTimer) clearTimeout(exitTimer);
    };
  }, []);
}
