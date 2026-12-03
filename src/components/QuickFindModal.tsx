import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Clock, FileText, RotateCcw, Search, X } from 'lucide-react';
import type { StylePreset, Translations } from '../i18n/translations';
import type { MarkdownDocument, OutlineHeading } from '../types/document';
import { formatRecentTime } from '../utils/recentFiles';
import type { RecentFileEntry } from '../utils/recentFiles';
import { getTabDisplayName } from '../utils/tabRename';

const RECENT_SECTION_COLLAPSED_KEY = 'vela-recent-section-collapsed';

export interface QuickFindModalProps {
  readonly open: boolean;
  readonly documents: readonly MarkdownDocument[];
  readonly headings: readonly OutlineHeading[];
  readonly recentFiles?: readonly RecentFileEntry[];
  readonly stylePreset: StylePreset;
  readonly onClose: () => void;
  readonly onSelectDocument: (id: string) => void;
  readonly onJumpToHeading: (headingId: string) => void;
  readonly onOpenRecentFile?: (filePath: string) => void;
  readonly onRemoveRecentFile?: (filePath: string) => void;
  readonly onRestoreRecentFile?: (entry: RecentFileEntry) => void;
  readonly onClearRecentFiles?: () => void;
  readonly t: Translations;
}

type QuickFindItem =
  | { readonly kind: 'doc'; readonly doc: MarkdownDocument }
  | { readonly kind: 'heading'; readonly heading: OutlineHeading }
  | { readonly kind: 'recent'; readonly entry: RecentFileEntry };

export function QuickFindModal({
  open,
  documents,
  headings,
  recentFiles,
  stylePreset,
  onClose,
  onSelectDocument,
  onJumpToHeading,
  onOpenRecentFile,
  onRemoveRecentFile,
  onRestoreRecentFile,
  onClearRecentFiles,
  t,
}: QuickFindModalProps) {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const [lastRemoved, setLastRemoved] = useState<RecentFileEntry | null>(null);
  const [clearArmed, setClearArmed] = useState(false);
  const [recentCollapsed, setRecentCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(RECENT_SECTION_COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const inputRef = useRef<HTMLInputElement>(null);

  const toggleRecentCollapsed = () => {
    setRecentCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(RECENT_SECTION_COLLAPSED_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };
  const isSwiss = stylePreset === 'swiss';
  const isMono = stylePreset === 'mono';
  const isTerminal = stylePreset === 'terminal';

  const modalRadiusCls = isTerminal
    ? 'rounded-none border-outline'
    : isMono
      ? 'rounded-[2px] border-outline'
      : isSwiss
        ? 'rounded-[4px] border-outline'
        : 'rounded-lg border-outline-variant shadow-2xl';

  const itemRadiusCls = isTerminal
    ? 'rounded-none'
    : isMono
      ? 'rounded-[2px]'
      : isSwiss
        ? 'rounded-[4px]'
        : 'rounded-md';

  const kbdRadiusCls = isTerminal ? 'rounded-none' : isMono ? 'rounded-[2px]' : 'rounded-[3px]';

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      setLastRemoved(null);
      setClearArmed(false);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const matchedDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return documents;
    return documents.filter((d) => {
      const displayName = getTabDisplayName(d).toLowerCase();
      return (
        displayName.includes(q) ||
        d.name.toLowerCase().includes(q) ||
        d.folder.toLowerCase().includes(q)
      );
    });
  }, [documents, query]);

  const matchedHeadings = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return headings;
    return headings.filter((h) => h.text.toLowerCase().includes(q));
  }, [headings, query]);

  const matchedRecents = useMemo(() => {
    const recents = recentFiles ?? [];
    if (recentCollapsed) return [];
    const q = query.trim().toLowerCase();
    if (!q) return recents;
    return recents.filter(
      (r) => r.name.toLowerCase().includes(q) || r.filePath.toLowerCase().includes(q)
    );
  }, [recentFiles, query, recentCollapsed]);

  const flatItems = useMemo<QuickFindItem[]>(() => {
    return [
      ...matchedDocs.map((doc) => ({ kind: 'doc' as const, doc })),
      ...matchedRecents.map((entry) => ({ kind: 'recent' as const, entry })),
      ...matchedHeadings.map((heading) => ({ kind: 'heading' as const, heading })),
    ];
  }, [matchedDocs, matchedRecents, matchedHeadings]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIdx((prev) => (flatItems.length > 0 ? (prev + 1) % flatItems.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIdx((prev) =>
          flatItems.length > 0 ? (prev - 1 + flatItems.length) % flatItems.length : 0
        );
      } else if (e.key === 'Enter' && flatItems.length > 0) {
        e.preventDefault();
        const item = flatItems[activeIdx] ?? flatItems[0];
        if (item.kind === 'doc') {
          onSelectDocument(item.doc.id);
        } else if (item.kind === 'recent') {
          onOpenRecentFile?.(item.entry.filePath);
        } else {
          onJumpToHeading(item.heading.id);
        }
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, flatItems, activeIdx, onSelectDocument, onJumpToHeading, onOpenRecentFile]);

  if (!open) return null;

  const getHeadingIndentClass = (level: number) => {
    if (level <= 1) return 'pl-2.5';
    if (level === 2) return 'pl-6';
    return 'pl-9';
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-surface-dim/75 backdrop-blur-sm flex items-start justify-center pt-20 px-4"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-lg border bg-surface-container overflow-hidden ${modalRadiusCls}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-outline-variant">
          <Search className="w-4 h-4 text-on-surface-muted flex-shrink-0" strokeWidth={1.5} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.quickFindPlaceholder}
            className="flex-1 bg-transparent text-sm text-on-surface placeholder-on-surface-muted focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label={t.findClose}
            className={`p-1 text-on-surface-muted hover:text-on-surface hover:bg-surface-variant ${kbdRadiusCls}`}
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-3">
          {matchedDocs.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-widest text-on-surface-muted">
                {t.quickFindFiles}
              </div>
              {matchedDocs.map((doc, idx) => {
                const isHighlighted = idx === activeIdx;
                const displayName = getTabDisplayName(doc);
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => {
                      onSelectDocument(doc.id);
                      onClose();
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-2 text-xs transition-colors ${itemRadiusCls} ${
                      isHighlighted
                        ? 'bg-surface-container-highest text-on-surface'
                        : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-variant'
                    }`}
                  >
                    <span className="flex items-center gap-2 font-mono min-w-0">
                      <FileText className="w-3.5 h-3.5 text-accent flex-shrink-0" strokeWidth={1.5} />
                      <span className="truncate">{displayName}</span>
                    </span>
                    <span className="text-[10px] font-mono text-on-surface-muted flex-shrink-0 ml-2">
                      {doc.displayName && displayName !== doc.name
                        ? `${doc.name} · ${doc.folder}`
                        : doc.folder}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {(recentFiles ?? []).length > 0 && (
            <div>
              <div className="flex items-center justify-between px-2.5 py-1">
                <span className="text-[10px] font-mono uppercase tracking-widest text-on-surface-muted">
                  {t.recentFiles}
                </span>
                <span className="flex items-center gap-1">
                  {lastRemoved && onRestoreRecentFile && (
                    <button
                      type="button"
                      onClick={() => {
                        onRestoreRecentFile(lastRemoved);
                        setLastRemoved(null);
                      }}
                      className="text-[10px] font-mono text-accent hover:underline"
                    >
                      <RotateCcw className="mr-0.5 inline w-3 h-3" strokeWidth={1.5} />
                      {t.recentUndo}
                    </button>
                  )}
                  {onClearRecentFiles && !recentCollapsed && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!clearArmed) {
                          setClearArmed(true);
                          return;
                        }
                        onClearRecentFiles();
                        setLastRemoved(null);
                        setClearArmed(false);
                      }}
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded-[3px] border ${
                        clearArmed
                          ? 'border-accent text-accent'
                          : 'border-outline-variant text-on-surface-muted hover:text-on-surface'
                      }`}
                    >
                      {clearArmed ? t.recentClearConfirm : t.recentClearAll}
                    </button>
                  )}
                  {(recentFiles ?? []).length > 0 && (
                    <button
                      type="button"
                      onClick={toggleRecentCollapsed}
                      aria-label={recentCollapsed ? t.recentSectionShow : t.recentSectionHide}
                      title={recentCollapsed ? t.recentSectionShow : t.recentSectionHide}
                      className="p-0.5 text-on-surface-muted hover:text-on-surface hover:bg-surface-variant rounded-[3px] transition-colors"
                    >
                      {recentCollapsed ? (
                        <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.5} />
                      ) : (
                        <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.5} />
                      )}
                    </button>
                  )}
                </span>
              </div>
              {matchedRecents.map((entry, rIdx) => {
                const flatIndex = matchedDocs.length + rIdx;
                const isHighlighted = flatIndex === activeIdx;
                return (
                  <div key={`recent-${entry.filePath}`} className="relative">
                    <button
                      type="button"
                      onMouseEnter={() => setActiveIdx(flatIndex)}
                      onClick={() => {
                        onOpenRecentFile?.(entry.filePath);
                        onClose();
                      }}
                      className={`w-full flex items-center justify-between pr-8 px-2.5 py-2 text-xs transition-colors ${itemRadiusCls} ${
                        isHighlighted
                          ? 'bg-surface-container-highest text-on-surface'
                          : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-variant'
                      }`}
                    >
                      <span className="flex items-center gap-2 font-mono min-w-0">
                        <Clock className="w-3.5 h-3.5 text-accent flex-shrink-0" strokeWidth={1.5} />
                        <span className="truncate">{entry.name}</span>
                      </span>
                      <span className="text-[10px] font-mono text-on-surface-muted flex-shrink-0 ml-2">
                        {formatRecentTime(entry.lastOpenedAt)}
                      </span>
                    </button>
                    {onRemoveRecentFile && (
                      <button
                        type="button"
                        aria-label={t.recentRemoveTitle}
                        title={t.recentRemoveTitle}
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveRecentFile(entry.filePath);
                          setLastRemoved(entry);
                        }}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-on-surface-muted hover:text-on-surface hover:bg-surface-variant rounded-[3px]"
                      >
                        <X className="w-3.5 h-3.5" strokeWidth={1.5} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {matchedHeadings.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-widest text-on-surface-muted">
                {t.quickFindHeadings}
              </div>
              {matchedHeadings.map((h, hIdx) => {
                const flatIndex = matchedDocs.length + matchedRecents.length + hIdx;
                const isHighlighted = flatIndex === activeIdx;
                return (
                  <button
                    key={h.id}
                    type="button"
                    onMouseEnter={() => setActiveIdx(flatIndex)}
                    onClick={() => {
                      onJumpToHeading(h.id);
                      onClose();
                    }}
                    className={`w-full flex items-center gap-2 pr-2.5 py-1.5 text-xs transition-colors ${getHeadingIndentClass(
                      h.level
                    )} ${itemRadiusCls} ${
                      isHighlighted
                        ? 'bg-surface-container-highest text-on-surface'
                        : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-variant'
                    }`}
                  >
                    <span className="text-[10px] font-mono px-1 py-0.5 rounded-[3px] bg-surface-dim border border-outline-variant text-on-surface-muted flex-shrink-0">
                      H{h.level}
                    </span>
                    <span className="truncate">{h.text}</span>
                  </button>
                );
              })}
            </div>
          )}

          {matchedDocs.length === 0 &&
            matchedHeadings.length === 0 &&
            (recentFiles ?? []).length === 0 && (
              <div className="py-8 text-center text-xs text-on-surface-muted">
                {t.quickFindEmpty(query)}
              </div>
            )}
          {matchedDocs.length === 0 &&
            matchedHeadings.length === 0 &&
            (recentFiles ?? []).length > 0 &&
            !recentCollapsed &&
            matchedRecents.length === 0 && (
              <div className="py-8 text-center text-xs text-on-surface-muted">
                {t.quickFindEmpty(query)}
              </div>
            )}
        </div>

        {/* Keyboard Shortcut Footer Bar (Audit #14) */}
        <div className="px-4 py-2 border-t border-outline-variant bg-surface-container-low flex items-center justify-between text-[11px] font-mono text-on-surface-muted">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1 py-0.5 rounded-[3px] bg-surface-container-highest text-[10px]">
                ↑↓
              </kbd>
              <span>{t.quickFindHintNavigate}</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1 py-0.5 rounded-[3px] bg-surface-container-highest text-[10px]">
                Enter
              </kbd>
              <span>{t.quickFindHintSelect}</span>
            </span>
          </div>
          <span className="inline-flex items-center gap-1">
            <kbd className="px-1 py-0.5 rounded-[3px] bg-surface-container-highest text-[10px]">
              Esc
            </kbd>
            <span>{t.quickFindHintClose}</span>
          </span>
        </div>
      </div>
    </div>
  );
}
