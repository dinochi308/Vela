import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { emit, listen } from '@tauri-apps/api/event';
import { usePreferences } from '../hooks/usePreferences';
import type { UpdateProgressState } from '../utils/updateCheck';
import { UpdateProgressCard } from './UpdateProgressCard';

const INITIAL_PROGRESS: UpdateProgressState = {
  stage: 'downloading',
  currentVersion: __APP_VERSION__,
  targetVersion: __APP_VERSION__,
  progress: 0,
};

/**
 * Standalone entry rendered inside the frameless bottom-right Tauri child
 * window (`?window=update-progress`). Stays synchronized with the main window
 * and Rust updater via Tauri events and an initial state pull so it never
 * misses early progress updates.
 */
export function UpdateProgressWindow() {
  const { stylePreset, t } = usePreferences();
  const [progressState, setProgressState] = useState<UpdateProgressState>(INITIAL_PROGRESS);

  useEffect(() => {
    let active = true;
    void invoke<UpdateProgressState | null>('get_update_progress_state')
      .then((initial) => {
        if (active && initial) {
          setProgressState(initial);
        }
      })
      .catch(() => {
        // Ignore if not yet initialized
      });

    const unlistenPromise = listen<UpdateProgressState>('vela:update-progress', (event) => {
      if (active && event.payload) {
        setProgressState(event.payload);
      }
    });

    return () => {
      active = false;
      void unlistenPromise.then((unlisten) => unlisten());
    };
  }, []);

  const handleCancel = () => {
    void invoke('cancel_app_update').catch(() => {});
    void emit('vela:update-cancel-requested', {}).catch(() => {});
  };

  const handleClose = () => {
    if (progressState.stage === 'downloading') {
      handleCancel();
      return;
    }
    void invoke('close_update_progress_window').catch(() => {});
  };

  const handleRetry = () => {
    void emit('vela:update-retry-requested', {}).catch(() => {});
  };

  return (
    <div className="w-screen h-screen bg-surface-container overflow-hidden">
      <UpdateProgressCard
        state={progressState}
        stylePreset={stylePreset}
        t={t}
        onRetry={handleRetry}
        onCancel={handleCancel}
        onClose={handleClose}
        standaloneWindow
      />
    </div>
  );
}
