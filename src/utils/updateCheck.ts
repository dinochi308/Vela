// Pure helpers for the auto-update state machine.
// Network check, download, SHA-256 verification, and in-place replacement run
// on the Rust side (no webview CSP involved, no NSIS/MSI installer wizard).

export type UpdateCheckStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'no-update'
  | 'downloading'
  | 'verifying'
  | 'saving'
  | 'applying'
  | 'restarting'
  | 'completed'
  | 'error'
  | 'offline';

export type UpdateErrorCode =
  | 'offline'
  | 'timeout'
  | 'invalid-manifest'
  | 'signature-invalid'
  | 'download-failed'
  | 'checksum-mismatch'
  | 'save-failed'
  | 'apply-failed'
  | 'unknown';

export interface UpdateInfo {
  readonly version: string;
  readonly notes: string;
  readonly url?: string;
  readonly sha256?: string;
  readonly pubDate?: string;
  readonly signature?: string;
}

export interface UpdateProgressState {
  readonly stage: UpdateCheckStatus;
  readonly currentVersion: string;
  readonly targetVersion: string;
  readonly progress: number;
  readonly downloadedBytes?: number;
  readonly totalBytes?: number;
  readonly errorCode?: UpdateErrorCode;
  readonly errorMessage?: string;
}

/** Raw shape of an update manifest / updater result object that we rely on. */
export interface UpdaterUpdateLike {
  readonly version?: unknown;
  readonly body?: unknown;
  readonly notes?: unknown;
  readonly url?: unknown;
  readonly sha256?: unknown;
  readonly pubDate?: unknown;
  readonly signature?: unknown;
}

/**
 * Maps a thrown check() error onto offline vs generic error using the
 * navigator's online flag; network-flavored messages count as offline even
 * if navigator.onLine was optimistic.
 */
export function classifyCheckFailure(err: unknown, online: boolean): 'offline' | 'error' {
  if (!online) return 'offline';
  const message = err instanceof Error ? err.message : String(err);
  if (
    /network|offline|dns|timed?\s?out|connection|failed to fetch|ECONN|ENOTFOUND|socket/i.test(
      message
    )
  ) {
    return 'offline';
  }
  return 'error';
}

/**
 * Classifies an error from any update stage into a structured UpdateErrorCode
 * for clear bilingual user messaging.
 */
export function classifyUpdateError(
  err: unknown,
  online: boolean,
  fallback: UpdateErrorCode = 'unknown'
): UpdateErrorCode {
  if (!online) return 'offline';
  const message = err instanceof Error ? err.message : String(err);
  if (/signature|ed25519|untrusted|public\s+key/i.test(message)) {
    return 'signature-invalid';
  }
  if (/sha-?256|checksum|hash\s*mismatch|integrity/i.test(message)) {
    return 'checksum-mismatch';
  }
  if (/timed?\s?out|timeout/i.test(message)) {
    return 'timeout';
  }
  if (/network|offline|dns|connection|failed to fetch|ECONN|ENOTFOUND|socket|connect/i.test(message)) {
    return 'offline';
  }
  if (/manifest|json|parse|invalid\s+url|scheme/i.test(message)) {
    return 'invalid-manifest';
  }
  if (/save|write\s+failed|whitelist|draft/i.test(message)) {
    return 'save-failed';
  }
  if (/apply|replace|backup|rollback|relaunch|spawn/i.test(message)) {
    return 'apply-failed';
  }
  return fallback;
}

/**
 * Extracts display info from an update manifest or updater Update object.
 * A missing or non-string version yields null (treated as no-update); notes
 * fall back to ''.
 */
export function pickUpdateInfo(update: UpdaterUpdateLike | null | undefined): UpdateInfo | null {
  if (!update || typeof update.version !== 'string' || update.version.length === 0) {
    return null;
  }
  const notes =
    typeof update.notes === 'string'
      ? update.notes
      : typeof update.body === 'string'
        ? update.body
        : '';
  const info: UpdateInfo = {
    version: update.version,
    notes,
    ...(typeof update.url === 'string' && update.url.length > 0 ? { url: update.url } : {}),
    ...(typeof update.sha256 === 'string' && update.sha256.length > 0
      ? { sha256: update.sha256 }
      : {}),
    ...(typeof update.pubDate === 'string' && update.pubDate.length > 0
      ? { pubDate: update.pubDate }
      : {}),
    ...(typeof update.signature === 'string' && update.signature.length > 0
      ? { signature: update.signature }
      : {}),
  };
  return info;
}

/** Clamps a progress percentage cleanly to [0, 100]. */
export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Maps raw download bytes onto the 0–85% range reserved for the download phase
 * (88% verifying, 92% auto-saving, 96% applying, 100% restarting).
 */
export function computeDownloadProgress(downloadedBytes: number, totalBytes?: number): number {
  if (!Number.isFinite(downloadedBytes) || downloadedBytes <= 0) return 0;
  if (!totalBytes || !Number.isFinite(totalBytes) || totalBytes <= 0) {
    // Unknown content-length: gently approach 80% without hitting 85%
    const mb = downloadedBytes / (1024 * 1024);
    return clampProgress(Math.min(80, Math.round(mb * 8)));
  }
  return clampProgress((downloadedBytes / totalBytes) * 85);
}

/** Returns true while an active download/verify/save/apply/restart is running. */
export function isUpdateInProgress(stage: UpdateCheckStatus): boolean {
  return (
    stage === 'downloading' ||
    stage === 'verifying' ||
    stage === 'saving' ||
    stage === 'applying' ||
    stage === 'restarting'
  );
}

/**
 * Returns true if the user can safely dismiss/close the progress window.
 * Closing is blocked during critical save/apply/restart transitions so the
 * user cannot accidentally interrupt an active file write or binary swap.
 */
export function canCloseProgressWindow(stage: UpdateCheckStatus): boolean {
  return stage !== 'saving' && stage !== 'applying' && stage !== 'restarting';
}

/**
 * Validates an optional custom update endpoint URL.
 * Allows https:// anywhere and http:// only on loopback (localhost / 127.0.0.1)
 * for local simulation testing.
 */
export function isValidUpdateEndpoint(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) return false;
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/** Formats byte counts into a compact human-readable string (e.g. "4.2 MB"). */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** True when the environment has the Tauri runtime. */
export function isTauriRuntime(
  win: Record<string, unknown> = window as unknown as Record<string, unknown>
): boolean {
  return '__TAURI_INTERNALS__' in win;
}
