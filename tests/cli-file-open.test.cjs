const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const {
  isMarkdownPath,
  stripPathQuotes,
  filterMarkdownArgv,
} = require('../electron/fileOps.cjs');

function makeFakeFs(existingFiles) {
  const files = new Set(existingFiles);
  return {
    existsSync: (p) => files.has(path.resolve(String(p))),
    statSync: (p) => {
      if (!files.has(path.resolve(String(p)))) throw new Error('ENOENT');
      return { isFile: () => true, isDirectory: () => false };
    },
  };
}

test('isMarkdownPath accepts all file-association extensions', () => {
  for (const ext of ['.md', '.markdown', '.mdown', '.mkd', '.mdx', '.txt']) {
    assert.equal(isMarkdownPath(`note${ext}`), true, ext);
    assert.equal(isMarkdownPath(`NOTE${ext.toUpperCase()}`), true, ext);
  }
  assert.equal(isMarkdownPath('note.rtf'), false);
  assert.equal(isMarkdownPath(''), false);
  assert.equal(isMarkdownPath(null), false);
});

test('stripPathQuotes removes matching surrounding quotes and trims whitespace', () => {
  assert.equal(stripPathQuotes('"C:\\my docs\\note.md"'), 'C:\\my docs\\note.md');
  assert.equal(stripPathQuotes("'/home/u/my docs/n.md'"), '/home/u/my docs/n.md');
  assert.equal(stripPathQuotes('  C:\\plain\\note.md  '), 'C:\\plain\\note.md');
  assert.equal(stripPathQuotes('C:\\not-quoted.md'), 'C:\\not-quoted.md');
  // Unbalanced quotes must stay untouched
  assert.equal(stripPathQuotes('"C:\\unbalanced.md'), '"C:\\unbalanced.md');
  assert.equal(stripPathQuotes(''), '');
  assert.equal(stripPathQuotes(null), null);
});

test('filterMarkdownArgv keeps only existing markdown files and strips quotes', () => {
  const fsLike = makeFakeFs(['C:\\docs\\real.md', 'C:\\docs\\quoted.mdown']);
  const argv = [
    'app.exe',
    'C:\\docs\\real.md',
    '"C:\\docs\\quoted.mdown"',
    'C:\\docs\\missing.md',
    '--flag',
    'C:\\docs\\image.png',
  ];
  assert.deepEqual(filterMarkdownArgv(argv, fsLike), [
    'C:\\docs\\real.md',
    'C:\\docs\\quoted.mdown',
  ]);
});

test('filterMarkdownArgv returns empty arrays for null/flag-only argv', () => {
  const fsLike = makeFakeFs([]);
  assert.deepEqual(filterMarkdownArgv(null, fsLike), []);
  assert.deepEqual(filterMarkdownArgv(['app.exe', '--help'], fsLike), []);
});

test('filterMarkdownArgv rejects directories that match a markdown extension', () => {
  const fsLike = {
    existsSync: () => true,
    statSync: () => ({ isFile: () => false, isDirectory: () => true }),
  };
  assert.deepEqual(filterMarkdownArgv(['app.exe', 'C:\\docs\\folder.md'], fsLike), []);
});
