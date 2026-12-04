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
   at t=2400ms and is removed at t=3000ms (total ~3.0s).

   Refinements (2026-12-04): 1) gust rhythm — the front advances in 3 waves
   (surge–drift–surge) via multi-stop keyframes; 2) wavy front — an inline SVG
   <mask> with a 2-3 crest wavy edge (feGaussianBlur 40) replaces the 240px
   linear feather on ::view-transition-new(root); 3) a white mist trail rides
   the front and a top-edge snow drift grows in — both pure overlay DOM, the
   VT mask is untouched by them. */
let snowOverlayActive = false;

interface SnowOverlayParts {
  readonly trail: HTMLDivElement;
  readonly drift: HTMLDivElement;
  readonly wavePath: SVGPathElement | null;
}

/** Builds the wavy-front SVG <mask> (refine direction 2). The white area ends
    in a 2-3 crest wave (random phase, 40-60px height) starting just above the
    top edge; feGaussianBlur(130) feathers it in place of the old 240px linear
    band. The path is translated with the same gust keyframes as --vela-snow-y
    (attached in the christmas branch) so the front stays in lockstep. */
function spawnWaveMaskSvg(): SVGPathElement | null {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const crestCount = 2 + (Math.random() < 0.5 ? 1 : 0); // 2-3 crests
  const segCount = crestCount * 2; // crest/trough alternation across the width
  const crestStart = Math.random() < 0.5; // random phase: crest or trough first

  // Anchors alternate crest / trough; each crest is jittered independently so
  // the front looks organic. The whole edge sits ~290-360px above the top
  // edge so the blurred (σ=130) front's 2σ tail stays off-screen at t=0.
  const anchors: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= segCount; i++) {
    const isCrest = (i % 2 === 0) === crestStart;
    const x = (i / segCount) * w;
    const crestY = -300 + Math.random() * 10; // -300..-290, blur tail (2σ≈260px) stays off-screen at t=0
    const y = isCrest ? crestY : crestY - 40 - Math.random() * 20; // 40-60px 波高
    anchors.push({ x, y });
  }

  // Cubic chain with horizontal tangents at every anchor = smooth wave.
  // The white area's top edge sits at -2600 (designer-approved v3 fix): deep
  // enough that even at the gust end (endY = viewH+560) it stays far above the
  // mask region top (-400), so the reveal is cumulative — the new color stays
  // put above the front instead of the whole screen behaving like a sliding
  // 300px window (which reverted the top to the old theme from ~1630ms on).
  // The taller bbox also makes the -40%/180% filter region give >=3σ vertical
  // padding for σ=130, removing the blur-tail hard clip at bbox+124px.
  const dx = (w / segCount) * 0.45;
  let d = `M 0 -2600 L 0 ${anchors[0].y.toFixed(1)}`;
  for (let i = 1; i < anchors.length; i++) {
    const a = anchors[i - 1];
    const b = anchors[i];
    d += ` C ${(a.x + dx).toFixed(1)} ${a.y.toFixed(1)}, ${(b.x - dx).toFixed(
      1
    )} ${b.y.toFixed(1)}, ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
  }
  d += ` L ${w} -2600 Z`;

  const svg = window.document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'vela-snow-wave-svg');
  svg.setAttribute('aria-hidden', 'true');

  const defs = window.document.createElementNS('http://www.w3.org/2000/svg', 'defs');
  const filter = window.document.createElementNS('http://www.w3.org/2000/svg', 'filter');
  filter.setAttribute('id', 'vela-snow-wave-blur');
  filter.setAttribute('x', '-40%');
  filter.setAttribute('y', '-40%');
  filter.setAttribute('width', '180%');
  filter.setAttribute('height', '180%');
  const blur = window.document.createElementNS('http://www.w3.org/2000/svg', 'feGaussianBlur');
  blur.setAttribute('stdDeviation', '130');
  filter.appendChild(blur);

  const mask = window.document.createElementNS('http://www.w3.org/2000/svg', 'mask');
  mask.setAttribute('id', 'vela-snow-wave');
  mask.setAttribute('maskUnits', 'userSpaceOnUse');
  mask.setAttribute('x', '-200');
  mask.setAttribute('y', '-400');
  mask.setAttribute('width', `${w + 400}`);
  mask.setAttribute('height', `${h + 800}`);

  const path = window.document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('class', 'vela-snow-wave-path');
  path.setAttribute('fill', '#fff');
  path.setAttribute('filter', 'url(#vela-snow-wave-blur)');
  path.setAttribute('d', d);

  mask.appendChild(path);
  defs.appendChild(filter);
  defs.appendChild(mask);
  svg.appendChild(defs);
  window.document.body.appendChild(svg);
  return path;
}

function spawnSnowOverlay(prev: ThemeMode): SnowOverlayParts {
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

  // Snow trail (refine direction 3a): a full-width white mist band with a
  // solid top edge and a feathered bottom that rides the moving front —
  // animated with the same WAAPI parameters as --vela-snow-y (attached in the
  // christmas branch below so all parts share the gust keyframes).
  const trail = window.document.createElement('div');
  trail.className = 'vela-snow-trail';
  overlay.appendChild(trail);

  // Top snow drift (refine direction 3b): a white silhouette pinned to the
  // top edge (10-14px, wavy bottom edge via rounded bumps) that grows downward
  // (scaleY 0 -> 1, transform-origin top) as the front sweeps past. In light
  // mode a 0.5px warm-gray drop shadow keeps it readable on the cream
  // background — same rule as the flakes' outline.
  const drift = window.document.createElement('div');
  drift.className = 'vela-snow-drift';
  const BUMP_COUNT = 9;
  const seg = 100 / BUMP_COUNT;
  for (let i = 0; i < BUMP_COUNT; i++) {
    const bump = window.document.createElement('span');
    bump.className = 'vela-snow-drift-bump';
    bump.style.left = `${i * seg - 2}%`;
    bump.style.width = `${seg + 4}%`;
    bump.style.height = `${Math.round(8 + Math.random() * 6)}px`;
    drift.appendChild(bump);
  }
  drift.style.filter =
    prev === 'light'
      ? 'blur(2px) drop-shadow(0 0.6px 0.6px rgba(74, 68, 56, 0.8))'
      : 'blur(2px)';
  overlay.appendChild(drift);

  // Wavy front mask (refine direction 2): lives directly on <body> (not in
  // the overlay) so the overlay's fade-out opacity can never dim the mask
  // while the View Transition is still presenting.
  const wavePath = spawnWaveMaskSvg();

  window.document.body.appendChild(overlay);

  window.setTimeout(() => {
    overlay.classList.add('vela-snow-fade');
  }, 2400);

  window.setTimeout(() => {
    overlay.remove();
    wavePath?.ownerSVGElement?.remove();
    snowOverlayActive = false;
  }, 3000);

  return { trail, drift, wavePath };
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
      // wavy front (SVG mask, blurred edge) sweeps down in gust waves in sync
      // with the falling snow, trailed by a white mist band.
      // Requests while an overlay is live are ignored (mutex).
      if (stylePresetRef.current === 'christmas') {
        if (snowOverlayActive) return;
        snowOverlayActive = true;
        const parts = spawnSnowOverlay(themeRef.current); // t=0: snow and VT start together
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
              // Gust rhythm (refine direction 1): instead of one linear push,
              // the front advances in 3 waves — each surge covers a large span
              // then briefly drifts (0 → 30% → 36% → 68% → 74% → end). WAAPI
              // interpolates each segment linearly, producing the
              // surge–drift–surge rhythm; total duration is unchanged and the
              // end value innerHeight + 560px keeps the σ=130 feather tail
              // (2σ ≈ 260px below the front base) fully out of the viewport.
              // fill: 'forwards' holds it after 2200ms — without it
              // --vela-snow-y would snap back to 0px, making the mask fully
              // transparent between animation end and pseudo-tree teardown
              // (the same one-frame old-theme flash fixed on the ripple).
              const viewH = window.innerHeight;
              const gustY = [0, 0.3, 0.36, 0.68, 0.74].map((f) => Math.round(viewH * f));
              const endY = viewH + 560;
              // Registered <length> custom property: bare lengths are valid here.
              const frontVarKeys = [...gustY, endY].map((v) => `${v}px`);
              // CSS transform: values must be transform functions — bare
              // lengths would be silently dropped from the keyframes.
              const frontKeys = frontVarKeys.map((v) => `translateY(${v})`);
              // The 320px trail rides the front: translateY = front - 320px
              // puts the band's solid top edge inside the revealed area and
              // its feathered bottom exactly on the mask's transparent line.
              const trailKeys = [...gustY, endY].map((v) => `translateY(${v - 320}px)`);
              const common = { duration: 2200, easing: 'linear', fill: 'forwards' } as const;

              snowAnimation = root.animate(
                { '--vela-snow-y': frontVarKeys },
                { ...common, pseudoElement: '::view-transition-new(root)' }
              );
              // Wavy front (refine direction 2): the SVG mask path gets the
              // same gust keyframes so the wavy edge moves in lockstep with
              // the front value the trail and mask share.
              if (parts.wavePath) {
                parts.wavePath.animate({ transform: frontKeys }, common);
              }
              parts.trail.animate({ transform: trailKeys }, common);
              // Top drift (refine direction 3b): grows downward with an
              // ease-out settle, independent of the front position.
              parts.drift.animate(
                [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }],
                { duration: 2200, easing: 'ease-out', fill: 'forwards' }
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
              // Only the pseudo-element animation is cancelled: its fill
              // state would otherwise linger across repeated toggles (the
              // captured pseudo-tree is gone at this point). The wave path,
              // trail and drift animations must NOT be cancelled — their
              // fill: 'forwards' end state keeps the front off-screen, the
              // trail below the viewport and the drift grown until the
              // overlay (and its SVG) are removed at t=3000ms; cancelling
              // earlier would snap the trail back to the top edge while the
              // overlay is still fading out.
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
