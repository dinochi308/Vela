import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  applyWindowTitle,
  computeWindowTitle,
} from '../src/utils/windowTitle.ts';

test('windowTitle: path + name, name-only, and no-document fallback', () => {
  assert.equal(
    computeWindowTitle({ name: 'notes.md', filePath: 'C:\\Users\\me\\docs\\notes.md' }),
    'C:\\Users\\me\\docs\\notes.md — Vela'
  );
  // Untitled/unsaved documents have no real path yet: name carries the title.
  assert.equal(computeWindowTitle({ name: 'untitled-1.md' }), 'untitled-1.md — Vela');
  assert.equal(computeWindowTitle({ name: 'notes.md', filePath: null }), 'notes.md — Vela');
  // No document at all (no tabs): plain app name.
  assert.equal(computeWindowTitle(null), 'Vela');
});

test('windowTitle: web/Electron fallback sets document.title without a Tauri bridge', () => {
  const stub = {
    document: { title: 'old' },
  } as unknown as Window & { __TAURI_INTERNALS__?: unknown };
  assert.doesNotThrow(() => applyWindowTitle({ name: 'a.md', filePath: '/tmp/a.md' }, stub));
  assert.equal(stub.document.title, '/tmp/a.md — Vela');
  assert.doesNotThrow(() => applyWindowTitle(null, stub));
  assert.equal(stub.document.title, 'Vela');
});

test('windowTitle: breadcrumb and copy-path are fully removed from the top bar', () => {
  const topBarSrc = fs
    .readFileSync(path.resolve('src/components/TopBar.tsx'), 'utf8')
    .replace(/\r\n/g, '\n');
  assert.ok(!topBarSrc.includes('pathBreadcrumb'), 'no breadcrumb helpers imported');
  assert.ok(!topBarSrc.includes('breadcrumb'), 'no breadcrumb props or JSX remain');
  assert.ok(!topBarSrc.includes('handleCopyPath'), 'copy-path handler is gone');
  assert.ok(!topBarSrc.includes('breadcrumbCopied'), 'copy-path i18n keys are gone');
  // The in-window breadcrumb must not come back as JSX either.
  assert.ok(!fs.existsSync(path.resolve('src/utils/pathBreadcrumb.ts')));

  const appSrc = fs
    .readFileSync(path.resolve('src/App.tsx'), 'utf8')
    .replace(/\r\n/g, '\n');
  assert.ok(appSrc.includes('applyWindowTitle(titleDoc)'), 'App drives the window title');
  assert.ok(!appSrc.includes('buildBreadcrumb'));

  // Tauri capability allows the native set_title command.
  const capability = JSON.parse(
    fs.readFileSync(path.resolve('src-tauri/capabilities/default.json'), 'utf8')
  ) as { permissions: string[] };
  assert.ok(
    capability.permissions.includes('core:window:allow-set-title'),
    'native setTitle needs an explicit capability entry'
  );
});
