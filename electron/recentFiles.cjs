// Main-process authoritative "recent files" list, persisted in userData.
// The renderer's localStorage copy is a display cache only: file access by
// path (vela:read-file-by-path) is granted exclusively against this list, so
// a compromised renderer cannot read files the user never opened.

const fs = require('fs');
const path = require('path');
const { isMarkdownPath } = require('./fileOps.cjs');

const DEFAULT_MAX_ENTRIES = 20;

function createRecentFileService({
  fsModule = fs,
  platform = process.platform,
  storagePath,
  fileOps,
  maxEntries = DEFAULT_MAX_ENTRIES,
} = {}) {
  if (!fileOps || typeof fileOps.readMarkdownPayload !== 'function') {
    throw new Error('createRecentFileService requires a fileOps instance');
  }

  const isWin32 = platform === 'win32';
  let entries = loadFromDisk();

  function normalizeKey(p) {
    const resolved = path.resolve(p);
    return isWin32 ? resolved.toLowerCase() : resolved;
  }

  function loadFromDisk() {
    if (!storagePath) return [];
    try {
      const raw = fsModule.readFileSync(storagePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const valid = [];
      for (const item of parsed) {
        if (
          item &&
          typeof item === 'object' &&
          typeof item.filePath === 'string' &&
          typeof item.name === 'string' &&
          typeof item.lastOpenedAt === 'number' &&
          Number.isFinite(item.lastOpenedAt)
        ) {
          valid.push({ filePath: item.filePath, name: item.name, lastOpenedAt: item.lastOpenedAt });
        }
      }
      return valid.slice(0, maxEntries);
    } catch {
      return [];
    }
  }

  function saveToDisk() {
    if (!storagePath) return;
    try {
      fsModule.mkdirSync(path.dirname(storagePath), { recursive: true });
      fsModule.writeFileSync(storagePath, JSON.stringify(entries), 'utf8');
    } catch {
      // Persistence is best-effort; the in-memory list stays authoritative.
    }
  }

  function list() {
    return [...entries];
  }

  function hasPath(p) {
    if (!p || typeof p !== 'string') return false;
    try {
      const key = normalizeKey(p);
      return entries.some((e) => normalizeKey(e.filePath) === key);
    } catch {
      return false;
    }
  }

  function addPath(p, lastOpenedAt) {
    if (!p || typeof p !== 'string' || p.trim().length === 0) return false;
    if (!isMarkdownPath(p)) return false;
    try {
      const stat = fsModule.statSync(p);
      if (!stat.isFile()) return false;
    } catch {
      return false;
    }
    const key = normalizeKey(p);
    const resolved = path.resolve(p);
    const next = entries.filter((e) => normalizeKey(e.filePath) !== key);
    next.unshift({
      filePath: resolved,
      name: path.basename(resolved),
      lastOpenedAt:
        typeof lastOpenedAt === 'number' && Number.isFinite(lastOpenedAt)
          ? lastOpenedAt
          : Date.now(),
    });
    next.sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
    entries = next.slice(0, maxEntries);
    saveToDisk();
    return true;
  }

  function removePath(p) {
    if (!p || typeof p !== 'string') return false;
    const key = normalizeKey(p);
    const before = entries.length;
    entries = entries.filter((e) => normalizeKey(e.filePath) !== key);
    if (entries.length !== before) saveToDisk();
    return entries.length !== before;
  }

  /**
   * The read-file-by-path core. Only paths already present in this list —
   * i.e. files the user actually opened before — are readable; everything
   * else is rejected with null before any I/O. A successful read returns the
   * payload (the sole caller opens it as a tab) and, via
   * readMarkdownPayload, registers the path into the session write
   * whitelist, matching the original "user-opened files are writable" rule.
   * Oversized reads are rejected inside readMarkdownPayload.
   */
  function openByPath(p) {
    if (!p || typeof p !== 'string' || p.trim().length === 0) return null;
    if (!isMarkdownPath(p)) return null;
    if (!hasPath(p)) return null;
    const payload = fileOps.readMarkdownPayload(p);
    if (payload) {
      addPath(p);
    }
    return payload;
  }

  return {
    list,
    hasPath,
    addPath,
    removePath,
    openByPath,
  };
}

module.exports = { createRecentFileService, DEFAULT_MAX_ENTRIES };
