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

export const DEFAULT_STYLE_PRESET: StylePreset = 'studio';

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
  // One-time migration: swiss style was removed in v6, existing preferences
  // move to studio (same accent family, closest visual match).
  if (raw === 'swiss') return 'studio';
  if (raw === 'studio' || raw === 'paper' || raw === 'mono' || raw === 'terminal' || raw === 'christmas') {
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

/* Snow-fall theme switch (Christmas style only). 16 flakes fall over the
   viewport; the theme cross-fades underneath via a default View Transition at
   t=1200ms while the snow still covers the screen, the overlay starts fading
   at t=2400ms and is removed at t=3000ms (total ~3.0s). */
let snowOverlayActive = false;

function spawnSnowOverlay(prev: ThemeMode): void {
  const overlay = window.document.createElement('div');
  overlay.className = 'vela-snow-overlay';

  // Flakes are pure white in both modes (matches the white ❄ separators).
  // When the transition starts from light (old frame is a cream background)
  // a 0.5px warm-gray outline keeps white flakes readable, same rule as the
  // StatusBar separators.
  for (let i = 0; i < 16; i++) {
    const flake = window.document.createElement('span');
    flake.className = 'vela-snowflake';
    flake.style.left = `${(i / 16) * 100 + Math.random() * 4}vw`;
    flake.style.setProperty('--opacity', (0.65 + Math.random() * 0.35).toFixed(2));
    flake.style.setProperty('--dur', `${Math.round(1400 + Math.random() * 600)}ms`);
    flake.style.setProperty('--sway', `${Math.round(1800 + Math.random() * 800)}ms`);
    flake.style.setProperty('--delay', `${Math.round(Math.random() * 400)}ms`);

    const glyph = window.document.createElement('span');
    glyph.textContent = '❄';
    glyph.style.color = '#FFFFFF';
    if (prev === 'light') {
      glyph.style.webkitTextStroke = '0.5px rgba(74, 68, 56, 0.85)';
      glyph.style.textShadow = '0 0 0.5px rgba(74, 68, 56, 0.85)';
    }
    glyph.style.fontSize = `${Math.round(14 + Math.random() * 16)}px`;
    flake.appendChild(glyph);
    overlay.appendChild(flake);
  }

  window.document.body.appendChild(overlay);

  window.setTimeout(() => {
    overlay.classList.add('vela-snow-fade');
  }, 2400);

  window.setTimeout(() => {
    overlay.remove();
    snowOverlayActive = false;
  }, 3000);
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

  const stylePresetRef = useRef<StylePreset>(stylePreset);
  stylePresetRef.current = stylePreset;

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

      // Christmas style: snow-fall overlay with a progressive snow-front
      // reveal — same technique as the ripple, but a top-to-bottom feathered
      // linear mask (240px band) sweeps down in sync with the falling snow.
      // Requests while an overlay is live are ignored (mutex).
      if (stylePresetRef.current === 'christmas') {
        if (snowOverlayActive) return;
        snowOverlayActive = true;
        spawnSnowOverlay(themeRef.current); // t=0: snow and VT start together
        root.classList.add('vela-snow-swap');
        root.style.setProperty('--vela-snow-y', '0px');
        try {
          // t=0: the snow front pushes down from the top edge over 2200ms,
          // linear — the front tracks the flakes' linear fall so each screen
          // region changes color exactly as the snow passes it.
          const transition = doc.startViewTransition(() => {
            flushSync(() => setThemeState(next));
            if (next === 'dark') {
              root.classList.add('dark');
            } else {
              root.classList.remove('dark');
            }
          });
          let snowAnimation: Animation | null = null;

          transition.ready
            .then(() => {
              // Final value innerHeight + 240px: the 240px feather band fully
              // exits the bottom edge so the whole screen ends in the new theme.
              // fill: 'forwards' holds it after 2200ms — without it
              // --vela-snow-y would snap back to 0px, making the mask fully
              // transparent between animation end and pseudo-tree teardown
              // (the same one-frame old-theme flash fixed on the ripple).
              snowAnimation = root.animate(
                { '--vela-snow-y': ['0px', `${window.innerHeight + 240}px`] },
                {
                  duration: 2200,
                  easing: 'linear',
                  pseudoElement: '::view-transition-new(root)',
                  fill: 'forwards',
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
              root.classList.remove('vela-snow-swap');
              snowAnimation?.cancel();
              snowAnimation = null;
            });
        } catch {
          root.classList.remove('vela-snow-swap');
          suppressTransitionsForOneFrame();
          setThemeState(next);
        }
        return;
      }

      // Terminal style: CRT power-off/on collapse instead of the circular ripple
      const isCrt = stylePresetRef.current === 'terminal';
      if (isCrt) {
        root.classList.add('theme-switching', 'vela-crt');
        void window.getComputedStyle(root).backgroundColor;
        try {
          const transition = doc.startViewTransition(() => {
            flushSync(() => setThemeState(next));
            if (next === 'dark') {
              root.classList.add('dark');
            } else {
              root.classList.remove('dark');
            }
          });
          transition.finished
            .catch(() => {
              // Ensure cleanup even when transition aborts
            })
            .finally(() => {
              root.classList.remove('vela-crt', 'theme-switching');
            });
        } catch {
          root.classList.remove('vela-crt', 'theme-switching');
          suppressTransitionsForOneFrame();
          setThemeState(next);
        }
        return;
      }

      const { x, y } = resolveRippleOrigin(event);
      const maxRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );

      // Write the circle origin before startViewTransition so the mask's
      // var(--vela-wipe-x/y) is already in place when transition.ready fires.
      root.style.setProperty('--vela-wipe-x', `${x}px`);
      root.style.setProperty('--vela-wipe-y', `${y}px`);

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

        let wipeAnimation: Animation | null = null;

        transition.ready
          .then(() => {
            // Feathered circular mask reveal: radius ends at maxRadius + 120px
            // so the 120px feather band fully exits the screen. Ease-out makes
            // the covered area grow steadily from the click moment.
            // fill: 'forwards' holds the final radius after the animation ends;
            // without it --vela-wipe-r would snap back to the 0px initial value,
            // making the mask fully transparent for the frames between animation
            // end and pseudo-tree teardown — a one-frame flash of the old theme.
            wipeAnimation = root.animate(
              { '--vela-wipe-r': ['0px', `${maxRadius + 120}px`] },
              {
                duration: 950,
                easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)',
                pseudoElement: '::view-transition-new(root)',
                fill: 'forwards',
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
            // The captured pseudo-tree is gone at this point; drop the retained
            // fill state so nothing lingers across repeated toggles.
            wipeAnimation?.cancel();
            wipeAnimation = null;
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
