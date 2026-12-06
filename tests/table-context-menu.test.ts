import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { TRANSLATIONS } from '../src/i18n/translations.ts';
import {
  deleteColumn,
  deleteRow,
  insertColumnAfter,
  insertRowAfter,
  parseMarkdownTable,
  serializeMarkdownTable,
} from '../src/utils/markdownTable.ts';

const read = (p: string): string =>
  fs.readFileSync(path.resolve(p), 'utf8').replace(/\r\n/g, '\n');

test('context menu: right-click wires cells to add/delete-row and add/delete-column handlers', () => {
  const styled = read('src/components/StyledTable.tsx');
  // th/td in both the paper and generic render branches forward the clicked
  // row/column indexes to the context-menu handler.
  assert.equal(
    (styled.match(/onContextMenu=\{\(e\) => \{/g) ?? []).length,
    4,
    'all four th/td render branches must open the context menu'
  );
  assert.ok(
    styled.includes("editableCells.onCellContextMenu(\n                            0,\n                            idx,"),
    'header cells report row 0 with their column index'
  );
  assert.ok(styled.includes('e.preventDefault();'), 'native menu is suppressed');

  const editable = read('src/components/EditableTable.tsx');
  assert.ok(
    editable.includes('onCellContextMenu: handleCellContextMenu'),
    'cells object exposes the context-menu handler'
  );
  // Rows: insert below the right-clicked row, delete that row. The header
  // cannot go, and the menu item is disabled while one body row remains.
  assert.ok(editable.includes('insertRowAfter(current, Math.min(row, current.body.length))'));
  assert.ok(editable.includes('deleteRow(current, row)'));
  assert.ok(
    editable.includes('if (row < 1) return;'),
    'the header row cannot be deleted'
  );
  assert.ok(
    editable.includes('cellMenu.row < 1 || bodyCount <= 1'),
    'row delete item is disabled on the header and the last body row'
  );
  // Columns: insert right of the right-clicked column and delete that column.
  assert.ok(editable.includes('insertColumnAfter(current, col)'));
  assert.ok(editable.includes('deleteColumn(current, col)'));
  // Last-column guard lives inside the delete handler (menu item also disables).
  assert.ok(
    editable.includes('if (table.header.cells.length <= 1) return;'),
    'the last column cannot be deleted'
  );
  assert.ok(
    editable.includes('colCount <= 1}'),
    'menu item is disabled when only one column remains'
  );
  // The menu offers all four operations.
  assert.equal(
    (editable.match(/role="menuitem"/g) ?? []).length,
    4,
    'menu carries row and column add/delete items'
  );
  assert.ok(editable.includes('role="menu"'), 'menu is announced to AT');
  assert.ok(editable.includes("e.key === 'Escape'"), 'Esc closes the menu');
});

test('context menu: toolbar row and column buttons are all gone', () => {
  const editable = read('src/components/EditableTable.tsx');
  // Everything moved to the context menu: no toolbar buttons reference any of
  // the four labels, and both delete handlers take an explicit index.
  assert.ok(!editable.includes('title={t.tableAddRow}\n        >'));
  assert.ok(!editable.includes('title={t.tableDeleteRow}\n        >'));
  assert.ok(!editable.includes('title={t.tableAddCol}\n        >'));
  assert.ok(!editable.includes('title={t.tableDeleteCol}\n        >'));
  assert.ok(!editable.includes('onClick={handleAddRow}'), 'row add left the toolbar');
  assert.ok(!editable.includes('onClick={handleDeleteRow}'), 'row delete left the toolbar');
  // The menu items keep using the same labels in both locales.
  for (const locale of ['zh-TW', 'en'] as const) {
    assert.ok(TRANSLATIONS[locale].tableAddRow.trim().length > 0);
    assert.ok(TRANSLATIONS[locale].tableDeleteRow.trim().length > 0);
    assert.ok(TRANSLATIONS[locale].tableAddCol.trim().length > 0);
    assert.ok(TRANSLATIONS[locale].tableDeleteCol.trim().length > 0);
    assert.ok(TRANSLATIONS[locale].tableEditHint.includes('右鍵') || TRANSLATIONS[locale].tableEditHint.includes('Right-click'));
  }
});

test('context menu semantics: insert right of the clicked column, round-trip intact', () => {
  const src = '| h1 | h2 |\n| --- | ---: |\n| a | 2 |';
  const table = parseMarkdownTable(src)!;

  // Right-click on column 0 → new column appears to its right; untouched
  // cells and the alignment marker survive byte-for-byte.
  const added = insertColumnAfter(table, 0);
  const out = serializeMarkdownTable(added);
  assert.equal(out.split('\n')[0], '| h1 |  | h2 |');
  // The new delimiter cell copies the neighbour column's alignment.
  assert.equal(out.split('\n')[1], '| --- | --- | ---: |');
  assert.equal(out.split('\n')[2], '| a |  | 2 |');

  // Right-click on column 1 and delete → back to the original source.
  assert.equal(serializeMarkdownTable(deleteColumn(added, 1)), src);
  const single = parseMarkdownTable('| only |\n| --- |\n| 1 |')!;
  assert.equal(deleteColumn(single, 0), single, 'single-column table protected');
});

test('row context menu semantics: insert below the clicked row, round-trip intact', () => {
  const src = '| h1 | h2 |\n| :---: | --- |\n| a | 2 |\n| b | 3 |';
  const table = parseMarkdownTable(src)!;

  // Right-click on body row 1 → new row appears right below it; the header,
  // the delimiter alignment and the untouched row survive byte-for-byte.
  const added = insertRowAfter(table, 1);
  const out = serializeMarkdownTable(added);
  assert.equal(out.split('\n')[0], '| h1 | h2 |');
  assert.equal(out.split('\n')[1], '| :---: | --- |');
  assert.equal(out.split('\n')[2], '| a | 2 |');
  assert.equal(out.split('\n')[3], '|  |  |');
  assert.equal(out.split('\n')[4], '| b | 3 |');
  // The new row carries the table's column count.
  assert.equal(parseMarkdownTable(out)!.body[0].cells.length, 2);

  // Right-click on the header (row 0) → the new row lands at the top of the
  // body, directly below the header.
  const afterHeader = insertRowAfter(table, 0);
  assert.equal(serializeMarkdownTable(afterHeader).split('\n')[2], '|  |  |');

  // Delete the inserted row (now body row 2) → back to the original source.
  assert.equal(serializeMarkdownTable(deleteRow(added, 2)), src);
});

test('row context menu guards: header and the last body row cannot be deleted', () => {
  const single = parseMarkdownTable('| h |\n| --- |\n| a |')!;
  // Header protection: row 0 is a no-op.
  assert.equal(deleteRow(single, 0), single, 'header row protected');
  // Out-of-range rows are no-ops too.
  assert.equal(deleteRow(single, 5), single, 'out-of-range row protected');

  // A two-row table loses exactly the right row.
  const two = parseMarkdownTable('| h |\n| --- |\n| a |\n| b |')!;
  const out = serializeMarkdownTable(deleteRow(two, 1));
  assert.equal(out.split('\n')[2], '| b |', 'row 1 removed, row 2 kept');

  // Deleting the remaining body row of a one-body-row table would leave the
  // table without data; the model allows it but the menu disables it
  // (covered by the cellMenu.row < 1 || bodyCount <= 1 structural guard).
  const deleted = deleteRow(parseMarkdownTable('| h |\n| --- |\n| a |')!, 1);
  assert.equal(serializeMarkdownTable(deleted), '| h |\n| --- |');
});
