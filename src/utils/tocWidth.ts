import type { StorageLike } from './storageMigration';

export const TOC_WIDTH_STORAGE_KEY = 'vela-toc-width';

export const DEFAULT_TOC_WIDTH = 208; // matches the original w-52 (13rem)
export const MIN_TOC_WIDTH = 180;
export const MAX_TOC_WIDTH = 480;

/** Clamp a raw pixel width into the allowed sidebar range. */
export function clampTocWidth(raw: number): number {
  if (!Number.isFinite(raw)) return DEFAULT_TOC_WIDTH;
  return Math.min(MAX_TOC_WIDTH, Math.max(MIN_TOC_WIDTH, Math.round(raw)));
}

/** Read the persisted sidebar width, falling back to the default when absent or invalid. */
export function readStoredTocWidth(storage: StorageLike | null | undefined): number {
  if (!storage) return DEFAULT_TOC_WIDTH;
  try {
    const raw = storage.getItem(TOC_WIDTH_STORAGE_KEY);
    if (raw === null) return DEFAULT_TOC_WIDTH;
    return clampTocWidth(Number(raw));
  } catch {
    return DEFAULT_TOC_WIDTH;
  }
}

/** Persist the sidebar width (best-effort; storage errors are ignored). */
export function writeStoredTocWidth(storage: StorageLike | null | undefined, width: number): void {
  if (!storage?.setItem) return;
  try {
    storage.setItem(TOC_WIDTH_STORAGE_KEY, String(clampTocWidth(width)));
  } catch {
    // Ignore quota or read-only storage errors
  }
}
