import test from 'node:test';
import assert from 'node:assert/strict';

import {
  clearDocumentStorage,
  readStorageWithMigration,
  STORAGE_KEYS,
  type StorageLike,
} from '../src/utils/storageMigration.ts';

function createMemoryStorage(
  initial: Record<string, string> = {},
  options?: {
    throwOnSet?: Error;
    throwOnGet?: Error;
    throwOnRemoveKeys?: Set<string>;
  }
) {
  const store = new Map<string, string>(Object.entries(initial));
  const setCalls: Array<{ key: string; value: string }> = [];
  const removeCalls: string[] = [];

  const storage: StorageLike = {
    getItem(key: string): string | null {
      if (options?.throwOnGet) {
        throw options.throwOnGet;
      }
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string): void {
      setCalls.push({ key, value });
      if (options?.throwOnSet) {
        throw options.throwOnSet;
      }
      store.set(key, value);
    },
    removeItem(key: string): void {
      removeCalls.push(key);
      if (options?.throwOnRemoveKeys?.has(key)) {
        throw new Error(`removeItem failed for ${key}`);
      }
      store.delete(key);
    },
  };

  return { storage, store, setCalls, removeCalls };
}

test('migrates all 6 legacy FolioMD storage keys to Vela keys on first read', () => {
  const cases: Array<{
    name: string;
    key: string;
    legacyKey: string;
    value: string;
  }> = [
    {
      name: 'tabs',
      key: STORAGE_KEYS.tabs.key,
      legacyKey: STORAGE_KEYS.tabs.legacyKey,
      value: JSON.stringify([{ id: 'doc-1', name: 'notes.md', content: '# Hi' }]),
    },
    {
      name: 'activeTab',
      key: STORAGE_KEYS.activeTab.key,
      legacyKey: STORAGE_KEYS.activeTab.legacyKey,
      value: 'doc-1',
    },
    {
      name: 'theme',
      key: STORAGE_KEYS.theme.key,
      legacyKey: STORAGE_KEYS.theme.legacyKey,
      value: 'light',
    },
    {
      name: 'locale',
      key: STORAGE_KEYS.locale.key,
      legacyKey: STORAGE_KEYS.locale.legacyKey,
      value: 'en',
    },
    {
      name: 'style',
      key: STORAGE_KEYS.style.key,
      legacyKey: STORAGE_KEYS.style.legacyKey,
      value: 'emerald',
    },
    {
      name: 'fontSize',
      key: STORAGE_KEYS.fontSize.key,
      legacyKey: STORAGE_KEYS.fontSize.legacyKey,
      value: '18',
    },
  ];

  assert.equal(Object.keys(STORAGE_KEYS).length, 6);

  const initial: Record<string, string> = {};
  for (const c of cases) {
    initial[c.legacyKey] = c.value;
  }

  const { storage, store, setCalls } = createMemoryStorage(initial);

  for (const c of cases) {
    const result = readStorageWithMigration(c.key, c.legacyKey, storage);
    assert.equal(result, c.value, `${c.name}: should return legacy value`);
    assert.equal(store.get(c.key), c.value, `${c.name}: should write migrated value to new key`);
    assert.equal(store.get(c.legacyKey), c.value, `${c.name}: should keep legacy key intact`);
  }

  assert.equal(setCalls.length, 6);
});

test('does not overwrite existing Vela key when both new and legacy keys exist', () => {
  const { storage, store, setCalls } = createMemoryStorage({
    [STORAGE_KEYS.theme.key]: 'dark',
    [STORAGE_KEYS.theme.legacyKey]: 'light',
    [STORAGE_KEYS.fontSize.key]: '16',
    [STORAGE_KEYS.fontSize.legacyKey]: '22',
  });

  assert.equal(
    readStorageWithMigration(STORAGE_KEYS.theme.key, STORAGE_KEYS.theme.legacyKey, storage),
    'dark'
  );
  assert.equal(
    readStorageWithMigration(STORAGE_KEYS.fontSize.key, STORAGE_KEYS.fontSize.legacyKey, storage),
    '16'
  );

  assert.equal(store.get(STORAGE_KEYS.theme.key), 'dark');
  assert.equal(store.get(STORAGE_KEYS.fontSize.key), '16');
  assert.equal(setCalls.length, 0);
});

test('returns read legacy value even when migration write throws QuotaExceededError', () => {
  const quotaError = new Error('Storage quota exceeded');
  quotaError.name = 'QuotaExceededError';

  const { storage, store, setCalls } = createMemoryStorage(
    {
      [STORAGE_KEYS.fontSize.legacyKey]: '20',
      [STORAGE_KEYS.theme.legacyKey]: 'light',
      [STORAGE_KEYS.tabs.legacyKey]: JSON.stringify([{ id: 'legacy-tab' }]),
    },
    { throwOnSet: quotaError }
  );

  const fontSizeRaw = readStorageWithMigration(
    STORAGE_KEYS.fontSize.key,
    STORAGE_KEYS.fontSize.legacyKey,
    storage
  );
  const themeRaw = readStorageWithMigration(
    STORAGE_KEYS.theme.key,
    STORAGE_KEYS.theme.legacyKey,
    storage
  );
  const tabsRaw = readStorageWithMigration(
    STORAGE_KEYS.tabs.key,
    STORAGE_KEYS.tabs.legacyKey,
    storage
  );

  assert.equal(fontSizeRaw, '20');
  assert.equal(themeRaw, 'light');
  assert.equal(tabsRaw, JSON.stringify([{ id: 'legacy-tab' }]));

  // Attempted migration writes, all threw QuotaExceededError, yet values were preserved
  assert.equal(setCalls.length, 3);
  assert.equal(store.has(STORAGE_KEYS.fontSize.key), false);
  assert.equal(store.has(STORAGE_KEYS.theme.key), false);
  assert.equal(store.has(STORAGE_KEYS.tabs.key), false);
});

test('returns null cleanly when neither key exists or storage is unavailable/unreadable', () => {
  const { storage, setCalls } = createMemoryStorage();
  assert.equal(
    readStorageWithMigration(STORAGE_KEYS.locale.key, STORAGE_KEYS.locale.legacyKey, storage),
    null
  );
  assert.equal(setCalls.length, 0);

  assert.equal(
    readStorageWithMigration(STORAGE_KEYS.locale.key, STORAGE_KEYS.locale.legacyKey, null),
    null
  );

  const securityError = new Error('Access denied');
  securityError.name = 'SecurityError';
  const { storage: unreadable } = createMemoryStorage({}, { throwOnGet: securityError });
  assert.equal(
    readStorageWithMigration(STORAGE_KEYS.locale.key, STORAGE_KEYS.locale.legacyKey, unreadable),
    null
  );
});

test('resetSamples storage clear removes migrated and legacy document keys without touching preferences', () => {
  const { storage, store } = createMemoryStorage({
    [STORAGE_KEYS.tabs.legacyKey]: JSON.stringify([{ id: 'old-tab', name: 'old.md' }]),
    [STORAGE_KEYS.activeTab.legacyKey]: 'old-tab',
    [STORAGE_KEYS.theme.legacyKey]: 'light',
    [STORAGE_KEYS.fontSize.legacyKey]: '18',
  });

  // Step 1: initial read migrates legacy keys to Vela keys
  assert.equal(
    readStorageWithMigration(STORAGE_KEYS.tabs.key, STORAGE_KEYS.tabs.legacyKey, storage),
    JSON.stringify([{ id: 'old-tab', name: 'old.md' }])
  );
  assert.equal(
    readStorageWithMigration(
      STORAGE_KEYS.activeTab.key,
      STORAGE_KEYS.activeTab.legacyKey,
      storage
    ),
    'old-tab'
  );
  assert.equal(store.has(STORAGE_KEYS.tabs.key), true);
  assert.equal(store.has(STORAGE_KEYS.activeTab.key), true);

  // Step 2: resetSamples clears both new and legacy document keys
  clearDocumentStorage(storage);

  assert.equal(store.has(STORAGE_KEYS.tabs.key), false);
  assert.equal(store.has(STORAGE_KEYS.activeTab.key), false);
  assert.equal(store.has(STORAGE_KEYS.tabs.legacyKey), false);
  assert.equal(store.has(STORAGE_KEYS.activeTab.legacyKey), false);

  // Step 3: subsequent reads must return null (legacy tabs must NOT resurrect)
  assert.equal(
    readStorageWithMigration(STORAGE_KEYS.tabs.key, STORAGE_KEYS.tabs.legacyKey, storage),
    null
  );
  assert.equal(
    readStorageWithMigration(
      STORAGE_KEYS.activeTab.key,
      STORAGE_KEYS.activeTab.legacyKey,
      storage
    ),
    null
  );

  // Preferences remain untouched
  assert.equal(store.get(STORAGE_KEYS.theme.legacyKey), 'light');
  assert.equal(store.get(STORAGE_KEYS.fontSize.legacyKey), '18');
});

test('clearDocumentStorage continues clearing remaining keys if one removeItem throws', () => {
  const { storage, store } = createMemoryStorage(
    {
      [STORAGE_KEYS.tabs.key]: '[]',
      [STORAGE_KEYS.activeTab.key]: 'tab-1',
      [STORAGE_KEYS.tabs.legacyKey]: '[]',
      [STORAGE_KEYS.activeTab.legacyKey]: 'tab-1',
    },
    { throwOnRemoveKeys: new Set([STORAGE_KEYS.tabs.key]) }
  );

  assert.doesNotThrow(() => clearDocumentStorage(storage));
  assert.equal(store.has(STORAGE_KEYS.tabs.key), true);
  assert.equal(store.has(STORAGE_KEYS.activeTab.key), false);
  assert.equal(store.has(STORAGE_KEYS.tabs.legacyKey), false);
  assert.equal(store.has(STORAGE_KEYS.activeTab.legacyKey), false);
});
