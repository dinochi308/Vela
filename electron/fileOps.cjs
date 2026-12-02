const fs = require('fs');
const path = require('path');
const { sanitizeFileName } = require('./sanitizeFileName.cjs');

const MARKDOWN_SAVE_FILTERS = [
  { name: 'Markdown Files', extensions: ['md', 'markdown', 'mdx'] },
  { name: 'Text Files', extensions: ['txt'] },
];

// Reads larger than this are rejected outright so a huge file can never be
// pulled whole into memory (applies to argv opens and recent-list reopens).
const DEFAULT_MAX_READ_BYTES = 10 * 1024 * 1024; // 10 MB

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isMarkdownPath(p) {
  if (!p || typeof p !== 'string') return false;
  const lower = p.toLowerCase();
  return (
    lower.endsWith('.md') ||
    lower.endsWith('.markdown') ||
    lower.endsWith('.mdown') ||
    lower.endsWith('.mkd') ||
    lower.endsWith('.mdx') ||
    lower.endsWith('.txt')
  );
}

// Windows double-click / "Open with" launch may pass quoted paths as a single
// argv entry (e.g. "C:\my docs\note.md"). Strip matching surrounding quotes.
function stripPathQuotes(p) {
  if (!p || typeof p !== 'string') return p;
  const trimmed = p.trim();
  if (trimmed.length >= 2) {
    const first = trimmed[0];
    const last = trimmed[trimmed.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return trimmed.slice(1, -1);
    }
  }
  return trimmed;
}

// Filters a command-line argv array down to markdown files the user explicitly
// opened (double-click, "Open with", CLI). A path passed this way is treated
// as user-authorized for reading. fsLike is injectable for unit tests.
function filterMarkdownArgv(argv, fsLike) {
  const fsModule = fsLike || fs;
  return (argv || []).map(stripPathQuotes).filter((arg) => {
    if (!arg || arg.startsWith('-')) return false;
    if (!isMarkdownPath(arg)) return false;
    try {
      return fsModule.existsSync(arg) && fsModule.statSync(arg).isFile();
    } catch {
      return false;
    }
  });
}

function resolveDefaultSavePath(options, isAllowedPath) {
  const { defaultName, currentFilePath } = isPlainObject(options) ? options : {};
  const fallbackName = sanitizeFileName(defaultName, 'untitled.md');

  if (
    typeof currentFilePath === 'string' &&
    currentFilePath.trim().length > 0 &&
    typeof isAllowedPath === 'function' &&
    isAllowedPath(currentFilePath.trim())
  ) {
    const resolvedCurrent = path.resolve(currentFilePath.trim());
    const safeCurrentName = sanitizeFileName(path.basename(resolvedCurrent), fallbackName);
    return path.join(path.dirname(resolvedCurrent), safeCurrentName);
  }

  return fallbackName;
}

function createFileOps({
  fsModule = fs,
  platform = process.platform,
  maxReadBytes = DEFAULT_MAX_READ_BYTES,
} = {}) {
  const isWin32 = platform === 'win32';
  // Normalized absolute paths of files opened or saved-as this session.
  // vela:save-file may only write back to these paths.
  const openedFilePaths = new Set();

  function normalizeWhitelistKey(p) {
    const resolved = path.resolve(p);
    return isWin32 ? resolved.toLowerCase() : resolved;
  }

  function registerOpenedPath(p) {
    if (!p || typeof p !== 'string') return;
    try {
      const resolved = path.resolve(p);
      if (fsModule.existsSync(resolved)) {
        openedFilePaths.add(normalizeWhitelistKey(resolved));
      }
    } catch {
      // ignore malformed paths
    }
  }

  function isAllowedSavePath(p) {
    if (!p || typeof p !== 'string') return false;
    try {
      return openedFilePaths.has(normalizeWhitelistKey(p));
    } catch {
      return false;
    }
  }

  function readMarkdownPayload(filePath) {
    try {
      const stat = fsModule.statSync(filePath);
      if (!Number.isFinite(maxReadBytes) || maxReadBytes <= 0 || stat.size > maxReadBytes) {
        return null;
      }
      const content = fsModule.readFileSync(filePath, 'utf8');
      registerOpenedPath(filePath);
      return {
        filePath,
        name: path.basename(filePath),
        folder: path.basename(path.dirname(filePath)) || 'local',
        content,
        sizeBytes: stat.size,
        lastModifiedMs: stat.mtimeMs,
      };
    } catch {
      return null;
    }
  }

  function handleSaveFile(payload) {
    try {
      if (!isPlainObject(payload)) {
        return { ok: false, error: 'save rejected: invalid payload' };
      }
      const { filePath, content } = payload;
      if (!filePath || typeof filePath !== 'string') {
        return { ok: false, error: 'save rejected: missing filePath' };
      }
      if (typeof content !== 'string') {
        return { ok: false, error: 'save rejected: invalid content' };
      }
      if (!isMarkdownPath(filePath)) {
        return {
          ok: false,
          error: 'save rejected: extension must be .md/.markdown/.mdown/.mkd/.mdx/.txt',
        };
      }
      if (!isAllowedSavePath(filePath)) {
        return {
          ok: false,
          error:
            'save rejected: path was not opened in this session (write-back allowed only to opened files)',
        };
      }
      fsModule.writeFileSync(path.resolve(filePath), content, 'utf8');
      return { ok: true };
    } catch (err) {
      return { ok: false, error: String(err) };
    }
  }

  async function handleSaveAsFile(payload, dialogDeps) {
    try {
      if (!isPlainObject(payload)) {
        return { ok: false, canceled: false, error: 'save-as rejected: invalid payload' };
      }
      const { content, defaultName, currentFilePath } = payload;
      const { showSaveDialog, parentWindow } = isPlainObject(dialogDeps) ? dialogDeps : {};

      if (typeof content !== 'string') {
        return { ok: false, canceled: false, error: 'save-as rejected: invalid content' };
      }
      if (typeof showSaveDialog !== 'function') {
        return { ok: false, canceled: false, error: 'save-as unavailable: missing dialog' };
      }

      const dialogOptions = {
        defaultPath: resolveDefaultSavePath({ defaultName, currentFilePath }, isAllowedSavePath),
        filters: MARKDOWN_SAVE_FILTERS,
      };

      const result = parentWindow
        ? await showSaveDialog(parentWindow, dialogOptions)
        : await showSaveDialog(dialogOptions);

      if (!result || result.canceled || !result.filePath) {
        return { ok: false, canceled: true };
      }

      const targetPath = path.resolve(result.filePath);
      if (!isMarkdownPath(targetPath)) {
        return {
          ok: false,
          canceled: false,
          error: 'save-as rejected: extension must be .md/.markdown/.mdown/.mkd/.mdx/.txt',
        };
      }

      fsModule.writeFileSync(targetPath, content, 'utf8');
      registerOpenedPath(targetPath);

      const stat = fsModule.statSync(targetPath);
      return {
        ok: true,
        canceled: false,
        filePath: targetPath,
        name: path.basename(targetPath),
        folder: path.basename(path.dirname(targetPath)) || 'local',
        sizeBytes: stat.size,
        lastModifiedMs: stat.mtimeMs,
      };
    } catch (err) {
      return { ok: false, canceled: false, error: String(err) };
    }
  }

  return {
    openedFilePaths,
    registerOpenedPath,
    isAllowedSavePath,
    readMarkdownPayload,
    handleSaveFile,
    handleSaveAsFile,
  };
}

module.exports = {
  MARKDOWN_SAVE_FILTERS,
  MAX_READ_BYTES: DEFAULT_MAX_READ_BYTES,
  isMarkdownPath,
  stripPathQuotes,
  filterMarkdownArgv,
  sanitizeFileName,
  resolveDefaultSavePath,
  createFileOps,
};
