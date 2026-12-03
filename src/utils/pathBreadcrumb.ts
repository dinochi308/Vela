// Pure helpers for the top-bar breadcrumb: split a real file path into
// directory segments + file name, and shorten long paths by collapsing the
// middle. Windows (`C:\a\b`, UNC `\\?\UNC\server\share`, `\\server\share`)
// and POSIX paths are both supported.

export interface Breadcrumb {
  /** Segments from root to the file name (file name is the last one). */
  readonly segments: readonly string[];
  /** Full normalized path (verbatim after UNC prefix stripping). */
  readonly full: string;
}

/**
 * Strips Windows extended-path prefixes so they never show in the UI.
 */
export function normalizeDisplayPath(filePath: string): string {
  if (filePath.startsWith('\\\\?\\UNC\\')) {
    return `\\\\${filePath.slice(8)}`;
  }
  if (filePath.startsWith('\\\\?\\')) {
    return filePath.slice(4);
  }
  return filePath;
}

/**
 * Builds the breadcrumb for a document. `fileName` is the tab's real file
 * name (never the user display name) and is used verbatim as the last
 * segment; for documents without a filePath the breadcrumb is just the name.
 */
export function buildBreadcrumb(
  filePath: string | undefined,
  fileName: string
): Breadcrumb {
  if (!filePath) {
    return { segments: [fileName], full: fileName };
  }
  const normalized = normalizeDisplayPath(filePath);
  const segments = normalized
    .split(/[\\/]+/)
    .filter((segment) => segment.length > 0);
  const last = segments[segments.length - 1] ?? fileName;
  return {
    segments: [...segments.slice(0, -1), last || fileName],
    full: normalized,
  };
}

export interface CollapsedBreadcrumb {
  readonly segments: readonly string[];
  /** True when middle directories were replaced with an ellipsis segment. */
  readonly collapsed: boolean;
}

/**
 * Keeps the first two and last two segments when the path is longer than
 * `maxSegments`; the dropped middle directories become a single '…'.
 */
export function collapseBreadcrumbMiddle(
  segments: readonly string[],
  maxSegments = 5
): CollapsedBreadcrumb {
  if (maxSegments < 2 || segments.length <= maxSegments) {
    return { segments, collapsed: false };
  }
  const headCount = Math.min(2, maxSegments - 2);
  const tailCount = maxSegments - headCount - 1;
  const head = segments.slice(0, headCount);
  const tail = segments.slice(segments.length - tailCount);
  return { segments: [...head, '…', ...tail], collapsed: true };
}
