import { useState } from 'react';
import type { StylePreset, Translations } from '../i18n/translations';
import type { DocumentStats, MarkdownDocument } from '../types/document';
import { revealFileInExplorer } from '../utils/revealPath';

export interface StatusBarProps {
  readonly activeDocument: MarkdownDocument | null;
  readonly stats: DocumentStats;
  readonly statusToast: string | null;
  readonly pdfConversionStatus?: string | null;
  readonly stylePreset: StylePreset;
  readonly t: Translations;
}

export function StatusBar({
  activeDocument,
  stats,
  statusToast,
  pdfConversionStatus,
  stylePreset,
  t,
}: StatusBarProps) {
  const isMono = stylePreset === 'mono';
  const isTerminal = stylePreset === 'terminal';
  const [pathHovered, setPathHovered] = useState(false);
  const [pathFocused, setPathFocused] = useState(false);
  const filePath = activeDocument?.filePath;
  const displayPath = activeDocument ? activeDocument.filePath || activeDocument.name : '';
  const showPathTooltip = Boolean(filePath) && (pathHovered || pathFocused);
  const tooltipShapeCls = isTerminal
    ? 'rounded-none border-outline'
    : isMono
      ? 'rounded-[2px] border-outline-variant'
      : 'rounded-md border-outline-variant shadow-lg';

  return (
    <footer className="h-6 flex-shrink-0 bg-surface-dim border-t border-outline-variant px-3 flex items-center justify-between gap-4 text-[11px] font-mono text-on-surface-muted select-none">
      {/* Left: Format & Document Counters */}
      <div className="flex items-center gap-3 min-w-0">
        {isTerminal ? (
          <span className="inline-flex items-center px-1.5 py-0 bg-primary-btn text-primary-btn-fg font-semibold text-[10px] leading-4 tracking-wide whitespace-nowrap">
            -- GFM --
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-on-surface-variant whitespace-nowrap">
            <span
              className={`w-1.5 h-1.5 bg-accent flex-shrink-0 ${
                isMono ? 'rounded-[1px]' : 'rounded-full'
              }`}
            />
            Markdown (GFM)
          </span>
        )}

        {activeDocument && (
          <>
            {!isTerminal && <span className="vela-status-sep text-outline-variant">|</span>}
            {filePath ? (
              <button
                type="button"
                onClick={(event) => {
                  if (event.detail > 0) event.currentTarget.blur();
                  void revealFileInExplorer(filePath);
                }}
                onMouseEnter={() => setPathHovered(true)}
                onMouseLeave={() => setPathHovered(false)}
                onFocus={() => setPathFocused(true)}
                onBlur={() => setPathFocused(false)}
                aria-label={`${displayPath} — ${t.statusRevealInExplorer}`}
                aria-describedby={showPathTooltip ? 'vela-status-path-tooltip' : undefined}
                className={`relative inline-flex min-w-0 max-w-[260px] cursor-pointer items-center bg-transparent p-0 text-left font-mono text-[11px] underline-offset-2 hover:text-on-surface hover:underline focus-visible:text-on-surface focus-visible:underline focus-visible:outline-none ${
                  isTerminal ? 'text-on-surface' : 'text-on-surface-variant'
                }`}
              >
                <span className="min-w-0 truncate">
                  {activeDocument.isDirty ? (isTerminal ? '* ' : '• ') : ''}
                  {displayPath}
                </span>
                {showPathTooltip && (
                  <span
                    role="tooltip"
                    id="vela-status-path-tooltip"
                    className={`pointer-events-none absolute bottom-full left-0 z-50 mb-1.5 block w-max max-w-[min(70vw,560px)] whitespace-normal break-all border bg-surface-container px-2.5 py-1.5 text-left font-mono text-[11px] font-normal leading-relaxed text-on-surface shadow-lg ${tooltipShapeCls}`}
                  >
                    <span className="block">{filePath}</span>
                    <span className="mt-0.5 block text-[10px] text-on-surface-muted">
                      {t.statusRevealInExplorer}
                    </span>
                  </span>
                )}
              </button>
            ) : (
              <span
                className={`truncate max-w-[260px] ${
                  isTerminal ? 'text-on-surface' : 'text-on-surface-variant'
                }`}
                title={displayPath}
              >
                {activeDocument.isDirty ? (isTerminal ? '* ' : '• ') : ''}
                {displayPath}
              </span>
            )}
            {!isTerminal && <span className="vela-status-sep text-outline-variant">|</span>}
            <span className="tabular-nums truncate text-on-surface-muted">
              {isTerminal
                ? `${stats.lineCount}L, ${stats.wordCount.toLocaleString()}W, ${stats.tableCount}T`
                : `${t.statusLines}: ${stats.lineCount} \u00A0 ${t.statusWords}: ${stats.wordCount.toLocaleString()} \u00A0 ${t.statusTables}: ${stats.tableCount}`}
            </span>
          </>
        )}

        {pdfConversionStatus && (
          <span
            role="status"
            aria-live="polite"
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 bg-accent-tint text-accent text-[10px] whitespace-nowrap ${
              isTerminal ? 'rounded-none border border-accent/40' : isMono ? 'rounded-[2px]' : 'rounded'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse flex-shrink-0" />
            {pdfConversionStatus}
          </span>
        )}

        {!pdfConversionStatus && statusToast && (
          <span
            role="status"
            aria-live="polite"
            className={`px-2 py-0.5 bg-accent-tint text-accent text-[10px] whitespace-nowrap truncate max-w-[420px] ${
              isTerminal ? 'rounded-none border border-accent/40' : isMono ? 'rounded-[2px]' : 'rounded'
            }`}
            title={statusToast}
          >
            {statusToast}
          </span>
        )}
      </div>

      {/* Right: Drop Hint & Encoding */}
      <div className="flex items-center gap-3 flex-shrink-0 text-on-surface-muted">
        {isTerminal ? (
          <>
            <span className="hidden md:inline">^F:FIND ^K:CMD</span>
            <span className="hidden sm:inline">[UTF-8 | LF]</span>
          </>
        ) : (
          <>
            <span className="hidden md:inline">{t.dropHint}</span>
            <span className="vela-status-sep hidden sm:inline text-outline-variant">|</span>
            <span className="hidden sm:inline">UTF-8</span>
            <span className="hidden sm:inline">LF</span>
          </>
        )}
      </div>
    </footer>
  );
}
