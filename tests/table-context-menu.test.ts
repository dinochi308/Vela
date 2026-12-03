import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { TRANSLATIONS } from '../src/i18n/translations.ts';
import {
  deleteColumn,
  insertColumnAfter,
  parseMarkdownTable,
  serializeMarkdownTable,
} from '../src/utils/markdownTable.ts';

const read = (p: string): string =>
  fs.readFileSync(path.resolve(p), 'utf8').replace(/\r\n/g, '\n');

test('context menu: right-click wires cells to add/delete-column handlers', () => {
  const styled = read('src/components/StyledTable.tsx');
  // th/td in both the paper and generic render branches forward the clicked
  // column index to the context-menu handler.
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
  // The menu inserts right of the right-clicked column and deletes that column.
  assert.ok(editable.includes('insertColumnAfter(current, col)'));
  assert.ok(editable.includes('deleteColumn(current, col)'));
  // Last-column guard lives inside the delete handler (menu item also disables).
  assert.ok(
    editable.includes('if (table.header.cells.length <= 1) return;'),
    'the last column cannot be deleted'
  );
  assert.ok(
    editable.includes('disabled={colCount <= 1}'),
    'menu item is disabled when only one column remains'
  );
  assert.ok(editable.includes('role="menu"'), 'menu is announced to AT');
  assert.ok(editable.includes("e.key === 'Escape'"), 'Esc closes the menu');
});

test('context menu: toolbar column buttons are gone, row buttons stay', () => {
  const editable = read('src/components/EditableTable.tsx');
  // Column add/delete moved to the context menu: no toolbar buttons reference
  // their labels, and the handlers take an explicit column argument.
  assert.ok(!editable.includes('title={t.tableAddCol}\n        >'));
  assert.ok(!editable.includes('title={t.tableDeleteCol}\n        >'));
  assert.ok(editable.includes('onClick={handleAddRow}'), 'row add stays on the toolbar');
  assert.ok(editable.includes('onClick={handleDeleteRow}'), 'row delete stays on the toolbar');
  // The menu items keep using the same labels in both locales.
  for (const locale of ['zh-TW', 'en'] as const) {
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
