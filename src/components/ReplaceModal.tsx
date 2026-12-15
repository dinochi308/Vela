import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { StylePreset, Translations } from '../i18n/translations';
import {
  countReplaceMatchesInDocument,
  replaceAllInDocument,
  replaceNextInDocument,
} from '../utils/replaceText';

export interface ReplaceModalProps {
  readonly open: boolean;
  readonly content: string;
  readonly stylePreset: StylePreset;
  readonly onClose: () => void;
  /** Applies a fully computed next document content as one dirty update. */
  readonly onApplyContent: (nextContent: string) => void;
  readonly t: Translations;
}

/**
 * Small find & replace dialog for the active document. Plain text only (no
 * regex), with a case toggle. "Replace All" is a single content update so
 * it stays one undoable operation and never walks the caret through the
 * document. Esc closes; Ctrl+S keeps working because edits go through the
 * normal document update path.
 */
export function ReplaceModal({
  open,
  content,
  stylePreset,
  onClose,
  onApplyContent,
  t,
}: ReplaceModalProps) {
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const nextFromRef = useRef<number>(0);
  const flashTimerRef = useRef<number | null>(null);

  const isMono = stylePreset === 'mono';
  const isTerminal = stylePreset === 'terminal';

  const radiusCls = isTerminal
    ? 'rounded-none'
    : isMono
      ? 'rounded-[2px]'
      : 'rounded-md';

  const matchCount = useMemo(
    () => countReplaceMatchesInDocument(content, query.trim(), caseSensitive),
    [content, query, caseSensitive]
  );

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setReplacement('');
    setCaseSensitive(false);
    nextFromRef.current = 0;
    setFlash(null);
    window.setTimeout(() => searchInputRef.current?.focus(), 20);
  }, [open]);

  useEffect(() => {
    nextFromRef.current = 0;
    setFlash(null);
  }, [query, caseSensitive]);

  useEffect(() => {
    if (!flashTimerRef.current && flash === null) return;
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
        flashTimerRef.current = null;
      }
    };
  }, [flash]);

  const showFlash = (message: string) => {
    setFlash(message);
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => {
      setFlash(null);
      flashTimerRef.current = null;
    }, 1800);
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleReplaceNext = () => {
    const q = query;
    if (q.length === 0) return;
    const result = replaceNextInDocument(
      content,
      q,
      replacement,
      caseSensitive,
      nextFromRef.current
    );
    if (!result) {
      nextFromRef.current = 0;
      showFlash(t.replaceNoMoreMatches);
      return;
    }
    nextFromRef.current = result.nextFrom;
    onApplyContent(result.content);
  };

  const handleReplaceAll = () => {
    const q = query;
    if (q.length === 0) return;
    const result = replaceAllInDocument(content, q, replacement, caseSensitive);
    if (result.count === 0) {
      showFlash(t.replaceNoMoreMatches);
      return;
    }
    nextFromRef.current = 0;
    onApplyContent(result.content);
    showFlash(t.replaceMatches(result.count));
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-surface-dim/60 backdrop-blur-sm flex items-start justify-center pt-24 px-4"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-md border bg-surface-container overflow-hidden ${
          isTerminal
            ? 'rounded-none border-outline'
            : isMono
              ? 'rounded-[3px] border-outline-variant shadow-2xl'
              : 'rounded-lg border-outline-variant shadow-2xl'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-outline-variant">
          <span className="text-sm font-headline font-semibold text-on-surface">
            {t.replaceTitle}
          </span>
          <span className="flex-1" />
          <button
            type="button"
            onClick={onClose}
            aria-label={t.findClose}
            className={`p-1 text-on-surface-muted hover:text-on-surface hover:bg-surface-variant ${radiusCls}`}
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <label className="flex items-center gap-2.5">
            <span className="w-24 flex-shrink-0 text-[11px] font-mono text-on-surface-muted text-right whitespace-nowrap">
              {t.replaceFindLabel}
            </span>
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.replaceFindLabel}
              className={`flex-1 min-w-0 h-8 px-2.5 bg-surface-dim border border-outline-variant text-xs text-on-surface placeholder:text-on-surface-muted/60 focus:outline-none focus:border-accent/60 ${radiusCls}`}
            />
          </label>
          <label className="flex items-center gap-2.5">
            <span className="w-24 flex-shrink-0 text-[11px] font-mono text-on-surface-muted text-right whitespace-nowrap">
              {t.replaceWithLabel}
            </span>
            <input
              type="text"
              value={replacement}
              onChange={(e) => setReplacement(e.target.value)}
              placeholder={t.replaceWithLabel}
              className={`flex-1 min-w-0 h-8 px-2.5 bg-surface-dim border border-outline-variant text-xs text-on-surface placeholder:text-on-surface-muted/60 focus:outline-none focus:border-accent/60 ${radiusCls}`}
            />
          </label>

          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-[11px] text-on-surface-muted cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={caseSensitive}
                onChange={(e) => setCaseSensitive(e.target.checked)}
                className="vela-task-checkbox"
              />
              {t.replaceCaseSensitive}
            </label>
            <span className="text-[11px] font-mono text-on-surface-muted tabular-nums whitespace-nowrap">
              {query.trim().length > 0 ? t.replaceMatches(matchCount) : ''}
            </span>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleReplaceNext}
              disabled={query.length === 0}
              className={`h-7 px-3 whitespace-nowrap bg-surface-dim border border-outline-variant text-xs text-on-surface-variant hover:text-on-surface hover:bg-surface-variant disabled:opacity-35 disabled:pointer-events-none transition-colors ${radiusCls}`}
            >
              {t.replaceBtn}
            </button>
            <button
              type="button"
              onClick={handleReplaceAll}
              disabled={query.length === 0}
              className={`h-7 px-3 whitespace-nowrap bg-accent hover:bg-accent-hover text-accent-foreground text-xs font-medium disabled:opacity-35 disabled:pointer-events-none transition-colors ${radiusCls}`}
            >
              {t.replaceAllBtn}
            </button>
          </div>

          <p className="text-[10px] font-mono text-on-surface-muted min-h-[14px]">
            {flash ?? t.replaceHint}
          </p>
        </div>
      </div>
    </div>
  );
}
