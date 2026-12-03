import { X } from 'lucide-react';
import type { StylePreset, Translations } from '../i18n/translations';
import type { UpdateInfo } from '../utils/updateCheck';
import { openExternalVelaPage, VELA_GITHUB_RELEASES_URL } from '../utils/externalUrl';

export interface UpdateToastProps {
  readonly update: UpdateInfo;
  readonly stylePreset: StylePreset;
  readonly onDismiss: () => void;
  readonly t: Translations;
}

/**
 * Bottom-right prompt shown when an update is detected. Prompt-only: the
 * confirm button opens the GitHub Releases page so the user downloads and
 * installs themselves — no download, install or restart happens here.
 */
export function UpdateToast({ update, stylePreset, onDismiss, t }: UpdateToastProps) {
  const isSwiss = stylePreset === 'swiss';
  const isMono = stylePreset === 'mono';
  const isTerminal = stylePreset === 'terminal';

  const radiusCls = isTerminal
    ? 'rounded-none'
    : isMono
      ? 'rounded-[2px]'
      : isSwiss
        ? 'rounded-[4px]'
        : 'rounded-md';

  const notesSnippet = update.notes.trim().split('\n').slice(0, 3).join('\n').trim();

  return (
    <div
      role="status"
      className={`fixed bottom-10 right-4 z-50 w-80 border bg-surface-container shadow-2xl ${
        isTerminal
          ? 'rounded-none border-outline'
          : isMono || isSwiss
            ? 'rounded-[3px] border-outline-variant'
            : 'rounded-lg border-outline-variant'
      }`}
    >
      <div className={`flex items-center gap-2 px-3 py-2 border-b border-outline-variant ${radiusCls}`}>
        <span className="text-xs font-headline font-semibold text-on-surface truncate">
          {t.updateAvailableTitle(update.version)}
        </span>
        <span className="flex-1" />
        <button
          type="button"
          onClick={onDismiss}
          aria-label={t.updateDismiss}
          title={t.updateDismiss}
          className="p-1 text-on-surface-muted hover:text-on-surface hover:bg-surface-variant rounded-[3px]"
        >
          <X className="w-3.5 h-3.5" strokeWidth={1.5} />
        </button>
      </div>
      <div className="px-3 py-2.5 space-y-2.5">
        {notesSnippet && (
          <p className="text-[11px] text-on-surface-muted whitespace-pre-wrap leading-snug max-h-24 overflow-y-auto">
            {notesSnippet}
          </p>
        )}
        <p className="text-[10px] text-on-surface-muted leading-snug">{t.updateAvailableBody}</p>
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onDismiss}
            className={`h-7 px-2.5 bg-surface-dim border border-outline-variant text-xs text-on-surface-variant hover:text-on-surface hover:bg-surface-variant transition-colors ${radiusCls}`}
          >
            {t.updateDismiss}
          </button>
          <button
            type="button"
            onClick={() => openExternalVelaPage(VELA_GITHUB_RELEASES_URL)}
            className={`h-7 px-3 bg-accent hover:bg-accent-hover text-accent-foreground text-xs font-medium transition-colors ${radiusCls}`}
          >
            {t.updateConfirm}
          </button>
        </div>
      </div>
    </div>
  );
}
