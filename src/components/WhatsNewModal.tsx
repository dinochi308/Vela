import { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import type { StylePreset, Translations } from '../i18n/translations';
import { getBuiltInChangelog } from '../data/changelog';
import { fetchReleaseNotes } from '../utils/whatsNew';

export interface WhatsNewModalProps {
  readonly version: string;
  readonly stylePreset: StylePreset;
  readonly onClose: () => void;
  readonly t: Translations;
}

/**
 * Shown once per new app version on startup. Release notes come from the
 * GitHub API (CSP: connect-src must allow api.github.com); any failure
 * falls back to the built-in changelog, and when neither is available the
 * dialog still shows the version with a neutral placeholder.
 */
export function WhatsNewModal({ version, stylePreset, onClose, t }: WhatsNewModalProps) {
  const [notes, setNotes] = useState<string | null>(null);
  const loadedRef = useRef(false);
  const isSwiss = stylePreset === 'swiss';
  const isMono = stylePreset === 'mono';
  const isTerminal = stylePreset === 'terminal';

  const radiusCls = isTerminal
    ? 'rounded-none border-outline'
    : isMono
      ? 'rounded-[2px] border-outline'
      : isSwiss
        ? 'rounded-[4px] border-outline'
        : 'rounded-lg border-outline-variant shadow-2xl';

  useEffect(() => {
    if (loadedRef.current) return;
    loadedRef.current = true;
    void fetchReleaseNotes().then((result) => {
      if (result) setNotes(result.notes);
    });
  }, []);

  const body = useMemo(() => {
    if (notes !== null) return notes;
    return getBuiltInChangelog(version);
  }, [notes, version]);

  return (
    <div
      className="fixed inset-0 z-50 bg-surface-dim/75 backdrop-blur-sm flex items-start justify-center pt-20 px-4"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-lg border bg-surface-container overflow-hidden ${radiusCls}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-outline-variant">
          <Sparkles className="w-4 h-4 text-accent flex-shrink-0" strokeWidth={1.5} />
          <span className="text-sm font-headline font-semibold text-on-surface">
            {t.whatsNewTitle}
          </span>
          <span className="text-[11px] font-mono px-1.5 py-0.5 rounded-[3px] bg-accent-tint text-accent flex-shrink-0">
            v{version}
          </span>
          <span className="flex-1" />
          <button
            type="button"
            onClick={onClose}
            aria-label={t.findClose}
            className={`p-1 text-on-surface-muted hover:text-on-surface hover:bg-surface-variant ${
              isTerminal ? 'rounded-none' : 'rounded-[3px]'
            }`}
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="px-5 py-4 max-h-80 overflow-y-auto">
          {body ? (
            <div className="space-y-1.5">
              {body.split('\n').map((line, i) => {
                const trimmed = line.trim();
                if (trimmed.length === 0) return null;
                const text = trimmed.replace(/^[-*•]\s*/, '');
                const isListItem = /^[-*•]\s*/.test(trimmed);
                return (
                  <p
                    key={i}
                    className={`text-xs text-on-surface-variant leading-relaxed ${
                      isListItem ? 'flex items-start gap-2' : ''
                    }`}
                  >
                    {isListItem && (
                      <span className="text-accent mt-0.5 flex-shrink-0" aria-hidden="true">
                        •
                      </span>
                    )}
                    <span>{text}</span>
                  </p>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-on-surface-muted">{t.whatsNewNotesUnavailable}</p>
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-outline-variant bg-surface-container-low flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className={`h-7 px-3 bg-accent hover:bg-accent-hover text-accent-foreground text-xs font-medium transition-colors ${
              isTerminal ? 'rounded-none' : isMono ? 'rounded-[2px]' : 'rounded-md'
            }`}
          >
            {t.whatsNewCloseBtn}
          </button>
        </div>
      </div>
    </div>
  );
}
