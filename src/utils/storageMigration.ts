export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export const STORAGE_KEYS = {
  tabs: { key: 'vela-tabs-v2', legacyKey: 'foliomd-tabs-v2' },
  activeTab: { key: 'vela-active-tab-v2', legacyKey: 'foliomd-active-tab-v2' },
  theme: { key: 'vela-theme', legacyKey: 'foliomd-theme' },
  locale: { key: 'vela-locale', legacyKey: 'foliomd-locale' },
  style: { key: 'vela-style', legacyKey: 'foliomd-style' },
  fontSize: { key: 'vela-font-size', legacyKey: 'foliomd-font-size' },
} as const;

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore restricted storage environments (e.g., SecurityError)
  }
  return null;
}

/**
 * Reads a persisted value from `key`. If absent, falls back to `legacyKey` and
 * performs a best-effort one-time migration write into `key` inside an
 * isolated try/catch so quota or read-only storage errors never discard the
 * already-read legacy value.
 */
export function readStorageWithMigration(
  key: string,
  legacyKey: string,
  storage?: StorageLike | null
): string | null {
  const targetStorage = storage === undefined ? getDefaultStorage() : storage;
  if (!targetStorage) return null;

  try {
    const current = targetStorage.getItem(key);
    if (current !== null) return current;

    const legacy = targetStorage.getItem(legacyKey);
    if (legacy !== null) {
      try {
        targetStorage.setItem(key, legacy);
      } catch {
        // Ignore quota or read-only errors during one-time migration
      }
      return legacy;
    }
  } catch {
    // Ignore storage read errors
  }

  return null;
}

/**
 * Clears both current Vela and legacy FolioMD document persistence keys so
 * resetting to sample documents cannot resurrect old legacy tabs on reload.
 */
export function clearDocumentStorage(storage?: StorageLike | null): void {
  const targetStorage = storage === undefined ? getDefaultStorage() : storage;
  if (!targetStorage?.removeItem) return;

  const keysToRemove = [
    STORAGE_KEYS.tabs.key,
    STORAGE_KEYS.activeTab.key,
    STORAGE_KEYS.tabs.legacyKey,
    STORAGE_KEYS.activeTab.legacyKey,
  ];

  for (const key of keysToRemove) {
    try {
      targetStorage.removeItem(key);
    } catch {
      // Ignore storage errors
    }
  }
}
