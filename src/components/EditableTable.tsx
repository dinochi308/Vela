import { useState } from 'react';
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
 * edits its text, and the toolbar adds/removes rows and columns. Every
 * operation re-parses the block from the live document, mutates the pure
 * table model, serializes it back and hands the result to the caller —
 * the preview then re-renders from the updated Markdown source.
 */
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

  const handleAddColumn = () => {
    const table = parse();
    if (!table) return;
    const afterCol = activeCell ? activeCell.col : table.header.cells.length - 1;
    applyTable((current) => insertColumnAfter(current, afterCol));
  };

  const handleDeleteColumn = () => {
    const table = parse();
    if (!table) return;
    if (table.header.cells.length <= 1) return;
    if (!activeCell) return;
    applyTable((current) => deleteColumn(current, activeCell.col));
    setActiveCell(null);
  };

  const cells: TableEditableCells = {
    activeCell,
    editingCell,
    draft,
    onDraftChange: setDraft,
    onCellClick: handleCellClick,
    onCellDoubleClick: handleCellDoubleClick,
    onCellCommit: handleCellCommit,
    onCellCancel: handleCellCancel,
  };

  const btnCls = toolbarButtonCls(isTerminal);
  const table = parse();
  const hasTable = table !== null;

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
        <button
          type="button"
          onClick={handleAddColumn}
          disabled={!hasTable}
          className={btnCls}
          title={t.tableAddCol}
        >
          <Plus className="w-3 h-3" strokeWidth={1.5} />
          {t.tableAddCol}
        </button>
        <button
          type="button"
          onClick={handleDeleteColumn}
          disabled={!hasTable || !activeCell}
          className={btnCls}
          title={t.tableDeleteCol}
        >
          <Trash2 className="w-3 h-3" strokeWidth={1.5} />
          {t.tableDeleteCol}
        </button>
        <span className="text-[10px] font-mono text-on-surface-muted ml-1">
          {t.tableEditHint}
        </span>
      </div>
      {renderTable(cells)}
    </div>
  );
}
