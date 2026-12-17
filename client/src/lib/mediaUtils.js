import { useCallback, useRef } from 'react';

export function parseTimestampMs(raw) {
  if (raw == null || raw === '') return 0;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return 0;
    // MediaStore timestamps are sometimes in seconds (~1e9) instead of ms (~1e12)
    return raw < 1e12 ? raw * 1000 : raw;
  }
  if (raw instanceof Date) {
    const t = raw.getTime();
    return Number.isFinite(t) ? t : 0;
  }
  const asNum = Number(raw);
  if (Number.isFinite(asNum) && asNum > 0 && /^\d+(\.\d+)?$/.test(String(raw).trim())) {
    return asNum < 1e12 ? asNum * 1000 : asNum;
  }
  const parsed = Date.parse(String(raw));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function getItemTimestampMs(item) {
  if (!item) return 0;
  return parseTimestampMs(
    item.taken_at ||
      item.created_at ||
      item.dateModified ||
      item.dateAdded ||
      item.date_modified ||
      item.date_added
  );
}

export function getDateSectionMeta(timestampMs, now = new Date()) {
  if (!timestampMs || timestampMs <= 0) {
    return { key: 'unknown', label: 'Earlier', sortWeight: 0 };
  }
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterdayStart = todayStart - 86400000;

  if (timestampMs >= todayStart) {
    return { key: 'today', label: 'Today', sortWeight: todayStart + 2 };
  }
  if (timestampMs >= yesterdayStart) {
    return { key: 'yesterday', label: 'Yesterday', sortWeight: yesterdayStart + 1 };
  }

  const d = new Date(timestampMs);
  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const label = d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const sortWeight = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  return { key, label, sortWeight };
}

export function groupItemsByDate(items) {
  const now = new Date();
  const map = new Map();

  for (const item of items || []) {
    const ts = getItemTimestampMs(item);
    const meta = getDateSectionMeta(ts, now);
    let group = map.get(meta.key);
    if (!group) {
      group = { key: meta.key, label: meta.label, sortWeight: meta.sortWeight, items: [] };
      map.set(meta.key, group);
    }
    group.items.push(item);
  }

  return Array.from(map.values()).sort((a, b) => b.sortWeight - a.sortWeight);
}

export function formatDuration(durationMs) {
  const totalSec = Math.floor(Number(durationMs || 0) / 1000);
  if (!Number.isFinite(totalSec) || totalSec <= 0) return '';
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatDateTime(timestampMs) {
  if (!timestampMs || timestampMs <= 0) return '';
  const d = new Date(timestampMs);
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterdayStart = todayStart - 86400000;
  const timeStr = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

  if (timestampMs >= todayStart) return `Today • ${timeStr}`;
  if (timestampMs >= yesterdayStart) return `Yesterday • ${timeStr}`;

  const dateStr = d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  return `${dateStr} • ${timeStr}`;
}

export function formatBytes(bytes, isWorkspace = false) {
  const num = Number(bytes || 0);
  if (isWorkspace && num === 0) return 'Google Doc';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  if (num < 1024 ** 3) return `${(num / (1024 * 1024)).toFixed(1)} MB`;
  return `${(num / 1024 ** 3).toFixed(2)} GB`;
}

export function getNameSizeKey(filename, size) {
  return `${String(filename || '').toLowerCase()}::${Number(size || 0)}`;
}

/**
 * Long-press gesture hook for thumbnail multi-select without breaking scroll or tap-to-open.
 */
export function useLongPress(onLongPress, delay = 450) {
  const timerRef = useRef(null);
  const startPosRef = useRef(null);
  const triggeredRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const createHandlers = useCallback(
    (payload) => ({
      onPointerDown: (e) => {
        if (e.button && e.button !== 0) return;
        triggeredRef.current = false;
        startPosRef.current = { x: e.clientX, y: e.clientY };
        clearTimer();
        timerRef.current = setTimeout(() => {
          triggeredRef.current = true;
          onLongPress(payload);
        }, delay);
      },
      onPointerMove: (e) => {
        if (!startPosRef.current || !timerRef.current) return;
        const dx = Math.abs(e.clientX - startPosRef.current.x);
        const dy = Math.abs(e.clientY - startPosRef.current.y);
        if (dx > 8 || dy > 8) {
          clearTimer();
        }
      },
      onPointerUp: clearTimer,
      onPointerCancel: clearTimer,
      onContextMenu: (e) => {
        if (triggeredRef.current) e.preventDefault();
      },
    }),
    [clearTimer, delay, onLongPress]
  );

  const consumeLongPress = useCallback(() => {
    if (triggeredRef.current) {
      triggeredRef.current = false;
      return true;
    }
    return false;
  }, []);

  return { createHandlers, consumeLongPress };
}
