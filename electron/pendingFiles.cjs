// Deduplicating queue for files that arrived before the renderer was ready
// (initial argv, second-instance while loading, macOS open-file with no
// window). Drained by the renderer's vela:get-initial-files handshake.

const path = require('path');

function createPendingFileQueue({ platform = process.platform } = {}) {
  const isWin32 = platform === 'win32';
  let paths = [];
  const keys = new Set();

  function normalizeKey(p) {
    const resolved = path.resolve(p);
    return isWin32 ? resolved.toLowerCase() : resolved;
  }

  /** Returns true when the path was newly queued, false when already present. */
  function push(p) {
    if (!p || typeof p !== 'string' || p.trim().length === 0) return false;
    try {
      const key = normalizeKey(p);
      if (keys.has(key)) return false;
      keys.add(key);
      paths.push(p);
      return true;
    } catch {
      return false;
    }
  }

  function pushMany(list) {
    let added = 0;
    for (const p of list || []) {
      if (push(p)) added += 1;
    }
    return added;
  }

  function has(p) {
    if (!p || typeof p !== 'string') return false;
    try {
      const key = normalizeKey(p);
      return keys.has(key);
    } catch {
      return false;
    }
  }

  /** Returns and clears all queued paths. */
  function drain() {
    const out = paths;
    paths = [];
    keys.clear();
    return out;
  }

  function size() {
    return paths.length;
  }

  return { push, pushMany, has, drain, size };
}

module.exports = { createPendingFileQueue };
