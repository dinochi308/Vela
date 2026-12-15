import { useCallback, useEffect, useRef, useState } from 'react';
import {
  classifyCheckFailure,
  classifyUpdateError,
  isTauriRuntime,
  isUpdateInProgress,
  isValidUpdateEndpoint,
  pickUpdateInfo,
  type UpdateCheckStatus,
  type UpdateErrorCode,
  type UpdateInfo,
  type UpdateProgressState,
  type UpdaterUpdateLike,
} from '../utils/updateCheck';
import type { AutoSaveBeforeUpdateResult } from '../utils/updateAutoSave';

const UPDATE_ENDPOINT_STORAGE_KEY = 'vela-update-endpoint';

export interface UseUpdateCheckerOptions {
  /** Called right before applying/restarting; MUST succeed before restart. */
  readonly onAutoSaveBeforeRestart?: () => Promise<AutoSaveBeforeUpdateResult>;
}

export interface UseUpdateCheckerResult {
  readonly status: UpdateCheckStatus;
  readonly checkErrorCode: UpdateErrorCode | null;
  readonly update: UpdateInfo | null;
  readonly progressState: UpdateProgressState | null;
  /** True when the fallback in-app progress card should be shown in the main window. */
  readonly showInlineProgress: boolean;
  /** mode 'startup' checks once per session; 'manual' always re-checks. */
  readonly check: (mode: 'startup' | 'manual') => void;
  /** Starts downloading, verifying, auto-saving, applying, and restarting. */
  readonly startUpdate: () => void;
  /** Cancels an active download, cleans up staging files, and restores a clean state. */
  readonly cancelUpdate: () => void;
  /** Hides the toast or closes the progress panel without breaking current session. */
  readonly dismiss: () => void;
}

function readCustomEndpointOverride(): string | undefined {
  try {
    const raw = window.localStorage.getItem(UPDATE_ENDPOINT_STORAGE_KEY);
    if (raw && isValidUpdateEndpoint(raw)) {
      return raw.trim();
    }
  } catch {
    // Ignore storage errors
  }
  return undefined;
}

/**
 * Full in-app auto-updater hook (no NSIS/MSI installer wizard).
 * - check(): only queries manifest metadata; NEVER downloads or installs automatically.
 * - startUpdate(): user-triggered; opens the Tauri bottom-right floating progress
 *   window, streams download + SHA-256 verification on Rust side, runs
 *   onAutoSaveBeforeRestart() (aborting restart if auto-save fails), then applies
 *   in-place binary replacement and restarts Vela.
 */
export function useUpdateChecker(
  options: UseUpdateCheckerOptions = {}
): UseUpdateCheckerResult {
  const [status, setStatus] = useState<UpdateCheckStatus>('idle');
  const [checkErrorCode, setCheckErrorCode] = useState<UpdateErrorCode | null>(null);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [progressState, setProgressState] = useState<UpdateProgressState | null>(null);
  const [usingChildWindow, setUsingChildWindow] = useState<boolean>(false);

  const startupCheckedRef = useRef(false);
  const checkSeqRef = useRef(0);
  const updateRef = useRef<UpdateInfo | null>(null);
  const statusRef = useRef<UpdateCheckStatus>('idle');
  const canceledRef = useRef(false);
  const autoSaveRef = useRef(options.onAutoSaveBeforeRestart);

  useEffect(() => {
    updateRef.current = update;
  }, [update]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    autoSaveRef.current = options.onAutoSaveBeforeRestart;
  }, [options.onAutoSaveBeforeRestart]);

  const syncProgressState = useCallback(async (next: UpdateProgressState) => {
    setProgressState(next);
    setStatus(next.stage);
    if (isTauriRuntime()) {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('set_update_progress_state', { progressState: next });
      } catch {
        // Ignore if window not open yet
      }
    }
  }, []);

  const check = useCallback((mode: 'startup' | 'manual') => {
    if (isUpdateInProgress(statusRef.current)) return;

    if (mode === 'startup') {
      if (startupCheckedRef.current) return;
      startupCheckedRef.current = true;
      // Skip entirely outside Tauri: no toast noise in the plain web app.
      if (!isTauriRuntime()) return;
    }

    const seq = ++checkSeqRef.current;
    setCheckErrorCode(null);
    setStatus('checking');

    void (async () => {
      try {
        const endpointOverride = readCustomEndpointOverride();
        let found: UpdaterUpdateLike | null = null;

        if (isTauriRuntime()) {
          const { invoke } = await import('@tauri-apps/api/core');
          found = await invoke<UpdaterUpdateLike | null>('check_app_update', {
            endpointOverride: endpointOverride ?? null,
          });
        } else if (endpointOverride) {
          const res = await fetch(endpointOverride, { cache: 'no-store' });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          found = (await res.json()) as UpdaterUpdateLike;
        } else {
          throw new Error('Desktop updater unavailable in web mode');
        }

        if (seq !== checkSeqRef.current) return;
        const info = pickUpdateInfo(found);
        if (info) {
          setUpdate(info);
          setCheckErrorCode(null);
          setStatus('available');
        } else {
          setUpdate(null);
          setCheckErrorCode(null);
          setStatus('no-update');
        }
      } catch (err) {
        if (seq !== checkSeqRef.current) return;
        setUpdate(null);
        const online = navigator.onLine !== false;
        setCheckErrorCode(classifyUpdateError(err, online));
        setStatus(classifyCheckFailure(err, online));
      }
    })();
  }, []);

  const startUpdate = useCallback(() => {
    const target = updateRef.current;
    if (!target || isUpdateInProgress(statusRef.current)) return;

    const currentVersion = __APP_VERSION__;
    const targetVersion = target.version;
    canceledRef.current = false;

    void (async () => {
      const initial: UpdateProgressState = {
        stage: 'downloading',
        currentVersion,
        targetVersion,
        progress: 0,
      };

      if (!isTauriRuntime()) {
        setUsingChildWindow(false);
        await syncProgressState({
          ...initial,
          stage: 'error',
          errorCode: 'apply-failed',
          errorMessage: 'In-app update requires the Vela desktop app.',
        });
        return;
      }

      const { invoke } = await import('@tauri-apps/api/core');
      const { listen } = await import('@tauri-apps/api/event');

      let unlistenProgress: (() => void) | null = null;

      try {
        // Open the dedicated bottom-right floating progress window
        try {
          await invoke('open_update_progress_window', { initialState: initial });
          setUsingChildWindow(true);
        } catch {
          // Fall back to in-app bottom-right card if child window fails
          setUsingChildWindow(false);
        }

        setProgressState(initial);
        setStatus('downloading');

        unlistenProgress = await listen<UpdateProgressState>('vela:update-progress', (event) => {
          if (event.payload) {
            setProgressState(event.payload);
            setStatus(event.payload.stage);
          }
        });

        // Step 1 & 2: Download + Ed25519 signature & SHA-256 verify (and extract if .zip) on Rust side
        const stagedPath = await invoke<string>('download_and_verify_update', {
          manifest: {
            version: target.version,
            notes: target.notes,
            url: target.url ?? '',
            sha256: target.sha256 ?? '',
            pubDate: target.pubDate ?? null,
            signature: target.signature ?? null,
          },
          endpointOverride: readCustomEndpointOverride() ?? null,
        });

        if (canceledRef.current) {
          return;
        }

        // Step 3: Auto-save all open files and snapshot untitled tabs BEFORE restart
        await syncProgressState({
          stage: 'saving',
          currentVersion,
          targetVersion,
          progress: 92,
        });

        if (autoSaveRef.current) {
          const saveRes = await autoSaveRef.current();
          if (!saveRes.ok) {
            const detail = saveRes.failedTabName
              ? `${saveRes.failedTabName} (${saveRes.error || 'write error'})`
              : saveRes.error;
            await syncProgressState({
              stage: 'error',
              currentVersion,
              targetVersion,
              progress: 92,
              errorCode: 'save-failed',
              errorMessage: detail,
            });
            return;
          }
        }

        // Step 4: Apply in-place binary replacement and restart Vela
        await syncProgressState({
          stage: 'applying',
          currentVersion,
          targetVersion,
          progress: 96,
        });

        await syncProgressState({
          stage: 'restarting',
          currentVersion,
          targetVersion,
          progress: 100,
        });

        await invoke('apply_staged_update', { stagedExePath: stagedPath });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (canceledRef.current || /cancel/i.test(message)) {
          canceledRef.current = false;
          setProgressState(null);
          setUsingChildWindow(false);
          setStatus(updateRef.current ? 'available' : 'idle');
          void invoke('close_update_progress_window').catch(() => {});
          return;
        }
        const errorCode = classifyUpdateError(
          err,
          navigator.onLine !== false,
          statusRef.current === 'applying' || statusRef.current === 'restarting'
            ? 'apply-failed'
            : 'download-failed'
        );
        await syncProgressState({
          stage: 'error',
          currentVersion,
          targetVersion,
          progress: progressState?.progress ?? 0,
          errorCode,
          errorMessage: message,
        });
      } finally {
        unlistenProgress?.();
      }
    })();
  }, [progressState?.progress, syncProgressState]);

  const cancelUpdate = useCallback(() => {
    if (statusRef.current !== 'downloading') return;
    canceledRef.current = true;
    setProgressState(null);
    setUsingChildWindow(false);
    setStatus(updateRef.current ? 'available' : 'idle');
    if (isTauriRuntime()) {
      void import('@tauri-apps/api/core').then(({ invoke }) =>
        invoke('cancel_app_update').catch(() => {})
      );
    }
  }, []);

  // Listen for Retry and Cancel actions from the bottom-right child progress window
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    let unlistenRetry: (() => void) | null = null;
    let unlistenCancel: (() => void) | null = null;

    void import('@tauri-apps/api/event').then(async ({ listen }) => {
      const fnRetry = await listen('vela:update-retry-requested', () => {
        if (active) {
          startUpdate();
        }
      });
      const fnCancel = await listen('vela:update-cancel-requested', () => {
        if (active) {
          cancelUpdate();
        }
      });
      if (active) {
        unlistenRetry = fnRetry;
        unlistenCancel = fnCancel;
      } else {
        fnRetry();
        fnCancel();
      }
    });

    return () => {
      active = false;
      unlistenRetry?.();
      unlistenCancel?.();
    };
  }, [startUpdate, cancelUpdate]);

  const dismiss = useCallback(() => {
    if (statusRef.current === 'downloading') {
      cancelUpdate();
      return;
    }
    if (isUpdateInProgress(statusRef.current)) return;
    setProgressState(null);
    setStatus((prev) => (prev === 'available' || prev === 'error' || prev === 'offline' ? 'idle' : prev));
    if (isTauriRuntime()) {
      void import('@tauri-apps/api/core').then(({ invoke }) =>
        invoke('close_update_progress_window').catch(() => {})
      );
    }
  }, [cancelUpdate]);

  const showInlineProgress = Boolean(progressState && !usingChildWindow);

  return {
    status,
    checkErrorCode,
    update,
    progressState,
    showInlineProgress,
    check,
    startUpdate,
    cancelUpdate,
    dismiss,
  };
}
