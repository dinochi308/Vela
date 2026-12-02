const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  MARKDOWN_SAVE_FILTERS,
  sanitizeFileName,
  resolveDefaultSavePath,
  createFileOps,
} = require('../electron/fileOps.cjs');

function withTempDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vela-saveas-test-'));
  return Promise.resolve()
    .then(() => fn(dir))
    .finally(() => {
      fs.rmSync(dir, { recursive: true, force: true });
    });
}

test('Electron Save As writes new file without overwriting original and returns new metadata', async () => {
  await withTempDir(async (dir) => {
    const ops = createFileOps();
    const originalPath = path.join(dir, 'original.md');
    const newPath = path.join(dir, 'renamed-copy.md');

    fs.writeFileSync(originalPath, '# Original Content\n', 'utf8');
    const opened = ops.readMarkdownPayload(originalPath);
    assert.ok(opened);
    assert.equal(opened.name, 'original.md');

    let capturedOptions = null;
    const res = await ops.handleSaveAsFile(
      {
        content: '# Modified Content For New File\n',
        defaultName: 'original.md',
        currentFilePath: originalPath,
      },
      {
        showSaveDialog: async (options) => {
          capturedOptions = options;
          return { canceled: false, filePath: newPath };
        },
      }
    );

    assert.equal(res.ok, true);
    assert.equal(res.canceled, false);
    assert.equal(res.filePath, path.resolve(newPath));
    assert.equal(res.name, 'renamed-copy.md');
    assert.equal(res.folder, path.basename(dir));
    assert.equal(typeof res.sizeBytes, 'number');
    assert.ok(res.sizeBytes > 0);
    assert.equal(typeof res.lastModifiedMs, 'number');

    // Dialog received defaultPath and Markdown filters
    assert.equal(capturedOptions.defaultPath, path.resolve(originalPath));
    assert.deepEqual(capturedOptions.filters, MARKDOWN_SAVE_FILTERS);

    // Original file must remain completely untouched
    assert.equal(fs.readFileSync(originalPath, 'utf8'), '# Original Content\n');
    // New file must contain the saved content
    assert.equal(fs.readFileSync(newPath, 'utf8'), '# Modified Content For New File\n');
  });
});

test('Electron Save As returns canceled quietly without writing or registering path', async () => {
  await withTempDir(async (dir) => {
    const ops = createFileOps();
    const originalPath = path.join(dir, 'original.md');
    const ghostPath = path.join(dir, 'should-not-exist.md');

    fs.writeFileSync(originalPath, '# Keep Me\n', 'utf8');
    ops.registerOpenedPath(originalPath);

    const res = await ops.handleSaveAsFile(
      {
        content: '# Unsaved Draft\n',
        defaultName: 'original.md',
        currentFilePath: originalPath,
      },
      {
        showSaveDialog: async () => ({ canceled: true, filePath: undefined }),
      }
    );

    assert.equal(res.ok, false);
    assert.equal(res.canceled, true);
    assert.equal(res.filePath, undefined);
    assert.equal(fs.existsSync(ghostPath), false);
    assert.equal(fs.readFileSync(originalPath, 'utf8'), '# Keep Me\n');
    assert.equal(ops.isAllowedSavePath(ghostPath), false);
  });
});

test('Electron subsequent Save after Save As overwrites new file and leaves original untouched', async () => {
  await withTempDir(async (dir) => {
    const ops = createFileOps();
    const originalPath = path.join(dir, 'original.md');
    const newPath = path.join(dir, 'saved-as.md');

    fs.writeFileSync(originalPath, '# Original V1\n', 'utf8');
    ops.readMarkdownPayload(originalPath);

    const saveAsRes = await ops.handleSaveAsFile(
      {
        content: '# Copy V1\n',
        defaultName: 'original.md',
        currentFilePath: originalPath,
      },
      {
        showSaveDialog: async () => ({ canceled: false, filePath: newPath }),
      }
    );
    assert.equal(saveAsRes.ok, true);
    assert.equal(ops.isAllowedSavePath(newPath), true);

    // Subsequent Save targets the new path
    const saveRes = ops.handleSaveFile({
      filePath: saveAsRes.filePath,
      content: '# Copy V2 After Subsequent Save\n',
    });
    assert.equal(saveRes.ok, true);

    assert.equal(fs.readFileSync(newPath, 'utf8'), '# Copy V2 After Subsequent Save\n');
    assert.equal(fs.readFileSync(originalPath, 'utf8'), '# Original V1\n');
  });
});

test('Electron Save rejects unopened arbitrary paths', async () => {
  await withTempDir(async (dir) => {
    const ops = createFileOps();
    const unauthorizedPath = path.join(dir, 'unopened.md');

    const res = ops.handleSaveFile({
      filePath: unauthorizedPath,
      content: '# Should Not Write\n',
    });

    assert.equal(res.ok, false);
    assert.equal(fs.existsSync(unauthorizedPath), false);
  });
});

test('package.json electron-builder files list excludes tests directory', () => {
  const pkgPath = path.join(__dirname, '..', 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const files = pkg.build && Array.isArray(pkg.build.files) ? pkg.build.files : [];

  assert.ok(files.includes('dist/**/*'));
  assert.ok(files.includes('electron/**/*'));
  assert.equal(
    files.some((pattern) => String(pattern).includes('tests')),
    false,
    'tests directory must not be included in electron-builder files'
  );
});

test('MARKDOWN_SAVE_FILTERS excludes wildcard All Files filter', () => {
  const allExtensions = MARKDOWN_SAVE_FILTERS.flatMap((f) => f.extensions);
  assert.equal(allExtensions.includes('*'), false);
  assert.ok(allExtensions.includes('md'));
  assert.ok(allExtensions.includes('txt'));
});

test('IPC handlers reject null, primitive, and array payloads without throwing', async () => {
  const ops = createFileOps();
  const badPayloads = [null, undefined, 'string', 42, [], true];

  for (const payload of badPayloads) {
    const saveRes = ops.handleSaveFile(payload);
    assert.equal(saveRes.ok, false);
    assert.match(saveRes.error, /invalid payload/i);

    const saveAsRes = await ops.handleSaveAsFile(payload, {
      showSaveDialog: async () => ({ canceled: false, filePath: 'should-not-run.md' }),
    });
    assert.equal(saveAsRes.ok, false);
    assert.equal(saveAsRes.canceled, false);
    assert.match(saveAsRes.error, /invalid payload/i);
  }
});

test('Electron Save As rejects non-markdown extension without writing or whitelisting', async () => {
  await withTempDir(async (dir) => {
    const ops = createFileOps();
    const badPath = path.join(dir, 'script.js');

    const res = await ops.handleSaveAsFile(
      { content: '# Not JS\n', defaultName: 'draft.md' },
      { showSaveDialog: async () => ({ canceled: false, filePath: badPath }) }
    );

    assert.equal(res.ok, false);
    assert.equal(res.canceled, false);
    assert.match(res.error, /extension/i);
    assert.equal(fs.existsSync(badPath), false);
    assert.equal(ops.isAllowedSavePath(badPath), false);
  });
});

test('sanitizeFileName filters illegal chars, control chars, reserved Windows names, dots, and empty names', () => {
  assert.equal(sanitizeFileName('///'), 'untitled.md');
  assert.equal(sanitizeFileName('\\\\\\'), 'untitled.md');
  assert.equal(sanitizeFileName('<>:"/\\|?*'), 'untitled.md');
  assert.equal(sanitizeFileName('   '), 'untitled.md');
  assert.equal(sanitizeFileName(null), 'untitled.md');
  assert.equal(sanitizeFileName('.'), 'untitled.md');
  assert.equal(sanitizeFileName('..'), 'untitled.md');
  assert.equal(sanitizeFileName('...'), 'untitled.md');
  assert.equal(sanitizeFileName('CON'), 'untitled.md');
  assert.equal(sanitizeFileName('con.md'), 'untitled.md');
  assert.equal(sanitizeFileName('PRN.txt'), 'untitled.md');
  assert.equal(sanitizeFileName('AUX'), 'untitled.md');
  assert.equal(sanitizeFileName('NUL.markdown'), 'untitled.md');
  assert.equal(sanitizeFileName('COM1'), 'untitled.md');
  assert.equal(sanitizeFileName('com9.md'), 'untitled.md');
  assert.equal(sanitizeFileName('LPT1'), 'untitled.md');
  assert.equal(sanitizeFileName('lpt9.mdx'), 'untitled.md');
  assert.equal(sanitizeFileName('CON .md'), 'untitled.md');
  assert.equal(sanitizeFileName('bad:name*with?.md'), 'badnamewith.md');
  assert.equal(sanitizeFileName('ctrl\u0000\u001f\u007f.md'), 'ctrl.md');
  assert.equal(sanitizeFileName('trailing-dots.md..  '), 'trailing-dots.md');
  assert.equal(sanitizeFileName('正常筆記.md'), '正常筆記.md');
});

test('resolveDefaultSavePath ignores unauthorized currentFilePath and sanitizes defaultName', async () => {
  await withTempDir(async (dir) => {
    const ops = createFileOps();
    const unauthorizedPath = path.join(dir, 'secret', 'unopened.md');

    assert.equal(
      resolveDefaultSavePath(
        { defaultName: '///', currentFilePath: unauthorizedPath },
        ops.isAllowedSavePath
      ),
      'untitled.md'
    );

    let capturedDefaultPath = null;
    await ops.handleSaveAsFile(
      {
        content: '# Draft\n',
        defaultName: 'CON.md',
        currentFilePath: unauthorizedPath,
      },
      {
        showSaveDialog: async (options) => {
          capturedDefaultPath = options.defaultPath;
          return { canceled: true };
        },
      }
    );

    assert.equal(capturedDefaultPath, 'untitled.md');

    // Once a file is legitimately opened, its directory IS used
    const openedPath = path.join(dir, 'allowed.md');
    fs.writeFileSync(openedPath, '# Allowed\n', 'utf8');
    ops.registerOpenedPath(openedPath);

    await ops.handleSaveAsFile(
      {
        content: '# Allowed\n',
        defaultName: 'allowed.md',
        currentFilePath: openedPath,
      },
      {
        showSaveDialog: async (options) => {
          capturedDefaultPath = options.defaultPath;
          return { canceled: true };
        },
      }
    );

    assert.equal(capturedDefaultPath, path.resolve(openedPath));
  });
});

test('Electron Save As and Save return error cleanly on disk write failure without whitelisting', async () => {
  await withTempDir(async (dir) => {
    const targetPath = path.join(dir, 'readonly.md');
    const failingFs = {
      ...fs,
      writeFileSync: () => {
        const err = new Error('EACCES: permission denied');
        err.code = 'EACCES';
        throw err;
      },
    };
    const ops = createFileOps({ fsModule: failingFs });

    const saveAsRes = await ops.handleSaveAsFile(
      { content: '# Fail\n', defaultName: 'readonly.md' },
      { showSaveDialog: async () => ({ canceled: false, filePath: targetPath }) }
    );
    assert.equal(saveAsRes.ok, false);
    assert.equal(saveAsRes.canceled, false);
    assert.match(saveAsRes.error, /EACCES/);
    assert.equal(ops.isAllowedSavePath(targetPath), false);

    // Direct save write failure on an existing opened file
    fs.writeFileSync(targetPath, '# Initial\n', 'utf8');
    ops.registerOpenedPath(targetPath);
    const saveRes = ops.handleSaveFile({ filePath: targetPath, content: '# Updated\n' });
    assert.equal(saveRes.ok, false);
    assert.match(saveRes.error, /EACCES/);
  });
});

test('Windows path whitelist matches case-insensitively while POSIX stays case-sensitive', async () => {
  await withTempDir(async (dir) => {
    const filePath = path.join(dir, 'MixedCase.md');
    fs.writeFileSync(filePath, '# Hello\n', 'utf8');

    const altCasePath = path.join(dir, 'mixedcase.MD');

    const winOps = createFileOps({ platform: 'win32' });
    winOps.registerOpenedPath(filePath);
    assert.equal(winOps.isAllowedSavePath(altCasePath), true);

    const posixOps = createFileOps({ platform: 'linux' });
    posixOps.registerOpenedPath(filePath);
    assert.equal(posixOps.isAllowedSavePath(filePath), true);
    assert.equal(posixOps.isAllowedSavePath(altCasePath), false);
  });
});
