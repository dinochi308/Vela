import test from 'node:test';
import assert from 'node:assert/strict';

import {
  clampTocWidth,
  DEFAULT_TOC_WIDTH,
  MAX_TOC_WIDTH,
  MIN_TOC_WIDTH,
  readStoredTocWidth,
  TOC_WIDTH_STORAGE_KEY,
  writeStoredTocWidth,
} from '../src/utils/tocWidth.ts';

function fakeStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

test('clampTocWidth keeps widths inside the 180–480 range', () => {
  assert.equal(clampTocWidth(200), 200);
  assert.equal(clampTocWidth(MIN_TOC_WIDTH), MIN_TOC_WIDTH);
  assert.equal(clampTocWidth(MAX_TOC_WIDTH), MAX_TOC_WIDTH);
  assert.equal(clampTocWidth(50), MIN_TOC_WIDTH);
  assert.equal(clampTocWidth(0), MIN_TOC_WIDTH);
  assert.equal(clampTocWidth(-120), MIN_TOC_WIDTH);
  assert.equal(clampTocWidth(9999), MAX_TOC_WIDTH);
  assert.equal(clampTocWidth(Number.NaN), DEFAULT_TOC_WIDTH);
  assert.equal(clampTocWidth(Number.POSITIVE_INFINITY), DEFAULT_TOC_WIDTH);
});

test('clampTocWidth rounds fractional widths', () => {
  assert.equal(clampTocWidth(207.4), 207);
  assert.equal(clampTocWidth(207.6), 208);
});

test('readStoredTocWidth falls back to the default when nothing is stored', () => {
  assert.equal(readStoredTocWidth(fakeStorage()), DEFAULT_TOC_WIDTH);
  assert.equal(readStoredTocWidth(null), DEFAULT_TOC_WIDTH);
  assert.equal(readStoredTocWidth(undefined), DEFAULT_TOC_WIDTH);
});

test('readStoredTocWidth clamps out-of-range and invalid stored values', () => {
  const storage = fakeStorage();
  storage.setItem(TOC_WIDTH_STORAGE_KEY, '64');
  assert.equal(readStoredTocWidth(storage), MIN_TOC_WIDTH);
  storage.setItem(TOC_WIDTH_STORAGE_KEY, '1200');
  assert.equal(readStoredTocWidth(storage), MAX_TOC_WIDTH);
  storage.setItem(TOC_WIDTH_STORAGE_KEY, 'not-a-number');
  assert.equal(readStoredTocWidth(storage), DEFAULT_TOC_WIDTH);
});

test('writeStoredTocWidth persists a clamped width that reads back', () => {
  const storage = fakeStorage();
  writeStoredTocWidth(storage, 320);
  assert.equal(storage.getItem(TOC_WIDTH_STORAGE_KEY), '320');
  assert.equal(readStoredTocWidth(storage), 320);

  writeStoredTocWidth(storage, 20);
  assert.equal(readStoredTocWidth(storage), MIN_TOC_WIDTH);
});

test('writeStoredTocWidth tolerates throwing storage', () => {
  const throwing = {
    getItem: () => null,
    setItem: () => {
      throw new Error('quota');
    },
  };
  assert.doesNotThrow(() => writeStoredTocWidth(throwing, 300));
});
