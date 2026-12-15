// Pre-restart auto-save and untitled-tab draft recovery for in-app updates.
// Pure, dependency-injected so both desktop (Tauri) and web paths can be
// thoroughly unit-tested without mocking window globals.

import type { DesktopSaveResult, MarkdownDocument, NativeFileHandle } from '../types/document';

export const UPDATE_DRAFTS_STORAGE_KEY = 'vela-update-recovery-drafts-v1';

export interface RecoveryDraft {
  readonly id: string;
  readonly name: string;
  readonly displayName?: string;
  readonly content: string;
  readonly lastModified: string;
  readonly isDirty: boolean;
}

export interface AutoSaveBeforeUpdateOptions {
  readonly documents: readonly MarkdownDocument[];
  /** Writes a document with a known filePath back to disk (Tauri bridge). */
  readonly saveFile?: (filePath: string, content: string) => Promise<DesktopSaveResult>;
  /** Optional web File System Access handles keyed by document id. */
  readonly fileHandles?: ReadonlyMap<string, NativeFileHandle>;
  /** Persists untitled/unsaved-path drafts (Rust app_data_dir or storage). */
  readonly persistDrafts: (drafts: readonly RecoveryDraft[]) => Promise<{ ok: boolean; error?: string }>;
  /** Optional synchronous flush of tab state to localStorage. */
  readonly flushTabStorage?: () => void;
}

export interface AutoSaveBeforeUpdateResult {
  readonly ok: boolean;
  readonly savedFiles: string[];
  readonly savedDocIds: string[];
  readonly savedDraftCount: number;
  readonly failedTabName?: string;
  readonly error?: string;
}

/**
 * Determines whether an untitled (no filePath) document needs to be snapshotted
 * into recovery storage before restarting for an update.
 * Unmodified built-in sample documents do not need draft recovery.
 */
export function needsDraftRecovery(doc: MarkdownDocument): boolean {
  if (doc.filePath) return false;
  if (doc.isSample && !doc.isDirty) return false;
  return true;
}

/**
 * Auto-saves every open document before restarting to apply an update:
 * 1. Every dirty document backed by a real filePath (or NativeFileHandle) is
 *    written back to disk. If ANY write fails, aborts immediately with ok=false
 *    so the caller MUST cancel the restart.
 * 2. Every untitled / unsaved-path document is serialized as a RecoveryDraft
 *    and persisted via `persistDrafts` (Rust app_data_dir on desktop) so it
 *    is automatically restored after Vela restarts. If persisting drafts fails,
 *    aborts immediately with ok=false.
 */
export async function autoSaveAllBeforeUpdate(
  options: AutoSaveBeforeUpdateOptions
): Promise<AutoSaveBeforeUpdateResult> {
  const savedFiles: string[] = [];
  const savedDocIds: string[] = [];
  const drafts: RecoveryDraft[] = [];

  for (const doc of options.documents) {
    if (doc.filePath) {
      if (!doc.isDirty) continue;
      if (!options.saveFile) {
        return {
          ok: false,
          savedFiles,
          savedDocIds,
          savedDraftCount: 0,
          failedTabName: doc.displayName || doc.name,
          error: 'Desktop save bridge unavailable',
        };
      }
      try {
        const res = await options.saveFile(doc.filePath, doc.content);
        if (!res || !res.ok) {
          return {
            ok: false,
            savedFiles,
            savedDocIds,
            savedDraftCount: 0,
            failedTabName: doc.displayName || doc.name,
            error: res?.error || 'Failed to save file',
          };
        }
        savedFiles.push(doc.filePath);
        savedDocIds.push(doc.id);
      } catch (err) {
        return {
          ok: false,
          savedFiles,
          savedDocIds,
          savedDraftCount: 0,
          failedTabName: doc.displayName || doc.name,
          error: err instanceof Error ? err.message : String(err),
        };
      }
      continue;
    }

    // Web File System Access API handle if available and dirty
    const handle = options.fileHandles?.get(doc.id);
    if (handle && doc.isDirty) {
      try {
        const writable = await handle.createWritable();
        await writable.write(doc.content);
        await writable.close();
        savedFiles.push(doc.name);
        savedDocIds.push(doc.id);
        continue;
      } catch (err) {
        return {
          ok: false,
          savedFiles,
          savedDocIds,
          savedDraftCount: 0,
          failedTabName: doc.displayName || doc.name,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }

    if (needsDraftRecovery(doc)) {
      drafts.push({
        id: doc.id,
        name: doc.name,
        ...(doc.displayName ? { displayName: doc.displayName } : {}),
        content: doc.content,
        lastModified: doc.lastModified,
        isDirty: doc.isDirty ?? true,
      });
    }
  }

  // Always call persistDrafts so stale drafts from a prior run are cleared when
  // drafts is empty, and new drafts are atomically persisted when non-empty.
  try {
    const draftRes = await options.persistDrafts(drafts);
    if (!draftRes || !draftRes.ok) {
      return {
        ok: false,
        savedFiles,
        savedDocIds,
        savedDraftCount: 0,
        failedTabName: drafts[0]?.displayName || drafts[0]?.name,
        error: draftRes?.error || 'Failed to save untitled tab drafts',
      };
    }
  } catch (err) {
    return {
      ok: false,
      savedFiles,
      savedDocIds,
      savedDraftCount: 0,
      failedTabName: drafts[0]?.displayName || drafts[0]?.name,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  try {
    options.flushTabStorage?.();
  } catch {
    // localStorage flush is best-effort because Rust draft storage is authoritative
  }

  return {
    ok: true,
    savedFiles,
    savedDocIds,
    savedDraftCount: drafts.length,
  };
}

/**
 * Merges recovered untitled drafts back into the open documents list on startup
 * after an update restart. Preserves existing documents, avoids duplicating any
 * tab already restored from localStorage with the same id, and ensures recovered
 * content is never lost.
 */
export function mergeRecoveredDrafts(
  existingDocs: readonly MarkdownDocument[],
  drafts: readonly RecoveryDraft[]
): { documents: MarkdownDocument[]; recoveredCount: number } {
  if (!Array.isArray(drafts) || drafts.length === 0) {
    return { documents: [...existingDocs], recoveredCount: 0 };
  }

  const next = [...existingDocs];
  let recoveredCount = 0;

  for (const draft of drafts) {
    if (!draft || typeof draft.id !== 'string' || typeof draft.content !== 'string') {
      continue;
    }
    const existingIdx = next.findIndex((d) => d.id === draft.id);
    if (existingIdx >= 0) {
      // If localStorage had an older copy, update content to the recovery snapshot
      if (next[existingIdx].content !== draft.content) {
        next[existingIdx] = {
          ...next[existingIdx],
          content: draft.content,
          sizeBytes: new TextEncoder().encode(draft.content).length,
          lastModified: draft.lastModified || next[existingIdx].lastModified,
          isDirty: true,
        };
        recoveredCount += 1;
      }
      continue;
    }

    const byteLength = new TextEncoder().encode(draft.content).length;
    next.push({
      id: draft.id,
      name: draft.name || 'untitled.md',
      ...(draft.displayName ? { displayName: draft.displayName } : {}),
      folder: 'local',
      content: draft.content,
      sizeBytes: byteLength,
      lastModified: draft.lastModified || '',
      isSample: false,
      isDirty: true,
    });
    recoveredCount += 1;
  }

  return { documents: next, recoveredCount };
}
