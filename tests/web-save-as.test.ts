import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

import { TRANSLATIONS } from '../src/i18n/translations.ts';
import type {
  MarkdownDocument,
  NativeFileHandle,
  VelaDesktopBridge,
} from '../src/types/document.ts';
import {
  applySavedDocumentUpdate,
  performSaveAsDocument,
  performSaveDocument,
  sanitizeFileName,
} from '../src/utils/fileSave.ts';
import {
  DEFAULT_FALLBACK_NAME as WEB_DEFAULT_FALLBACK_NAME,
  sanitizeFileName as webSanitizeFileName,
} from '../src/utils/sanitizeFileName.ts';

const require = createRequire(import.meta.url);
const { createFileOps } = require('../electron/fileOps.cjs');
const {
  DEFAULT_FALLBACK_NAME: ELECTRON_DEFAULT_FALLBACK_NAME,
  sanitizeFileName: electronSanitizeFileName,
} = require('../electron/sanitizeFileName.cjs');

function createMockHandle(name: string) {
  let content = '';
  let writeCount = 0;
  let closedCount = 0;

  const handle: NativeFileHandle = {
    name,
    async getFile() {
      return new File([content], name, { type: 'text/markdown' });
    },
    async createWritable() {
      return {
        async write(data: string) {
          content = data;
          writeCount += 1;
        },
        async close() {
          closedCount += 1;
        },
      };
    },
  };

  return {
    handle,
    getContent: () => content,
    getWriteCount: () => writeCount,
    getClosedCount: () => closedCount,
  };
}

function makeDoc(overrides: Partial<MarkdownDocument> = {}): MarkdownDocument {
  return {
    id: 'tab-1',
    name: 'draft.md',
    folder: 'local',
    content: '# Draft Content\n',
    sizeBytes: 16,
    lastModified: '2026-12-02 08:00',
    isSample: false,
    isDirty: true,
    ...overrides,
  };
}

test('Web Save As via showSaveFilePicker writes file, stores handle, updates tab & clears dirty', async () => {
  const fileHandles = new Map<string, NativeFileHandle>();
  const oldMock = createMockHandle('draft.md');
  fileHandles.set('tab-1', oldMock.handle);

  const newMock = createMockHandle('exported-notes.md');
  let pickerOptions: unknown = null;
  const doc = makeDoc({ content: '# Exported Notes\n' });
  const t = TRANSLATIONS['zh-TW'];

  const result = await performSaveAsDocument({
    doc,
    showSaveFilePicker: async (opts) => {
      pickerOptions = opts;
      return newMock.handle;
    },
    fileHandles,
    t,
  });

  assert.equal(result.saved, true);
  assert.equal(result.canceled, false);
  assert.ok(pickerOptions);
  assert.equal(newMock.getContent(), '# Exported Notes\n');
  assert.equal(newMock.getWriteCount(), 1);
  assert.equal(newMock.getClosedCount(), 1);
  assert.equal(oldMock.getWriteCount(), 0);

  // Handle stored back in fileHandlesRef map
  assert.equal(fileHandles.get('tab-1'), newMock.handle);

  // Tab metadata updated & dirty cleared
  assert.ok(result.updatedDoc);
  assert.equal(result.updatedDoc.name, 'exported-notes.md');
  assert.equal(result.updatedDoc.isDirty, false);
  assert.equal(result.updatedDoc.isSample, false);

  // Toast is clearly Save As (distinct from regular Save)
  assert.equal(result.toast, t.toastSavedAs('exported-notes.md'));
  assert.notEqual(result.toast, t.toastSavedDirect('exported-notes.md'));
});

test('Web Save As AbortError cancels silently without writing, state change, or toast', async () => {
  const fileHandles = new Map<string, NativeFileHandle>();
  const existingMock = createMockHandle('draft.md');
  fileHandles.set('tab-1', existingMock.handle);

  const doc = makeDoc({ isDirty: true });
  let downloadCalled = false;

  const result = await performSaveAsDocument({
    doc,
    showSaveFilePicker: async () => {
      const err = new Error('The user aborted a request.');
      err.name = 'AbortError';
      throw err;
    },
    fileHandles,
    triggerDownload: () => {
      downloadCalled = true;
    },
    t: TRANSLATIONS.en,
  });

  assert.equal(result.saved, false);
  assert.equal(result.canceled, true);
  assert.equal(result.updatedDoc, undefined);
  assert.equal(result.toast, undefined);
  assert.equal(downloadCalled, false);
  assert.equal(existingMock.getWriteCount(), 0);
  assert.equal(fileHandles.get('tab-1'), existingMock.handle);
});

test('Web Save As falls back to <a download> when showSaveFilePicker is unsupported', async () => {
  const fileHandles = new Map<string, NativeFileHandle>();
  const doc = makeDoc({ name: 'report.md', content: '# Report\n', isDirty: true });
  const downloads: Array<{ fileName: string; content: string }> = [];
  const t = TRANSLATIONS['zh-TW'];

  const result = await performSaveAsDocument({
    doc,
    showSaveFilePicker: undefined,
    fileHandles,
    triggerDownload: (fileName, content) => {
      downloads.push({ fileName, content });
    },
    t,
  });

  assert.equal(result.saved, true);
  assert.equal(result.canceled, false);
  assert.deepEqual(downloads, [{ fileName: 'report.md', content: '# Report\n' }]);
  assert.equal(result.updatedDoc?.isDirty, false);
  assert.equal(result.toast, t.toastSavedAsFallback('report.md'));
  assert.notEqual(result.toast, t.toastSaved('report.md'));
});

test('Web Save As followed by Ctrl+S Save overwrites the new handle, not the original handle', async () => {
  const fileHandles = new Map<string, NativeFileHandle>();
  const origMock = createMockHandle('original.md');
  const newMock = createMockHandle('copy.md');
  fileHandles.set('tab-1', origMock.handle);

  const t = TRANSLATIONS.en;
  const initialDoc = makeDoc({ name: 'original.md', content: '# Version 1\n', isDirty: true });

  // 1. Save As -> copy.md
  const saveAsRes = await performSaveAsDocument({
    doc: initialDoc,
    showSaveFilePicker: async () => newMock.handle,
    fileHandles,
    t,
  });
  assert.equal(saveAsRes.saved, true);
  assert.ok(saveAsRes.updatedDoc);
  assert.equal(saveAsRes.updatedDoc.name, 'copy.md');
  assert.equal(saveAsRes.updatedDoc.isDirty, false);
  assert.equal(saveAsRes.toast, t.toastSavedAs('copy.md'));

  // 2. Edit tab content -> dirty becomes true
  const editedDoc: MarkdownDocument = {
    ...saveAsRes.updatedDoc,
    content: '# Version 2 Edited\n',
    isDirty: true,
  };

  // 3. Subsequent Ctrl+S Save -> must overwrite newMock, never origMock
  const saveRes = await performSaveDocument({
    doc: editedDoc,
    fileHandles,
    t,
  });
  assert.equal(saveRes.saved, true);
  assert.equal(saveRes.updatedDoc?.isDirty, false);
  assert.equal(saveRes.toast, t.toastSavedDirect('copy.md'));
  assert.notEqual(saveRes.toast, saveAsRes.toast);

  assert.equal(newMock.getContent(), '# Version 2 Edited\n');
  assert.equal(newMock.getWriteCount(), 2);
  assert.equal(origMock.getWriteCount(), 0);
});

test('Electron end-to-end Save As updates tab path/name/dirty and subsequent Save overwrites new file', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vela-e2e-saveas-'));
  try {
    const ops = createFileOps();
    const originalPath = path.join(dir, 'source.md');
    const targetPath = path.join(dir, 'target.md');
    fs.writeFileSync(originalPath, '# Source Initial\n', 'utf8');

    const payload = ops.readMarkdownPayload(originalPath);
    assert.ok(payload);

    let dialogResponse: { canceled: boolean; filePath?: string } = {
      canceled: false,
      filePath: targetPath,
    };

    const bridge: VelaDesktopBridge = {
      getInitialFiles: async () => [],
      saveFile: async (filePath, content) => ops.handleSaveFile({ filePath, content }),
      saveAsFile: async (req) =>
        ops.handleSaveAsFile(req, {
          showSaveDialog: async () => dialogResponse,
        }),
      onOpenFile: () => () => {},
    };

    const fileHandles = new Map<string, NativeFileHandle>();
    const t = TRANSLATIONS['zh-TW'];

    const tabDoc = makeDoc({
      name: payload.name,
      folder: payload.folder,
      filePath: payload.filePath,
      content: '# Source Edited For Save As\n',
      isDirty: true,
    });

    // 1. Cancel Save As first -> quiet no-op
    dialogResponse = { canceled: true };
    const cancelRes = await performSaveAsDocument({
      doc: tabDoc,
      bridge,
      fileHandles,
      t,
    });
    assert.equal(cancelRes.canceled, true);
    assert.equal(cancelRes.saved, false);
    assert.equal(cancelRes.updatedDoc, undefined);
    assert.equal(cancelRes.toast, undefined);
    assert.equal(fs.existsSync(targetPath), false);

    // 2. Confirm Save As -> writes target.md, keeps source.md untouched
    dialogResponse = { canceled: false, filePath: targetPath };
    const saveAsRes = await performSaveAsDocument({
      doc: tabDoc,
      bridge,
      fileHandles,
      t,
    });
    assert.equal(saveAsRes.saved, true);
    assert.equal(saveAsRes.canceled, false);
    assert.ok(saveAsRes.updatedDoc);
    assert.equal(saveAsRes.updatedDoc.filePath, path.resolve(targetPath));
    assert.equal(saveAsRes.updatedDoc.name, 'target.md');
    assert.equal(saveAsRes.updatedDoc.isDirty, false);
    assert.equal(saveAsRes.toast, t.toastSavedAs('target.md'));

    assert.equal(fs.readFileSync(originalPath, 'utf8'), '# Source Initial\n');
    assert.equal(fs.readFileSync(targetPath, 'utf8'), '# Source Edited For Save As\n');

    // 3. Edit and press Ctrl+S -> overwrites target.md, source.md remains untouched
    const editedDoc: MarkdownDocument = {
      ...saveAsRes.updatedDoc,
      content: '# Target Updated Via Ctrl+S\n',
      isDirty: true,
    };
    const saveRes = await performSaveDocument({
      doc: editedDoc,
      bridge,
      fileHandles,
      t,
    });
    assert.equal(saveRes.saved, true);
    assert.equal(saveRes.updatedDoc?.isDirty, false);
    assert.equal(saveRes.toast, t.toastSavedDirect('target.md'));
    assert.notEqual(saveRes.toast, saveAsRes.toast);

    assert.equal(fs.readFileSync(targetPath, 'utf8'), '# Target Updated Via Ctrl+S\n');
    assert.equal(fs.readFileSync(originalPath, 'utf8'), '# Source Initial\n');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Electron Ctrl+S Save failure (res.ok === false or throw) never falls back to download and preserves isDirty', async () => {
  const fileHandles = new Map<string, NativeFileHandle>();
  const t = TRANSLATIONS['zh-TW'];
  const doc = makeDoc({
    filePath: 'C:\\docs\\notes.md',
    name: 'notes.md',
    content: '# Important Unsaved Work\n',
    isDirty: true,
  });

  let downloadCount = 0;
  const failingBridge: VelaDesktopBridge = {
    getInitialFiles: async () => [],
    saveFile: async () => ({ ok: false, error: 'disk full' }),
    saveAsFile: async () => ({ ok: false, canceled: false, error: 'unused' }),
    onOpenFile: () => () => {},
  };

  const failRes = await performSaveDocument({
    doc,
    bridge: failingBridge,
    fileHandles,
    triggerDownload: () => {
      downloadCount += 1;
    },
    t,
  });

  assert.equal(failRes.saved, false);
  assert.equal(failRes.canceled, false);
  assert.equal(failRes.updatedDoc, undefined);
  assert.equal(failRes.toast, t.toastSaveFailed('disk full'));
  assert.equal(downloadCount, 0);
  assert.equal(doc.isDirty, true);

  // Also test when bridge.saveFile rejects/throws
  const throwingBridge: VelaDesktopBridge = {
    ...failingBridge,
    saveFile: async () => {
      throw new Error('IPC channel closed');
    },
  };

  const throwRes = await performSaveDocument({
    doc,
    bridge: throwingBridge,
    fileHandles,
    triggerDownload: () => {
      downloadCount += 1;
    },
    t,
  });

  assert.equal(throwRes.saved, false);
  assert.equal(throwRes.canceled, false);
  assert.equal(throwRes.updatedDoc, undefined);
  assert.equal(throwRes.toast, t.toastSaveFailed('IPC channel closed'));
  assert.equal(downloadCount, 0);
});

test('Electron Save As catches bridge rejection and non-md rejection without clearing isDirty or downloading', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vela-saveas-fail-'));
  try {
    const ops = createFileOps();
    const fileHandles = new Map<string, NativeFileHandle>();
    const t = TRANSLATIONS.en;
    const doc = makeDoc({ name: 'draft.md', isDirty: true });
    let downloadCount = 0;

    // 1. Bridge throws
    const throwingBridge: VelaDesktopBridge = {
      getInitialFiles: async () => [],
      saveFile: async () => ({ ok: false }),
      saveAsFile: async () => {
        throw new Error('IPC timeout');
      },
      onOpenFile: () => () => {},
    };

    const throwRes = await performSaveAsDocument({
      doc,
      bridge: throwingBridge,
      fileHandles,
      triggerDownload: () => {
        downloadCount += 1;
      },
      t,
    });
    assert.equal(throwRes.saved, false);
    assert.equal(throwRes.canceled, false);
    assert.equal(throwRes.updatedDoc, undefined);
    assert.equal(throwRes.toast, t.toastSaveAsFailed('IPC timeout'));
    assert.equal(downloadCount, 0);

    // 2. Non-.md path rejected by Electron fileOps
    const badPath = path.join(dir, 'payload.html');
    const bridge: VelaDesktopBridge = {
      getInitialFiles: async () => [],
      saveFile: async (fp, content) => ops.handleSaveFile({ filePath: fp, content }),
      saveAsFile: async (req) =>
        ops.handleSaveAsFile(req, {
          showSaveDialog: async () => ({ canceled: false, filePath: badPath }),
        }),
      onOpenFile: () => () => {},
    };

    const nonMdRes = await performSaveAsDocument({
      doc,
      bridge,
      fileHandles,
      triggerDownload: () => {
        downloadCount += 1;
      },
      t,
    });
    assert.equal(nonMdRes.saved, false);
    assert.equal(nonMdRes.canceled, false);
    assert.equal(nonMdRes.updatedDoc, undefined);
    assert.match(nonMdRes.toast || '', /Save As failed:/);
    assert.equal(fs.existsSync(badPath), false);
    assert.equal(downloadCount, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Web Save As non-AbortError returns failure toast without falling back to download', async () => {
  const fileHandles = new Map<string, NativeFileHandle>();
  const doc = makeDoc({ name: 'notes.md', isDirty: true });
  const t = TRANSLATIONS['zh-TW'];
  let downloadCount = 0;

  const res = await performSaveAsDocument({
    doc,
    showSaveFilePicker: async () => {
      const err = new Error('Permission denied');
      err.name = 'NotAllowedError';
      throw err;
    },
    fileHandles,
    triggerDownload: () => {
      downloadCount += 1;
    },
    t,
  });

  assert.equal(res.saved, false);
  assert.equal(res.canceled, false);
  assert.equal(res.updatedDoc, undefined);
  assert.equal(res.toast, t.toastSaveAsFailed('Permission denied'));
  assert.equal(downloadCount, 0);
});

test('performSaveAsDocument sanitizes illegal filenames for picker and fallback download', async () => {
  assert.equal(sanitizeFileName('///'), 'untitled.md');
  assert.equal(sanitizeFileName('CON.md'), 'untitled.md');

  const fileHandles = new Map<string, NativeFileHandle>();
  const t = TRANSLATIONS.en;

  // Picker suggestedName sanitized
  let capturedSuggestedName: string | undefined;
  const mockHandle = createMockHandle('clean.md');
  await performSaveAsDocument({
    doc: makeDoc({ name: '///' }),
    showSaveFilePicker: async (opts) => {
      capturedSuggestedName = opts?.suggestedName;
      return mockHandle.handle;
    },
    fileHandles,
    t,
  });
  assert.equal(capturedSuggestedName, 'untitled.md');

  // Fallback download name sanitized
  const downloads: string[] = [];
  await performSaveAsDocument({
    doc: makeDoc({ name: 'CON.md' }),
    showSaveFilePicker: undefined,
    fileHandles,
    triggerDownload: (fileName) => {
      downloads.push(fileName);
    },
    t,
  });
  assert.deepEqual(downloads, ['untitled.md']);
});

test('applySavedDocumentUpdate deduplicates overwritten open tab (case-insensitive on Windows) and cleans handle', () => {
  const fileHandles = new Map<string, NativeFileHandle>();
  const handleA = createMockHandle('a.md').handle;
  const handleB = createMockHandle('target.md').handle;
  fileHandles.set('tab-a', handleA);
  fileHandles.set('tab-b', handleB);

  const tabA = makeDoc({
    id: 'tab-a',
    name: 'a.md',
    filePath: 'C:\\Docs\\a.md',
    content: '# From A\n',
    isDirty: true,
  });
  const tabB = makeDoc({
    id: 'tab-b',
    name: 'Target.MD',
    filePath: 'C:\\Docs\\Target.MD',
    content: '# Old Target\n',
    isDirty: false,
  });
  const tabC = makeDoc({
    id: 'tab-c',
    name: 'other.md',
    filePath: 'C:\\Docs\\other.md',
    content: '# Other\n',
    isDirty: false,
  });

  const updatedA: MarkdownDocument = {
    ...tabA,
    name: 'target.md',
    filePath: 'c:\\docs\\target.md',
    isDirty: false,
  };

  const nextDocs = applySavedDocumentUpdate(
    [tabA, tabB, tabC],
    updatedA,
    '# From A\n',
    fileHandles,
    true
  );

  assert.equal(nextDocs.length, 2);
  assert.deepEqual(
    nextDocs.map((d) => d.id),
    ['tab-a', 'tab-c']
  );
  assert.equal(nextDocs[0].filePath, 'c:\\docs\\target.md');
  assert.equal(nextDocs[0].isDirty, false);
  assert.equal(fileHandles.has('tab-b'), false);
  assert.equal(fileHandles.has('tab-a'), true);
});

test('applySavedDocumentUpdate preserves newer edits and isDirty when content changed during async save', () => {
  const savedContent = '# Version 1 (snapshot sent to disk)\n';
  const latestContent = '# Version 1 (snapshot sent to disk)\n+ typed while save dialog was open\n';

  const latestInState = makeDoc({
    id: 'tab-1',
    name: 'old.md',
    folder: 'old-dir',
    filePath: 'C:\\old-dir\\old.md',
    content: latestContent,
    sizeBytes: Buffer.byteLength(latestContent, 'utf8'),
    lastModified: '2026-12-02 08:50',
    isDirty: true,
  });

  const staleSaveResult: MarkdownDocument = {
    ...latestInState,
    name: 'new.md',
    folder: 'new-dir',
    filePath: 'C:\\new-dir\\new.md',
    content: savedContent,
    sizeBytes: Buffer.byteLength(savedContent, 'utf8'),
    lastModified: '2026-12-02 08:49',
    isSample: false,
    isDirty: false,
  };

  const nextDocs = applySavedDocumentUpdate([latestInState], staleSaveResult, savedContent);
  assert.equal(nextDocs.length, 1);
  // Newer edits must NOT be clobbered by stale save snapshot
  assert.equal(nextDocs[0].content, latestContent);
  assert.equal(nextDocs[0].sizeBytes, latestInState.sizeBytes);
  assert.equal(nextDocs[0].lastModified, latestInState.lastModified);
  assert.equal(nextDocs[0].isDirty, true);
  // Metadata from Save As MUST still be applied
  assert.equal(nextDocs[0].name, 'new.md');
  assert.equal(nextDocs[0].folder, 'new-dir');
  assert.equal(nextDocs[0].filePath, 'C:\\new-dir\\new.md');
});

test('frontend and Electron sanitizeFileName have identical behavior across all edge cases', () => {
  assert.equal(WEB_DEFAULT_FALLBACK_NAME, ELECTRON_DEFAULT_FALLBACK_NAME);
  assert.equal(sanitizeFileName, webSanitizeFileName);

  const testCases: Array<{ raw: unknown; fallback?: string; expected: string }> = [
    // Slashes and illegal Windows characters
    { raw: '///', expected: 'untitled.md' },
    { raw: '\\\\\\', expected: 'untitled.md' },
    { raw: '<>:"/\\|?*', expected: 'untitled.md' },
    { raw: 'bad:name*with?.md', expected: 'badnamewith.md' },
    { raw: 'ctrl\u0000\u001f\u007f.md', expected: 'ctrl.md' },
    // Dots, empty, whitespace, non-string
    { raw: '', expected: 'untitled.md' },
    { raw: '   ', expected: 'untitled.md' },
    { raw: '.', expected: 'untitled.md' },
    { raw: '..', expected: 'untitled.md' },
    { raw: '...', expected: 'untitled.md' },
    { raw: 'trailing-dots.md..  ', expected: 'trailing-dots.md' },
    { raw: null, expected: 'untitled.md' },
    { raw: undefined, expected: 'untitled.md' },
    { raw: 123, expected: 'untitled.md' },
    { raw: {}, expected: 'untitled.md' },
    // Windows reserved device names
    { raw: 'CON', expected: 'untitled.md' },
    { raw: 'con.md', expected: 'untitled.md' },
    { raw: 'CON .md', expected: 'untitled.md' },
    { raw: 'PRN.txt', expected: 'untitled.md' },
    { raw: 'AUX', expected: 'untitled.md' },
    { raw: 'NUL.markdown', expected: 'untitled.md' },
    { raw: 'COM1', expected: 'untitled.md' },
    { raw: 'com9.md', expected: 'untitled.md' },
    { raw: 'LPT1', expected: 'untitled.md' },
    { raw: 'lpt9.mdx', expected: 'untitled.md' },
    // Valid & Chinese / Unicode filenames
    { raw: 'README.md', expected: 'README.md' },
    { raw: '正常筆記.md', expected: '正常筆記.md' },
    { raw: '專案規劃:2026?.md', expected: '專案規劃2026.md' },
    { raw: '中文 檔名.markdown', expected: '中文 檔名.markdown' },
    // Custom fallback handling
    { raw: '///', fallback: 'custom.md', expected: 'custom.md' },
    { raw: 'CON.md', fallback: '  fallback.md  ', expected: 'fallback.md' },
    { raw: '///', fallback: '   ', expected: 'untitled.md' },
  ];

  for (const tc of testCases) {
    const webResult =
      tc.fallback === undefined
        ? webSanitizeFileName(tc.raw)
        : webSanitizeFileName(tc.raw, tc.fallback);
    const electronResult =
      tc.fallback === undefined
        ? electronSanitizeFileName(tc.raw)
        : electronSanitizeFileName(tc.raw, tc.fallback);

    assert.equal(
      webResult,
      tc.expected,
      `web sanitizeFileName(${JSON.stringify(tc.raw)}, ${JSON.stringify(tc.fallback)}) mismatch`
    );
    assert.equal(
      electronResult,
      tc.expected,
      `electron sanitizeFileName(${JSON.stringify(tc.raw)}, ${JSON.stringify(tc.fallback)}) mismatch`
    );
    assert.equal(
      webResult,
      electronResult,
      `parity mismatch for ${JSON.stringify(tc.raw)}`
    );
  }
});

test('frontend src/ files must not import any .cjs module (prevents Vite dev ESM SyntaxError)', () => {
  const srcRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
  const violations: string[] = [];

  function walk(dir: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry.name)) {
        const content = fs.readFileSync(fullPath, 'utf8');
        if (/(?:from|import)\s*\(?\s*['"][^'"]+\.cjs['"]/.test(content)) {
          violations.push(path.relative(srcRoot, fullPath));
        }
      }
    }
  }

  walk(srcRoot);
  assert.deepEqual(violations, [], `Found .cjs imports in src/: ${violations.join(', ')}`);
});
