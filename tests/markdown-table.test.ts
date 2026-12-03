import test from 'node:test';
import assert from 'node:assert/strict';

import { TRANSLATIONS } from '../src/i18n/translations.ts';
import {
  cellToDisplay,
  deleteColumn,
  deleteRow,
  displayToCell,
  getCellDisplay,
  insertColumnAfter,
  insertRowAfter,
  parseMarkdownTable,
  parseRowLine,
  serializeMarkdownTable,
  tableColumnCount,
  updateCell,
} from '../src/utils/markdownTable.ts';

const SIMPLE = ['| Name | Qty |', '| --- | --: |', '| apple | 3 |', '| pear | 12 |'].join('\n');

test('parseMarkdownTable parses header, delimiter and body rows', () => {
  const table = parseMarkdownTable(SIMPLE);
  assert.ok(table);
  assert.equal(tableColumnCount(table), 2);
  assert.equal(table.header.cells.length, 2);
  assert.equal(table.body.length, 2);
  assert.deepEqual(table.delimiter.cells, [' --- ', ' --: ']);
  assert.equal(table.header.trailingPipe, true);
});

test('parseMarkdownTable returns null for non-tables', () => {
  assert.equal(parseMarkdownTable('just text\nmore text'), null);
  assert.equal(parseMarkdownTable('| a | b |\nnot a delimiter'), null);
  assert.equal(parseMarkdownTable(''), null);
});

test('round-trip serialization preserves original formatting byte-for-byte', () => {
  const table = parseMarkdownTable(SIMPLE);
  assert.ok(table);
  assert.equal(serializeMarkdownTable(table), SIMPLE);
});

test('ragged rows and no outer pipes are supported', () => {
  const text = ['a | b | c', '--- | --- | ---', 'x | y'].join('\n');
  const table = parseMarkdownTable(text);
  assert.ok(table);
  assert.equal(serializeMarkdownTable(table), text);
  assert.equal(table.header.cells.length, 3);
  assert.equal(table.body[0].cells.length, 2);
});

test('escaped pipes stay inside a cell', () => {
  const text = '| A | B |\n| --- | --- |\n| x \\| y | 2 |';
  const table = parseMarkdownTable(text);
  assert.ok(table);
  assert.equal(table.body[0].cells.length, 2);
  assert.equal(table.body[0].cells[0], ' x \\| y ');
  assert.equal(serializeMarkdownTable(table), text);
  assert.equal(getCellDisplay(table, { row: 1, col: 0 }), 'x | y');
});

test('parseRowLine handles CRLF text passed pre-split (no \\r left)', () => {
  const row = parseRowLine('| a | b |');
  assert.ok(row);
  assert.deepEqual(row.cells, [' a ', ' b ']);
});

test('updateCell edits cell text and escapes typed pipes', () => {
  const table = parseMarkdownTable(SIMPLE)!;
  const next = updateCell(table, { row: 1, col: 0 }, 'peach | plum');
  const serialized = serializeMarkdownTable(next);
  assert.equal(serialized, '| Name | Qty |\n| --- | --: |\n| peach \\| plum | 3 |' + '\n| pear | 12 |');
  const reparsed = parseMarkdownTable(serialized)!;
  assert.equal(getCellDisplay(reparsed, { row: 1, col: 0 }), 'peach | plum');
});

test('insertRowAfter adds an empty body row; header cannot be deleted', () => {
  const table = parseMarkdownTable(SIMPLE)!;
  const next = insertRowAfter(table, 1);
  assert.equal(next.body.length, 3);
  assert.deepEqual(next.body[1].cells, ['  ', '  ']);
  assert.equal(serializeMarkdownTable(next).split('\n')[3], '|  |  |');

  const deleted = deleteRow(next, 1);
  assert.equal(deleted.body.length, 2);
  assert.equal(deleteRow(table, 0), table); // header row protected
  assert.equal(deleteRow(table, 99), table);
});

test('insertColumnAfter copies neighbor alignment; deleteColumn keeps last column', () => {
  const table = parseMarkdownTable(SIMPLE)!;
  const added = insertColumnAfter(table, 0);
  assert.equal(tableColumnCount(added), 3);
  const lines = serializeMarkdownTable(added).split('\n');
  assert.equal(lines[1], '| --- | --- | --: |'); // copies col 0 alignment
  assert.equal(lines[2], '| apple |  | 3 |');

  const removed = deleteColumn(added, 0);
  assert.equal(tableColumnCount(removed), 2);
  const single = parseMarkdownTable('| Only |\n| --- |\n| 1 |')!;
  assert.equal(deleteColumn(single, 0), single); // single column protected
});

test('cellToDisplay / displayToCell round-trip', () => {
  assert.equal(cellToDisplay('a \\| b'), 'a | b');
  assert.equal(displayToCell('a | b'), 'a \\| b');
  assert.equal(displayToCell(cellToDisplay('x \\| y \\| z')), 'x \\| y \\| z');
});

test('both locales translate every table/replace/update/breadcrumb key', () => {
  for (const locale of ['zh-TW', 'en'] as const) {
    const t = TRANSLATIONS[locale];
    for (const key of [
      'tableAddRow',
      'tableDeleteRow',
      'tableAddCol',
      'tableDeleteCol',
      'tableEditHint',
      'replaceTitle',
      'replaceAllBtn',
      'settingsVersionLabel',
      'checkUpdate',
      'updateConfirm',
      'whatsNewTitle',
      'breadcrumbCopyTitle',
    ] as const) {
      assert.ok(String(t[key]).trim().length > 0, `${locale}.${key} must be non-empty`);
    }
    assert.ok(typeof t.replaceMatches(3) === 'string');
    assert.ok(t.updateAvailableTitle('9.9.9').includes('9.9.9'));
  }
});
