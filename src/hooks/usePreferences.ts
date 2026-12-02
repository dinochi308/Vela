import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  TRANSLATIONS,
  type Locale,
  type StylePreset,
  type ThemeMode,
  type Translations,
} from '../i18n/translations';
import type { WidthMode } from '../types/document';
import { readStorageWithMigration, STORAGE_KEYS } from '../utils/storageMigration';

const THEME_STORAGE_KEY = STORAGE_KEYS.theme.key;
const LOCALE_STORAGE_KEY = STORAGE_KEYS.locale.key;
const STYLE_STORAGE_KEY = STORAGE_KEYS.style.key;
const WIDTH_STORAGE_KEY = 'vela_width_mode';
const LEGACY_THEME_STORAGE_KEY = STORAGE_KEYS.theme.legacyKey;
const LEGACY_LOCALE_STORAGE_KEY = STORAGE_KEYS.locale.legacyKey;
const LEGACY_STYLE_STORAGE_KEY = STORAGE_KEYS.style.legacyKey;

export const DEFAULT_STYLE_PRESET: StylePreset = 'swiss';

export type ThemeTransitionEvent =
  | {
      readonly clientX?: number;
      readonly clientY?: number;
      readonly currentTarget?: EventTarget | null;
    }
  | undefined;

interface ViewTransitionLike {
  readonly ready: Promise<void>;
  readonly finished: Promise<void>;
}

type DocumentWithViewTransition = Document & {
  startViewTransition?: (updateCallback: () => void | Promise<void>) => ViewTransitionLike;
};

export function normalizeStylePreset(raw: string | null | undefined): StylePreset {
  if (raw === 'precision') return 'studio';
  if (raw === 'nordic') return 'paper';
  if (
    raw === 'swiss' ||
    raw === 'studio' ||
    raw === 'paper' ||
    raw === 'mono' ||
    raw === 'terminal'
  ) {
    return raw;
  }
  return DEFAULT_STYLE_PRESET;
}

export function getDefaultFontSizeForStyle(style: StylePreset): number {
  if (style === 'studio') return 15.5;
  if (style === 'paper') return 16;
  return 15;
}

function suppressTransitionsForOneFrame(): void {
  const root = document.documentElement;
  root.classList.add('theme-switching');
  // Force style flush so transition suppression applies immediately
  void window.getComputedStyle(root).backgroundColor;
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      root.classList.remove('theme-switching');
    });
  });
}

function resolveRippleOrigin(event?: ThemeTransitionEvent): { x: number; y: number } {
  const fallbackX = Math.max(24, window.innerWidth - 64);
  const fallbackY = 22;

  if (!event) {
    return { x: fallbackX, y: fallbackY };
  }

  const hasPointerCoords =
    typeof event.clientX === 'number' &&
    typeof event.clientY === 'number' &&
    (event.clientX > 0 || event.clientY > 0);

  if (hasPointerCoords) {
    return { x: event.clientX as number, y: event.clientY as number };
  }

  if (event.currentTarget instanceof HTMLElement) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width > 0 || rect.height > 0) {
      return {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      };
    }
  }

  return { x: fallbackX, y: fallbackY };
}

function readInitialTheme(): ThemeMode {
  try {
    const saved = readStorageWithMigration(THEME_STORAGE_KEY, LEGACY_THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'dark';
}

function readInitialLocale(): Locale {
  try {
    const saved = readStorageWithMigration(LOCALE_STORAGE_KEY, LEGACY_LOCALE_STORAGE_KEY);
    if (saved === 'zh-TW' || saved === 'en') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'zh-TW';
}

function readInitialStyle(): StylePreset {
  try {
    const saved = readStorageWithMigration(STYLE_STORAGE_KEY, LEGACY_STYLE_STORAGE_KEY);
    return normalizeStylePreset(saved);
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_STYLE_PRESET;
}

function readInitialWidthMode(): WidthMode {
  try {
    const saved = window.localStorage.getItem(WIDTH_STORAGE_KEY);
    if (saved === 'standard' || saved === 'wide') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'standard';
}

export function usePreferences(): {
  theme: ThemeMode;
  setTheme: (next: ThemeMode, event?: ThemeTransitionEvent) => void;
  toggleTheme: (event?: ThemeTransitionEvent) => void;
  stylePreset: StylePreset;
  setStylePreset: (next: StylePreset) => void;
  widthMode: WidthMode;
  setWidthMode: (next: WidthMode) => void;
  locale: Locale;
  setLocale: (next: Locale) => void;
  t: Translations;
} {
  const [theme, setThemeState] = useState<ThemeMode>(readInitialTheme);
  const [stylePreset, setStylePresetState] = useState<StylePreset>(readInitialStyle);
  const [widthMode, setWidthModeState] = useState<WidthMode>(readInitialWidthMode);
  const [locale, setLocaleState] = useState<Locale>(readInitialLocale);

  const themeRef = useRef<ThemeMode>(theme);
  themeRef.current = theme;

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute('data-style', stylePreset);
    try {
      window.localStorage.setItem(STYLE_STORAGE_KEY, stylePreset);
    } catch {
      // Ignore storage errors
    }
  }, [stylePreset]);

  useEffect(() => {
    try {
      window.localStorage.setItem(WIDTH_STORAGE_KEY, widthMode);
    } catch {
      // Ignore storage errors
    }
  }, [widthMode]);

  useEffect(() => {
    document.documentElement.lang = locale === 'zh-TW' ? 'zh-Hant' : 'en';
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // Ignore storage errors
    }
  }, [locale]);

  const applyThemeWithRipple = useCallback(
    (next: ThemeMode, event?: ThemeTransitionEvent) => {
      if (next === themeRef.current) return;

      const root = document.documentElement;
      const doc = document as DocumentWithViewTransition;
      const prefersReducedMotion =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (prefersReducedMotion || typeof doc.startViewTransition !== 'function') {
        suppressTransitionsForOneFrame();
        setThemeState(next);
        return;
      }

      const { x, y } = resolveRippleOrigin(event);
      const maxRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );

      root.classList.add('theme-switching');
      void window.getComputedStyle(root).backgroundColor;

      try {
        const transition = doc.startViewTransition(() => {
          flushSync(() => {
            setThemeState(next);
          });
          if (next === 'dark') {
            root.classList.add('dark');
          } else {
            root.classList.remove('dark');
          }
        });

        transition.ready
          .then(() => {
            root.animate(
              {
                clipPath: [
                  `circle(0px at ${x}px ${y}px)`,
                  `circle(${maxRadius}px at ${x}px ${y}px)`,
                ],
              },
              {
                duration: 420,
                easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
                pseudoElement: '::view-transition-new(root)',
              }
            );
          })
          .catch(() => {
            // Fallback silently if transition is skipped
          });

        transition.finished
          .catch(() => {
            // Ensure cleanup even when transition aborts
          })
          .finally(() => {
            root.classList.remove('theme-switching');
          });
      } catch {
        root.classList.remove('theme-switching');
        suppressTransitionsForOneFrame();
        setThemeState(next);
      }
    },
    []
  );

  const setTheme = useCallback(
    (next: ThemeMode, event?: ThemeTransitionEvent) => {
      applyThemeWithRipple(next, event);
    },
    [applyThemeWithRipple]
  );

  const toggleTheme = useCallback(
    (event?: ThemeTransitionEvent) => {
      const next: ThemeMode = themeRef.current === 'dark' ? 'light' : 'dark';
      applyThemeWithRipple(next, event);
    },
    [applyThemeWithRipple]
  );

  const setStylePreset = useCallback((next: StylePreset) => {
    suppressTransitionsForOneFrame();
    setStylePresetState(next);
  }, []);

  const setWidthMode = useCallback((next: WidthMode) => {
    setWidthModeState(next);
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
  }, []);

  return {
    theme,
    setTheme,
    toggleTheme,
    stylePreset,
    setStylePreset,
    widthMode,
    setWidthMode,
    locale,
    setLocale,
    t: TRANSLATIONS[locale],
  };
}
