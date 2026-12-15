import { AlertCircle, CheckCircle2, RefreshCw, X } from 'lucide-react';
import type { StylePreset, Translations } from '../i18n/translations';
import {
  canCloseProgressWindow,
  clampProgress,
  formatBytes,
  type UpdateProgressState,
} from '../utils/updateCheck';

export interface UpdateProgressCardProps {
  readonly state: UpdateProgressState;
  readonly stylePreset: StylePreset;
  readonly t: Translations;
  readonly onRetry?: () => void;
  readonly onCancel?: () => void;
  readonly onClose?: () => void;
  /** True when rendered inside the dedicated frameless Tauri child window. */
  readonly standaloneWindow?: boolean;
}

export function resolveUpdateStageLabel(state: UpdateProgressState, t: Translations): string {
  switch (state.stage) {
    case 'downloading': {
      if (
        typeof state.downloadedBytes === 'number' &&
        typeof state.totalBytes === 'number' &&
        state.totalBytes > 0
      ) {
        return `${t.updateStageDownloading} (${formatBytes(state.downloadedBytes)} / ${formatBytes(state.totalBytes)})`;
      }
      return t.updateStageDownloading;
    }
    case 'verifying':
      return t.updateStageVerifying;
    case 'saving':
      return t.updateStageSaving;
    case 'applying':
      return t.updateStageApplying;
    case 'restarting':
      return t.updateStageRestarting;
    case 'completed':
      return t.updateStageCompleted;
    case 'offline':
      return t.updateErrorOffline;
    case 'error':
      switch (state.errorCode) {
        case 'offline':
          return t.updateErrorOffline;
        case 'timeout':
          return t.updateErrorTimeout;
        case 'invalid-manifest':
          return t.updateErrorInvalidManifest;
        case 'signature-invalid':
          return t.updateErrorSignature;
        case 'checksum-mismatch':
          return t.updateErrorChecksum;
        case 'save-failed':
          return t.updateErrorSave(state.errorMessage);
        case 'apply-failed':
          return t.updateErrorApply(state.errorMessage);
        case 'download-failed':
          return t.updateErrorDownload;
        default:
          return state.errorMessage || t.updateFailed;
      }
    default:
      return t.updateChecking;
  }
}

export function UpdateProgressCard({
  state,
  stylePreset,
  t,
  onRetry,
  onCancel,
  onClose,
  standaloneWindow = false,
}: UpdateProgressCardProps) {
  const isMono = stylePreset === 'mono';
  const isTerminal = stylePreset === 'terminal';

  const radiusCls = isTerminal
    ? 'rounded-none'
    : isMono
      ? 'rounded-[2px]'
      : 'rounded-md';

  const outerRadiusCls = standaloneWindow
    ? isTerminal
      ? 'rounded-none border-outline'
      : 'rounded-none border-outline-variant'
    : isTerminal
      ? 'rounded-none border-outline shadow-2xl'
      : isMono
        ? 'rounded-[3px] border-outline-variant shadow-2xl'
        : 'rounded-lg border-outline-variant shadow-2xl';

  const pct = clampProgress(state.progress);
  const isError = state.stage === 'error' || state.stage === 'offline';
  const isDone = state.stage === 'completed' || state.stage === 'restarting';
  const isDownloading = state.stage === 'downloading';
  const headerCloseAction = isDownloading && onCancel ? onCancel : onClose;
  const closable = canCloseProgressWindow(state.stage) && Boolean(headerCloseAction);
  const statusText = resolveUpdateStageLabel(state, t);

  return (
    <div
      role="status"
      aria-live="polite"
      className={`${
        standaloneWindow ? 'w-full h-full flex flex-col justify-between' : 'fixed bottom-10 right-4 z-50 w-[360px] max-w-[calc(100vw-1.5rem)]'
      } border bg-surface-container text-on-surface select-none overflow-hidden ${outerRadiusCls}`}
    >
      {/* Header */}
      <div
        data-tauri-drag-region={standaloneWindow ? '' : undefined}
        className="flex items-center gap-2 px-3.5 py-2.5 border-b border-outline-variant bg-surface-container-low"
      >
        {isError ? (
          <AlertCircle className="w-3.5 h-3.5 text-status-error flex-shrink-0" strokeWidth={1.75} />
        ) : isDone ? (
          <CheckCircle2 className="w-3.5 h-3.5 text-status-stable flex-shrink-0" strokeWidth={1.75} />
        ) : (
          <RefreshCw
            className="w-3.5 h-3.5 text-accent flex-shrink-0 animate-spin"
            strokeWidth={1.75}
          />
        )}
        <span className="text-xs font-headline font-semibold text-on-surface truncate">
          {t.updateWindowTitle}
        </span>
        <span className="flex-1" />
        <span
          className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 bg-accent-tint text-accent whitespace-nowrap flex-shrink-0 ${
            isTerminal ? 'rounded-none' : 'rounded-[3px]'
          }`}
        >
          v{state.currentVersion} → v{state.targetVersion}
        </span>
        {closable && headerCloseAction && (
          <button
            type="button"
            onClick={headerCloseAction}
            aria-label={isDownloading ? t.updateCancel : t.updateDismiss}
            title={isDownloading ? t.updateCancel : t.updateDismiss}
            className="p-1 text-on-surface-muted hover:text-on-surface hover:bg-surface-variant rounded-[3px] flex-shrink-0"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
        )}
      </div>

      {/* Body: Progress bar + status */}
      <div className="px-3.5 py-3 space-y-2.5 flex-1 flex flex-col justify-between">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span
              className={`leading-snug break-words ${
                isError ? 'text-status-error font-medium' : 'text-on-surface-variant'
              }`}
              title={statusText}
            >
              {statusText}
            </span>
            {!isError && (
              <span className="font-mono tabular-nums text-on-surface font-medium whitespace-nowrap flex-shrink-0">
                {pct}%
              </span>
            )}
          </div>

          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            className={`w-full h-2 bg-surface-dim border border-outline-variant overflow-hidden ${
              isTerminal ? 'rounded-none' : 'rounded-full'
            }`}
          >
            <div
              className={`h-full transition-all duration-200 ease-out ${
                isError
                  ? 'bg-status-error'
                  : isDone
                    ? 'bg-status-stable'
                    : 'bg-accent'
              }`}
              style={{ width: `${isError ? Math.max(pct, 8) : pct}%` }}
            />
          </div>
        </div>

        {/* Footer cancel button while downloading */}
        {isDownloading && onCancel && (
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className={`h-7 px-2.5 whitespace-nowrap bg-surface-dim border border-outline-variant text-xs text-on-surface-variant hover:text-on-surface hover:bg-surface-variant transition-colors ${radiusCls}`}
            >
              {t.updateCancel}
            </button>
          </div>
        )}

        {/* Footer actions on error */}
        {isError && (
          <div className="flex items-center justify-end gap-2 pt-1">
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className={`h-7 px-2.5 whitespace-nowrap bg-surface-dim border border-outline-variant text-xs text-on-surface-variant hover:text-on-surface hover:bg-surface-variant transition-colors ${radiusCls}`}
              >
                {t.updateDismiss}
              </button>
            )}
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className={`h-7 px-3 whitespace-nowrap bg-accent hover:bg-accent-hover text-accent-foreground text-xs font-medium transition-colors ${radiusCls}`}
              >
                {t.updateRetry}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
