import { useEffect, useRef } from 'react';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import type { StylePreset, Translations } from '../i18n/translations';

export interface FindBarProps {
  readonly open: boolean;
  readonly query: string;
  readonly matchCount: number;
  readonly activeIndex: number;
  readonly stylePreset: StylePreset;
  readonly onQueryChange: (value: string) => void;
  readonly onPrev: () => void;
  readonly onNext: () => void;
  readonly onClose: () => void;
  readonly t: Translations;
}

export function FindBar({
  open,
  query,
  matchCount,
  activeIndex,
  stylePreset,
  onQueryChange,
  onPrev,
  onNext,
  onClose,
  t,
}: FindBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const isSwiss = stylePreset === 'swiss';
  const isMono = stylePreset === 'mono';
  const isTerminal = stylePreset === 'terminal';

  const panelCls = isTerminal
    ? 'rounded-none border-outline'
    : isMono
      ? 'rounded-[2px] border-outline'
      : isSwiss
        ? 'rounded-[4px] border-outline'
        : 'rounded-lg border-outline-variant shadow-lg backdrop-blur-md';

  const btnRadiusCls = isTerminal
    ? 'rounded-none'
    : isMono
      ? 'rounded-[2px]'
      : isSwiss
        ? 'rounded-[3px]'
        : 'rounded';

  useEffect(() => {
    if (open) {
      window.setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 10);
    }
  }, [open]);

  if (!open) return null;

  const counterLabel =
    !query.trim()
      ? ''
      : matchCount === 0
        ? t.findNoMatch
        : `${activeIndex + 1} / ${matchCount}`;

  return (
    <div
      className={`absolute top-3 right-5 z-40 flex items-center gap-1.5 px-2.5 py-1.5 border bg-surface-container ${panelCls}`}
    >
      <Search className="w-3.5 h-3.5 text-on-surface-muted flex-shrink-0" strokeWidth={1.5} />
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          } else if (e.key === 'Enter') {
            e.preventDefault();
            if (e.shiftKey) {
              onPrev();
            } else {
              onNext();
            }
          }
        }}
        placeholder={t.findInDocPlaceholder}
        className="w-40 sm:w-48 bg-transparent text-xs text-on-surface placeholder-on-surface-muted focus:outline-none"
      />

      {counterLabel && (
        <span className="text-[11px] font-mono text-on-surface-muted tabular-nums px-1 select-none whitespace-nowrap">
          {counterLabel}
        </span>
      )}

      <div className="h-4 w-px bg-outline-variant mx-0.5" />

      <button
        type="button"
        onClick={onPrev}
        disabled={matchCount === 0}
        title={t.findPrev}
        aria-label={t.findPrev}
        className={`p-1 text-on-surface-variant hover:text-on-surface hover:bg-surface-variant disabled:opacity-35 transition-colors ${btnRadiusCls}`}
      >
        <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.5} />
      </button>

      <button
        type="button"
        onClick={onNext}
        disabled={matchCount === 0}
        title={t.findNext}
        aria-label={t.findNext}
        className={`p-1 text-on-surface-variant hover:text-on-surface hover:bg-surface-variant disabled:opacity-35 transition-colors ${btnRadiusCls}`}
      >
        <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.5} />
      </button>

      <button
        type="button"
        onClick={onClose}
        title={t.findClose}
        aria-label={t.findClose}
        className={`p-1 text-on-surface-muted hover:text-on-surface hover:bg-surface-variant transition-colors ${btnRadiusCls}`}
      >
        <X className="w-3.5 h-3.5" strokeWidth={1.5} />
      </button>
    </div>
  );
}
