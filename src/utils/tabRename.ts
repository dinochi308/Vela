import type { MarkdownDocument } from '../types/document';

export const MAX_TAB_DISPLAY_NAME_LENGTH = 120;
export const TAB_RENAME_INPUT_SELECTOR = '[data-tab-rename-input]';

export type TabRenameKeyAction = 'commit' | 'cancel' | 'ignore';

export interface TabRenameKeyEventLike {
  readonly key: string;
  readonly isComposing?: boolean;
  readonly keyCode?: number;
}

export interface TabRenameGuard {
  isComposing: boolean;
  skipBlurCommit: boolean;
}

export function createTabRenameGuard(): TabRenameGuard {
  return { isComposing: false, skipBlurCommit: false };
}

export function beginTabRenameGuard(guard: TabRenameGuard): void {
  guard.isComposing = false;
  guard.skipBlurCommit = false;
}

export function markTabRenameHandled(guard: TabRenameGuard): void {
  guard.skipBlurCommit = true;
  guard.isComposing = false;
}

/**
 * Returns true when a blur event should commit the rename draft, or false when
 * it must be skipped because Enter, Escape, or tab close already handled it.
 */
export function consumeTabRenameBlurCommit(guard: TabRenameGuard): boolean {
  if (guard.skipBlurCommit) {
    guard.skipBlurCommit = false;
    return false;
  }
  guard.isComposing = false;
  return true;
}

/**
 * Returns true if the event target is (or is inside) an active inline tab rename input.
 * Used by global keyboard shortcut handlers to avoid stealing focus or committing mid-edit.
 */
export function isTabRenameInputTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { closest?: (selector: string) => unknown };
  return typeof el.closest === 'function' && Boolean(el.closest(TAB_RENAME_INPUT_SELECTOR));
}

/**
 * Extracts the basename from a POSIX or Windows file path (or plain filename).
 */
export function extractBaseName(filePathOrName: string): string {
  const trimmed = filePathOrName.trim();
  if (!trimmed) return '';
  const withoutTrailingSep = trimmed.replace(/[\\/]+$/, '');
  if (!withoutTrailingSep) return '';
  const segments = withoutTrailingSep.split(/[\\/]/);
  return segments[segments.length - 1] ?? '';
}

/**
 * Returns the original default tab name (file basename) for a document.
 */
export function getDefaultTabName(
  doc: Pick<MarkdownDocument, 'name' | 'filePath'>
): string {
  if (doc.filePath) {
    const fromPath = extractBaseName(doc.filePath);
    if (fromPath) return fromPath;
  }
  const fromName = extractBaseName(doc.name);
  return fromName || doc.name;
}

/**
 * Normalizes a user-entered tab display name:
 * - Replaces line breaks, tabs, and Unicode line/paragraph separators with spaces
 * - Strips ASCII control characters (0x00-0x1F, 0x7F)
 * - Trims leading and trailing whitespace
 * - Truncates to MAX_TAB_DISPLAY_NAME_LENGTH characters and trims again
 * Returns an empty string when the input is blank or only whitespace/control chars.
 */
export function normalizeTabDisplayName(rawInput: string): string {
  return rawInput
    .replace(/[\r\n\t\u2028\u2029]+/g, ' ')
    .replace(/[\x00-\x1F\x7F]/g, '')
    .trim()
    .slice(0, MAX_TAB_DISPLAY_NAME_LENGTH)
    .trim();
}

/**
 * Resolves the effective display name shown on a tab.
 * Falls back to the document's original filename (basename) when no custom display name is set.
 */
export function getTabDisplayName(
  doc: Pick<MarkdownDocument, 'name' | 'filePath' | 'displayName'>
): string {
  if (typeof doc.displayName === 'string') {
    const normalized = normalizeTabDisplayName(doc.displayName);
    if (normalized) return normalized;
  }
  return getDefaultTabName(doc);
}

/**
 * Purely applies a tab display rename to a single document.
 * - Blank/whitespace-only input or input matching the default basename clears `displayName`
 *   so the tab reverts to its original filename.
 * - Never mutates or modifies `name`, `filePath`, `content`, `isDirty`, or any disk state.
 */
export function applyTabRenameToDocument(
  doc: MarkdownDocument,
  rawInput: string
): MarkdownDocument {
  const normalized = normalizeTabDisplayName(rawInput);
  const defaultName = getDefaultTabName(doc);

  if (!normalized || normalized === defaultName) {
    if (doc.displayName === undefined) {
      return doc;
    }
    const { displayName: _removed, ...rest } = doc;
    return rest;
  }

  if (doc.displayName === normalized) {
    return doc;
  }

  return {
    ...doc,
    displayName: normalized,
  };
}

/**
 * Purely applies a tab display rename to the matching document in a list.
 * Returns the original array reference when no change is required.
 */
export function applyTabRename(
  documents: readonly MarkdownDocument[],
  id: string,
  rawInput: string
): MarkdownDocument[] {
  let changed = false;
  const next = documents.map((doc) => {
    if (doc.id !== id) return doc;
    const updated = applyTabRenameToDocument(doc, rawInput);
    if (updated !== doc) {
      changed = true;
    }
    return updated;
  });
  return changed ? next : (documents as MarkdownDocument[]);
}

/**
 * Returns true when an IME composition is active and keyboard commit/cancel
 * shortcuts (Enter / Escape) must be ignored.
 */
export function shouldIgnoreTabRenameKeyDown(
  isComposingRef: boolean,
  event: Pick<TabRenameKeyEventLike, 'isComposing' | 'keyCode'>
): boolean {
  return isComposingRef || Boolean(event.isComposing) || event.keyCode === 229;
}

/**
 * Resolves the action for a keydown event inside the inline tab rename input.
 */
export function resolveTabRenameKeyAction(
  isComposingRef: boolean,
  event: TabRenameKeyEventLike
): TabRenameKeyAction {
  if (shouldIgnoreTabRenameKeyDown(isComposingRef, event)) {
    return 'ignore';
  }
  if (event.key === 'Enter') {
    return 'commit';
  }
  if (event.key === 'Escape') {
    return 'cancel';
  }
  return 'ignore';
}

/**
 * Builds the tab tooltip while preserving the real file path (or original filename).
 */
export function getTabTooltip(
  doc: Pick<MarkdownDocument, 'name' | 'filePath' | 'displayName'>,
  renameHint: string
): string {
  const displayName = getTabDisplayName(doc);
  const sourceLabel = doc.filePath || doc.name;
  const hint = renameHint.trim();
  const base =
    doc.displayName && displayName !== sourceLabel
      ? `${displayName} (${sourceLabel})`
      : sourceLabel;
  return hint ? `${base} · ${hint}` : base;
}
