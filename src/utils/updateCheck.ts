// Pure helpers for the update-check state machine. The Tauri updater plugin
// performs the network check on the Rust side (no webview CSP involved);
// these helpers classify its outcome so the hook stays thin.

export type UpdateCheckStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'no-update'
  | 'error'
  | 'offline';

export interface UpdateInfo {
  readonly version: string;
  readonly notes: string;
}

/** Raw shape of tauri-plugin-updater's Update object that we rely on. */
export interface UpdaterUpdateLike {
  readonly version?: unknown;
  readonly body?: unknown;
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
 * Extracts display info from the updater's Update object. A missing or
 * non-string version yields null (treated as no-update); notes fall back
 * to ''.
 */
export function pickUpdateInfo(update: UpdaterUpdateLike | null | undefined): UpdateInfo | null {
  if (!update || typeof update.version !== 'string' || update.version.length === 0) {
    return null;
  }
  return {
    version: update.version,
    notes: typeof update.body === 'string' ? update.body : '',
  };
}

/** True when the environment has the Tauri runtime. */
export function isTauriRuntime(
  win: Record<string, unknown> = window as unknown as Record<string, unknown>
): boolean {
  return '__TAURI_INTERNALS__' in win;
}
