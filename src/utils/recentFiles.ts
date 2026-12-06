// Pure logic for the "Recent files" list: add / remove / clear / serialize.
// Kept free of React and DOM so it can be unit-tested directly.

import type { RecentFileEntry } from '../types/document';

export type { RecentFileEntry };

export const MAX_RECENT_FILES = 20;
export const RECENT_FILES_STORAGE_KEY = 'vela-recent-files-v1';

/**
 * Canonical key used to dedupe entries. Windows paths are compared
 * case-insensitively and with normalized separators so the same file opened
 * via different path spellings collapses into one entry.
 */
export function normalizeRecentKey(filePath: string): string {
  const trimmed = filePath.trim().replace(/\\/g, '/');
  // Windows drive-letter style paths (C:/...) are case-insensitive.
  if (/^[a-z]:\//i.test(trimmed) || trimmed.startsWith('//')) {
    return trimmed.toLowerCase();
  }
  return trimmed;
}

/**
 * Records an open. Dedupes by path (keeping the newest position), stamps the
 * open time, sorts by most-recent-first and enforces MAX_RECENT_FILES.
 * Pass an explicit lastOpenedAt to restore an entry (undo).
 */
export function addRecentFile(
  list: readonly RecentFileEntry[],
  entry: { filePath: string; name?: string; lastOpenedAt?: number }
): RecentFileEntry[] {
  const baseList: readonly RecentFileEntry[] = Array.isArray(list) ? list : [];
  if (!entry || typeof entry.filePath !== 'string' || entry.filePath.trim().length === 0) {
    return [...baseList];
  }
  const key = normalizeRecentKey(entry.filePath);
  const next = baseList.filter((e) => normalizeRecentKey(e.filePath) !== key);
  const name =
    typeof entry.name === 'string' && entry.name.length > 0
      ? entry.name
      : entry.filePath.replace(/\\/g, '/').split('/').pop() || entry.filePath;
  const lastOpenedAt =
    typeof entry.lastOpenedAt === 'number' && Number.isFinite(entry.lastOpenedAt)
      ? entry.lastOpenedAt
      : Date.now();
  next.unshift({ filePath: entry.filePath, name, lastOpenedAt });
  next.sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
  return next.slice(0, MAX_RECENT_FILES);
}

export function findRecentFile(
  list: readonly RecentFileEntry[],
  filePath: string
): RecentFileEntry | undefined {
  const key = normalizeRecentKey(filePath);
  return list.find((e) => normalizeRecentKey(e.filePath) === key);
}

/** Removes one entry, returning the new list and the removed entry (for undo). */
export function removeRecentFile(
  list: readonly RecentFileEntry[],
  filePath: string
): { list: RecentFileEntry[]; removed: RecentFileEntry | null } {
  const key = normalizeRecentKey(filePath);
  const removed = list.find((e) => normalizeRecentKey(e.filePath) === key) ?? null;
  if (!removed) return { list: [...list], removed: null };
  return { list: list.filter((e) => normalizeRecentKey(e.filePath) !== key), removed };
}

export function clearRecentFiles(): RecentFileEntry[] {
  return [];
}

/** "14:05" for entries opened today, "YYYY/MM/DD" otherwise. */
export function formatRecentTime(ms: number, now: number = Date.now()): string {
  const d = new Date(ms);
  const n = new Date(now);
  const sameDay =
    d.getFullYear() === n.getFullYear() &&
    d.getMonth() === n.getMonth() &&
    d.getDate() === n.getDate();
  const pad = (v: number) => String(v).padStart(2, '0');
  if (sameDay) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
}

export function serializeRecentFiles(list: readonly RecentFileEntry[]): string {
  return JSON.stringify(list);
}

/** Parses persisted JSON; drops malformed entries and caps the list. */
export function parseRecentFiles(raw: string | null): RecentFileEntry[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: RecentFileEntry[] = [];
    for (const item of parsed) {
      if (
        item &&
        typeof item === 'object' &&
        typeof (item as RecentFileEntry).filePath === 'string' &&
        (item as RecentFileEntry).filePath.trim().length > 0 &&
        typeof (item as RecentFileEntry).name === 'string' &&
        typeof (item as RecentFileEntry).lastOpenedAt === 'number' &&
        Number.isFinite((item as RecentFileEntry).lastOpenedAt)
      ) {
        valid.push({
          filePath: (item as RecentFileEntry).filePath,
          name: (item as RecentFileEntry).name,
          lastOpenedAt: (item as RecentFileEntry).lastOpenedAt,
        });
      }
    }
    valid.sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
    return valid.slice(0, MAX_RECENT_FILES);
  } catch {
    return [];
  }
}
