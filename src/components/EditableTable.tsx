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

function toolbarButtonCls(isTerminal: boolean): string {
  return `h-6 inline-flex items-center gap-1 px-1.5 text-[11px] font-mono text-on-surface-muted hover:text-on-surface hover:bg-surface-variant disabled:opacity-30 disabled:pointer-events-none transition-colors ${
    isTerminal ? 'rounded-none' : 'rounded-[3px]'
  }`;
}

/**
 * Source-synced table editing wrapper. Click selects a cell, double-click
 * edits its text, and right-click opens a menu that adds/removes the
 * clicked column (rows keep their toolbar buttons). Every operation
 * re-parses the block from the live document, mutates the pure table
 * model, serializes it back and hands the result to the caller — the
 * preview then re-renders from the updated Markdown source.
 */

const CONTEXT_MENU_W = 148;
const CONTEXT_MENU_H = 84;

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
  const [columnMenu, setColumnMenu] = useState<
    { col: number; x: number; y: number } | null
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

  const handleAddRow = () => {
    const table = parse();
    if (!table) return;
    const afterRow = activeCell
      ? Math.min(activeCell.row, table.body.length)
      : table.body.length;
    applyTable((current) => insertRowAfter(current, afterRow));
  };

  const handleDeleteRow = () => {
    if (!activeCell || activeCell.row < 1) return; // header cannot be removed
    const row = activeCell.row;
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
    setColumnMenu({ col, x: cx, y: cy });
  };

  // Close the menu on any outside interaction (click, Esc, scroll, resize).
  useEffect(() => {
    if (!columnMenu) return;
    const close = () => setColumnMenu(null);
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      setColumnMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setColumnMenu(null);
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
  }, [columnMenu]);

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

  const btnCls = toolbarButtonCls(isTerminal);
  const table = parse();
  const hasTable = table !== null;
  const colCount = table ? table.header.cells.length : 0;

  return (
    <div data-no-preview-edit="true" className="space-y-1.5">
      <div
        className="flex items-center gap-1.5 flex-wrap"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={handleAddRow}
          disabled={!hasTable}
          className={btnCls}
          title={t.tableAddRow}
        >
          <Plus className="w-3 h-3" strokeWidth={1.5} />
          {t.tableAddRow}
        </button>
        <button
          type="button"
          onClick={handleDeleteRow}
          disabled={!hasTable || !activeCell || activeCell.row < 1}
          className={btnCls}
          title={t.tableDeleteRow}
        >
          <Trash2 className="w-3 h-3" strokeWidth={1.5} />
          {t.tableDeleteRow}
        </button>
        <span className="text-[10px] font-mono text-on-surface-muted ml-1">
          {t.tableEditHint}
        </span>
      </div>
      {renderTable(cells)}
      {columnMenu && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={t.tableAddCol}
          data-no-preview-edit="true"
          className={`fixed z-50 min-w-[140px] bg-surface-container-high border border-outline-variant shadow-lg py-1 ${
            isTerminal ? 'rounded-none font-mono' : 'rounded-md'
          }`}
          style={{ left: columnMenu.x, top: columnMenu.y }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              handleAddColumn(columnMenu.col);
              setColumnMenu(null);
            }}
            className={`w-full h-7 px-3 inline-flex items-center gap-2 text-[12px] text-on-surface hover:bg-surface-variant transition-colors ${
              isTerminal ? 'rounded-none font-mono' : ''
            }`}
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={1.5} />
            {t.tableAddCol}
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={colCount <= 1}
            onClick={() => {
              handleDeleteColumn(columnMenu.col);
              setColumnMenu(null);
            }}
            className={`w-full h-7 px-3 inline-flex items-center gap-2 text-[12px] text-on-surface hover:bg-surface-variant disabled:opacity-30 disabled:pointer-events-none transition-colors ${
              isTerminal ? 'rounded-none font-mono' : ''
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
            {t.tableDeleteCol}
          </button>
        </div>
      )}
    </div>
  );
}
