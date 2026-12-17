import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { useBackHandler } from '../lib/backNavigation.js';

/**
 * Themed custom select dropdown replacing native OS <select> menus.
 * Supports colored dots (e.g. vault/category accents), secondary sublabels
 * (e.g. lowercase vault emails), left/right menu alignment, and keyboard/outside-click close.
 *
 * Option shape:
 * {
 *   value: string | number,
 *   label: string,
 *   sublabel?: string,
 *   lowercaseSublabel?: boolean,
 *   dotClass?: string,
 *   badgeClass?: string,
 *   softBgClass?: string,
 *   disabled?: boolean,
 * }
 */
export default function CustomSelect({
  value,
  onChange,
  options = [],
  placeholder = 'Select...',
  ariaLabel,
  disabled = false,
  leftIcon: LeftIcon = null,
  menuAlign = 'left',
  triggerClassName = '',
  menuClassName = '',
  compact = true,
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const listboxId = useId();

  const selectedOption =
    options.find((opt) => String(opt.value) === String(value)) || options[0] || null;

  useBackHandler(open, 48, () => setOpen(false));

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    }

    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    }

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open]);

  function handleSelect(opt) {
    if (opt.disabled) return;
    setOpen(false);
    if (String(opt.value) !== String(value)) {
      onChange(opt.value);
    }
  }

  return (
    <div ref={containerRef} className="relative min-w-0">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          if (!disabled) setOpen((prev) => !prev);
        }}
        className={`flex w-full min-w-0 items-center justify-between gap-2 rounded-xl border text-left font-semibold outline-none transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 ${
          compact ? 'min-h-[38px] px-2.5 py-1.5 text-xs' : 'min-h-[44px] px-3 py-2 text-xs'
        } ${
          open
            ? 'border-indigo-500 bg-white text-slate-900 ring-2 ring-indigo-500/15 dark:border-indigo-500 dark:bg-slate-900 dark:text-white'
            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:bg-white dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200 dark:hover:border-indigo-500/50 dark:hover:bg-slate-900'
        } ${triggerClassName}`}
      >
        <span className="flex min-w-0 flex-1 items-center gap-2">
          {selectedOption?.dotClass ? (
            <span
              className={`h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-white/80 dark:ring-slate-900 ${selectedOption.dotClass}`}
            />
          ) : (
            LeftIcon && <LeftIcon className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
          )}

          <span className="min-w-0 flex-1 truncate">
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>

        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-200 dark:text-slate-500 ${
            open ? 'rotate-180 text-indigo-500 dark:text-indigo-400' : ''
          }`}
        />
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          onClick={(e) => e.stopPropagation()}
          className={`animate-modal-pop absolute top-[calc(100%+6px)] z-50 max-h-72 min-w-full overflow-y-auto rounded-2xl border border-slate-200/95 bg-white p-1.5 shadow-xl shadow-slate-900/10 ring-1 ring-black/5 dark:border-slate-700/90 dark:bg-slate-900 dark:shadow-2xl dark:shadow-black/60 dark:ring-white/5 ${
            menuAlign === 'right' ? 'right-0' : 'left-0'
          } ${menuClassName}`}
        >
          {options.map((opt) => {
            const isSelected = String(opt.value) === String(value);
            return (
              <button
                key={String(opt.value)}
                type="button"
                role="option"
                aria-selected={isSelected}
                disabled={opt.disabled}
                onClick={() => handleSelect(opt)}
                className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45 ${
                  isSelected
                    ? opt.softBgClass ||
                      'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-200'
                    : 'text-slate-700 hover:bg-slate-100/80 dark:text-slate-200 dark:hover:bg-slate-800/80'
                }`}
              >
                <span className="flex min-w-0 flex-1 items-center gap-2.5">
                  {opt.dotClass && (
                    <span
                      className={`h-2.5 w-2.5 shrink-0 rounded-full ${opt.dotClass} ${
                        isSelected ? 'ring-2 ring-indigo-500/25 dark:ring-white/25' : ''
                      }`}
                    />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold leading-tight">
                      {opt.label}
                    </span>
                    {opt.sublabel && (
                      <span
                        className={`mt-0.5 block truncate text-[10px] font-medium leading-tight text-slate-500 dark:text-slate-400 ${
                          opt.lowercaseSublabel ? 'lowercase' : ''
                        }`}
                      >
                        {opt.sublabel}
                      </span>
                    )}
                  </span>
                </span>

                {isSelected && (
                  <Check className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
