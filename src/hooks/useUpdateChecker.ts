import { useCallback, useRef, useState } from 'react';
import {
  classifyCheckFailure,
  isTauriRuntime,
  pickUpdateInfo,
  type UpdateCheckStatus,
  type UpdateInfo,
  type UpdaterUpdateLike,
} from '../utils/updateCheck';

export interface UseUpdateCheckerResult {
  readonly status: UpdateCheckStatus;
  readonly update: UpdateInfo | null;
  /** mode 'startup' checks once per session; 'manual' always re-checks. */
  check: (mode: 'startup' | 'manual') => void;
  /** Hides the toast without losing the availability state. */
  dismiss: () => void;
}

/**
 * Wraps tauri-plugin-updater's check(). Prompt-only: nothing is ever
 * downloaded, installed or restarted — "available" only feeds the toast and
 * the settings row. Under web/Electron the plugin is absent: startup checks
 * are skipped entirely, and a manual check ends in 'error' (shown as
 * "update check failed" in Settings) without touching any undefined bridge.
 */
export function useUpdateChecker(): UseUpdateCheckerResult {
  const [status, setStatus] = useState<UpdateCheckStatus>('idle');
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const startupCheckedRef = useRef(false);
  const checkSeqRef = useRef(0);

  const check = useCallback((mode: 'startup' | 'manual') => {
    if (mode === 'startup') {
      if (startupCheckedRef.current) return;
      startupCheckedRef.current = true;
      // Skip entirely outside Tauri: no toast noise in the plain web app.
      if (!isTauriRuntime()) return;
    }

    const seq = ++checkSeqRef.current;
    setStatus('checking');
    void (async () => {
      try {
        const { check } = await import('@tauri-apps/plugin-updater');
        const found = await check();
        if (seq !== checkSeqRef.current) return;
        const info = pickUpdateInfo(found as UpdaterUpdateLike | null);
        if (info) {
          setUpdate(info);
          setStatus('available');
        } else {
          setUpdate(null);
          setStatus('no-update');
        }
      } catch (err) {
        if (seq !== checkSeqRef.current) return;
        setUpdate(null);
        setStatus(classifyCheckFailure(err, navigator.onLine !== false));
      }
    })();
  }, []);

  const dismiss = useCallback(() => {
    setStatus((prev) => (prev === 'available' ? 'idle' : prev));
  }, []);

  return { status, update, check, dismiss };
}
