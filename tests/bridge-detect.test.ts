import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectDesktopKind } from '../src/desktop/detect.ts';

test('detectDesktopKind prefers the Electron preload bridge', () => {
  const win = { velaDesktop: { getInitialFiles: () => {} } };
  assert.equal(detectDesktopKind(win), 'electron');
});

test('detectDesktopKind reports tauri only via __TAURI_INTERNALS__', () => {
  assert.equal(detectDesktopKind({ __TAURI_INTERNALS__: {} }), 'tauri');
  // Both present: Electron preload wins (it is the real bridge there).
  const both = { velaDesktop: {}, __TAURI_INTERNALS__: {} };
  assert.equal(detectDesktopKind(both), 'electron');
});

test('detectDesktopKind falls back to web without any shell marker', () => {
  assert.equal(detectDesktopKind({}), 'web');
  assert.equal(detectDesktopKind({ unrelated: 1 }), 'web');
});
