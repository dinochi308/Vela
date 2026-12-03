import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Check, Copy, Table2, WrapText } from 'lucide-react';
import type { StylePreset, Translations } from '../i18n/translations';

export interface StyledTableProps {
  readonly children?: React.ReactNode;
  readonly stylePreset: StylePreset;
  readonly t: Translations;
  /**
   * When present, cells become source-sync editable: click selects a cell,
   * double-click edits its text in place, and row/column structure ops are
   * driven from outside (EditableTableBlock). Sorting stays on source order
   * while editing so cell coordinates match the Markdown source.
   */
  readonly editableCells?: TableEditableCells;
}

export interface TableCellRef {
  readonly row: number;
  readonly col: number;
}

export interface TableEditableCells {
  readonly activeCell: TableCellRef | null;
  readonly editingCell: TableCellRef | null;
  readonly draft: string;
  readonly onDraftChange: (value: string) => void;
  readonly onCellClick: (row: number, col: number) => void;
  readonly onCellDoubleClick: (row: number, col: number) => void;
  readonly onCellCommit: () => void;
  readonly onCellCancel: () => void;
  /** Right-click on a cell: opens the add/delete-column menu at (x, y). */
  readonly onCellContextMenu: (
    row: number,
    col: number,
    x: number,
    y: number
  ) => void;
}

function isSameCell(
  a: TableCellRef | null,
  row: number,
  col: number
): boolean {
  return Boolean(a && a.row === row && a.col === col);
}

function CellEditor({ cells }: { cells: TableEditableCells }) {
  return (
    <input
      autoFocus
      type="text"
      value={cells.draft}
      data-no-preview-edit="true"
      onChange={(e) => cells.onDraftChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          cells.onCellCommit();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          cells.onCellCancel();
        }
      }}
      onBlur={() => cells.onCellCommit()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      className="w-full min-w-[60px] bg-surface text-on-surface text-xs font-mono px-1 py-0.5 border border-accent focus:outline-none rounded-[3px]"
    />
  );
}

interface ParsedRow {
  readonly cells: React.ReactNode[];
  readonly textValues: string[];
  readonly alignments: Array<string | undefined>;
}

type SortDirection = 'asc' | 'desc' | null;

type StatusKind = 'stable' | 'review' | 'draft' | 'error';

const STATUS_BADGE_MAP: Record<
  string,
  { kind: StatusKind; dot: string; bg: string; border: string; text: string }
> = {
  stable: {
    kind: 'stable',
    dot: 'bg-status-stable',
    bg: 'bg-status-stable/12',
    border: 'border-status-stable/35',
    text: 'text-status-stable',
  },
  active: {
    kind: 'stable',
    dot: 'bg-accent',
    bg: 'bg-accent-tint',
    border: 'border-accent/40',
    text: 'text-accent',
  },
  done: {
    kind: 'stable',
    dot: 'bg-status-stable',
    bg: 'bg-status-stable/12',
    border: 'border-status-stable/35',
    text: 'text-status-stable',
  },
  yes: {
    kind: 'stable',
    dot: 'bg-status-stable',
    bg: 'bg-status-stable/12',
    border: 'border-status-stable/35',
    text: 'text-status-stable',
  },
  review: {
    kind: 'review',
    dot: 'bg-status-review',
    bg: 'bg-status-review/12',
    border: 'border-status-review/35',
    text: 'text-status-review',
  },
  pending: {
    kind: 'review',
    dot: 'bg-status-review',
    bg: 'bg-status-review/12',
    border: 'border-status-review/35',
    text: 'text-status-review',
  },
  draft: {
    kind: 'draft',
    dot: 'bg-status-draft',
    bg: 'bg-surface-container-highest',
    border: 'border-outline-variant',
    text: 'text-on-surface-muted',
  },
  no: {
    kind: 'draft',
    dot: 'bg-status-draft',
    bg: 'bg-surface-container-highest',
    border: 'border-outline-variant',
    text: 'text-on-surface-muted',
  },
  deprecated: {
    kind: 'error',
    dot: 'bg-status-error',
    bg: 'bg-status-error/12',
    border: 'border-status-error/35',
    text: 'text-status-error',
  },
  error: {
    kind: 'error',
    dot: 'bg-status-error',
    bg: 'bg-status-error/12',
    border: 'border-status-error/35',
    text: 'text-status-error',
  },
};

const MONO_STATUS_GLYPH: Record<StatusKind, { symbol: string; cls: string }> = {
  stable: { symbol: '●', cls: 'text-status-stable font-medium' },
  review: { symbol: '◐', cls: 'text-status-review font-medium' },
  draft: { symbol: '○', cls: 'text-status-draft' },
  error: { symbol: '×', cls: 'text-status-error font-semibold border border-status-error px-1 rounded-[2px]' },
};

function extractPlainText(node: React.ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractPlainText).join('');
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractPlainText(node.props.children);
  }
  return '';
}

function parseNumericValue(text: string): number | null {
  const cleaned = text.trim().replace(/,/g, '').replace(/^[+$]/, '');
  const match =
    /^(-?\d+(?:\.\d+)?)\s*(?:ms|s|%|usd|ntd|kb|mb|gb|gib|vcpu|req\/min|min)?$/i.exec(cleaned);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isNaN(num) ? null : num;
}

function getAlignClass(align?: string): string {
  if (align === 'right') return 'text-right';
  if (align === 'center') return 'text-center';
  return 'text-left';
}

function escapeCsvCell(value: string): string {
  const trimmed = value.trim();
  if (/[",\n\r]/.test(trimmed)) {
    return `"${trimmed.replace(/"/g, '""')}"`;
  }
  return trimmed;
}

export function StyledTable({ children, stylePreset, t, editableCells }: StyledTableProps) {
  const [wrapText, setWrapText] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortDir, setSortDir] = useState<SortDirection>(null);
  const [hasRightFade, setHasRightFade] = useState<boolean>(false);
  const tableRef = useRef<HTMLTableElement>(null);
  const scrollWrapRef = useRef<HTMLDivElement>(null);

  const isSwiss = stylePreset === 'swiss';
  const isPaper = stylePreset === 'paper';
  const isMono = stylePreset === 'mono';
  const isTerminal = stylePreset === 'terminal';

  const { headers, headerAligns, bodyRows } = useMemo(() => {
    const parsedHeaders: React.ReactNode[] = [];
    const parsedHeaderAligns: Array<string | undefined> = [];
    const parsedBody: ParsedRow[] = [];

    React.Children.forEach(children, (section) => {
      if (!React.isValidElement<{ children?: React.ReactNode }>(section)) return;
      const sectionType = section.type;

      if (sectionType === 'thead') {
        React.Children.forEach(section.props.children, (tr) => {
          if (!React.isValidElement<{ children?: React.ReactNode }>(tr)) return;
          React.Children.forEach(tr.props.children, (th) => {
            if (
              !React.isValidElement<{
                children?: React.ReactNode;
                style?: React.CSSProperties;
                align?: string;
              }>(th)
            )
              return;
            parsedHeaders.push(th.props.children);
            const align = th.props.align ?? (th.props.style?.textAlign as string | undefined);
            parsedHeaderAligns.push(align);
          });
        });
      } else if (sectionType === 'tbody') {
        React.Children.forEach(section.props.children, (tr) => {
          if (!React.isValidElement<{ children?: React.ReactNode }>(tr)) return;
          const cells: React.ReactNode[] = [];
          const textValues: string[] = [];
          const alignments: Array<string | undefined> = [];

          React.Children.forEach(tr.props.children, (td) => {
            if (
              !React.isValidElement<{
                children?: React.ReactNode;
                style?: React.CSSProperties;
                align?: string;
              }>(td)
            )
              return;
            cells.push(td.props.children);
            textValues.push(extractPlainText(td.props.children).trim());
            const align = td.props.align ?? (td.props.style?.textAlign as string | undefined);
            alignments.push(align);
          });

          if (cells.length > 0) {
            parsedBody.push({ cells, textValues, alignments });
          }
        });
      }
    });

    return {
      headers: parsedHeaders,
      headerAligns: parsedHeaderAligns,
      bodyRows: parsedBody,
    };
  }, [children]);

  const sortedRows = useMemo(() => {
    if (editableCells) return bodyRows; // editing keeps source order
    if (sortCol === null || sortDir === null) return bodyRows;
    const factor = sortDir === 'asc' ? 1 : -1;

    return [...bodyRows].sort((a, b) => {
      const valA = a.textValues[sortCol] ?? '';
      const valB = b.textValues[sortCol] ?? '';
      const numA = parseNumericValue(valA);
      const numB = parseNumericValue(valB);

      if (numA !== null && numB !== null) {
        return (numA - numB) * factor;
      }
      return valA.localeCompare(valB, undefined, { numeric: true, sensitivity: 'base' }) * factor;
    });
  }, [bodyRows, sortCol, sortDir]);

  const rowsToRender = editableCells ? bodyRows : sortedRows;

  const updateScrollFade = useCallback(() => {
    const el = scrollWrapRef.current;
    if (!el) return;
    const remaining = el.scrollWidth - el.clientWidth - el.scrollLeft;
    setHasRightFade(remaining > 4);
  }, []);

  useEffect(() => {
    updateScrollFade();
    const el = scrollWrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateScrollFade);
    ro.observe(el);
    return () => ro.disconnect();
  }, [updateScrollFade, wrapText, sortedRows.length, headers.length]);

  const handleSort = useCallback(
    (colIndex: number) => {
      if (sortCol !== colIndex) {
        setSortCol(colIndex);
        setSortDir('asc');
      } else if (sortDir === 'asc') {
        setSortDir('desc');
      } else {
        setSortCol(null);
        setSortDir(null);
      }
    },
    [sortCol, sortDir]
  );

  const handleCopyCsv = useCallback(async () => {
    const headerLine = headers.map((h) => escapeCsvCell(extractPlainText(h))).join(',');
    const rowLines = sortedRows.map((row) => row.textValues.map(escapeCsvCell).join(','));
    const csv = [headerLine, ...rowLines].join('\n');

    try {
      await navigator.clipboard.writeText(csv);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = csv;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  }, [headers, sortedRows]);

  const renderCellContent = (cellNode: React.ReactNode, rawText: string) => {
    const normalized = rawText.trim().toLowerCase();
    const badge = STATUS_BADGE_MAP[normalized];

    if (badge && typeof cellNode === 'string') {
      // Mono: 100% zero-chroma geometric symbols (● / ◐ / ○ / ×)
      if (isMono) {
        const monoGlyph = MONO_STATUS_GLYPH[badge.kind];
        return (
          <span
            className={`inline-flex items-center gap-1.5 font-mono text-[0.92em] ${monoGlyph.cls}`}
          >
            <span aria-hidden="true">{monoGlyph.symbol}</span>
            <span>{rawText.trim()}</span>
          </span>
        );
      }

      // Terminal: [STABLE] / [REVIEW] / [DRAFT] / [ERROR] bracket tags
      if (isTerminal) {
        return (
          <span className={`font-mono font-medium text-[0.9em] ${badge.text}`}>
            [{rawText.trim().toUpperCase()}]
          </span>
        );
      }

      // Swiss: crisp 3px geometric tag + square dot
      if (isSwiss) {
        return (
          <span
            className={`inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded-[3px] border text-[11px] font-mono font-medium ${badge.bg} ${badge.border} ${badge.text}`}
          >
            <span className={`w-[5px] h-[5px] rounded-[1px] ${badge.dot}`} />
            {rawText.trim()}
          </span>
        );
      }

      // Studio & Paper: pill-free quiet text + circular dot
      return (
        <span className="inline-flex items-center gap-1.5 text-[0.94em] text-on-surface-variant">
          <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${badge.dot}`} />
          <span>{rawText.trim()}</span>
        </span>
      );
    }

    return cellNode;
  };

  if (headers.length === 0) {
    return (
      <div
        className={`my-6 overflow-x-auto ${
          isPaper
            ? 'paper-breakout nordic-breakout border-y-[1.5px] border-on-surface/80'
            : `${
                isTerminal
                  ? 'rounded-none border-outline'
                  : isMono
                    ? 'rounded-[2px] border-outline-variant'
                    : isSwiss
                      ? 'rounded-[4px] border-outline-variant'
                      : 'rounded-lg border-outline-variant'
              } border bg-surface-container-low`
        }`}
      >
        <table ref={tableRef} className="w-full text-left text-xs">
          {children}
        </table>
      </div>
    );
  }

  // Paper: Booktabs editorial three-line table + 920px breakout in standard width
  if (isPaper) {
    return (
      <div className="my-8 paper-breakout nordic-breakout">
        <div className="flex items-center justify-between gap-3 pb-2 text-[11px] font-mono text-on-surface-muted">
          <div className="flex items-center gap-2 min-w-0">
            <span>
              {t.dataTable} · {bodyRows.length} {t.rows} × {headers.length} {t.cols}
            </span>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              type="button"
              onClick={handleCopyCsv}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-mono text-on-surface-muted hover:text-on-surface hover:bg-surface-container transition-colors"
              title={t.copyCsv}
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-status-stable" strokeWidth={1.5} />
                  <span className="text-status-stable">{t.copiedCsv}</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>{t.copyCsv}</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setWrapText((prev) => !prev)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono transition-colors ${
                wrapText
                  ? 'bg-accent-tint text-accent'
                  : 'text-on-surface-muted hover:text-on-surface hover:bg-surface-container'
              }`}
              title={wrapText ? t.wrapped : t.wrap}
            >
              <WrapText className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span className="hidden sm:inline">{wrapText ? t.wrapped : t.wrap}</span>
            </button>
          </div>
        </div>

        <div className="relative">
          <div
            ref={scrollWrapRef}
            onScroll={updateScrollFade}
            className="overflow-x-auto border-t-[1.5px] border-b-[1.5px] border-on-surface/80"
          >
            <table ref={tableRef} className="w-full border-collapse text-[0.9em]">
              <thead>
                <tr className="border-b border-outline">
                  {headers.map((header, idx) => {
                    const isSorted = !editableCells && sortCol === idx;
                    const alignClass = getAlignClass(headerAligns[idx]);
                    const justifyClass =
                      headerAligns[idx] === 'right'
                        ? 'justify-end'
                        : headerAligns[idx] === 'center'
                          ? 'justify-center'
                          : 'justify-start';
                    const activeHeader = Boolean(
                      editableCells && isSameCell(editableCells.activeCell, 0, idx)
                    );
                    const editingHeader = Boolean(
                      editableCells && isSameCell(editableCells.editingCell, 0, idx)
                    );
                    return (
                      <th
                        key={idx}
                        scope="col"
                        onClick={() =>
                          editableCells
                            ? editableCells.onCellClick(0, idx)
                            : handleSort(idx)
                        }
                        onDoubleClick={() => editableCells?.onCellDoubleClick(0, idx)}
                        onContextMenu={(e) => {
                          if (!editableCells) return;
                          e.preventDefault();
                          editableCells.onCellContextMenu(
                            0,
                            idx,
                            e.clientX,
                            e.clientY
                          );
                        }}
                        className={`py-2.5 px-3 font-body text-[0.86em] font-medium select-none cursor-pointer transition-colors ${alignClass} ${
                          isSorted
                            ? 'text-accent'
                            : 'text-on-surface-muted hover:text-on-surface'
                        } ${wrapText ? 'whitespace-normal' : 'whitespace-nowrap'} ${
                          activeHeader ? 'ring-1 ring-inset ring-accent bg-accent-tint/25' : ''
                        }`}
                      >
                        {editingHeader ? (
                          <CellEditor cells={editableCells!} />
                        ) : (
                          <span className={`inline-flex items-center gap-1 ${justifyClass}`}>
                            <span>{header}</span>
                            {isSorted && sortDir === 'asc' ? (
                              <ArrowUp className="w-3 h-3 text-accent" strokeWidth={1.5} />
                            ) : isSorted && sortDir === 'desc' ? (
                              <ArrowDown className="w-3 h-3 text-accent" strokeWidth={1.5} />
                            ) : (
                              <ArrowUpDown
                                className="w-3 h-3 text-on-surface-muted/50 opacity-0 group-hover:opacity-100"
                                strokeWidth={1.5}
                              />
                            )}
                          </span>
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/70">
                {rowsToRender.map((row, rowIdx) => (
                  <tr key={rowIdx} className="hover:bg-surface-container-low/80 transition-colors">
                    {row.cells.map((cell, cellIdx) => {
                      const align = row.alignments[cellIdx] ?? headerAligns[cellIdx];
                      const rawText = row.textValues[cellIdx] ?? '';
                      const isNumeric = align === 'right' || parseNumericValue(rawText) !== null;
                      const activeCell = Boolean(
                        editableCells && isSameCell(editableCells.activeCell, rowIdx + 1, cellIdx)
                      );
                      const editingCell = Boolean(
                        editableCells && isSameCell(editableCells.editingCell, rowIdx + 1, cellIdx)
                      );
                      return (
                        <td
                          key={cellIdx}
                          onClick={() => editableCells?.onCellClick(rowIdx + 1, cellIdx)}
                          onDoubleClick={() => editableCells?.onCellDoubleClick(rowIdx + 1, cellIdx)}
                          onContextMenu={(e) => {
                            if (!editableCells) return;
                            e.preventDefault();
                            editableCells.onCellContextMenu(
                              rowIdx + 1,
                              cellIdx,
                              e.clientX,
                              e.clientY
                            );
                          }}
                          className={`py-2.5 px-3 text-on-surface-variant ${getAlignClass(align)} ${
                            cellIdx === 0 ? 'font-mono text-[0.92em] text-on-surface font-medium' : ''
                          } ${isNumeric ? 'font-mono tabular-nums text-[0.92em]' : 'font-body'} ${
                            wrapText ? 'whitespace-normal break-words' : 'whitespace-nowrap'
                          } ${
                            editableCells
                              ? 'cursor-pointer ' +
                                (activeCell ? 'ring-1 ring-inset ring-accent bg-accent-tint/25' : '')
                              : ''
                          }`}
                        >
                          {editingCell ? (
                            <CellEditor cells={editableCells!} />
                          ) : (
                            renderCellContent(cell, rawText)
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {hasRightFade && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-[1.5px] bottom-[1.5px] right-0 w-10"
              style={{
                background:
                  'linear-gradient(to left, rgb(var(--color-surface)) 0%, transparent 100%)',
              }}
            />
          )}
        </div>
      </div>
    );
  }

  // Swiss, Studio, Mono & Terminal
  const containerRadius = isTerminal
    ? 'rounded-none border-outline'
    : isMono
      ? 'rounded-[2px] border-outline-variant'
      : isSwiss
        ? 'rounded-[4px] border-outline-variant'
        : 'rounded-lg border-outline-variant';

  const btnRadius = isTerminal
    ? 'rounded-none border border-outline-variant'
    : isMono
      ? 'rounded-[2px]'
      : isSwiss
        ? 'rounded-[3px]'
        : 'rounded';

  return (
    <div
      className={`my-7 border bg-surface-container-low overflow-hidden ${containerRadius} ${
        isTerminal ? 'terminal-greenbar-table' : ''
      }`}
    >
      {/* Table Utility Toolbar */}
      <div className="flex items-center justify-between gap-3 px-4 py-2 bg-surface-container border-b border-outline-variant">
        <div className="flex items-center gap-2 min-w-0">
          {!isSwiss && !isTerminal && !isMono && (
            <Table2 className="w-3.5 h-3.5 text-on-surface-muted flex-shrink-0" strokeWidth={1.5} />
          )}
          <span className="text-[11px] font-mono text-on-surface-variant whitespace-nowrap">
            {isTerminal ? '[DATA_TABLE]' : t.dataTable}
          </span>
          <span className="text-[11px] font-mono text-on-surface-muted tabular-nums whitespace-nowrap">
            {isTerminal
              ? `${bodyRows.length} ROWS x ${headers.length} COLS`
              : `${bodyRows.length} ${t.rows} ${isSwiss || isMono ? '×' : '·'} ${headers.length} ${t.cols}`}
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          <button
            type="button"
            onClick={handleCopyCsv}
            className={`h-6 inline-flex items-center gap-1.5 px-2 text-[11px] font-mono text-on-surface-muted hover:text-on-surface hover:bg-surface-variant transition-colors ${btnRadius}`}
            title={t.copyCsv}
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-status-stable" strokeWidth={1.5} />
                <span className="text-status-stable">
                  {isTerminal ? '[COPIED]' : t.copiedCsv}
                </span>
              </>
            ) : (
              <>
                {!isTerminal && <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />}
                <span>{isTerminal ? '[CSV]' : t.copyCsv}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setWrapText((prev) => !prev)}
            className={`h-6 inline-flex items-center gap-1 px-2 text-[11px] font-mono transition-colors ${btnRadius} ${
              wrapText
                ? 'bg-accent-tint text-accent'
                : 'text-on-surface-muted hover:text-on-surface hover:bg-surface-variant'
            }`}
            title={wrapText ? t.wrapped : t.wrap}
          >
            {!isTerminal && <WrapText className="w-3.5 h-3.5" strokeWidth={1.5} />}
            <span className="hidden sm:inline">
              {isTerminal ? (wrapText ? '[WRAPPED]' : '[WRAP]') : wrapText ? t.wrapped : t.wrap}
            </span>
          </button>
        </div>
      </div>

      {/* Scrollable Table Body with Right Scroll Fade */}
      <div className="relative">
        <div ref={scrollWrapRef} onScroll={updateScrollFade} className="overflow-x-auto">
          <table ref={tableRef} className="w-full border-collapse text-[0.9em]">
            <thead>
              <tr
                className={`${
                  isTerminal
                    ? 'border-b-[3px] border-double border-outline bg-surface-container-low'
                    : isSwiss || isMono
                      ? 'border-b border-outline-variant bg-surface-container-low'
                      : 'border-b border-outline-variant bg-surface-container/60'
                }`}
              >
                {headers.map((header, idx) => {
                  const isSorted = !editableCells && sortCol === idx;
                  const alignClass = getAlignClass(headerAligns[idx]);
                  const justifyClass =
                    headerAligns[idx] === 'right'
                      ? 'justify-end'
                      : headerAligns[idx] === 'center'
                        ? 'justify-center'
                        : 'justify-start';
                  const activeHeader = Boolean(
                    editableCells && isSameCell(editableCells.activeCell, 0, idx)
                  );
                  const editingHeader = Boolean(
                    editableCells && isSameCell(editableCells.editingCell, 0, idx)
                  );

                  return (
                    <th
                      key={idx}
                      scope="col"
                      onClick={() =>
                        editableCells ? editableCells.onCellClick(0, idx) : handleSort(idx)
                      }
                      onDoubleClick={() => editableCells?.onCellDoubleClick(0, idx)}
                      onContextMenu={(e) => {
                        if (!editableCells) return;
                        e.preventDefault();
                        editableCells.onCellContextMenu(0, idx, e.clientX, e.clientY);
                      }}
                      className={`${
                        isSwiss || isTerminal || isMono ? 'py-2.5 px-3.5' : 'py-2.5 px-4'
                      } ${
                        isTerminal
                          ? 'font-mono uppercase tracking-wider text-[0.8em]'
                          : 'font-body text-[0.84em]'
                      } font-medium select-none cursor-pointer transition-colors ${alignClass} ${
                        isSorted
                          ? 'text-accent bg-accent-tint/50'
                          : 'text-on-surface-muted hover:text-on-surface hover:bg-surface-variant/50'
                      } ${wrapText ? 'whitespace-normal' : 'whitespace-nowrap'} ${
                        activeHeader ? 'ring-1 ring-inset ring-accent bg-accent-tint/25' : ''
                      }`}
                    >
                      {editingHeader ? (
                        <CellEditor cells={editableCells!} />
                      ) : (
                        <span className={`inline-flex items-center gap-1.5 ${justifyClass}`}>
                          <span>{header}</span>
                          {isTerminal ? (
                            isSorted ? (
                              <span className="text-accent text-[0.85em]">
                                {sortDir === 'asc' ? '▲' : '▼'}
                              </span>
                            ) : null
                          ) : isSorted && sortDir === 'asc' ? (
                            <ArrowUp className="w-3 h-3 text-accent" strokeWidth={1.5} />
                          ) : isSorted && sortDir === 'desc' ? (
                            <ArrowDown className="w-3 h-3 text-accent" strokeWidth={1.5} />
                          ) : (
                            <ArrowUpDown
                              className="w-3 h-3 text-on-surface-muted/50"
                              strokeWidth={1.5}
                            />
                          )}
                        </span>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody className="divide-y divide-outline-variant/70">
              {rowsToRender.map((row, rowIdx) => (
                <tr
                  key={rowIdx}
                  className={`${
                    isSwiss && rowIdx % 2 === 1 ? 'bg-surface-container/30' : 'bg-transparent'
                  } hover:bg-surface-container-high/70 transition-colors`}
                >
                  {row.cells.map((cell, cellIdx) => {
                    const align = row.alignments[cellIdx] ?? headerAligns[cellIdx];
                    const rawText = row.textValues[cellIdx] ?? '';
                    const isNumeric = align === 'right' || parseNumericValue(rawText) !== null;
                    const activeCell = Boolean(
                      editableCells && isSameCell(editableCells.activeCell, rowIdx + 1, cellIdx)
                    );
                    const editingCell = Boolean(
                      editableCells && isSameCell(editableCells.editingCell, rowIdx + 1, cellIdx)
                    );

                    return (
                      <td
                        key={cellIdx}
                        onClick={() => editableCells?.onCellClick(rowIdx + 1, cellIdx)}
                        onDoubleClick={() => editableCells?.onCellDoubleClick(rowIdx + 1, cellIdx)}
                        onContextMenu={(e) => {
                          if (!editableCells) return;
                          e.preventDefault();
                          editableCells.onCellContextMenu(
                            rowIdx + 1,
                            cellIdx,
                            e.clientX,
                            e.clientY
                          );
                        }}
                        className={`${
                          isSwiss || isTerminal || isMono ? 'py-2.5 px-3.5' : 'py-2.5 px-4'
                        } text-on-surface-variant ${getAlignClass(align)} ${
                          cellIdx === 0
                            ? 'font-mono text-[0.92em] text-on-surface font-medium'
                            : ''
                        } ${
                          isTerminal
                            ? 'font-mono tabular-nums text-[0.92em]'
                            : isNumeric
                              ? 'font-mono tabular-nums text-[0.92em]'
                              : 'font-body'
                        } ${wrapText ? 'whitespace-normal break-words' : 'whitespace-nowrap'} ${
                          editableCells
                            ? 'cursor-pointer ' +
                              (activeCell ? 'ring-1 ring-inset ring-accent bg-accent-tint/25' : '')
                            : ''
                        }`}
                      >
                        {editingCell ? (
                          <CellEditor cells={editableCells!} />
                        ) : (
                          renderCellContent(cell, rawText)
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {hasRightFade && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 bottom-0 right-0 w-10"
            style={{
              background:
                'linear-gradient(to left, rgb(var(--color-surface-container-low)) 0%, transparent 100%)',
            }}
          />
        )}
      </div>
    </div>
  );
}
