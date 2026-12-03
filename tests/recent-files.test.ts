import test from 'node:test';
import assert from 'node:assert/strict';

import {
  addRecentFile,
  clearRecentFiles,
  findRecentFile,
  formatRecentTime,
  MAX_RECENT_FILES,
  normalizeRecentKey,
  parseRecentFiles,
  removeRecentFile,
  serializeRecentFiles,
} from '../src/utils/recentFiles.ts';
import type { RecentFileEntry } from '../src/utils/recentFiles.ts';

function entry(overrides: Partial<RecentFileEntry> = {}): RecentFileEntry {
  return {
    filePath: 'C:\\docs\\note.md',
    name: 'note.md',
    lastOpenedAt: 1000,
    ...overrides,
  };
}

test('addRecentFile prepends, dedupes by path, and re-stamps the open time', () => {
  const base = [
    entry({ filePath: 'C:\\a.md', name: 'a.md', lastOpenedAt: 100 }),
    entry({ filePath: 'C:\\b.md', name: 'b.md', lastOpenedAt: 200 }),
  ];
  const next = addRecentFile(base, { filePath: 'C:\\a.md', name: 'a.md', lastOpenedAt: 300 });
  assert.equal(next.length, 2);
  assert.equal(next[0].filePath, 'C:\\a.md');
  assert.equal(next[0].lastOpenedAt, 300);
  assert.equal(next[1].filePath, 'C:\\b.md');
});

test('addRecentFile dedupes case-insensitively for Windows-style paths', () => {
  const base = [entry({ filePath: 'C:\\Docs\\Note.md', lastOpenedAt: 100 })];
  const next = addRecentFile(base, { filePath: 'c:\\DOCS\\NOTE.md', lastOpenedAt: 500 });
  assert.equal(next.length, 1);
  assert.equal(next[0].filePath, 'c:\\DOCS\\NOTE.md');
  assert.equal(next[0].lastOpenedAt, 500);
});

test('addRecentFile sorts by most-recent-first', () => {
  const list = [
    entry({ filePath: 'C:\\a.md', lastOpenedAt: 100 }),
    entry({ filePath: 'C:\\b.md', lastOpenedAt: 500 }),
  ];
  const next = addRecentFile(list, { filePath: 'C:\\c.md', lastOpenedAt: 300 });
  assert.deepEqual(
    next.map((e) => e.filePath),
    ['C:\\b.md', 'C:\\c.md', 'C:\\a.md']
  );
});

test('addRecentFile caps the list at MAX_RECENT_FILES', () => {
  let list: RecentFileEntry[] = [];
  for (let i = 0; i < MAX_RECENT_FILES + 5; i += 1) {
    list = addRecentFile(list, { filePath: `C:\\f${i}.md`, name: `f${i}.md`, lastOpenedAt: i });
  }
  assert.equal(list.length, MAX_RECENT_FILES);
  // Oldest entries are dropped, newest kept
  assert.equal(list[0].filePath, `C:\\f${MAX_RECENT_FILES + 4}.md`);
  assert.equal(list[list.length - 1].filePath, `C:\\f5.md`);
});

test('addRecentFile ignores invalid entries', () => {
  const base = [entry()];
  assert.deepEqual(addRecentFile(base, { filePath: '   ' }), base);
  // A null/undefined list behaves as an empty list but still accepts valid entries
  const fromNull = addRecentFile(null as unknown as RecentFileEntry[], { filePath: 'x.md' });
  assert.equal(fromNull.length, 1);
  assert.equal(fromNull[0].filePath, 'x.md');
  assert.deepEqual(addRecentFile([], { filePath: 42 as unknown as string }), []);
});

test('addRecentFile without explicit name derives basename and default timestamp', () => {
  const next = addRecentFile([], { filePath: 'C:\\docs\\my note.md' });
  assert.equal(next.length, 1);
  assert.equal(next[0].name, 'my note.md');
  assert.ok(Number.isFinite(next[0].lastOpenedAt));
});

test('removeRecentFile removes exactly the matching entry and returns it for undo', () => {
  const base = [
    entry({ filePath: 'C:\\a.md', name: 'a.md', lastOpenedAt: 100 }),
    entry({ filePath: 'C:\\b.md', name: 'b.md', lastOpenedAt: 200 }),
  ];
  const { list, removed } = removeRecentFile(base, 'c:\\A.md');
  assert.equal(list.length, 1);
  assert.equal(list[0].filePath, 'C:\\b.md');
  assert.ok(removed);
  assert.equal(removed.filePath, 'C:\\a.md');
  assert.equal(removed.lastOpenedAt, 100);
});

test('removeRecentFile with unknown path keeps the list unchanged', () => {
  const base = [entry()];
  const { list, removed } = removeRecentFile(base, 'C:\\missing.md');
  assert.deepEqual(list, base);
  assert.equal(removed, null);
});

test('clearRecentFiles returns an empty list', () => {
  assert.deepEqual(clearRecentFiles(), []);
});

test('normalizeRecentKey normalizes separators and Windows casing', () => {
  assert.equal(normalizeRecentKey('C:\\A\\B.md'), normalizeRecentKey('c:/a/b.md'));
  assert.notEqual(normalizeRecentKey('/srv/data/a.md'), normalizeRecentKey('/srv/data/A.md'));
});

test('findRecentFile matches case-insensitively on Windows paths', () => {
  const base = [entry({ filePath: 'C:\\Docs\\Note.md' })];
  assert.ok(findRecentFile(base, 'c:\\docs\\note.md'));
  assert.equal(findRecentFile(base, 'C:\\other.md'), undefined);
});

test('serialize/parse round-trip preserves entries and order', () => {
  const base = [
    entry({ filePath: 'C:\\b.md', lastOpenedAt: 500 }),
    entry({ filePath: 'C:\\a.md', lastOpenedAt: 100 }),
  ];
  const parsed = parseRecentFiles(serializeRecentFiles(base));
  assert.deepEqual(parsed, base);
});

test('parseRecentFiles drops malformed entries and caps the list', () => {
  const raw = JSON.stringify([
    { filePath: 'C:\\good.md', name: 'good.md', lastOpenedAt: 10 },
    { filePath: '', name: 'bad.md', lastOpenedAt: 20 },
    { filePath: 'C:\\bad2.md', name: 'bad2.md', lastOpenedAt: 'nope' },
    null,
    { filePath: 'C:\\bad3.md', lastOpenedAt: 30 }, // missing name
  ]);
  const parsed = parseRecentFiles(raw);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].filePath, 'C:\\good.md');
  assert.deepEqual(parseRecentFiles('not json'), []);
  assert.deepEqual(parseRecentFiles(null), []);
  assert.deepEqual(parseRecentFiles('{"a":1}'), []);
});

test('formatRecentTime shows HH:mm for today and date for older entries', () => {
  const now = new Date(2026, 11, 3, 15, 0).getTime();
  const today = new Date(2026, 11, 3, 9, 5).getTime();
  const older = new Date(2026, 10, 1, 9, 5).getTime();
  assert.equal(formatRecentTime(today, now), '09:05');
  assert.equal(formatRecentTime(older, now), '2026/11/01');
});
