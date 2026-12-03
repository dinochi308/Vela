import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { TRANSLATIONS } from '../src/i18n/translations.ts';
import type { MarkdownDocument, NativeFileHandle } from '../src/types/document.ts';
import {
  applySavedDocumentUpdate,
  performSaveAsDocument,
  performSaveDocument,
} from '../src/utils/fileSave.ts';
import {
  readStorageWithMigration,
  STORAGE_KEYS,
  type StorageLike,
} from '../src/utils/storageMigration.ts';
import {
  applyTabRename,
  applyTabRenameToDocument,
  beginTabRenameGuard,
  consumeTabRenameBlurCommit,
  createTabRenameGuard,
  extractBaseName,
  getDefaultTabName,
  getTabDisplayName,
  getTabTooltip,
  isTabRenameInputTarget,
  markTabRenameHandled,
  MAX_TAB_DISPLAY_NAME_LENGTH,
  normalizeTabDisplayName,
  resolveTabRenameKeyAction,
  shouldIgnoreTabRenameKeyDown,
  TAB_RENAME_INPUT_SELECTOR,
} from '../src/utils/tabRename.ts';

function makeDoc(overrides: Partial<MarkdownDocument> = {}): MarkdownDocument {
  return {
    id: 'doc-1',
    name: 'architecture.md',
    folder: 'docs',
    content: '# Architecture\n\nDetails.\n',
    sizeBytes: 26,
    lastModified: '2026-12-02 10:00',
    filePath: 'C:\\Users\\vela\\docs\\architecture.md',
    isSample: false,
    isDirty: false,
    ...overrides,
  };
}

test('normal rename updates only displayName and never modifies name, filePath, content, or isDirty', () => {
  const cleanDoc = makeDoc({ isDirty: false });
  const otherDoc = makeDoc({
    id: 'doc-2',
    name: 'notes.md',
    filePath: '/home/vela/notes.md',
    isDirty: true,
  });

  const renamedList = applyTabRename([cleanDoc, otherDoc], 'doc-1', '  系統架構圖  ');
  assert.notEqual(renamedList, undefined);
  assert.equal(renamedList.length, 2);

  const renamed = renamedList[0];
  assert.equal(renamed.displayName, '系統架構圖');
  assert.equal(getTabDisplayName(renamed), '系統架構圖');

  // Original file metadata, content, and dirty state must remain untouched
  assert.equal(renamed.name, 'architecture.md');
  assert.equal(renamed.filePath, 'C:\\Users\\vela\\docs\\architecture.md');
  assert.equal(renamed.folder, 'docs');
  assert.equal(renamed.content, cleanDoc.content);
  assert.equal(renamed.sizeBytes, cleanDoc.sizeBytes);
  assert.equal(renamed.lastModified, cleanDoc.lastModified);
  assert.equal(renamed.isDirty, false);

  // Unrelated tab keeps exact reference
  assert.equal(renamedList[1], otherDoc);

  // Renaming an already-dirty document preserves isDirty: true without altering it
  const dirtyRenamed = applyTabRenameToDocument(otherDoc, 'Sprint Notes');
  assert.equal(dirtyRenamed.displayName, 'Sprint Notes');
  assert.equal(dirtyRenamed.isDirty, true);
  assert.equal(dirtyRenamed.filePath, '/home/vela/notes.md');

  // No-op rename returns the exact same reference
  assert.equal(applyTabRenameToDocument(renamed, '系統架構圖'), renamed);
  assert.equal(applyTabRename(renamedList, 'non-existent-id', 'Ignored'), renamedList);
});

test('blank, whitespace-only, control-char-only, or original-basename input restores original filename', () => {
  const winDoc = makeDoc({
    name: 'spec.md',
    filePath: 'C:\\Workspace\\project\\spec.md',
    displayName: 'Custom Spec',
  });
  const posixDoc = makeDoc({
    id: 'doc-posix',
    name: 'roadmap.md',
    filePath: '/srv/docs/roadmap.md',
    displayName: 'Q4 Roadmap',
  });

  for (const blankInput of ['', '   ', '\t\r\n  ', '\x00\x07\x1b\x7f']) {
    const revertedWin = applyTabRenameToDocument(winDoc, blankInput);
    assert.equal(revertedWin.displayName, undefined);
    assert.equal(getTabDisplayName(revertedWin), 'spec.md');
    assert.equal(revertedWin.filePath, winDoc.filePath);
    assert.equal(revertedWin.isDirty, false);

    const revertedPosix = applyTabRenameToDocument(posixDoc, blankInput);
    assert.equal(revertedPosix.displayName, undefined);
    assert.equal(getTabDisplayName(revertedPosix), 'roadmap.md');
  }

  // Typing the exact original basename also clears displayName cleanly
  const revertedExplicit = applyTabRenameToDocument(winDoc, '  spec.md  ');
  assert.equal(revertedExplicit.displayName, undefined);
  assert.equal(getTabDisplayName(revertedExplicit), 'spec.md');

  // Re-reverting an already-default doc is a reference-preserving no-op
  assert.equal(applyTabRenameToDocument(revertedExplicit, '   '), revertedExplicit);
});

test('normalizeTabDisplayName strips control characters, replaces line breaks/tabs, and trims cleanly', () => {
  assert.equal(normalizeTabDisplayName('  Hello\r\nWorld  '), 'Hello World');
  assert.equal(normalizeTabDisplayName('Line1\n\nLine2\tTabbed'), 'Line1 Line2 Tabbed');
  assert.equal(normalizeTabDisplayName('Clean\x00\x08\x1f\x7fName'), 'CleanName');
  assert.equal(normalizeTabDisplayName('Para\u2028Break\u2029End'), 'Para Break End');
  assert.equal(normalizeTabDisplayName('  設計文件 (v2)  '), '設計文件 (v2)');
  assert.equal(normalizeTabDisplayName('   \r\n\t\x00   '), '');

  assert.equal(extractBaseName('C:\\Users\\me\\docs\\report.md'), 'report.md');
  assert.equal(extractBaseName('/home/me/docs/report.md'), 'report.md');
  assert.equal(extractBaseName('/home/me/docs/report.md///'), 'report.md');
  assert.equal(extractBaseName('untitled-1.md'), 'untitled-1.md');
  assert.equal(extractBaseName('   '), '');
});

test('untitled new-tab documents can be renamed and reverted to their default untitled basename', () => {
  const untitledDoc = makeDoc({
    id: 'untitled-100',
    name: 'untitled-1.md',
    folder: 'local',
    filePath: undefined,
    isDirty: undefined,
  });

  assert.equal(getDefaultTabName(untitledDoc), 'untitled-1.md');
  assert.equal(getTabDisplayName(untitledDoc), 'untitled-1.md');

  const renamed = applyTabRenameToDocument(untitledDoc, '會議紀錄');
  assert.equal(renamed.displayName, '會議紀錄');
  assert.equal(renamed.name, 'untitled-1.md');
  assert.equal(renamed.filePath, undefined);
  assert.equal(renamed.isDirty, undefined);
  assert.equal(getTabDisplayName(renamed), '會議紀錄');

  const reverted = applyTabRenameToDocument(renamed, '   ');
  assert.equal(reverted.displayName, undefined);
  assert.equal(getTabDisplayName(reverted), 'untitled-1.md');
});

test('Save and Save As still use original doc.name and doc.filePath rather than tab displayName', async () => {
  const renamedDoc = applyTabRenameToDocument(
    makeDoc({
      name: 'original.md',
      filePath: 'C:\\docs\\original.md',
      content: '# Body',
      isDirty: true,
    }),
    'My Custom Alias'
  );

  let savedPath = '';
  let saveAsDefaultName = '';
  let saveAsCurrentPath = '';

  const bridge = {
    getInitialFiles: async () => [],
    onOpenFile: () => () => {},
    saveFile: async (filePath: string) => {
      savedPath = filePath;
      return { ok: true };
    },
    saveAsFile: async (payload: {
      readonly content: string;
      readonly defaultName?: string;
      readonly currentFilePath?: string;
    }) => {
      saveAsDefaultName = payload.defaultName ?? '';
      saveAsCurrentPath = payload.currentFilePath ?? '';
      return { ok: false, canceled: true };
    },
  };

  const saveRes = await performSaveDocument({
    doc: renamedDoc,
    bridge,
    fileHandles: new Map(),
    t: TRANSLATIONS.en,
  });
  assert.equal(saveRes.saved, true);
  assert.equal(savedPath, 'C:\\docs\\original.md');
  assert.equal(saveRes.updatedDoc?.name, 'original.md');

  const saveAsRes = await performSaveAsDocument({
    doc: renamedDoc,
    bridge,
    fileHandles: new Map(),
    t: TRANSLATIONS.en,
  });
  assert.equal(saveAsRes.canceled, true);
  assert.equal(saveAsDefaultName, 'original.md');
  assert.equal(saveAsCurrentPath, 'C:\\docs\\original.md');
});

test('IME composition guard ignores Enter and Escape during composition and resolves normally afterward', () => {
  // Active composition via ref
  assert.equal(shouldIgnoreTabRenameKeyDown(true, { isComposing: false, keyCode: 13 }), true);
  assert.equal(
    resolveTabRenameKeyAction(true, { key: 'Enter', isComposing: false, keyCode: 13 }),
    'ignore'
  );
  assert.equal(
    resolveTabRenameKeyAction(true, { key: 'Escape', isComposing: false, keyCode: 27 }),
    'ignore'
  );

  // Active composition via nativeEvent.isComposing
  assert.equal(
    resolveTabRenameKeyAction(false, { key: 'Enter', isComposing: true, keyCode: 13 }),
    'ignore'
  );
  assert.equal(
    resolveTabRenameKeyAction(false, { key: 'Escape', isComposing: true, keyCode: 27 }),
    'ignore'
  );

  // Active composition via legacy keyCode 229 fallback
  assert.equal(
    resolveTabRenameKeyAction(false, { key: 'Enter', isComposing: false, keyCode: 229 }),
    'ignore'
  );

  // Normal Enter commits, Escape cancels, other keys ignore
  assert.equal(
    resolveTabRenameKeyAction(false, { key: 'Enter', isComposing: false, keyCode: 13 }),
    'commit'
  );
  assert.equal(
    resolveTabRenameKeyAction(false, { key: 'Escape', isComposing: false, keyCode: 27 }),
    'cancel'
  );
  assert.equal(
    resolveTabRenameKeyAction(false, { key: 'a', isComposing: false, keyCode: 65 }),
    'ignore'
  );
});

test('TabBar preserves real filePath in tooltip and wires IME, drag, close, middle-click, and focus guards', () => {
  const renamedDoc = makeDoc({
    id: 'doc-renamed',
    name: 'quarterly.md',
    displayName: 'Q4 摘要',
    filePath: 'C:\\Reports\\quarterly.md',
  });
  const plainDoc = makeDoc({
    id: 'doc-plain',
    name: 'notes.md',
    filePath: undefined,
  });

  const renamedTooltip = getTabTooltip(renamedDoc, TRANSLATIONS['zh-TW'].renameTabHint);
  assert.ok(renamedTooltip.includes('Q4 摘要'));
  assert.ok(renamedTooltip.includes('C:\\Reports\\quarterly.md'));
  assert.ok(renamedTooltip.includes(TRANSLATIONS['zh-TW'].renameTabHint));

  const plainTooltip = getTabTooltip(plainDoc, TRANSLATIONS.en.renameTabHint);
  assert.equal(plainTooltip, `notes.md · ${TRANSLATIONS.en.renameTabHint}`);

  // Structural guards in TabBar.tsx
  const tabBarSrc = fs
    .readFileSync(path.resolve('src/components/TabBar.tsx'), 'utf8')
    .replace(/\r\n/g, '\n');

  assert.ok(tabBarSrc.includes('getTabDisplayName(doc)'));
  assert.ok(tabBarSrc.includes('getTabTooltip(doc, t.renameTabHint)'));
  assert.ok(tabBarSrc.includes('onCompositionStart'));
  assert.ok(tabBarSrc.includes('onCompositionEnd'));
  assert.ok(tabBarSrc.includes('isComposing: e.nativeEvent.isComposing'));
  assert.ok(tabBarSrc.includes('el.focus()'));
  assert.ok(tabBarSrc.includes('el.select()'));
  assert.ok(tabBarSrc.includes('draggable: !isEditing'), 'tabs are draggable except while renaming');
  assert.ok(tabBarSrc.includes('if (isEditing) {\n        e.preventDefault();\n        return;\n      }'), 'drag start is blocked while a rename input is open');
  // Tauri v2's native drag-drop handler (dragDropEnabled: true, the default)
  // swallows dragstart in WebView2, so internal tab dragging never fires.
  // It must stay off; OS file drops are handled by the HTML5 drop handler in
  // App.tsx (files are read via file.text(), no native path needed).
  const tauriConf = JSON.parse(
    fs.readFileSync(path.resolve('src-tauri/tauri.conf.json'), 'utf8')
  ) as { app: { windows: Array<{ label: string; dragDropEnabled?: boolean }> } };
  const mainWindow = tauriConf.app.windows.find((w) => w.label === 'main');
  assert.ok(mainWindow, 'tauri.conf.json defines the main window');
  assert.equal(
    mainWindow.dragDropEnabled,
    false,
    'dragDropEnabled must be false so HTML5 dragstart fires in WebView2'
  );
  assert.ok(tabBarSrc.includes('draggable={false}'));
  assert.ok(tabBarSrc.includes('onDragStart'));
  assert.ok(tabBarSrc.includes('onAuxClick'));
  assert.ok(tabBarSrc.includes('onDoubleClick={(e) => e.stopPropagation()}'));
  assert.ok(tabBarSrc.includes('aria-label={`${t.closeTabPrefix} ${displayName}`}'));

  // Focus/select effect must depend only on [editingTabId] so external updates never clobber draft
  const focusEffectMatch = tabBarSrc.match(
    /useEffect\(\(\) => \{\s*if \(!editingTabId\) return;[\s\S]*?el\.select\(\);\s*\}, \[([^\]]*)\]\);/
  );
  assert.ok(focusEffectMatch, 'Focus/select useEffect must exist in TabBar.tsx');
  assert.equal(focusEffectMatch[1].trim(), 'editingTabId');

  // Closing the edited tab cleanly exits edit mode
  assert.ok(
    tabBarSrc.includes('!documents.some((doc) => doc.id === editingTabId)'),
    'TabBar must exit edit mode cleanly when the edited tab is closed'
  );

  // StatusBar still displays real filePath
  const statusBarSrc = fs
    .readFileSync(path.resolve('src/components/StatusBar.tsx'), 'utf8')
    .replace(/\r\n/g, '\n');
  assert.ok(statusBarSrc.includes('activeDocument.filePath || activeDocument.name'));
});

test('i18n translations include non-empty zh-TW and en strings for tab rename', () => {
  for (const locale of ['zh-TW', 'en'] as const) {
    const t = TRANSLATIONS[locale];
    assert.ok(t.renameTabHint.trim().length > 0);
    assert.ok(t.renameTabInputLabel.trim().length > 0);
  }
});

test('Esc followed by blur does not commit the draft', () => {
  const guard = createTabRenameGuard();
  const commits: Array<{ id: string; value: string }> = [];

  beginTabRenameGuard(guard);

  const action = resolveTabRenameKeyAction(guard.isComposing, {
    key: 'Escape',
    isComposing: false,
    keyCode: 27,
  });
  assert.equal(action, 'cancel');
  markTabRenameHandled(guard);

  // Immediately following blur must be ignored
  if (consumeTabRenameBlurCommit(guard)) {
    commits.push({ id: 'doc-1', value: 'Half-typed draft' });
  }
  assert.deepEqual(commits, []);

  // Starting a fresh edit session allows normal blur commit again
  beginTabRenameGuard(guard);
  if (consumeTabRenameBlurCommit(guard)) {
    commits.push({ id: 'doc-1', value: 'Committed on blur' });
  }
  assert.deepEqual(commits, [{ id: 'doc-1', value: 'Committed on blur' }]);
});

test('Enter followed by blur commits exactly once without duplicate submission', () => {
  const guard = createTabRenameGuard();
  const commits: Array<{ id: string; value: string }> = [];

  beginTabRenameGuard(guard);

  const action = resolveTabRenameKeyAction(guard.isComposing, {
    key: 'Enter',
    isComposing: false,
    keyCode: 13,
  });
  assert.equal(action, 'commit');
  markTabRenameHandled(guard);
  commits.push({ id: 'doc-1', value: 'Final Name' });

  // Immediately following blur must not commit a second time
  if (consumeTabRenameBlurCommit(guard)) {
    commits.push({ id: 'doc-1', value: 'Final Name' });
  }

  assert.equal(commits.length, 1);
  assert.deepEqual(commits, [{ id: 'doc-1', value: 'Final Name' }]);
});

test('legacy localStorage tabs without displayName field load and display cleanly', () => {
  const legacyTabs = [
    {
      id: 'legacy-1',
      name: 'README.md',
      folder: 'workspace',
      content: '# Legacy Doc',
      sizeBytes: 12,
      lastModified: '2026-11-01 09:00',
      filePath: 'C:\\Projects\\vela\\README.md',
      isSample: false,
      isDirty: false,
    },
    {
      id: 'legacy-2',
      name: 'untitled-1.md',
      folder: 'local',
      content: '# Draft',
      sizeBytes: 7,
      lastModified: '2026-11-01 09:05',
      isSample: false,
    },
  ];

  const store = new Map<string, string>([
    [STORAGE_KEYS.tabs.legacyKey, JSON.stringify(legacyTabs)],
  ]);
  const storage: StorageLike = {
    getItem: (key) => (store.has(key) ? store.get(key)! : null),
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
  };

  const raw = readStorageWithMigration(
    STORAGE_KEYS.tabs.key,
    STORAGE_KEYS.tabs.legacyKey,
    storage
  );
  assert.ok(raw);

  const loaded = JSON.parse(raw) as MarkdownDocument[];
  assert.equal(loaded.length, 2);
  assert.equal(loaded[0].displayName, undefined);
  assert.equal(loaded[1].displayName, undefined);
  assert.equal(getTabDisplayName(loaded[0]), 'README.md');
  assert.equal(getTabDisplayName(loaded[1]), 'untitled-1.md');
  assert.ok(getTabTooltip(loaded[0], TRANSLATIONS.en.renameTabHint).includes('README.md'));

  // Loaded legacy docs can be renamed and reverted cleanly
  const renamed = applyTabRename(loaded, 'legacy-1', 'Project Overview');
  assert.equal(getTabDisplayName(renamed[0]), 'Project Overview');
  assert.equal(renamed[0].name, 'README.md');
});

test('Ctrl+K, Ctrl+F, Ctrl+S, and Ctrl+O inside tab rename input are ignored by global shortcuts without stealing focus or committing', () => {
  const renameInputTarget = {
    closest: (selector: string) => (selector === TAB_RENAME_INPUT_SELECTOR ? renameInputTarget : null),
  } as unknown as EventTarget;
  const nestedTarget = {
    closest: (selector: string) => (selector === TAB_RENAME_INPUT_SELECTOR ? renameInputTarget : null),
  } as unknown as EventTarget;
  const editorTarget = {
    closest: () => null,
  } as unknown as EventTarget;

  assert.equal(isTabRenameInputTarget(renameInputTarget), true);
  assert.equal(isTabRenameInputTarget(nestedTarget), true);
  assert.equal(isTabRenameInputTarget(editorTarget), false);
  assert.equal(isTabRenameInputTarget(null), false);

  // Simulate global shortcut dispatch while focus is inside the rename input
  let globalShortcutTriggered = 0;
  let renameCommitted = 0;

  for (const key of ['k', 'f', 's', 'o']) {
    const skippedByGlobalGuard = isTabRenameInputTarget(renameInputTarget);
    assert.equal(skippedByGlobalGuard, true);
    if (!skippedByGlobalGuard) {
      globalShortcutTriggered += 1;
    }

    const inputAction = resolveTabRenameKeyAction(false, { key, isComposing: false });
    assert.equal(inputAction, 'ignore');
    if (inputAction === 'commit') {
      renameCommitted += 1;
    }
  }

  assert.equal(globalShortcutTriggered, 0);
  assert.equal(renameCommitted, 0);

  // Structural guards: TabBar marks input and App guards global keydown before shortcuts
  const tabBarSrc = fs
    .readFileSync(path.resolve('src/components/TabBar.tsx'), 'utf8')
    .replace(/\r\n/g, '\n');
  assert.ok(
    tabBarSrc.includes('data-tab-rename-input'),
    'TabBar rename input must carry data-tab-rename-input attribute'
  );

  const appSrc = fs
    .readFileSync(path.resolve('src/App.tsx'), 'utf8')
    .replace(/\r\n/g, '\n');
  const guardIdx = appSrc.indexOf('if (isTabRenameInputTarget(e.target)) return;');
  const shortcutIdx = appSrc.indexOf("if (key === 'k')");
  assert.ok(guardIdx > 0, 'App.tsx must guard global keydown with isTabRenameInputTarget');
  assert.ok(
    guardIdx < shortcutIdx,
    'isTabRenameInputTarget guard must run before Ctrl+K/F/S/O shortcut dispatch'
  );
});

test('clicking close button while editing cancels rename without committing and closes the tab', () => {
  const guard = createTabRenameGuard();
  let editingTabId: string | null = 'doc-1';
  const renamed: Array<{ id: string; value: string }> = [];
  const closed: string[] = [];

  beginTabRenameGuard(guard);

  // 1. mousedown on close button calls preventDefault() so input does not blur prematurely
  let defaultPrevented = false;
  let propagationStopped = false;
  const onCloseMouseDown = (e: { preventDefault: () => void; stopPropagation: () => void }) => {
    e.preventDefault();
    e.stopPropagation();
  };
  onCloseMouseDown({
    preventDefault: () => {
      defaultPrevented = true;
    },
    stopPropagation: () => {
      propagationStopped = true;
    },
  });
  assert.equal(defaultPrevented, true);
  assert.equal(propagationStopped, true);

  // 2. click on close button cancels rename and closes the tab
  const handleCloseTab = (id: string) => {
    if (editingTabId === id) {
      markTabRenameHandled(guard);
      editingTabId = null;
    }
    closed.push(id);
  };
  handleCloseTab('doc-1');

  // 3. even if blur fires on unmount, draft must not be committed
  if (consumeTabRenameBlurCommit(guard)) {
    renamed.push({ id: 'doc-1', value: 'Unsaved Draft' });
  }

  assert.equal(editingTabId, null);
  assert.deepEqual(renamed, []);
  assert.deepEqual(closed, ['doc-1']);

  // Structural guard (v5 unified tabs): every close button in TabBar.tsx calls
  // e.preventDefault() on mouseDown before handleCloseTab — design unified the
  // per-theme tab branches into one, so exactly one close button exists.
  const tabBarSrc = fs
    .readFileSync(path.resolve('src/components/TabBar.tsx'), 'utf8')
    .replace(/\r\n/g, '\n');
  const closeButtonMouseDownMatches = tabBarSrc.match(
    /onMouseDown=\{\(e\) => \{\s*e\.preventDefault\(\);\s*e\.stopPropagation\(\);\s*\}\}\s*onDoubleClick=\{\(e\) => e\.stopPropagation\(\)\}\s*onClick=\{\(e\) => \{\s*e\.stopPropagation\(\);\s*handleCloseTab\(doc\.id\);\s*\}\}/g
  );
  assert.equal(
    closeButtonMouseDownMatches?.length,
    1,
    'The unified close button in TabBar.tsx must preventDefault onMouseDown before handleCloseTab'
  );
});

test('Save As success clears displayName in both Electron and Web paths while regular Save preserves it', async () => {
  const renamedDoc = applyTabRenameToDocument(
    makeDoc({
      id: 'tab-saveas',
      name: 'original.md',
      filePath: 'C:\\docs\\original.md',
      content: '# Content\n',
      isDirty: true,
    }),
    'Old Custom Alias'
  );
  assert.equal(renamedDoc.displayName, 'Old Custom Alias');

  // 1. Regular Save preserves displayName
  const saveRes = await performSaveDocument({
    doc: renamedDoc,
    bridge: {
      getInitialFiles: async () => [],
      onOpenFile: () => () => {},
      saveFile: async () => ({ ok: true }),
      saveAsFile: async () => ({ ok: false, canceled: true }),
    },
    fileHandles: new Map(),
    t: TRANSLATIONS.en,
  });
  assert.equal(saveRes.saved, true);
  assert.ok(saveRes.updatedDoc);
  assert.equal(saveRes.updatedDoc.displayName, 'Old Custom Alias');
  const afterSave = applySavedDocumentUpdate([renamedDoc], saveRes.updatedDoc, renamedDoc.content);
  assert.equal(afterSave[0].displayName, 'Old Custom Alias');
  assert.equal(getTabDisplayName(afterSave[0]), 'Old Custom Alias');

  // 2. Electron Save As success clears displayName
  const electronSaveAsRes = await performSaveAsDocument({
    doc: renamedDoc,
    bridge: {
      getInitialFiles: async () => [],
      onOpenFile: () => () => {},
      saveFile: async () => ({ ok: true }),
      saveAsFile: async () => ({
        ok: true,
        canceled: false,
        filePath: 'C:\\docs\\renamed-on-disk.md',
        name: 'renamed-on-disk.md',
        folder: 'docs',
        sizeBytes: 10,
        lastModifiedMs: Date.now(),
      }),
    },
    fileHandles: new Map(),
    t: TRANSLATIONS.en,
  });
  assert.equal(electronSaveAsRes.saved, true);
  assert.ok(electronSaveAsRes.updatedDoc);
  assert.equal(electronSaveAsRes.updatedDoc.displayName, undefined);
  assert.equal('displayName' in electronSaveAsRes.updatedDoc, false);

  const afterElectronSaveAs = applySavedDocumentUpdate(
    [renamedDoc],
    electronSaveAsRes.updatedDoc,
    renamedDoc.content
  );
  assert.equal(afterElectronSaveAs[0].name, 'renamed-on-disk.md');
  assert.equal(afterElectronSaveAs[0].displayName, undefined);
  assert.equal('displayName' in afterElectronSaveAs[0], false);
  assert.equal(getTabDisplayName(afterElectronSaveAs[0]), 'renamed-on-disk.md');

  // 3. Web showSaveFilePicker Save As success clears displayName
  const mockHandle: NativeFileHandle = {
    name: 'exported.md',
    async getFile() {
      return new File(['# Content\n'], 'exported.md', { type: 'text/markdown' });
    },
    async createWritable() {
      return {
        async write() {},
        async close() {},
      };
    },
  };
  const webSaveAsRes = await performSaveAsDocument({
    doc: renamedDoc,
    showSaveFilePicker: async () => mockHandle,
    fileHandles: new Map(),
    t: TRANSLATIONS.en,
  });
  assert.equal(webSaveAsRes.saved, true);
  assert.ok(webSaveAsRes.updatedDoc);
  assert.equal(webSaveAsRes.updatedDoc.displayName, undefined);
  assert.equal('displayName' in webSaveAsRes.updatedDoc, false);

  const afterWebSaveAs = applySavedDocumentUpdate(
    [renamedDoc],
    webSaveAsRes.updatedDoc,
    renamedDoc.content
  );
  assert.equal(afterWebSaveAs[0].name, 'exported.md');
  assert.equal(afterWebSaveAs[0].displayName, undefined);
  assert.equal('displayName' in afterWebSaveAs[0], false);
  assert.equal(getTabDisplayName(afterWebSaveAs[0]), 'exported.md');
});

test('overlong tab display names are truncated to 120 characters after trimming and newline normalization', () => {
  assert.equal(MAX_TAB_DISPLAY_NAME_LENGTH, 120);

  // Plain overlong ASCII string
  const longAscii = 'a'.repeat(160);
  const normalizedAscii = normalizeTabDisplayName(longAscii);
  assert.equal(normalizedAscii.length, 120);
  assert.equal(normalizedAscii, 'a'.repeat(120));

  // Leading spaces trimmed before slicing so full 120 content chars are kept
  const withLeadingSpaces = `     ${'b'.repeat(120)}overflow`;
  assert.equal(normalizeTabDisplayName(withLeadingSpaces), 'b'.repeat(120));

  // Boundary space at index 119 is trimmed after slicing
  const boundarySpace = `${'c'.repeat(119)} trailing`;
  const normalizedBoundary = normalizeTabDisplayName(boundarySpace);
  assert.equal(normalizedBoundary.length, 119);
  assert.equal(normalizedBoundary, 'c'.repeat(119));

  // Newlines (\r\n, \n, \r) normalized before slicing, and CJK capped at 120 chars
  const withNewlines = `${'d'.repeat(60)}\r\n${'e'.repeat(60)}\n${'f'.repeat(30)}\r`;
  const normalizedNewlines = normalizeTabDisplayName(withNewlines);
  assert.equal(normalizedNewlines.length, 120);
  assert.equal(/[\r\n]/.test(normalizedNewlines), false);

  const longCjk = '測'.repeat(150);
  const renamedDoc = applyTabRenameToDocument(makeDoc(), longCjk);
  assert.equal(renamedDoc.displayName?.length, 120);
  assert.equal(getTabDisplayName(renamedDoc).length, 120);

  // Structural guard: TabBar input enforces maxLength={MAX_TAB_DISPLAY_NAME_LENGTH}
  const tabBarSrc = fs
    .readFileSync(path.resolve('src/components/TabBar.tsx'), 'utf8')
    .replace(/\r\n/g, '\n');
  assert.ok(tabBarSrc.includes('maxLength={MAX_TAB_DISPLAY_NAME_LENGTH}'));
});
