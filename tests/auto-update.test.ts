import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { TRANSLATIONS } from '../src/i18n/translations.ts';
import type { MarkdownDocument, NativeFileHandle } from '../src/types/document.ts';
import {
  canCloseProgressWindow,
  clampProgress,
  classifyUpdateError,
  computeDownloadProgress,
  formatBytes,
  isUpdateInProgress,
  isValidUpdateEndpoint,
  pickUpdateInfo,
} from '../src/utils/updateCheck.ts';
import {
  autoSaveAllBeforeUpdate,
  mergeRecoveredDrafts,
  needsDraftRecovery,
  type RecoveryDraft,
} from '../src/utils/updateAutoSave.ts';

function makeDoc(overrides: Partial<MarkdownDocument> = {}): MarkdownDocument {
  return {
    id: overrides.id ?? 'doc-1',
    name: overrides.name ?? 'notes.md',
    folder: overrides.folder ?? 'local',
    content: overrides.content ?? '# Hello\nWorld',
    sizeBytes: overrides.sizeBytes ?? 13,
    lastModified: overrides.lastModified ?? '2026-12-15 10:00',
    ...overrides,
  };
}

test('updateCheck: progress clamping, download percentage mapping, and stage guards', () => {
  assert.equal(clampProgress(-5), 0);
  assert.equal(clampProgress(42.6), 43);
  assert.equal(clampProgress(150), 100);
  assert.equal(clampProgress(Number.NaN), 0);

  // Download phase maps 0..100% of bytes onto 0..85% of overall progress
  assert.equal(computeDownloadProgress(0, 1000), 0);
  assert.equal(computeDownloadProgress(500, 1000), 43);
  assert.equal(computeDownloadProgress(1000, 1000), 85);
  // Unknown content-length caps safely below 85%
  assert.equal(computeDownloadProgress(50 * 1024 * 1024, undefined), 80);

  assert.equal(isUpdateInProgress('downloading'), true);
  assert.equal(isUpdateInProgress('verifying'), true);
  assert.equal(isUpdateInProgress('saving'), true);
  assert.equal(isUpdateInProgress('applying'), true);
  assert.equal(isUpdateInProgress('restarting'), true);
  assert.equal(isUpdateInProgress('available'), false);
  assert.equal(isUpdateInProgress('error'), false);

  assert.equal(canCloseProgressWindow('saving'), false);
  assert.equal(canCloseProgressWindow('applying'), false);
  assert.equal(canCloseProgressWindow('restarting'), false);
  assert.equal(canCloseProgressWindow('error'), true);
  assert.equal(canCloseProgressWindow('completed'), true);
});

test('updateCheck: error classification covers offline, timeout, manifest, signature, checksum, save, and apply', () => {
  assert.equal(classifyUpdateError(new Error('anything'), false), 'offline');
  assert.equal(classifyUpdateError(new Error('manifest signature verification failed'), true), 'signature-invalid');
  assert.equal(classifyUpdateError(new Error('manifest signature error: signature is missing'), true), 'signature-invalid');
  assert.equal(classifyUpdateError(new Error('SHA-256 checksum mismatch'), true), 'checksum-mismatch');
  assert.equal(classifyUpdateError(new Error('request timed out'), true), 'timeout');
  assert.equal(classifyUpdateError(new Error('ECONNREFUSED'), true), 'offline');
  assert.equal(classifyUpdateError(new Error('invalid manifest JSON'), true), 'invalid-manifest');
  assert.equal(classifyUpdateError(new Error('write failed: disk full'), true), 'save-failed');
  assert.equal(classifyUpdateError(new Error('failed to replace binary'), true), 'apply-failed');
  assert.equal(classifyUpdateError(new Error('mystery'), true, 'download-failed'), 'download-failed');
});

test('updateCheck: endpoint validation enforces https remotely and loopback-only http', () => {
  assert.equal(
    isValidUpdateEndpoint('https://github.com/dinochi308/Vela/releases/latest/download/update-manifest.json'),
    true
  );
  assert.equal(isValidUpdateEndpoint('http://127.0.0.1:8787/manifest.json'), true);
  assert.equal(isValidUpdateEndpoint('http://localhost:8787/manifest.json'), true);
  assert.equal(isValidUpdateEndpoint('http://example.com/manifest.json'), false);
  assert.equal(isValidUpdateEndpoint('file:///C:/Windows/cmd.exe'), false);
  assert.equal(isValidUpdateEndpoint('javascript:alert(1)'), false);
  assert.equal(isValidUpdateEndpoint('https://user:pass@example.com/m.json'), false);
  assert.equal(isValidUpdateEndpoint(''), false);

  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2.0 KB');
  assert.equal(formatBytes(3.5 * 1024 * 1024), '3.5 MB');
});

test('updateCheck: pickUpdateInfo preserves url, sha256, notes, pubDate, and signature', () => {
  const info = pickUpdateInfo({
    version: '2.2.0',
    notes: 'New updater',
    url: 'https://example.com/vela.exe',
    sha256: 'a'.repeat(64),
    pubDate: '2026-12-15T00:00:00Z',
    signature: 'f'.repeat(128),
  });
  assert.deepEqual(info, {
    version: '2.2.0',
    notes: 'New updater',
    url: 'https://example.com/vela.exe',
    sha256: 'a'.repeat(64),
    pubDate: '2026-12-15T00:00:00Z',
    signature: 'f'.repeat(128),
  });
});

test('autoSaveAllBeforeUpdate: saves dirty backed files and snapshots untitled tabs', async () => {
  const saved: Array<{ path: string; content: string }> = [];
  let persistedDrafts: readonly RecoveryDraft[] = [];
  let flushed = false;

  const docs: MarkdownDocument[] = [
    makeDoc({
      id: 'backed-dirty',
      name: 'report.md',
      filePath: 'C:\\Docs\\report.md',
      content: '# Updated report',
      isDirty: true,
    }),
    makeDoc({
      id: 'backed-clean',
      name: 'clean.md',
      filePath: 'C:\\Docs\\clean.md',
      content: '# Clean',
      isDirty: false,
    }),
    makeDoc({
      id: 'untitled-1',
      name: 'untitled-1.md',
      displayName: 'Scratchpad',
      content: '# Unsaved untitled work',
      isDirty: true,
    }),
    makeDoc({
      id: 'sample-clean',
      name: 'welcome.md',
      content: '# Sample',
      isSample: true,
      isDirty: false,
    }),
  ];

  const result = await autoSaveAllBeforeUpdate({
    documents: docs,
    saveFile: async (filePath, content) => {
      saved.push({ path: filePath, content });
      return { ok: true };
    },
    persistDrafts: async (drafts) => {
      persistedDrafts = drafts;
      return { ok: true };
    },
    flushTabStorage: () => {
      flushed = true;
    },
  });

  assert.equal(result.ok, true);
  assert.deepEqual(saved, [{ path: 'C:\\Docs\\report.md', content: '# Updated report' }]);
  assert.deepEqual(result.savedFiles, ['C:\\Docs\\report.md']);
  assert.deepEqual(result.savedDocIds, ['backed-dirty']);
  assert.equal(result.savedDraftCount, 1);
  assert.equal(persistedDrafts.length, 1);
  assert.equal(persistedDrafts[0].id, 'untitled-1');
  assert.equal(persistedDrafts[0].displayName, 'Scratchpad');
  assert.equal(persistedDrafts[0].content, '# Unsaved untitled work');
  assert.equal(flushed, true);
});

test('autoSaveAllBeforeUpdate: aborts immediately if saving any backed file fails', async () => {
  let draftsCalled = false;

  const docs: MarkdownDocument[] = [
    makeDoc({
      id: 'doc-fail',
      name: 'locked.md',
      filePath: 'C:\\Docs\\locked.md',
      content: '# Important edit',
      isDirty: true,
    }),
    makeDoc({
      id: 'untitled-1',
      name: 'untitled-1.md',
      content: '# Draft',
      isDirty: true,
    }),
  ];

  const result = await autoSaveAllBeforeUpdate({
    documents: docs,
    saveFile: async () => ({ ok: false, error: 'Permission denied' }),
    persistDrafts: async () => {
      draftsCalled = true;
      return { ok: true };
    },
  });

  assert.equal(result.ok, false);
  assert.equal(result.failedTabName, 'locked.md');
  assert.equal(result.error, 'Permission denied');
  assert.equal(draftsCalled, false);
});

test('autoSaveAllBeforeUpdate: aborts immediately if persisting untitled drafts fails', async () => {
  const docs: MarkdownDocument[] = [
    makeDoc({
      id: 'untitled-2',
      name: 'untitled-2.md',
      content: '# Cannot lose this',
      isDirty: true,
    }),
  ];

  const result = await autoSaveAllBeforeUpdate({
    documents: docs,
    persistDrafts: async () => ({ ok: false, error: 'Disk full' }),
  });

  assert.equal(result.ok, false);
  assert.equal(result.failedTabName, 'untitled-2.md');
  assert.equal(result.error, 'Disk full');
});

test('autoSaveAllBeforeUpdate: supports web NativeFileHandle saves', async () => {
  let written = '';
  let closed = false;
  const handle: NativeFileHandle = {
    name: 'web-note.md',
    getFile: async () => new File([], 'web-note.md'),
    createWritable: async () => ({
      write: async (data: string) => {
        written = data;
      },
      close: async () => {
        closed = true;
      },
    }),
  };

  const docs = [makeDoc({ id: 'web-1', name: 'web-note.md', content: '# Web edit', isDirty: true })];
  const handles = new Map<string, NativeFileHandle>([['web-1', handle]]);

  const result = await autoSaveAllBeforeUpdate({
    documents: docs,
    fileHandles: handles,
    persistDrafts: async () => ({ ok: true }),
  });

  assert.equal(result.ok, true);
  assert.equal(written, '# Web edit');
  assert.equal(closed, true);
  assert.deepEqual(result.savedDocIds, ['web-1']);
});

test('mergeRecoveredDrafts: restores untitled tabs after restart without duplicating', () => {
  const existing: MarkdownDocument[] = [
    makeDoc({ id: 'opened-1', name: 'readme.md', filePath: 'C:\\readme.md', content: '# Read' }),
    makeDoc({ id: 'untitled-1', name: 'untitled-1.md', content: '# Old copy', isDirty: false }),
  ];

  const drafts: RecoveryDraft[] = [
    {
      id: 'untitled-1',
      name: 'untitled-1.md',
      content: '# Newer recovered copy',
      lastModified: '2026-12-15 10:05',
      isDirty: true,
    },
    {
      id: 'untitled-2',
      name: 'untitled-2.md',
      displayName: 'Ideas',
      content: '# Fresh draft',
      lastModified: '2026-12-15 10:06',
      isDirty: true,
    },
  ];

  const merged = mergeRecoveredDrafts(existing, drafts);
  assert.equal(merged.recoveredCount, 2);
  assert.equal(merged.documents.length, 3);
  assert.equal(merged.documents[1].content, '# Newer recovered copy');
  assert.equal(merged.documents[1].isDirty, true);
  assert.equal(merged.documents[2].id, 'untitled-2');
  assert.equal(merged.documents[2].displayName, 'Ideas');
  assert.equal(merged.documents[2].content, '# Fresh draft');
  assert.equal(merged.documents[2].isDirty, true);

  assert.equal(needsDraftRecovery(makeDoc({ isSample: true, isDirty: false })), false);
  assert.equal(needsDraftRecovery(makeDoc({ isSample: true, isDirty: true })), true);
  assert.equal(needsDraftRecovery(makeDoc({ filePath: 'C:\\a.md', isDirty: true })), false);
});

test('i18n: both zh-TW and en provide all auto-update progress and error strings', () => {
  for (const locale of ['zh-TW', 'en'] as const) {
    const t = TRANSLATIONS[locale];
    assert.ok(t.updateWindowTitle.length > 0);
    assert.ok(t.updateStageDownloading.length > 0);
    assert.ok(t.updateStageVerifying.length > 0);
    assert.ok(t.updateStageSaving.length > 0);
    assert.ok(t.updateStageApplying.length > 0);
    assert.ok(t.updateStageRestarting.length > 0);
    assert.ok(t.updateStageCompleted.length > 0);
    assert.ok(t.updateErrorOffline.length > 0);
    assert.ok(t.updateErrorTimeout.length > 0);
    assert.ok(t.updateErrorInvalidManifest.length > 0);
    assert.ok(t.updateErrorSignature.length > 0);
    assert.ok(t.updateCancel.length > 0);
    assert.ok(t.updateErrorDownload.length > 0);
    assert.ok(t.updateErrorChecksum.length > 0);
    assert.ok(t.updateErrorSave('disk full').includes('disk full'));
    assert.ok(t.updateErrorApply('locked').includes('locked'));
    assert.ok(t.updateRecoveredDrafts(2).includes('2'));
  }
});

test('English UI anti-overflow safeguards are present in settings, replace modal, and table menu', () => {
  const root = path.resolve(process.cwd());
  const topBar = fs.readFileSync(path.join(root, 'src/components/TopBar.tsx'), 'utf8');
  const replaceModal = fs.readFileSync(path.join(root, 'src/components/ReplaceModal.tsx'), 'utf8');
  const editableTable = fs.readFileSync(path.join(root, 'src/components/EditableTable.tsx'), 'utf8');

  assert.ok(topBar.includes('w-80 max-w-[calc(100vw-1rem)]'), 'Settings popover widened for English labels');
  assert.ok(topBar.includes('flex-shrink-0 whitespace-nowrap'), 'Update action buttons prevent wrapping');
  assert.ok(replaceModal.includes('w-24 flex-shrink-0'), 'Replace modal labels widened for English');
  assert.ok(editableTable.includes('min-w-[168px]'), 'Table context menu widened for English');
});
