import type { StylePreset, Translations } from '../i18n/translations';
import type { DocumentStats, MarkdownDocument } from '../types/document';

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
            <span
              className={`truncate max-w-[260px] ${
                isTerminal ? 'text-on-surface' : 'text-on-surface-variant'
              }`}
              title={activeDocument.filePath || activeDocument.name}
            >
              {activeDocument.isDirty ? (isTerminal ? '* ' : '• ') : ''}
              {activeDocument.filePath || activeDocument.name}
            </span>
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
