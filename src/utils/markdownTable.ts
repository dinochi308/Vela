// Pure Markdown table parsing / serialization model and structural
// operations (edit cell, add/delete rows and columns). Free of React/DOM so
// it can be unit-tested directly.
//
// Design notes:
// - Rows keep their exact original formatting (leading prefix text, raw cell
//   strings including surrounding spaces, trailing pipe) so untouched lines
//   round-trip byte-for-byte.
// - Escaped pipes (`\|`) never split cells.
// - The delimiter row's alignment tokens (`:---`, `:---:`, `---:`) are
//   preserved; new columns copy the neighboring column's alignment.
// - CRLF/LF is handled by the caller: the preview edit pipeline passes an
//   LF-normalized block and `replaceLineRange` re-normalizes on write-back.

export type TableAlign = 'left' | 'center' | 'right' | null;

export interface MarkdownRowLine {
  /** Text before the leading pipe (usually '' or indentation). */
  readonly prefix: string;
  /** Whether the line starts with an unescaped pipe. */
  readonly leadingPipe: boolean;
  /** Raw cell strings, including surrounding whitespace and `\|` escapes. */
  readonly cells: readonly string[];
  /** Whether the line ends with an unescaped pipe. */
  readonly trailingPipe: boolean;
}

export interface MarkdownDelimiterLine {
  readonly prefix: string;
  readonly leadingPipe: boolean;
  /** Raw delimiter tokens, e.g. ' :---: ' — one per column. */
  readonly cells: readonly string[];
  readonly trailingPipe: boolean;
}

export interface ParsedMarkdownTable {
  readonly header: MarkdownRowLine;
  readonly delimiter: MarkdownDelimiterLine;
  readonly body: readonly MarkdownRowLine[];
}

export type TableCellRef = { readonly row: number; readonly col: number };
// row 0 = header row; row 1..n = body rows. The delimiter row is not a row.

const DELIMITER_TOKEN_RE = /^:?-+:?$/;

function findUnescapedPipe(line: string, from: number): number {
  for (let i = from; i < line.length; i++) {
    if (line[i] === '\\') {
      i++; // skip escaped character
      continue;
    }
    if (line[i] === '|') return i;
  }
  return -1;
}

export function splitUnescapedPipes(segment: string): string[] {
  const parts: string[] = [];
  let cur = '';
  for (let i = 0; i < segment.length; i++) {
    const ch = segment[i];
    if (ch === '\\' && segment[i + 1] === '|') {
      cur += '\\|';
      i++;
      continue;
    }
    if (ch === '|') {
      parts.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  parts.push(cur);
  return parts;
}

/**
 * Parses one line as a table row. Returns null when the line contains no
 * unescaped pipe (a row must have at least one cell separator).
 */
export function parseRowLine(line: string): MarkdownRowLine | null {
  const firstPipe = findUnescapedPipe(line, 0);
  if (firstPipe === -1) return null;
  const rawPrefix = line.slice(0, firstPipe);
  const rest = line.slice(firstPipe + 1);
  const segments = splitUnescapedPipes(rest);
  // segments always has >= 1 entry; the last is after the final pipe.
  const tail = segments[segments.length - 1];
  let cells: string[];
  let trailingPipe: boolean;
  if (segments.length > 1 && tail.trim() === '') {
    trailingPipe = true;
    cells = segments.slice(0, -1);
  } else {
    trailingPipe = false;
    cells = segments;
  }
  // "a | b" style: text before the first pipe is the first cell, and the
  // line has no leading pipe.
  let prefix = rawPrefix;
  let leadingPipe = true;
  if (prefix.trim() !== '') {
    cells = [prefix, ...cells];
    prefix = '';
    leadingPipe = false;
  }
  return { prefix, leadingPipe, cells, trailingPipe };
}

/**
 * Parses one line as a GFM delimiter row (`| --- | :---: |`). Returns null
 * when any cell is not a dash alignment token.
 */
export function parseDelimiterLine(line: string): MarkdownDelimiterLine | null {
  const row = parseRowLine(line);
  if (!row || row.cells.length === 0) return null;
  for (const cell of row.cells) {
    if (!DELIMITER_TOKEN_RE.test(cell.trim())) return null;
  }
  return {
    prefix: row.prefix,
    leadingPipe: row.leadingPipe,
    cells: row.cells,
    trailingPipe: row.trailingPipe,
  };
}

/**
 * Parses an LF-normalized Markdown block into a table. Returns null when the
 * block is not a GFM table (no header + delimiter pair).
 */
export function parseMarkdownTable(text: string): ParsedMarkdownTable | null {
  const lines = text.split('\n');
  for (let i = 1; i < lines.length; i++) {
    const delimiter = parseDelimiterLine(lines[i]);
    if (!delimiter) continue;
    const header = parseRowLine(lines[i - 1]);
    if (!header || header.cells.length === 0) continue;
    const body: MarkdownRowLine[] = [];
    for (let j = i + 1; j < lines.length; j++) {
      if (lines[j].trim() === '') break;
      const row = parseRowLine(lines[j]);
      if (!row) break;
      body.push(row);
    }
    return { header, delimiter, body };
  }
  return null;
}

function serializeRow(line: MarkdownRowLine): string {
  const head = line.leadingPipe ? `${line.prefix}|` : '';
  return `${head}${line.cells.join('|')}${line.trailingPipe ? '|' : ''}`;
}

export function serializeMarkdownTable(table: ParsedMarkdownTable): string {
  const lines = [
    serializeRow(table.header),
    serializeRow(table.delimiter),
    ...table.body.map(serializeRow),
  ];
  return lines.join('\n');
}

export function tableColumnCount(table: ParsedMarkdownTable): number {
  return table.header.cells.length;
}

function rowAt(table: ParsedMarkdownTable, row: number): MarkdownRowLine | null {
  if (row === 0) return table.header;
  return table.body[row - 1] ?? null;
}

function withRow(table: ParsedMarkdownTable, row: number, next: MarkdownRowLine): ParsedMarkdownTable {
  if (row === 0) return { ...table, header: next };
  const body = [...table.body];
  body[row - 1] = next;
  return { ...table, body };
}

function padCells(cells: readonly string[], count: number): string[] {
  const next = [...cells];
  while (next.length < count) next.push('');
  return next;
}

/** Unescapes `\|` so a raw cell can be shown in an editor. */
export function cellToDisplay(raw: string): string {
  return raw.replace(/\\\|/g, '|');
}

/** Escapes literal pipes so typed cell text round-trips through the table. */
export function displayToCell(display: string): string {
  return display.replace(/\|/g, '\\|');
}

/**
 * Sets a cell's text (given in display form) keeping the row's formatting.
 * Rows are padded to the table's column count first.
 */
export function updateCell(
  table: ParsedMarkdownTable,
  ref: TableCellRef,
  displayValue: string
): ParsedMarkdownTable {
  const current = rowAt(table, ref.row);
  if (!current) return table;
  const colCount = tableColumnCount(table);
  const cells = padCells(current.cells, colCount);
  cells[ref.col] = ` ${displayToCell(displayValue)} `;
  return withRow(table, ref.row, { ...current, cells });
}

/** Raw text used for newly inserted empty cells (keeps `|  |  |` readable). */
const EMPTY_CELL = '  ';

function emptyRowLike(style: MarkdownRowLine, colCount: number): MarkdownRowLine {
  return {
    prefix: style.prefix,
    leadingPipe: style.leadingPipe,
    cells: new Array<string>(colCount).fill(EMPTY_CELL),
    trailingPipe: style.trailingPipe,
  };
}

/**
 * Inserts an empty body row after `afterRow` (row index; 0 = after header).
 * Passing a negative index inserts at the top of the body.
 */
export function insertRowAfter(
  table: ParsedMarkdownTable,
  afterRow: number
): ParsedMarkdownTable {
  const colCount = tableColumnCount(table);
  const newRow = emptyRowLike(table.header, colCount);
  const insertAt = Math.min(Math.max(afterRow, 0), table.body.length);
  const body = [...table.body];
  body.splice(insertAt, 0, newRow);
  return { ...table, body };
}

/** Removes a body row (row index >= 1). The header cannot be removed. */
export function deleteRow(table: ParsedMarkdownTable, row: number): ParsedMarkdownTable {
  if (row < 1 || row > table.body.length) return table;
  const body = [...table.body];
  body.splice(row - 1, 1);
  return { ...table, body };
}

function delimiterTokenForColumn(table: ParsedMarkdownTable, col: number): string {
  const tokens = table.delimiter.cells;
  const source = tokens[Math.min(Math.max(col, 0), tokens.length - 1)] ?? '-';
  const trimmed = source.trim();
  return DELIMITER_TOKEN_RE.test(trimmed) ? ` ${trimmed} ` : ' --- ';
}

/**
 * Inserts an empty column after `afterCol` in every row; the delimiter cell
 * copies the neighboring column's alignment token.
 */
export function insertColumnAfter(
  table: ParsedMarkdownTable,
  afterCol: number
): ParsedMarkdownTable {
  const colCount = tableColumnCount(table);
  const insertAt = Math.min(Math.max(afterCol, 0), colCount - 1) + 1;
  const addCell = (cells: readonly string[]): string[] => {
    const next = padCells(cells, colCount);
    next.splice(insertAt, 0, EMPTY_CELL);
    return next;
  };
  return {
    header: { ...table.header, cells: addCell(table.header.cells) },
    delimiter: {
      ...table.delimiter,
      cells: (() => {
        const next = padCells(table.delimiter.cells, colCount);
        next.splice(insertAt, 0, delimiterTokenForColumn(table, insertAt - 1));
        return next;
      })(),
    },
    body: table.body.map((row) => ({ ...row, cells: addCell(row.cells) })),
  };
}

/**
 * Removes a column from every row (header, delimiter, body). The last
 * remaining column cannot be removed.
 */
export function deleteColumn(
  table: ParsedMarkdownTable,
  col: number
): ParsedMarkdownTable {
  const colCount = tableColumnCount(table);
  if (colCount <= 1 || col < 0 || col >= colCount) return table;
  const removeAt = (cells: readonly string[]): string[] => {
    const next = padCells(cells, colCount);
    next.splice(col, 1);
    return next;
  };
  return {
    header: { ...table.header, cells: removeAt(table.header.cells) },
    delimiter: { ...table.delimiter, cells: removeAt(table.delimiter.cells) },
    body: table.body.map((row) => ({ ...row, cells: removeAt(row.cells) })),
  };
}

/**
 * Reads a cell's display text. Out-of-range refs return ''.
 */
export function getCellDisplay(table: ParsedMarkdownTable, ref: TableCellRef): string {
  const row = rowAt(table, ref.row);
  if (!row) return '';
  const raw = row.cells[ref.col];
  if (raw === undefined) return '';
  return cellToDisplay(raw).trim();
}
