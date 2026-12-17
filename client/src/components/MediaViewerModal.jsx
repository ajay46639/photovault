import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  Download,
  Info,
  Loader2,
  Share2,
  X,
} from 'lucide-react';
import { formatBytes, formatDateTime } from '../lib/mediaUtils.js';
import { useBackHandler } from '../lib/backNavigation.js';

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function getTouchDistance(t1, t2) {
  const dx = t1.clientX - t2.clientX;
  const dy = t1.clientY - t2.clientY;
  return Math.hypot(dx, dy);
}

export default function MediaViewerModal({
  items,
  currentIndex,
  onChangeIndex,
  onClose,
  getMediaDescriptor,
  onShare,
  onDownload,
  onBackup,
  renderDetailsExtra,
  detailsOpenExternal,
  onDetailsOpenChange,
}) {
  const currentItem = items?.[currentIndex] || null;
  const descriptor = currentItem ? getMediaDescriptor(currentItem) : null;

  const [showChrome, setShowChrome] = useState(true);
  const [internalDetailsOpen, setInternalDetailsOpen] = useState(false);
  const [zoom, setZoom] = useState({ scale: 1, x: 0, y: 0 });
  const [swipeOffset, setSwipeOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isZoomGesture, setIsZoomGesture] = useState(false);
  const [busyAction, setBusyAction] = useState(''); // '' | 'share' | 'download' | 'backup'

  const detailsOpen =
    typeof detailsOpenExternal === 'boolean' ? detailsOpenExternal : internalDetailsOpen;
  const setDetailsOpen = useCallback(
    (next) => {
      const value = typeof next === 'function' ? next(detailsOpen) : next;
      if (onDetailsOpenChange) onDetailsOpenChange(value);
      else setInternalDetailsOpen(value);
    },
    [detailsOpen, onDetailsOpenChange]
  );

  const touchRef = useRef({
    mode: null, // 'pan' | 'swipe' | 'pinch' | 'tap'
    startX: 0,
    startY: 0,
    startTime: 0,
    startPanX: 0,
    startPanY: 0,
    pinchStartDist: 0,
    pinchStartScale: 1,
    moved: false,
  });
  const swipeOffsetRef = useRef(0);
  const slideDirectionRef = useRef(0); // -1 = from left (prev), +1 = from right (next)
  const videoRef = useRef(null);
  const lastTapTimeRef = useRef(0);
  const singleTapTimerRef = useRef(null);

  const pauseAndResetVideo = useCallback(() => {
    const vid = videoRef.current;
    if (vid) {
      try {
        vid.pause();
        vid.currentTime = 0;
      } catch {
        // Ignore media reset errors
      }
    }
  }, []);

  // Reset zoom and animate slide-in whenever item changes
  useEffect(() => {
    setZoom({ scale: 1, x: 0, y: 0 });
    setIsZoomGesture(false);

    const dir = slideDirectionRef.current;
    slideDirectionRef.current = 0;
    if (dir !== 0) {
      const startX = dir > 0 ? 140 : -140;
      setIsDragging(true);
      swipeOffsetRef.current = startX;
      setSwipeOffset(startX);
      const raf = requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setIsDragging(false);
          swipeOffsetRef.current = 0;
          setSwipeOffset(0);
        });
      });
      return () => cancelAnimationFrame(raf);
    }

    setIsDragging(false);
    swipeOffsetRef.current = 0;
    setSwipeOffset(0);
  }, [currentIndex]);

  useEffect(() => {
    return () => {
      pauseAndResetVideo();
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
    };
  }, [pauseAndResetVideo]);

  const canPrev = currentIndex > 0;
  const canNext = items && currentIndex < items.length - 1;

  const goPrev = useCallback(() => {
    if (!canPrev) return;
    pauseAndResetVideo();
    slideDirectionRef.current = -1;
    onChangeIndex(currentIndex - 1);
  }, [canPrev, currentIndex, onChangeIndex, pauseAndResetVideo]);

  const goNext = useCallback(() => {
    if (!canNext) return;
    pauseAndResetVideo();
    slideDirectionRef.current = 1;
    onChangeIndex(currentIndex + 1);
  }, [canNext, currentIndex, onChangeIndex, pauseAndResetVideo]);

  const handleClose = useCallback(() => {
    pauseAndResetVideo();
    onClose();
  }, [onClose, pauseAndResetVideo]);

  useBackHandler(Boolean(currentItem), 30, handleClose);
  useBackHandler(Boolean(currentItem) && detailsOpen, 50, () => setDetailsOpen(false));

  useEffect(() => {
    if (!currentItem) return;
    function onKeyDown(e) {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        if (e.key === 'Escape') setDetailsOpen(false);
        return;
      }
      if (e.key === 'Escape') {
        if (detailsOpen) setDetailsOpen(false);
        else handleClose();
      } else if (!detailsOpen) {
        if (e.key === 'ArrowLeft') goPrev();
        else if (e.key === 'ArrowRight') goNext();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentItem, detailsOpen, goNext, goPrev, handleClose, setDetailsOpen]);

  if (!currentItem || !descriptor) return null;

  const isImage = descriptor.kind === 'image';
  const isVideo = descriptor.kind === 'video';
  const dateLabel = formatDateTime(descriptor.timestampMs) || descriptor.filename;

  function toggleZoomAtCenter() {
    if (!isImage) return;
    setZoom((prev) => (prev.scale > 1.05 ? { scale: 1, x: 0, y: 0 } : { scale: 2.2, x: 0, y: 0 }));
  }

  function handleStageTap(e) {
    // Ignore taps on buttons, links, or video player controls
    if (e.target.closest('button, a, input, select, video')) return;

    const now = Date.now();
    if (isImage && now - lastTapTimeRef.current < 280) {
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      lastTapTimeRef.current = 0;
      toggleZoomAtCenter();
      return;
    }

    lastTapTimeRef.current = now;
    if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
    singleTapTimerRef.current = setTimeout(() => {
      setShowChrome((prev) => !prev);
      singleTapTimerRef.current = null;
    }, isImage ? 230 : 0);
  }

  function handleTouchStart(e) {
    if (detailsOpen) return;
    if (e.target.closest('button, a')) return;

    // Allow native scrub bar at the very bottom of <video controls>, but capture swipes everywhere else
    const videoEl = e.target.closest('video');
    if (videoEl && e.touches.length === 1) {
      const rect = videoEl.getBoundingClientRect();
      if (e.touches[0].clientY >= rect.bottom - 52) {
        touchRef.current.mode = null;
        return;
      }
    }

    if (e.touches.length === 2 && isImage) {
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      setIsZoomGesture(true);
      touchRef.current = {
        ...touchRef.current,
        mode: 'pinch',
        pinchStartDist: getTouchDistance(e.touches[0], e.touches[1]),
        pinchStartScale: zoom.scale,
        moved: true,
      };
      return;
    }

    if (e.touches.length === 1) {
      const t = e.touches[0];
      const zoomedIn = zoom.scale > 1.02;
      if (zoomedIn) setIsZoomGesture(true);
      touchRef.current = {
        mode: zoomedIn ? 'pan' : 'tap',
        startX: t.clientX,
        startY: t.clientY,
        startTime: Date.now(),
        startPanX: zoom.x,
        startPanY: zoom.y,
        pinchStartDist: 0,
        pinchStartScale: zoom.scale,
        moved: false,
      };
    }
  }

  function handleTouchMove(e) {
    if (detailsOpen) return;
    const state = touchRef.current;
    if (!state.mode) return;

    if (state.mode === 'pinch' && e.touches.length === 2 && isImage) {
      const dist = getTouchDistance(e.touches[0], e.touches[1]);
      if (state.pinchStartDist > 0) {
        const nextScale = clamp(state.pinchStartScale * (dist / state.pinchStartDist), 1, 4);
        setZoom((prev) =>
          nextScale <= 1.02 ? { scale: 1, x: 0, y: 0 } : { ...prev, scale: nextScale }
        );
      }
      return;
    }

    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - state.startX;
    const dy = t.clientY - state.startY;

    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
      state.moved = true;
    }

    if (state.mode === 'pan' && zoom.scale > 1.02) {
      const maxOffset = 220 * (zoom.scale - 1);
      setZoom((prev) => ({
        ...prev,
        x: clamp(state.startPanX + dx, -maxOffset, maxOffset),
        y: clamp(state.startPanY + dy, -maxOffset, maxOffset),
      }));
      return;
    }

    // Only swipe between items when zoom scale is 1
    if (
      zoom.scale <= 1.02 &&
      (state.mode === 'tap' || state.mode === 'swipe') &&
      items.length > 1 &&
      Math.abs(dx) > 10 &&
      Math.abs(dx) > Math.abs(dy) * 1.1
    ) {
      state.mode = 'swipe';
      setIsDragging(true);
      const atBoundary = (dx > 0 && !canPrev) || (dx < 0 && !canNext);
      const offset = atBoundary ? dx * 0.25 : dx;
      swipeOffsetRef.current = offset;
      setSwipeOffset(offset);
    }
  }

  function handleTouchEnd(e) {
    const state = touchRef.current;
    if (state.mode === 'swipe') {
      const currentOffset = swipeOffsetRef.current;
      const elapsed = Math.max(1, Date.now() - state.startTime);
      const velocity = Math.abs(currentOffset) / elapsed;
      const shouldCommit =
        Math.abs(currentOffset) > 50 || (velocity > 0.4 && Math.abs(currentOffset) > 20);

      let navigated = false;
      if (shouldCommit) {
        if (currentOffset < 0 && canNext) {
          goNext();
          navigated = true;
        } else if (currentOffset > 0 && canPrev) {
          goPrev();
          navigated = true;
        }
      }
      if (!navigated) {
        setIsDragging(false);
        swipeOffsetRef.current = 0;
        setSwipeOffset(0);
      }
      touchRef.current.mode = null;
      return;
    }

    if (state.mode === 'pinch' || state.mode === 'pan') {
      setIsZoomGesture(false);
      if (zoom.scale <= 1.02) {
        setZoom({ scale: 1, x: 0, y: 0 });
      }
      touchRef.current.mode = null;
      return;
    }

    if (!state.moved && e.changedTouches.length === 1) {
      handleStageTap(e);
    }
    touchRef.current.mode = null;
  }

  function handleTouchCancel() {
    setIsDragging(false);
    setIsZoomGesture(false);
    swipeOffsetRef.current = 0;
    setSwipeOffset(0);
    touchRef.current.mode = null;
  }

  async function runAction(actionName, fn) {
    if (!fn || busyAction) return;
    setBusyAction(actionName);
    try {
      await fn(currentItem);
    } finally {
      setBusyAction('');
    }
  }

  return (
    <div
      className="animate-fade-in fixed inset-0 z-[60] flex select-none flex-col bg-black text-white"
      role="dialog"
      aria-modal="true"
      aria-label={descriptor.filename}
    >
      {/* Top Minimal Translucent Bar */}
      <div
        className={`absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-2 bg-gradient-to-b from-black/80 via-black/45 to-transparent px-3 pb-6 pt-3 backdrop-blur-[2px] transition-all duration-200 sm:px-5 ${
          showChrome ? 'translate-y-0 opacity-100' : 'pointer-events-none -translate-y-3 opacity-0'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close viewer"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur-md transition hover:bg-white/20 active:scale-95"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white">{dateLabel}</p>
            <p className="truncate text-[11px] text-white/70">
              {items.length > 1 ? `${currentIndex + 1} of ${items.length}` : '1 item'}
              {descriptor.subtitle ? ` • ${descriptor.subtitle}` : ''}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setDetailsOpen((v) => !v)}
          aria-label="File details and info"
          title="Details"
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full backdrop-blur-md transition active:scale-95 ${
            detailsOpen ? 'bg-white text-slate-950' : 'bg-white/10 text-white hover:bg-white/20'
          }`}
        >
          <Info className="h-5 w-5" />
        </button>
      </div>

      {/* Media Stage with Horizontal Swipe & Zoom */}
      <div
        onClick={(e) => {
          // Handle desktop mouse click (touch taps are handled in handleTouchEnd)
          if (e.detail === 0 || window.matchMedia('(pointer: fine)').matches) {
            handleStageTap(e);
          }
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
        style={{ touchAction: zoom.scale > 1.02 ? 'none' : 'pan-y' }}
        className="relative flex flex-1 items-center justify-center overflow-hidden overscroll-x-contain"
      >
        {/* Desktop Prev Arrow */}
        {canPrev && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            aria-label="Previous photo"
            className={`absolute left-3 top-1/2 z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md transition hover:bg-black/75 active:scale-95 md:flex ${
              showChrome ? 'opacity-100' : 'pointer-events-none opacity-0'
            }`}
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
        )}

        {/* Sliding Track */}
        <div
          style={{
            transform: `translate3d(${swipeOffset}px, 0, 0)`,
            transition: isDragging ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          className="flex h-full w-full items-center justify-center px-2 py-14 sm:px-10"
        >
          {isImage ? (
            <img
              key={descriptor.key || currentIndex}
              src={descriptor.src}
              alt={descriptor.filename}
              draggable={false}
              style={{
                transform: `translate3d(${zoom.x}px, ${zoom.y}px, 0) scale(${zoom.scale})`,
                transition: isZoomGesture
                  ? 'none'
                  : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
              className="max-h-full max-w-full select-none object-contain"
            />
          ) : isVideo ? (
            <video
              ref={videoRef}
              key={descriptor.key || currentIndex}
              src={descriptor.src}
              controls
              autoPlay
              playsInline
              className="max-h-[80vh] max-w-full rounded-xl bg-black shadow-2xl"
            />
          ) : (
            descriptor.renderFallback?.()
          )}
        </div>

        {/* Desktop Next Arrow */}
        {canNext && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            aria-label="Next photo"
            className={`absolute right-3 top-1/2 z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md transition hover:bg-black/75 active:scale-95 md:flex ${
              showChrome ? 'opacity-100' : 'pointer-events-none opacity-0'
            }`}
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        )}
      </div>

      {/* Translucent Bottom Action Bar (Share • Download • Backup) */}
      <div
        className={`absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/85 via-black/55 to-transparent px-4 pb-5 pt-8 backdrop-blur-[2px] transition-all duration-200 ${
          showChrome ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-4 opacity-0'
        }`}
      >
        <div className="mx-auto grid max-w-md grid-cols-3 gap-2 rounded-2xl border border-white/10 bg-slate-900/75 p-1.5 backdrop-blur-xl">
          {/* 1. Share */}
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => runAction('share', onShare)}
            className="flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold text-white transition hover:bg-white/10 active:scale-95 disabled:opacity-50"
          >
            {busyAction === 'share' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Share2 className="h-4 w-4" />
            )}
            <span>Share</span>
          </button>

          {/* 2. Download */}
          <button
            type="button"
            disabled={
              Boolean(busyAction) || descriptor.isSavedOnDevice || !descriptor.canDownload
            }
            onClick={() => runAction('download', onDownload)}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold transition active:scale-95 ${
              descriptor.isSavedOnDevice
                ? 'cursor-default text-emerald-300'
                : !descriptor.canDownload
                ? 'cursor-not-allowed text-white/40'
                : 'text-white hover:bg-white/10 disabled:opacity-50'
            }`}
          >
            {busyAction === 'download' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : descriptor.isSavedOnDevice ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            <span className="truncate">
              {descriptor.isSavedOnDevice ? 'Saved on Device' : 'Download'}
            </span>
          </button>

          {/* 3. Backup */}
          <button
            type="button"
            disabled={Boolean(busyAction) || descriptor.isBackedUp}
            onClick={() => runAction('backup', onBackup)}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold transition active:scale-95 ${
              descriptor.isBackedUp
                ? 'cursor-default text-emerald-300'
                : 'text-white hover:bg-white/10 disabled:opacity-50'
            }`}
          >
            {busyAction === 'backup' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : descriptor.isBackedUp ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            ) : (
              <CloudUpload className="h-4 w-4" />
            )}
            <span className="truncate">
              {descriptor.isBackedUp ? 'Backed Up' : 'Backup'}
            </span>
          </button>
        </div>
      </div>

      {/* File Details / Info Sheet */}
      {detailsOpen && (
        <div
          className="animate-fade-in fixed inset-0 z-[70] flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setDetailsOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-sheet-up sm:animate-modal-pop max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl sm:rounded-3xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
          >
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div className="min-w-0 pr-3">
                <h4 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                  File Details
                </h4>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {descriptor.filename}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailsOpen(false)}
                aria-label="Close details"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950">
                <div className="min-w-0 col-span-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    File Name
                  </p>
                  <p className="mt-0.5 break-all font-medium text-slate-800 dark:text-slate-200">
                    {descriptor.filename}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Size
                  </p>
                  <p className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                    {formatBytes(descriptor.sizeBytes, descriptor.isWorkspace)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Date
                  </p>
                  <p className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                    {dateLabel || 'Unknown'}
                  </p>
                </div>
                {descriptor.mimeType && (
                  <div className="col-span-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Type
                    </p>
                    <p className="mt-0.5 truncate font-medium text-slate-800 dark:text-slate-200">
                      {descriptor.mimeType}
                    </p>
                  </div>
                )}
              </div>

              {renderDetailsExtra?.(currentItem)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
