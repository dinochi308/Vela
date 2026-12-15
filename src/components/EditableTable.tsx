import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import type { StylePreset, Translations } from '../i18n/translations';
import {
  deleteColumn,
  deleteRow,
  getCellDisplay,
  insertColumnAfter,
  insertRowAfter,
  parseMarkdownTable,
  serializeMarkdownTable,
  updateCell,
  type TableCellRef,
} from '../utils/markdownTable';
import type { TableEditableCells } from './StyledTable';

export interface EditableTableBlockProps {
  /** Fresh LF-normalized block text of the table, from the live document. */
  readonly getBlockText: () => string;
  /** Applies the next serialized block text as one dirty content update. */
  readonly onApply: (nextBlockText: string) => void;
  readonly stylePreset: StylePreset;
  /** Renders the StyledTable given the wired editable-cell handlers. */
  readonly renderTable: (cells: TableEditableCells) => ReactNode;
  readonly t: Translations;
}

/**
 * Source-synced table editing wrapper. Click selects a cell, double-click
 * edits its text, and right-click opens a menu that inserts below / deletes
 * the clicked row and adds to the right of / deletes the clicked column.
 * Every operation re-parses the block from the live document, mutates the
 * pure table model, serializes it back and hands the result to the caller —
 * the preview then re-renders from the updated Markdown source.
 */

const CONTEXT_MENU_W = 176;
const CONTEXT_MENU_H = 124;

function clampMenuPosition(x: number, y: number): { x: number; y: number } {
  return {
    x: Math.max(4, Math.min(x, window.innerWidth - CONTEXT_MENU_W - 8)),
    y: Math.max(4, Math.min(y, window.innerHeight - CONTEXT_MENU_H - 8)),
  };
}

export function EditableTableBlock({
  getBlockText,
  onApply,
  stylePreset,
  renderTable,
  t,
}: EditableTableBlockProps) {
  const [activeCell, setActiveCell] = useState<TableCellRef | null>(null);
  const [editingCell, setEditingCell] = useState<TableCellRef | null>(null);
  const [draft, setDraft] = useState('');
  const [cellMenu, setCellMenu] = useState<
    { row: number; col: number; x: number; y: number } | null
  >(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const isTerminal = stylePreset === 'terminal';

  const parse = () => parseMarkdownTable(getBlockText());

  const applyTable = (mutate: (table: NonNullable<ReturnType<typeof parse>>) => ReturnType<typeof parse> | null) => {
    const table = parse();
    if (!table) return;
    const next = mutate(table);
    if (!next) return;
    const text = serializeMarkdownTable(next);
    if (text !== getBlockText()) {
      onApply(text);
    }
  };

  const handleCellClick = (row: number, col: number) => {
    if (editingCell) return;
    setActiveCell({ row, col });
  };

  const handleCellDoubleClick = (row: number, col: number) => {
    const table = parse();
    if (!table) return;
    setActiveCell({ row, col });
    setEditingCell({ row, col });
    setDraft(getCellDisplay(table, { row, col }));
  };

  const handleCellCommit = () => {
    if (!editingCell) return;
    const ref = editingCell;
    setEditingCell(null);
    setDraft('');
    applyTable((table) => updateCell(table, ref, draft));
  };

  const handleCellCancel = () => {
    setEditingCell(null);
    setDraft('');
  };

  const handleAddRow = (row: number) => {
    const table = parse();
    if (!table) return;
    // Insert below the right-clicked row; row 0 (header) inserts at the top
    // of the body.
    applyTable((current) =>
      insertRowAfter(current, Math.min(row, current.body.length))
    );
  };

  const handleDeleteRow = (row: number) => {
    if (row < 1) return; // header cannot be removed
    const table = parse();
    if (!table || table.body.length <= 1) return; // keep at least one body row
    applyTable((current) => deleteRow(current, row));
    setActiveCell(null);
  };

  const handleAddColumn = (col: number) => {
    const table = parse();
    if (!table) return;
    applyTable((current) => insertColumnAfter(current, col));
  };

  const handleDeleteColumn = (col: number) => {
    const table = parse();
    if (!table) return;
    if (table.header.cells.length <= 1) return; // last column cannot go
    applyTable((current) => deleteColumn(current, col));
    setActiveCell(null);
  };

  const handleCellContextMenu = (
    row: number,
    col: number,
    x: number,
    y: number
  ) => {
    if (editingCell) return;
    setActiveCell({ row, col });
    const { x: cx, y: cy } = clampMenuPosition(x, y);
    setCellMenu({ row, col, x: cx, y: cy });
  };

  // Close the menu on any outside interaction (click, Esc, scroll, resize).
  useEffect(() => {
    if (!cellMenu) return;
    const close = () => setCellMenu(null);
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      setCellMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCellMenu(null);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [cellMenu]);

  const cells: TableEditableCells = {
    activeCell,
    editingCell,
    draft,
    onDraftChange: setDraft,
    onCellClick: handleCellClick,
    onCellDoubleClick: handleCellDoubleClick,
    onCellCommit: handleCellCommit,
    onCellCancel: handleCellCancel,
    onCellContextMenu: handleCellContextMenu,
  };

  const table = parse();
  const hasTable = table !== null;
  const colCount = table ? table.header.cells.length : 0;
  const bodyCount = table ? table.body.length : 0;

  return (
    <div data-no-preview-edit="true" className="space-y-1.5">
      <div
        className="flex items-center gap-1.5 flex-wrap"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <span className="text-[10px] font-mono text-on-surface-muted">
          {t.tableEditHint}
        </span>
      </div>
      {renderTable(cells)}
      {cellMenu && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={t.tableEditMenu}
          data-no-preview-edit="true"
          className={`fixed z-50 min-w-[168px] bg-surface-container-high border border-outline-variant shadow-lg py-1 ${
            isTerminal ? 'rounded-none font-mono' : 'rounded-md'
          }`}
          style={{ left: cellMenu.x, top: cellMenu.y }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            role="menuitem"
            disabled={!hasTable}
            onClick={() => {
              handleAddRow(cellMenu.row);
              setCellMenu(null);
            }}
            className={`w-full h-7 px-3 whitespace-nowrap inline-flex items-center gap-2 text-[12px] text-on-surface hover:bg-surface-variant disabled:opacity-30 disabled:pointer-events-none transition-colors ${
              isTerminal ? 'rounded-none font-mono' : ''
            }`}
          >
            <Plus className="w-3.5 h-3.5 flex-shrink-0" strokeWidth={1.5} />
            <span>{t.tableAddRow}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!hasTable || cellMenu.row < 1 || bodyCount <= 1}
            onClick={() => {
              handleDeleteRow(cellMenu.row);
              setCellMenu(null);
            }}
            className={`w-full h-7 px-3 whitespace-nowrap inline-flex items-center gap-2 text-[12px] text-on-surface hover:bg-surface-variant disabled:opacity-30 disabled:pointer-events-none transition-colors ${
              isTerminal ? 'rounded-none font-mono' : ''
            }`}
          >
            <Trash2 className="w-3.5 h-3.5 flex-shrink-0" strokeWidth={1.5} />
            <span>{t.tableDeleteRow}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!hasTable}
            onClick={() => {
              handleAddColumn(cellMenu.col);
              setCellMenu(null);
            }}
            className={`w-full h-7 px-3 whitespace-nowrap inline-flex items-center gap-2 text-[12px] text-on-surface hover:bg-surface-variant disabled:opacity-30 disabled:pointer-events-none transition-colors ${
              isTerminal ? 'rounded-none font-mono' : ''
            }`}
          >
            <Plus className="w-3.5 h-3.5 flex-shrink-0" strokeWidth={1.5} />
            <span>{t.tableAddCol}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!hasTable || colCount <= 1}
            onClick={() => {
              handleDeleteColumn(cellMenu.col);
              setCellMenu(null);
            }}
            className={`w-full h-7 px-3 whitespace-nowrap inline-flex items-center gap-2 text-[12px] text-on-surface hover:bg-surface-variant disabled:opacity-30 disabled:pointer-events-none transition-colors ${
              isTerminal ? 'rounded-none font-mono' : ''
            }`}
          >
            <Trash2 className="w-3.5 h-3.5 flex-shrink-0" strokeWidth={1.5} />
            <span>{t.tableDeleteCol}</span>
          </button>
        </div>
      )}
    </div>
  );
}
