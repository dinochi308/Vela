const fs = require('fs');
const path = require('path');

// Legacy v1.0.0 package.json used "name": "foliomd-viewer" with no top-level
// productName, so Electron stored packaged userData under %APPDATA%/foliomd-viewer.
const LEGACY_USER_DATA_DIR_NAME = 'foliomd-viewer';

/**
 * Pure helper that computes the legacy userData directory path under appData.
 * Returns null if appDataDir is not a non-empty string.
 */
function resolveLegacyUserDataPath(appDataDir, pathModule = path) {
  if (typeof appDataDir !== 'string') return null;
  const trimmed = appDataDir.trim();
  if (!trimmed) return null;
  return pathModule.join(trimmed, LEGACY_USER_DATA_DIR_NAME);
}

/**
 * Pins Electron's userData path to the legacy directory before
 * requestSingleInstanceLock() and app.whenReady(), without overriding
 * sessionData so Chromium storage/cache naturally stay under userData.
 */
function applyLegacyUserDataPath(electronApp, { fsModule = fs, pathModule = path } = {}) {
  if (
    !electronApp ||
    typeof electronApp.getPath !== 'function' ||
    typeof electronApp.setPath !== 'function'
  ) {
    return null;
  }

  try {
    const appDataDir = electronApp.getPath('appData');
    const targetPath = resolveLegacyUserDataPath(appDataDir, pathModule);
    if (!targetPath) return null;

    if (fsModule && typeof fsModule.mkdirSync === 'function') {
      fsModule.mkdirSync(targetPath, { recursive: true });
    }

    electronApp.setPath('userData', targetPath);
    return targetPath;
  } catch {
    return null;
  }
}

module.exports = {
  LEGACY_USER_DATA_DIR_NAME,
  resolveLegacyUserDataPath,
  applyLegacyUserDataPath,
};
