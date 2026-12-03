import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { TRANSLATIONS } from '../src/i18n/translations.ts';
import {
  clampTocWidth,
  TOC_DEFAULT_WIDTH,
  TOC_MIN_WIDTH,
  TOC_MAX_WIDTH,
  TOC_WIDTH_STORAGE_KEY,
} from '../src/utils/tocSidebarWidth.ts';

const read = (p: string): string =>
  fs.readFileSync(path.resolve(p), 'utf8').replace(/\r\n/g, '\n');

test('toc resize: clamp keeps the width inside the min/max band', () => {
  assert.equal(TOC_DEFAULT_WIDTH, 208, 'default matches the old w-52 class');
  assert.ok(TOC_MIN_WIDTH <= TOC_DEFAULT_WIDTH && TOC_DEFAULT_WIDTH <= TOC_MAX_WIDTH);

  assert.equal(clampTocWidth(50), TOC_MIN_WIDTH, 'too small is clamped up');
  assert.equal(clampTocWidth(1200), TOC_MAX_WIDTH, 'too large is clamped down');
  assert.equal(clampTocWidth(300), 300, 'in-band values pass through');
  assert.equal(clampTocWidth(299.6), 300, 'fractions are rounded');
  assert.equal(clampTocWidth(Number.NaN), TOC_DEFAULT_WIDTH, 'garbage falls back to default');
  assert.equal(clampTocWidth(Infinity), TOC_DEFAULT_WIDTH);
});

test('toc resize: drag handle is wired, persisted, and double-click resets', () => {
  const src = read('src/components/TocSidebar.tsx');

  // The handle is a vertical separator between the sidebar and the preview.
  assert.ok(src.includes('role="separator"'), 'handle is announced as a separator');
  assert.ok(src.includes('aria-orientation="vertical"'));
  assert.ok(src.includes('onDoubleClick={handleResizeReset}'), 'double-click restores the default width');
  assert.ok(src.includes('setPointerCapture'), 'drag captures the pointer');
  assert.ok(src.includes("document.body.style.userSelect = 'none'"), 'dragging must not select text');
  assert.ok(src.includes('cursor-col-resize'), 'horizontal resize cursor');

  // Width is stored on drag end and reset, and read back on mount.
  assert.ok(src.includes('persistTocWidth(widthRef.current)'), 'drag end persists the width');
  assert.ok(src.includes('persistTocWidth(TOC_DEFAULT_WIDTH)'), 'reset persists the default width');
  assert.ok(src.includes('useState<number>(readStoredTocWidth)'), 'mount reads the stored width');
  assert.ok(src.includes('window.localStorage.getItem(TOC_WIDTH_STORAGE_KEY)'));

  // The width comes from state, not the fixed w-52 class.
  assert.ok(!src.includes('w-52'), 'fixed width class is gone');
  assert.ok(src.includes('style={{ width }}'), 'nav width is driven by state');
});

test('toc resize: resize hint is translated in both locales', () => {
  for (const locale of ['zh-TW', 'en'] as const) {
    assert.ok(TRANSLATIONS[locale].tocResize.trim().length > 0);
  }
});

test('toc resize: collapsed rail and follow-scroll are untouched', () => {
  const src = read('src/components/TocSidebar.tsx');
  // Collapsed slim rail keeps its fixed width and expand button.
  assert.ok(src.includes('w-9 h-full'), 'collapsed rail is unchanged');
  assert.ok(src.includes("nav.scrollTop += itemRect.top - navRect.top"), 'follow-scroll math intact');
});
